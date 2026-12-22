// SPDX-License-Identifier: GPL-3.0-or-later
// Portions derived from RadioFoundry site/static/js/flasher/stub.js (pin dfbaf20c, MIT, Copyright (c) 2026 The
// RadioFoundry Authors; full notice in LICENSES/RadioFoundry-MIT.txt): the boot ROM wait that answers the greeting every
// 30 ms ("slow cable mode", waitForRom) and the quiet-line wait before the first block (loadThroughRom).
//
// The host side of the pinned RAM monitor, ported line by line from our Rust MonitorRadio
// (rust/crates/ddm32-core/src/radio/monitor.rs; itself from RadioFoundry stub/stubtool.py, MIT): frames
// 02 op len16 sum8 03 payload, HELLO "C7STUB", the timer sanity check and the DM-32UV board configuration, JEDEC
// reads, flash reads in 16-sector packs (raw / LZ4 / blank, every sector checked against the radio's CRC-32, read
// again when it does not match) and the op 0x07 CRC re-compare after each full read.
//
// Read only: this host has no poke, no write-enable, no erase, no program and no restart. Those live only in
// install-gate.js, which drives this host's generic request() with its own fixed frames. Every frame goes out through
// a GatedPort (install-gate.js), whose write gate and read-only allow-list refuse anything else anyway.

import { be16, be32, concat, crc32, filled, find, hexSpaced, sleep, sum8, u32be, u32le, ascii } from "./bytes.js?v=229eac7a42ca01bf";
import { FlashError, dumpError, frameError } from "./errors.js?v=229eac7a42ca01bf";
import { decodeBlock } from "./lz4.js?v=229eac7a42ca01bf";
import { LOAD_ADDR, ROM_BLOCK, ROM_REPLY, SSI_DATA, SSI_PROG } from "./guard.js?v=229eac7a42ca01bf";
import { ROM_TIMING } from "./link-config.js?v=229eac7a42ca01bf";

export const SECTOR = 4096, WINDOW = 16, PACK = 16;
export const OK = 0x05, BAD_SUM = 0x0A, BAD_OP = 0x0B, TOO_LONG = 0x0E;
export const TIMER2_VALUE = 0x14000018;
export const LED_RED = 33, LED_GREEN = 32, CFG_UART_THIS = 3;
export const ROM_HELLO = [0x02, 0x24, 0x00, 0x03];
export const ROM_ACK = [0x02, 0x05, 0x00, 0x03];
export const ROM_GAVE_UP = [0x00, 0x10, 0x00, 0x03];
export const ROM_NAK = [0x02, 0x0A, 0x00, 0x03];
const SRAM = [0x10000, 0x58000];

// The DM-32UV's board profile (monitor.rs dm32_board): board 1, no NAND, latch and key pins 255
export const DM32_BOARD = { id: 1, name: "DM-32UV", latch: 255, key: 255, nand: false };

export const MEM = {
	progmem: { base: SSI_PROG, cs: null, size: 0x100000, name: "program flash" },
	q128: { base: SSI_DATA, cs: 18, size: 0x1000000, name: "data flash" },
};

// The ROM entry values come from link-config.js (the one place for connection parameters); the rest are the Rust
// host's read timings
export const DEFAULT_TIMING = {
	...ROM_TIMING,
	timerSpanMs: 300,
	drainQuietMs: 400,
	firstRecordMs: 3000,
	nextRecordMs: 1500,
	requestMs: 1000,
};

// 02 op len(2) chk 03 payload: the monitor's frames
export const packet = (op, payload = new Uint8Array(0)) =>
	concat(Uint8Array.of(0x02, op, (payload.length >> 8) & 0xFF, payload.length & 0xFF, sum8(payload), 0x03), payload);

const memArgs = (m) => Uint8Array.of(1 | (m.cs !== null ? 2 : 0), m.cs || 0);

// Python's round(): halves to even
export function roundHalfEven(x) {
	const f = Math.floor(x), d = x - f;
	if (d > 0.5) return f + 1;
	if (d < 0.5) return f;
	return f % 2 === 0 ? f : f + 1;
}

