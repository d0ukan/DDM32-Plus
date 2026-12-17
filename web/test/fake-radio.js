// SPDX-License-Identifier: GPL-3.0-or-later
// A simulated DM-32UV on the end of the cable, for the tests only, after the Rust FakeRadio
// (rust/crates/ddm32-core/tests/common/mod.rs:567-847, itself checked against the C# and Python fakes): the boot ROM
// (greeting, answer, 256-byte loads, start; NAK of a repeated answer; giving up), the pinned monitor's operations
// (HELLO v7, timer peek, CONFIG, SPI JEDEC / read / write-enable / status / erase / program, sector CRCs, sector reads
// raw, LZ4 or blank) on two in-memory flash chips. Every frame it receives is recorded, so the tests can prove that no
// erase, program or poke frame was sent. Errors can be injected (see `inject`).
//
// Flash semantics as an SPI NOR chip: write enable (06) sets WEL (status bit 1); a 4 KiB sector erase (20) sets the
// sector to 0xFF and a page program (02) only clears bits, wrapping inside its 256-byte page; both need WEL, clear it,
// and keep the chip busy (status bit 0) for a while; commands while busy are ignored (and recorded as an error). The
// restart's last register write (SYS_SOFT_RSTN) gets no reply: the radio starts its firmware.

import { be32, concat, crc32, isBlank, sum8, u32be, u32le } from "../js/bytes.js";
import { ByteStream } from "../js/transport.js";
import { SECTOR } from "../js/image.js";
import { encodeBlock } from "./zipwrite.js";

const OK = 0x05, BAD_SUM = 0x0A, BAD_OP = 0x0B;
export const ROM_HELLO = [0x02, 0x24, 0x00, 0x03], ROM_ACK = [0x02, 0x05, 0x00, 0x03], ROM_REPLY = [0x02, 0x14, 0x00, 0x03];
export const ROM_NAK = [0x02, 0x0A, 0x00, 0x03], ROM_GAVE_UP = [0x00, 0x10, 0x00, 0x03];
const SSI_PROG = 0x04000000;
const now = () => performance.now();

// sector CRCs of the data images, which the tests share and never write (a write to one drops its cache)
const DATA_SUMS = new WeakMap();
function dataSum(image, a) {
	let m = DATA_SUMS.get(image);
	if (!m) DATA_SUMS.set(image, (m = new Map()));
	let v = m.get(a);
	if (!v) {
		const sec = image.subarray(a, a + SECTOR);
		v = { crc: crc32(sec), blank: isBlank(sec) };
		m.set(a, v);
	}
	return v;
}

const frame = (status, body) => concat(Uint8Array.of(0x02, status, body.length >> 8, body.length & 255, sum8(body), 0x03), body);

export class FakeRadio extends ByteStream {
	// program: 1 MiB image, data: 16 MiB image; monitorSize: the pinned monitor's length (for the load check)
	constructor(program, data, { monitorImage, inject = {} } = {}) {
		super();
		this.images = { progmem: program.slice(), q128: data };
		this.monitorImage = monitorImage;
		this.stubLen = Math.ceil(monitorImage.length / 256) * 256;
		this.inject = {
			version: 7,			// HELLO protocol version
			timerHz: 24e6,		// the SoC timer's rate
			boardEcho: null,	// {board, flags} the HELLO reports after CONFIG, instead of what CONFIG set
			jedec: { progmem: [0xC8, 0x40, 0x14], q128: [0xEF, 0x40, 0x18] },
			romGivesUp: false,	// the ROM gives up after its greeting (radio boots its firmware)
			romSilentAfterHello: false,
			echo: false,		// the cable echoes what the host sends (boot ROM phase)
			nakBlock: null,		// {index, times}: the ROM NAKs this block that many times
			corruptOnce: [],	// sector addresses (progmem) whose first op 0x09 record carries a wrong CRC
			corruptAlways: [],	// sector addresses whose every op 0x09 record is wrong
			sumsLie: [],		// sector addresses whose op 0x07 CRC is wrong
			changeAfterRead: null,	// {addr, byte}: this byte changes when the second full read of progmem starts
			disconnectAfterFrames: null,	// the cable is pulled after this many monitor frames
			silentOps: [],		// monitor ops that get no answer at all
			garbleOnce: [],		// monitor ops whose first answer has a wrong checksum
			lz4: true,			// op 0x09 with compression sends LZ4 records for non-blank sectors
			powerOnAfterMs: 20,	// the user switches the radio on this long after the page starts answering
			// write faults
			eraseBusyMs: 4,		// how long an erase keeps the chip busy
			programBusyMs: 1,	// how long a page program keeps the chip busy
			eraseHangs: false,	// an erase never finishes (busy forever)
			welNeverSets: false,	// write enable does not stick (status bit 1 stays 0)
			programFlip: null,	// {addr, mask}: programming the page holding addr leaves that byte XOR mask (wrong flash)
			readFlip: null,		// {addr, mask}: op 0x05 reads of addr return the byte XOR mask (flash right, read wrong)
			pullAfterWrites: null,	// the cable is pulled when this many erase/program commands were received
			pullAtVerifyRead: null,	// the cable is pulled at the final verify: the first op 0x09 read of the program flash at or
									// past this address after any erase/program command
			dataCrcChangeAfterErase: null,	// a data-chip sector address whose CRC changes once anything was erased
			slotChangeOnErase: null,	// {addr, byte}: this program flash byte changes at the first erase
			garbleFlashCommand: null,	// the reply to the n-th erase/program command (1-based) has a wrong checksum
			...inject,
		};
		this.state = "off";
		this.inb = new Uint8Array(0);
		this.loaded = [];
		this.romTaken = false;
		this.board = 0;
		this.flags = 0;
		this.wel = false;
		this.busyUntil = 0;
		this.flashCommands = 0;	// erase and program commands received
		this.erased = false;
		this.frames = [];		// every monitor frame received: {op, payload}
		this.romFrames = [];	// every ROM-phase frame received
		this.raw = [];			// every write, as sent
		this.writes = [];		// flash changes (erase / program) that happened
		this.pokes = [];
		this.errors = [];
		this.monitorFrames = 0;
		this.progmemReads = new Map();
		this.mem = new Map();
		this.firstReplyAt = null;
	}

