// SPDX-License-Identifier: GPL-3.0-or-later
// The read-only allow-list of the web flasher, ported from the Rust ReadOnlyPort (rust/crates/ddm32-core/src/radio/
// guards.rs:11-181; dm32_readonly_backup.ReadOnlyPort; Radio/Guards.cs): every frame that goes out is checked first, and
// a refused frame never reaches the port.
//
// Before the monitor runs only the boot ROM greeting reply, the exact blocks of the pinned RAM monitor and its start
// command (only after every block went out) pass. Then only HELLO, the timer read, the DM32 board configuration, JEDEC
// reads, bounded flash reads, and sector CRCs / sector reads inside the identified flash. There is no write, erase,
// poke, reboot, GPIO, baud change or RF command in this allow-list. The write gate (install-gate.js, the Rust
// InstallPort, guards.rs:197-430) puts its fixed plan frames, the status read while writing and the verified restart
// frames on top of this list; every other frame still has to pass here.
//
// This module holds no port: install-gate.js is the only module that opens the serial transport.

import { be32, concat, sha256, sum8, u32be } from "./bytes.js?v=229eac7a42ca01bf";
import { FlashError } from "./errors.js?v=229eac7a42ca01bf";

export const RAM_MONITOR_SHA256 = "eae5b98615d67ba465061c84a5fb209a902333dc700671ce4ca69a05eb4aaee9";
export const RAM_MONITOR_SIZE = 7784;
export const LOAD_ADDR = 0x10000;
export const ROM_BLOCK = 256;
export const ROM_REPLY = Uint8Array.of(0x02, 0x14, 0x00, 0x03);

// The DM32 board configuration's fixed tail: latch, key, red LED, green LED, board 1, no NAND, UART 3, 0
export const DM32_CONFIG_TAIL = [0xFF, 0xFF, 0x21, 0x20, 0x01, 0x00, 0x03, 0x00];
export const TIMER_READ = [0x14, 0x00, 0x00, 0x18, 0x00, 0x04];
export const SSI_PROG = 0x04000000, SSI_DATA = 0x140A0000;

const refused = (message) => new FlashError("guard_refused", message, { kind: "guard", params: { detail: message } });

const romCmd = (op, payload) => concat(Uint8Array.of(0x02, op, sum8(payload), 0x03), payload);
const key = (b) => Array.prototype.join.call(b, ",");

// The pinned RAM monitor: its SHA-256 is checked before anything uses it
export async function checkedMonitorImage(image) {
	if (!(image instanceof Uint8Array) || image.length !== RAM_MONITOR_SIZE || (await sha256(image)) !== RAM_MONITOR_SHA256) {
		throw new FlashError("monitor_hash", "Pinned RAM monitor hash mismatch: the page's monitor file is not the pinned one");
	}
	return image;
}

// The ROM load frames of the pinned image: 256-byte blocks, 0xFF padded, at LOAD_ADDR + offset
export function romBlocks(image) {
	const padded = new Uint8Array(Math.ceil(image.length / ROM_BLOCK) * ROM_BLOCK).fill(0xFF);
	padded.set(image);
	const out = [];
	for (let i = 0; i < padded.length; i += ROM_BLOCK) {
		out.push(romCmd(0x18, concat(be32(LOAD_ADDR + i), be32(64), padded.subarray(i, i + ROM_BLOCK))));
	}
	return out;
}

export const romGo = () => romCmd(0x1B, be32(LOAD_ADDR));

export class ReadOnlyGuard {
	// image: the pinned monitor (already checked with checkedMonitorImage)
	constructor(image) {
		this.blocks = new Map(romBlocks(image).map((b) => [key(b), b]));
		this.sent = new Set();
		this.go = key(romGo());
		this.monitor = false;
		this.limits = { progmem: 0, q128: 0 };
		this.counts = {};
	}

	static async create(image) {
		return new ReadOnlyGuard(await checkedMonitorImage(image));
	}

	// The SPI controller and chip select of a request: the program flash or the data flash, nothing else
	static memory(payload) {
		if (payload.length < 6) throw refused("Short memory selector");
		const b = u32be(payload, 0), flags = payload[4], cs = payload[5];
		if (b === SSI_PROG && flags === 1 && cs === 0) return "progmem";
		if (b === SSI_DATA && flags === 3 && cs === 18) return "q128";
		throw refused("Unsupported SPI controller/chip select");
	}

	// The read limits come from the identified chip capacity (plan.rs capacity); 0 refuses every read
	setLimit(memory, bytes) {
		if (!(memory in this.limits)) throw refused(`unknown memory ${memory}`);
		// only a capacity plan.rs capacity() can give (program flash density 20 or 21, data flash 24)
		const ok = memory === "progmem" ? [0x100000, 0x200000] : [0x1000000];
		if (!ok.includes(bytes)) throw refused(`unexpected ${memory} capacity ${bytes}`);
		this.limits[memory] = bytes;
	}

	bounds(m, address, length) {
		if (length <= 0 || address < 0 || address + length > this.limits[m]) throw refused("Read outside identified flash capacity");
	}

	// The kind of an allowed frame; anything else throws and is never sent (guards.rs:72-133)
	validate(data) {
		if (!this.monitor) {
			const k = key(data);
			if (k === key(ROM_REPLY)) return "rom_greeting";
			if (this.blocks.has(k)) {
				this.sent.add(k);
				return "ram_download";
			}
			if (k === this.go && this.sent.size === this.blocks.size) {
				this.monitor = true;
				return "ram_execute";
			}
			throw refused("Only the exact pinned RAM image may be downloaded/executed");
		}
		if (data.length < 6 || data[0] !== 2 || data[5] !== 3) throw refused("Malformed monitor frame");
		const op = data[1];
		const n = (data[2] << 8) | data[3];
		const payload = data.subarray(6);
		if (n !== payload.length || data[4] !== sum8(payload)) throw refused("Monitor frame length/checksum mismatch");
		if (op === 1 && payload.length === 0) return "hello";
		if (op === 2 && payload.length === 6 && TIMER_READ.every((x, i) => payload[i] === x)) return "timer_read";
		if (op === 0x0D && payload.length === 16) {
			const a = u32be(payload, 0), b = u32be(payload, 4);
			if (a === b && a > 1_000_000 && a < 400_000_000 && DM32_CONFIG_TAIL.every((x, i) => payload[8 + i] === x)) return "dm32_config";
		}
		if (op === 5 && payload.length >= 10) {
			const m = ReadOnlyGuard.memory(payload);
			const txLen = (payload[6] << 8) | payload[7];
			const rxLen = (payload[8] << 8) | payload[9];
			const tx = payload.subarray(10);
			if (txLen === tx.length) {
				if (tx.length === 1 && tx[0] === 0x9F && rxLen === 3) return "jedec_read";
				if (tx.length === 4 && tx[0] === 3 && rxLen >= 1 && rxLen <= 1024) {
					this.bounds(m, (tx[1] << 16) | (tx[2] << 8) | tx[3], rxLen);
					return "flash_read";
				}
			}
		}
		if ((op === 7 || op === 9) && payload.length === 12) {
			const m = ReadOnlyGuard.memory(payload);
			const address = u32be(payload, 6);
			const count = op === 7 ? (payload[10] << 8) | payload[11] : payload[10];
			if (address % 4096 === 0 && count >= 1 && count <= 16 && (op === 7 || payload[11] === 0 || payload[11] === 1)) {
				this.bounds(m, address, count * 4096);
				return op === 7 ? "sector_crc" : "sector_read";
			}
		}
		throw refused(`Monitor operation 0x${op.toString(16)} refused by read-only transport`);
	}
}