// monitor.rs check_univ_load: the stub's parameter block and its RAM inside SRAM
export function checkUnivLoad(image, load = LOAD_ADDR) {
	if (image.length < 0xC0 || ascii(image.subarray(0x80, 0x84)) !== "UCFG") {
		throw dumpError("monitor_image", "this is not a universal stub image (no parameter block at offset 0x80)");
	}
	const run = u32le(image, 0xB8), end = u32le(image, 0xBC), n = image.length;
	if (!(SRAM[0] <= run && run + n <= end && end <= SRAM[1])) throw dumpError("monitor_image", "the stub's RAM is not inside SRAM");
	if (load % 4 || !(SRAM[0] <= load && load + n <= SRAM[1])) throw dumpError("monitor_image", "the stub must land 4-byte aligned inside SRAM");
	if (load !== run && load < run + n && run < load + n) throw dumpError("monitor_image", "load address overlaps the stub's run address");
	return { run, end };
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export class MonitorHost {
	// port: a GatedPort (install-gate.js) or, in tests, anything with the same read/send methods
	constructor(port, { log = () => {}, retries = 3, timing = {} } = {}) {
		this.port = port;
		this.log = log;
		this.retries = retries;
		this.retried = 0;
		this.echo = false;
		this.v6 = null;
		this.info = 0;
		this.configured = null;
		this.progmemSize = 0x100000;
		this.t = { ...DEFAULT_TIMING, ...timing };
	}

	lostCheck() {
		if (this.port.isLost()) throw new FlashError("lost", `the connection was lost: ${this.port.lostReason()}`, { kind: "lost" });
	}

	// ---- boot ROM ----------------------------------------------------------------------------------------------------

	// The radio was switched off and the user confirmed it; from now on the greeting answer goes out every 30 ms while
	// the user switches the radio on (the ROM waits only about 48 ms after its greeting). Resolves {answered: true} once
	// the ROM took an answer (its NAK of a later answer shows it, or 150 ms of answers after the greeting without the ROM
	// giving up). The ROM giving up (00 10 00 03) means the radio started its firmware: the user switches it off again.
	async waitForRom(timeoutMs, { signal } = {}) {
		const until = now() + timeoutMs;
		this.port.clear();
		let sending = Promise.resolve(), next = 0, heard = 0, failed = null;
		try {
			while (now() < until) {
				if (signal?.aborted) throw new FlashError("stopped", "stopped by the user", { kind: "dump" });
				this.lostCheck();
				if (now() >= next) {
					next = now() + this.t.romRepeatMs;
					sending = sending.then(() => this.port.send(ROM_REPLY)).catch((e) => { failed ||= e; });
				}
				if (failed) throw failed;
				const b = this.port.peek();
				const at = find(b, ROM_HELLO);
				if (at >= 0) {
					this.port.take(at + ROM_HELLO.length);
					if (!heard) this.log("boot ROM greeting seen");
					heard = now();
					continue;
				}
				if (find(b, ROM_NAK) >= 0 || (heard && find(b, ROM_GAVE_UP) < 0 && now() - heard >= this.t.romRepeatAfterMs)) {
					this.port.take(b.length);
					return { answered: true };
				}
				if (find(b, ROM_GAVE_UP) >= 0) {
					this.port.take(b.length);
					throw dumpError("rom_booted", "the radio started its firmware: the boot ROM gave up (00 10 00 03) without taking the loader");
				}
				if (b.length > 64) this.port.take(b.length - 3);
				await this.port.waitData(Math.min(5, this.t.romRepeatMs));
			}
		} finally {
			await sending;
		}
		throw dumpError("rom_timeout", "the radio's boot ROM did not greet within the wait: switch the radio off, confirm, then switch it on");
	}

	// The boot ROM's acknowledgement of `sent` (monitor.rs rom_ack): an exact echo of the frame is dropped, bytes ahead
	// of the ack are passed over, a NAK or the ROM giving up ends the wait
	async romAck(sent, timeoutMs) {
		const until = now() + timeoutMs;
		for (;;) {
			this.lostCheck();
			const b = this.port.peek();
			if (b.length >= 4 && ROM_ACK.every((x, k) => b[k] === x)) {
				this.port.take(b.length);
				return { ok: true, got: null };
			}
			const n = Math.min(b.length, sent.length);
			let echo = n > 0;
			for (let k = 0; k < n && echo; k++) echo = b[k] === sent[k];
			if (echo && b.length >= sent.length) {
				this.port.take(sent.length);
				if (!this.echo) this.log("the cable echoes what the page sends; the echo is ignored");
				this.echo = true;
				continue;
			}
			const ends = (pat) => b.length >= 4 && pat.every((x, k) => b[b.length - 4 + k] === x);
			if (!echo && ends(ROM_ACK)) {
				this.log(`before the boot ROM's acknowledgement: ${hexSpaced(b.subarray(0, Math.min(16, b.length - 4)))}`);
				this.port.take(b.length);
				return { ok: true, got: null };
			}
			if (!echo && (ends(ROM_NAK) || find(b, ROM_GAVE_UP) >= 0)) return { ok: false, got: this.port.take(16) };
			if (now() >= until) return { ok: false, got: this.port.take(16) };
			await this.port.waitData(Math.min(50, until - now()));
		}
	}

	romError(what, got) {
		const bytes = got?.length ? `received ${hexSpaced(got)}` : "nothing received";
		return dumpError("rom_load", `${what} (${bytes}${this.echo ? "; the cable echoes" : ""}). The radio's boot ROM did not take the loader over the programming cable`, { detail: bytes });
	}

	romLate(got) {
		return dumpError("rom_late", `the radio's boot ROM stopped waiting before the answer reached it (received ${hexSpaced(got.subarray(0, 16))})`);
	}

	// After waitForRom answered: the line quiet, then the pinned image in 256-byte blocks (blockAttempts tries each, a
	// write to a fixed RAM address), then the start command (not repeated) and HELLO within helloWithinMs
	async loadThroughRom(image, progress = () => {}) {
		checkUnivLoad(image, LOAD_ADDR);
		await sleep(this.t.settleMs);
		let reply = this.port.take(1 << 20);
		for (let quiet = 0, until = now() + this.t.quietMaxMs; quiet < this.t.quietMs && now() < until; quiet += 10) {
			await sleep(10);
			if (this.port.peek().length) {
				reply = concat(reply, this.port.take(1 << 20));
				quiet = -10;
			}
		}
		if (find(reply, ROM_GAVE_UP) >= 0) {
			this.log(`after the boot ROM greeting: ${hexSpaced(reply.subarray(0, 16))}`);
			throw this.romLate(reply);
		}
		if (find(reply, ROM_REPLY) >= 0) {
			this.echo = true;
			this.log("the cable echoes what the page sends; the echo is ignored");
		}
		if (reply.length) this.log(`after the boot ROM greeting: ${hexSpaced(reply.subarray(0, 16))}`);
		const padded = filled(Math.ceil(image.length / ROM_BLOCK) * ROM_BLOCK);
		padded.set(image);
		const blocks = padded.length / ROM_BLOCK;
		this.log(`boot ROM answered; loading the ${padded.length}-byte monitor (${blocks} blocks)`);
		for (let i = 0; i < blocks; i++) {
			const payload = concat(be32(LOAD_ADDR + i * ROM_BLOCK), Uint8Array.of(0, 0, 0, 0x40), padded.subarray(i * ROM_BLOCK, (i + 1) * ROM_BLOCK));
			const frame = concat(Uint8Array.of(0x02, 0x18, sum8(payload), 0x03), payload);
			let ok = false, got = null;
			for (let attempt = 0; attempt < this.t.blockAttempts && !ok; attempt++) {
				this.port.clear();
				await this.port.send(frame);
				({ ok, got } = await this.romAck(frame, this.t.romAckMs));
				if (!ok && got && find(got, ROM_GAVE_UP) >= 0) throw this.romLate(got);
				if (!ok) this.log(`monitor block ${i} not acknowledged (${got?.length ? `received ${hexSpaced(got)}` : "nothing received"}), sending it again`);
			}
			if (!ok) throw this.romError(`monitor block ${i} was not acknowledged`, got);
			progress(i + 1, blocks);
		}
		this.port.clear();
		const go = concat(Uint8Array.of(0x02, 0x1B, sum8(be32(LOAD_ADDR)), 0x03), be32(LOAD_ADDR));
		await this.port.send(go);
		const r = await this.romAck(go, this.t.romAckMs);
		if (!r.ok) throw this.romError("the start command was not acknowledged", r.got);
		const until = now() + this.t.helloWithinMs;
		for (;;) {
			try {
				const info = await this.hello(0);
				this.log(`monitor v${info.version} running (max payload ${info.maxPayload})`);
				return info;
			} catch (e) {
				if (e.kind !== "dump" || now() > until) {
					if (e.kind === "dump") throw dumpError("monitor_silent", "the monitor was started but does not answer");
					throw e;
				}
			}
		}
	}

	// ---- monitor frames ----------------------------------------------------------------------------------------------

	async exchange(op, payload, timeoutMs) {
		const frame = packet(op, payload);
		this.port.clear();
		await this.port.send(frame);
		const t = timeoutMs + (frame.length * 10 * 1000) / 115200;
		const hdr = await this.port.readExact(6, t);
		this.lostCheck();
		if (hdr.length !== 6 || hdr[0] !== 0x02 || hdr[5] !== 0x03) return { status: null, why: "no or malformed reply header" };
		const n = (hdr[2] << 8) | hdr[3];
		const body = await this.port.readExact(n, 500 + n * 0.2);
		if (body.length !== n) return { status: null, why: `reply short (${body.length} of ${n} bytes)` };
		if (sum8(body) !== hdr[4]) return { status: null, why: "reply checksum" };
		if (hdr[1] === BAD_SUM) return { status: null, why: "the radio saw a bad request checksum" };
		return { status: hdr[1], body };
	}

	async request(op, payload = new Uint8Array(0), { retries = this.retries, timeoutMs = this.t.requestMs } = {}) {
		let why = "";
		for (let attempt = 0; attempt <= retries; attempt++) {
			const r = await this.exchange(op, payload, timeoutMs);
			if (r.status === OK) return r.body;
			if (r.status !== null) {
				throw new FlashError("monitor_status", `monitor op 0x${op.toString(16).padStart(2, "0")} refused: status 0x${r.status.toString(16)}`, { kind: "status", params: { op, status: r.status } });
			}
			why = r.why;
			this.retried++;
			if (attempt < retries) {
				this.log(`op 0x${op.toString(16).padStart(2, "0")}: ${why}, again (${attempt + 1} of ${retries})`);
				await sleep(20);
			}
		}
		throw dumpError("monitor_no_reply", `op 0x${op.toString(16).padStart(2, "0")}: no clean reply after ${retries + 1} tries (${why})`, { detail: why });
	}

	// HELLO: "C7STUB", protocol version, max payload; v6 and later also the footprint, board id and flags
	async hello(retries = this.retries) {
		const r = await this.request(0x01, new Uint8Array(0), { retries, timeoutMs: 1000 });
		if (r.length < 6 || ascii(r.subarray(0, 6)) !== "C7STUB") throw dumpError("monitor_hello", `unexpected hello ${hexSpaced(r.subarray(0, 16))}`);
		this.info = r.length >= 17 ? u32be(r, 13) : 0;
		if (r.length >= 43 && r[6] >= 6) {
			const g = (o) => u32be(r, o);
			this.v6 = { load: g(9), board: r[17], flags: r[18], run: g(19), image: g(23), bssEnd: g(27), stackLo: g(31), stackTop: g(35), stackUsed: g(39) };
		} else {
			this.v6 = null;
		}
		return { version: r[6], maxPayload: (r[7] << 8) | r[8] };
	}

	async peek(addr, n) {
		return this.request(0x02, concat(be32(addr), be16(n)));
	}

	// Tick rate of timer 2 (it counts down), against this computer's clock
	async timerHz(spanMs = this.t.timerSpanMs) {
		const t0 = now();
		const v0 = u32le(await this.peek(TIMER2_VALUE, 4), 0);
		await sleep(spanMs);
		const t1 = now();
		const v1 = u32le(await this.peek(TIMER2_VALUE, 4), 0);
		return ((v0 - v1 + 0x100000000) % 0x100000000) / ((t1 - t0) / 1000);
	}

	// CONFIG (op 0x0D) for the DM-32UV, confirmed by the HELLO echo (monitor.rs configure, plan.rs check_monitor)
	async configure(board = DM32_BOARD) {
		if (!this.v6) throw dumpError("monitor_protocol", "Expected the pinned universal monitor protocol (HELLO v6 or later)");
		const hz = await this.timerHz();
		if (!(1e6 < hz && hz < 4e8)) {
			throw dumpError("timer_insane", `the monitor's timer runs at ${Math.round(hz)} Hz, which can't be right: not configuring it`, { hz: Math.round(hz) });
		}
		const hzi = roundHalfEven(hz / 1e6) * 1e6;
		const payload = concat(be32(hzi), be32(hzi), Uint8Array.of(board.latch, board.key, LED_RED, LED_GREEN, board.id, board.nand ? 1 : 0, CFG_UART_THIS, 0));
		await this.request(0x0D, payload);
		await this.hello(this.retries);
		if (!(this.v6 && this.v6.board === board.id && this.v6.flags === (board.nand ? 1 : 0))) {
			throw dumpError("board_config", `the monitor did not take the ${board.name} configuration (HELLO says board ${this.v6?.board}, flags ${this.v6?.flags})`, { board: this.v6?.board, flags: this.v6?.flags });
		}
		this.configured = board;
		this.log(`monitor configured for the ${board.name} (clock ${(hzi / 1e6).toFixed(1)} MHz); runs at 0x${this.v6.run.toString(16)}`);
		return hzi;
	}

	memSize(m) {
		return m === "progmem" && this.v6 ? this.progmemSize : MEM[m].size;
	}

	async spi(memory, tx, rxLen, opts = {}) {
		const m = MEM[memory];
		const r = await this.request(0x05, concat(be32(m.base), memArgs(m), be16(tx.length), be16(rxLen), tx), opts);
		if (r.length !== rxLen) throw dumpError("monitor_spi", `SPI reply is ${r.length} bytes, wanted ${rxLen}`);
		return r;
	}

	jedec(memory) { return this.spi(memory, Uint8Array.of(0x9F), 3); }

	readFlash(memory, addr, n) {
		return this.spi(memory, Uint8Array.of(0x03, (addr >> 16) & 0xFF, (addr >> 8) & 0xFF, addr & 0xFF), n);
	}

	// JEDEC all 00 or all FF: the chip does not answer (monitor.rs check_id)
	async checkId(memory) {
		const id = await this.jedec(memory);
		const h = Array.from(id, (x) => x.toString(16).padStart(2, "0")).join("");
		if (id.every((b) => b === 0xFF) || id.every((b) => b === 0)) {
			throw dumpError("jedec_silent", `${MEM[memory].name} does not answer the ID command (${h}): nothing was read`, { memory, jedec: h });
		}
		return h;
	}

	// [{crc, blank}] for count sectors from addr, computed by the radio (op 0x07)
	async sums(memory, addr, count) {
		const m = MEM[memory];
		const r = await this.request(0x07, concat(be32(m.base), memArgs(m), be32(addr), be16(count)), { timeoutMs: 1000 + count * 150 });
		if (r.length !== count * 5) throw dumpError("monitor_sums", `sector sums reply is ${r.length} bytes, wanted ${count * 5}`);
		const out = [];
		for (let i = 0; i < count; i++) out.push({ crc: u32be(r, i * 5), blank: r[i * 5 + 4] === 1 });
		return out;
	}

	async readFrame(timeoutMs) {
		const hdr = await this.port.readExact(6, timeoutMs);
		this.lostCheck();
		if (hdr.length !== 6 || hdr[0] !== 0x02 || hdr[5] !== 0x03) throw frameError("no or malformed frame header");
		const n = (hdr[2] << 8) | hdr[3];
		const body = await this.port.readExact(n, 500 + n * 0.2);
		if (body.length !== n) throw frameError(`frame short (${body.length} of ${n} bytes)`);
		if (sum8(body) !== hdr[4]) throw frameError("frame checksum");
		return { status: hdr[1], body };
	}

	// count sectors from addr (op 0x09); each record (crc32, method, data) goes to onRecord in order
	async sectors(memory, addr, count, compress, onRecord) {
		const m = MEM[memory];
		const payload = concat(be32(m.base), memArgs(m), be32(addr), Uint8Array.of(count, compress ? 1 : 0));
		this.port.clear();
		await this.port.send(packet(0x09, payload));
		for (let i = 0; i < count; i++) {
			const { status, body: r } = await this.readFrame(i === 0 ? this.t.firstRecordMs : this.t.nextRecordMs);
			if (status !== OK) {
				if (status === BAD_OP || status === TOO_LONG) throw dumpError("monitor_status", `monitor op 0x09 refused: status 0x${status.toString(16)}`, { op: 9, status });
				throw frameError(`monitor op 0x09: status 0x${status.toString(16)}`);
			}
			if (r.length < 7 || r.length !== 7 + ((r[5] << 8) | r[6])) throw frameError("sector record malformed");
			onRecord(u32be(r, 0), r[4], r.subarray(7));
		}
	}

	// The sector's 4096 bytes when they match the radio's CRC-32, else null (method 2 blank, 1 LZ4, 0 raw)
	static unpack(crc, method, data) {
		let sec;
		if (method === 2) sec = filled(SECTOR);
		else if (method === 1) sec = decodeBlock(data, SECTOR);
		else sec = data;
		return sec && sec.length === SECTOR && crc32(sec) === crc ? sec.slice() : null;
	}

	windows(memory, start, end) {
		const size = this.memSize(memory);
		if (!(start < end && end <= size)) throw dumpError("monitor_range", `${memory} range must lie within 0..0x${size.toString(16)}`);
		const out = [];
		for (let w = Math.floor(start / SECTOR) * SECTOR; w < end; w += WINDOW * SECTOR) out.push([w, Math.min(WINDOW, Math.ceil((end - w) / SECTOR))]);
		return out;
	}

	// [start, end) of memory: every sector checked against the radio's CRC-32, read again when it does not match
	// (uncompressed from the second try), and compared once more with the radio's sector sums at the end
	async dump(memory, start, end, { progress = () => {}, compress = true } = {}) {
		await this.checkId(memory);
		const size = this.memSize(memory);
		if (!(start < end && end <= size)) throw dumpError("monitor_range", `${memory} range must lie within 0..0x${size.toString(16)}`);
		let total = 0, fails = 0, skipped = 0;
		let sa = Math.floor(start / SECTOR) * SECTOR;
		const lo = sa;
		const full = new Uint8Array(Math.ceil(end / SECTOR) * SECTOR - lo);
		let want = compress;
		while (sa < end) {
			const count = Math.min(PACK, Math.ceil((end - sa) / SECTOR));
			let cursor = sa;
			try {
				await this.sectors(memory, sa, count, want, (crc, method, data) => {
					const sec = MonitorHost.unpack(crc, method, data);
					if (!sec) throw frameError(`0x${cursor.toString(16)}: sector does not match the radio's CRC`);
					if (method === 2) skipped++;
					full.set(sec, cursor - lo);
					cursor += SECTOR;
					total++;
					fails = 0;
					want = compress;
					if (total % 16 === 0) progress(cursor - start, end - start);
				});
				sa = cursor;
			} catch (e) {
				sa = cursor;
				if (!(e instanceof FlashError) || !e.isFrame) throw e;
				fails++;
				this.retried++;
				await this.port.drain(this.t.drainQuietMs);
				if (fails > this.retries) throw dumpError("read_failed", `0x${sa.toString(16)}: no clean read after ${fails} tries (${e.message})`, { addr: sa });
				this.log(`0x${sa.toString(16)}: ${e.message}, resuming here (${fails} of ${this.retries})`);
				want = compress && fails < 2;
			}
		}
		for (let attempt = 0; attempt <= this.retries; attempt++) {
			const bad = await this.verify(memory, full, lo);
			if (!bad.length) break;
			if (attempt === this.retries) {
				throw dumpError("read_crc_mismatch", `0x${bad[0].toString(16)}: the read does not match the radio's sector CRC after ${attempt + 1} tries`, { addr: bad[0] });
			}
			this.log(`${bad.length} sector(s) read wrong (first 0x${bad[0].toString(16)}), reading them again`);
			this.retried += bad.length;
			for (const s of bad) {
				try {
					await this.sectors(memory, s, 1, false, (crc, method, data) => {
						const sec = MonitorHost.unpack(crc, method, data);
						if (sec) full.set(sec, s - lo);
					});
				} catch (e) {
					if (!(e instanceof FlashError) || !e.isFrame) throw e;
					this.log(`0x${s.toString(16)}: ${e.message}`);
					await this.port.drain(this.t.drainQuietMs);
				}
			}
		}
		progress(end - start, end - start);
		if (total === skipped) this.log("warning: every sector was blank (0xFF)");
		return full.slice(start - lo, end - lo);
	}

	// Sector addresses where the flash differs from data, by the radio's CRC-32s (op 0x07)
	async verify(memory, data, start) {
		if (start % SECTOR || data.length % SECTOR) throw dumpError("monitor_range", "verify needs whole 4 KB sectors");
		await this.checkId(memory);
		const bad = [];
		for (const [w, count] of this.windows(memory, start, start + data.length)) {
			const sums = await this.sums(memory, w, count);
			sums.forEach((s, i) => {
				const off = w + i * SECTOR - start;
				if (crc32(data.subarray(off, off + SECTOR)) !== s.crc) bad.push(w + i * SECTOR);
			});
		}
		return bad;
	}

	// All sector CRC-32s of a memory, 16 per request (plan.rs device_crcs)
	async deviceCrcs(memory, size, progress = () => {}) {
		const out = new Uint32Array(size / SECTOR);
		for (let a = 0; a < size; a += 16 * SECTOR) {
			const n = Math.min(16, (size - a) / SECTOR);
			const s = await this.sums(memory, a, n);
			s.forEach((x, i) => { out[a / SECTOR + i] = x.crc; });
			progress(a + n * SECTOR, size);
		}
		return out;
	}
}