	// The user switches the radio on: the boot ROM greets
	powerOn() {
		if (this.state !== "off") return;
		this.state = "rom";
		this.emit(ROM_HELLO);
		if (this.inject.romGivesUp) {
			setTimeout(() => {
				if (!this.romTaken || this.inject.romGivesUp === "always") {
					this.emit(ROM_GAVE_UP);
					this.state = "firmware";
				}
			}, 2);
		}
	}

	// the reply arrives after this turn of the event loop (setImmediate: setTimeout(0) costs ~15 ms on Windows)
	emit(bytes) {
		const b = Uint8Array.from(bytes);
		setImmediate(() => this.push(b));
	}

	async rawWrite(data) {
		this.raw.push(data.slice());
		// an echoing cable: only seen (and only handled, as in the Rust and RadioFoundry hosts) while the boot ROM loads
		if (this.inject.echo && this.state !== "monitor") this.emit(data);
		if (this.state === "off") {
			// the page answers every 30 ms; the user switches the radio on meanwhile
			if (!this.powerTimer) this.powerTimer = setTimeout(() => this.powerOn(), this.inject.powerOnAfterMs);
			return;
		}
		if (this.state === "firmware" || this.state === "gone") return;
		this.inb = concat(this.inb, data);
		while (this.step()) { /* consume */ }
	}

	romStep() {
		const b = this.inb;
		if (b.length < 4) return false;
		if (ROM_REPLY.every((x, i) => b[i] === x)) {
			this.inb = b.subarray(4);
			this.romFrames.push({ op: 0x14 });
			if (this.inject.romSilentAfterHello) return true;
			if (this.romTaken) this.emit(ROM_NAK);
			this.romTaken = true;
			return true;
		}
		const op = b[1], chk = b[2];
		const n = op === 0x18 ? 4 + 8 + 256 : op === 0x1B ? 4 + 4 : -1;
		if (n < 0) {
			this.errors.push(`unexpected ROM frame ${Array.from(b.subarray(0, 8)).join(",")}`);
			this.inb = new Uint8Array(0);
			return false;
		}
		if (b.length < n) return false;
		const payload = b.slice(4, n);
		this.inb = b.subarray(n);
		this.romFrames.push({ op, payload });
		if (sum8(payload) !== chk) {
			this.errors.push("rom checksum");
			return true;
		}
		if (op === 0x18) {
			const nb = this.inject.nakBlock;
			const idx = (u32be(payload, 0) - 0x10000) / 256;
			if (nb && nb.index === idx && nb.times > 0) {
				nb.times--;
				this.emit(ROM_NAK);
				return true;
			}
			if (u32be(payload, 0) !== 0x10000 + this.loaded.length * 256 || payload[7] !== 0x40) this.errors.push("load block address");
			else this.loaded.push(payload.slice(8));
		} else {
			if (u32be(payload, 0) !== 0x10000 || this.loaded.length * 256 !== this.stubLen) this.errors.push("start command");
			const img = concat(...this.loaded).subarray(0, this.monitorImage.length);
			if (img.length !== this.monitorImage.length || img.some((x, i) => x !== this.monitorImage[i])) this.errors.push("loaded image differs");
			this.state = "monitor";
			this.run = u32le(this.monitorImage, 0xB8);
			this.end = u32le(this.monitorImage, 0xBC);
		}
		this.emit(ROM_ACK);
		return true;
	}

	select(p) {
		const m = u32be(p, 0) === SSI_PROG ? "progmem" : "q128";
		const sel = (p[4] & 1) !== 0 && (m === "progmem" || ((p[4] & 2) !== 0 && p[5] === 18));
		return [m, sel];
	}

	step() {
		if (this.state === "rom") return this.romStep();
		const b = this.inb;
		if (b.length < 6) return false;
		if (b[0] !== 0x02) {
			this.inb = b.subarray(1);
			return true;
		}
		const op = b[1], ln = (b[2] << 8) | b[3], chk = b[4];
		if (b.length < 6 + ln) return false;
		const p = b.slice(6, 6 + ln);
		this.inb = b.subarray(6 + ln);
		if (sum8(p) !== chk) {
			this.emit(frame(BAD_SUM, new Uint8Array(0)));
			return true;
		}
		this.frames.push({ op, payload: p });
		this.monitorFrames++;
		if (this.inject.disconnectAfterFrames !== null && this.monitorFrames > this.inject.disconnectAfterFrames) {
			this.state = "gone";
			setTimeout(() => this.markLost("the USB cable was unplugged (simulated)"), 0);
			return false;
		}
		if (this.inject.silentOps.includes(op)) return true;
		let status = OK, body = new Uint8Array(0);
		switch (op) {
		case 0x01: {
			const board = this.inject.boardEcho ? this.inject.boardEcho.board : this.board;
			const flags = this.inject.boardEcho ? this.inject.boardEcho.flags : this.flags;
			body = concat(new TextEncoder().encode("C7STUB"), Uint8Array.of(this.inject.version, 1032 >> 8, 1032 & 255), be32(0x10000), be32(0x0808),
				Uint8Array.of(board, flags), be32(this.run), be32(this.stubLen), be32(this.end - 0x1004), be32(this.end - 0x1000), be32(this.end), be32(600));
			break;
		}
		case 0x0D:
			if (p.length !== 16 || p[14] > 3) status = BAD_OP;
			else {
				this.board = p[12];
				this.flags = p[13];
				this.config = p.slice();
			}
			break;
		case 0x02: {
			const a = u32be(p, 0), c = (p[4] << 8) | p[5];
			const parts = [];
			for (let i = 0; i < c; i += 4) {
				let v = this.mem.get(a + i) || 0;
				if (a + i === 0x14000018) v = (0x100000000 - (Math.floor((now() / 1000) * this.inject.timerHz) % 0x100000000)) % 0x100000000;
				parts.push(Uint8Array.of(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255));
			}
			body = concat(...parts).subarray(0, c);
			break;
		}
		case 0x03: {
			const a = u32be(p, 0);
			for (let i = 0; i + 8 <= p.length; i += 4) this.pokes.push([a + i, u32le(p, 4 + i)]);
			if (a === 0x11000000) {
				// SYS_SOFT_RSTN: the SoC resets, no reply; the radio starts its firmware
				this.state = "firmware";
				this.restarted = true;
				return true;
			}
			break;
		}
		case 0x07: {
			const [m, sel] = this.select(p);
			const addr = u32be(p, 6), cnt = (p[10] << 8) | p[11];
			const parts = [];
			for (let i = 0; i < cnt; i++) {
				const a = addr + i * SECTOR;
				let crc, blank;
				if (sel && m === "q128") ({ crc, blank } = dataSum(this.images.q128, a));
				else {
					const sec = sel ? this.images[m].subarray(a, a + SECTOR) : new Uint8Array(SECTOR).fill(0xFF);
					crc = crc32(sec);
					blank = isBlank(sec);
				}
				if (m === "progmem" && this.inject.sumsLie.includes(a)) crc ^= 1;
				if (m === "q128" && this.erased && this.inject.dataCrcChangeAfterErase === a) crc ^= 1;
				parts.push(be32(crc), Uint8Array.of(blank ? 1 : 0));
			}
			body = concat(...parts);
			break;
		}
		case 0x09: {
			const [m, sel] = this.select(p);
			const addr = u32be(p, 6), cnt = p[10], compress = p[11] === 1;
			if (m === "progmem" && this.flashCommands > 0 && this.inject.pullAtVerifyRead !== null && addr >= this.inject.pullAtVerifyRead) {
				this.state = "gone";
				setTimeout(() => this.markLost("the USB cable was unplugged (simulated)"), 0);
				return false;
			}
			if (m === "progmem" && addr === 0 && this.inject.changeAfterRead) {
				// the second full read starts: the flash has changed since the first
				this.progmemPasses = (this.progmemPasses || 0) + 1;
				if (this.progmemPasses === 2) {
					const c = this.inject.changeAfterRead;
					this.images.progmem[c.addr] = c.byte;
					this.inject.changeAfterRead = null;
				}
			}
			const out = [];
			for (let i = 0; i < cnt; i++) {
				const a = addr + i * SECTOR;
				const sec = sel ? this.images[m].slice(a, a + SECTOR) : new Uint8Array(SECTOR).fill(0xFF);
				let crc = crc32(sec);
				if (m === "progmem") {
					const k = this.progmemReads.get(a) || 0;
					this.progmemReads.set(a, k + 1);
					if (this.inject.corruptAlways.includes(a) || (k === 0 && this.inject.corruptOnce.includes(a))) crc ^= 0x80;
				}
				let rec;
				if (isBlank(sec)) rec = concat(be32(crc), Uint8Array.of(2, 0, 0));
				else if (compress && this.inject.lz4) {
					const z = encodeBlock(sec);
					rec = concat(be32(crc), Uint8Array.of(1, z.length >> 8, z.length & 255), z);
				} else rec = concat(be32(crc), Uint8Array.of(0, SECTOR >> 8, SECTOR & 255), sec);
				out.push(frame(OK, rec));
			}
			this.emit(concat(...out));
			return true;
		}
		case 0x05: {
			const [m, sel] = this.select(p);
			const txn = (p[6] << 8) | p[7], rxn = (p[8] << 8) | p[9];
			const tx = p.subarray(10, 10 + txn);
			const busy = now() < this.busyUntil;
			if (!sel) body = new Uint8Array(rxn).fill(0xFF);
			else if (tx[0] === 0x03) {
				const a = (tx[1] << 16) | (tx[2] << 8) | tx[3];
				if (busy) this.errors.push("read while busy");
				body = this.images[m].slice(a, a + rxn);
				const f = this.inject.readFlip;
				if (f && m === "progmem" && f.addr >= a && f.addr < a + rxn) body[f.addr - a] ^= f.mask;
			} else if (tx[0] === 0x06) {
				if (busy) this.errors.push("write enable while busy");
				else if (!this.inject.welNeverSets) this.wel = true;
			} else if (tx[0] === 0x05) body = Uint8Array.of((busy ? 1 : 0) | (this.wel ? 2 : 0));
			else if (tx[0] === 0x20 || tx[0] === 0x02) {
				const a = (tx[1] << 16) | (tx[2] << 8) | tx[3];
				this.flashCommands++;
				if (this.inject.pullAfterWrites !== null && this.flashCommands >= this.inject.pullAfterWrites) {
					// the cable is pulled before this command reaches the chip
					this.state = "gone";
					setTimeout(() => this.markLost("the USB cable was unplugged (simulated)"), 0);
					return false;
				}
				if (this.inject.garbleFlashCommand === this.flashCommands) this.garbleNext = true;
				if (busy) this.errors.push("flash command while busy");
				else if (this.wel) {
					if (tx[0] === 0x20) {
						this.images[m].fill(0xFF, a - (a % SECTOR), a - (a % SECTOR) + SECTOR);
						if (!this.erased && this.inject.slotChangeOnErase) {
							const c = this.inject.slotChangeOnErase;
							this.images.progmem[c.addr] = c.byte;
						}
						this.erased = true;
						this.busyUntil = this.inject.eraseHangs ? Infinity : now() + this.inject.eraseBusyMs;
					} else {
						// page program: only clears bits, the address wraps inside its 256-byte page
						const base = a - (a % 256);
						for (let i = 4; i < tx.length; i++) this.images[m][base + ((a + i - 4) % 256)] &= tx[i];
						const f = this.inject.programFlip;
						if (f && m === "progmem" && f.addr >= base && f.addr < base + 256) this.images[m][f.addr] ^= f.mask;
						this.busyUntil = now() + this.inject.programBusyMs;
					}
					this.writes.push([m, tx[0], a]);
					if (m === "q128") DATA_SUMS.delete(this.images.q128);
				}
				this.wel = false;
			} else if (tx[0] === 0x9F) body = Uint8Array.from(this.inject.jedec[m]);
			else this.errors.push(`unknown flash command ${tx[0]}`);
			break;
		}
		default:
			status = BAD_OP;
		}
		const g = this.inject.garbleOnce.indexOf(op);
		const reply = frame(status, body);
		if (g >= 0) {
			this.inject.garbleOnce.splice(g, 1);
			reply[4] ^= 0xFF;
		}
		if (this.garbleNext) {
			this.garbleNext = false;
			reply[4] ^= 0xFF;
		}
		this.emit(reply);
		return true;
	}

	// The ops of every monitor frame, and the SPI command bytes of every op 0x05
	summary() {
		const ops = new Set(this.frames.map((f) => f.op));
		const spi = new Set(this.frames.filter((f) => f.op === 5).map((f) => f.payload[10]));
		return { ops, spi };
	}
}
