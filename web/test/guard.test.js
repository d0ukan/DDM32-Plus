// SPDX-License-Identifier: GPL-3.0-or-later
// The read-only transport guard (guards.rs ReadOnlyPort): what passes, and that every write, erase, program, status,
// poke, restart and other frame is refused before it reaches the port.

import { test } from "node:test";
import assert from "node:assert/strict";
import { be32, concat, sum8 } from "../js/bytes.js";
import { ROM_REPLY, ReadOnlyGuard, checkedMonitorImage, romBlocks, romGo } from "../js/guard.js";
import { GatedPort, InstallGate } from "../js/install-gate.js";
import { packet } from "../js/monitor.js";
import { monitorImage } from "./session.js";

const PROG = [0x04, 0x00, 0x00, 0x00, 0x01, 0x00];
const DATA = [0x14, 0x0A, 0x00, 0x00, 0x03, 0x12];
const spi = (sel, tx, rx) => packet(5, Uint8Array.of(...sel, tx.length >> 8, tx.length & 255, rx >> 8, rx & 255, ...tx));
const sectors = (op, sel, addr, count, flag = 1) => packet(op, concat(Uint8Array.of(...sel), be32(addr), op === 7 ? Uint8Array.of(count >> 8, count & 255) : Uint8Array.of(count, flag)));

async function monitorGuard() {
	const g = await ReadOnlyGuard.create(await monitorImage());
	for (const b of romBlocks(await monitorImage())) g.validate(b);
	g.validate(romGo());
	return g;
}

const refuses = (g, frame) => assert.throws(() => g.validate(frame), (e) => e.code === "guard_refused" && e.kind === "guard");

test("the pinned monitor: hash checked, any other image refused", async () => {
	const img = await monitorImage();
	await checkedMonitorImage(img);
	const bad = img.slice();
	bad[100] ^= 1;
	await assert.rejects(checkedMonitorImage(bad), (e) => e.code === "monitor_hash");
	await assert.rejects(checkedMonitorImage(img.subarray(0, 7000)), (e) => e.code === "monitor_hash");
	await assert.rejects(ReadOnlyGuard.create(bad));
});

test("before the monitor: only the greeting answer, the exact blocks and then the start", async () => {
	const img = await monitorImage();
	const g = await ReadOnlyGuard.create(img);
	const blocks = romBlocks(img);
	assert.equal(blocks.length, 31);
	assert.equal(g.validate(ROM_REPLY), "rom_greeting");
	assert.equal(g.validate(ROM_REPLY), "rom_greeting");
	refuses(g, romGo());	// before every block was sent
	const changed = blocks[3].slice();
	changed[100] ^= 1;
	changed[2] = sum8(changed.subarray(4));
	refuses(g, changed);	// a block of another image
	refuses(g, packet(1));	// monitor frames before the monitor runs
	for (const b of blocks.slice(0, -1)) assert.equal(g.validate(b), "ram_download");
	refuses(g, romGo());
	assert.equal(g.validate(blocks.at(-1)), "ram_download");
	assert.equal(g.validate(romGo()), "ram_execute");
	assert.ok(g.monitor);
	refuses(g, ROM_REPLY);	// the ROM answer is not a monitor frame
});

test("monitor: the allowed read-only frames", async () => {
	const g = await monitorGuard();
	assert.equal(g.validate(packet(1)), "hello");
	assert.equal(g.validate(packet(2, Uint8Array.of(0x14, 0, 0, 0x18, 0, 4))), "timer_read");
	const cfg = (hz, tail) => packet(0x0D, concat(be32(hz), be32(hz), Uint8Array.of(...tail)));
	assert.equal(g.validate(cfg(24e6, [0xFF, 0xFF, 0x21, 0x20, 1, 0, 3, 0])), "dm32_config");
	assert.equal(g.validate(spi(PROG, [0x9F], 3)), "jedec_read");
	assert.equal(g.validate(spi(DATA, [0x9F], 3)), "jedec_read");
	// reads need the identified capacity first
	refuses(g, spi(PROG, [0x03, 0, 0, 0], 1024));
	refuses(g, sectors(9, PROG, 0, 16));
	refuses(g, sectors(7, DATA, 0, 16));
	g.setLimit("progmem", 0x100000);
	g.setLimit("q128", 0x1000000);
	assert.equal(g.validate(spi(PROG, [0x03, 0x0F, 0xFC, 0x00], 1024)), "flash_read");
	assert.equal(g.validate(sectors(9, PROG, 0xF0000, 16)), "sector_read");
	assert.equal(g.validate(sectors(9, PROG, 0xF0000, 16, 0)), "sector_read");
	assert.equal(g.validate(sectors(7, DATA, 0xFF0000, 16)), "sector_crc");
	assert.equal(g.validate(sectors(9, DATA, 0, 1)), "sector_read");
});

test("monitor: bounds, sizes and selectors", async () => {
	const g = await monitorGuard();
	g.setLimit("progmem", 0x100000);
	g.setLimit("q128", 0x1000000);
	refuses(g, spi(PROG, [0x03, 0x0F, 0xFC, 0x01], 1024));	// past the end
	refuses(g, spi(PROG, [0x03, 0, 0, 0], 1025));			// too long
	refuses(g, spi(PROG, [0x03, 0, 0, 0], 0));
	refuses(g, sectors(9, PROG, 0xF1000, 16));				// past the end
	refuses(g, sectors(9, PROG, 0x800, 1));					// not sector aligned
	refuses(g, sectors(9, PROG, 0, 17));
	refuses(g, sectors(9, PROG, 0, 0));
	refuses(g, sectors(9, PROG, 0, 1, 2));					// unknown compression flag
	refuses(g, sectors(7, PROG, 0, 17));
	refuses(g, spi([0x04, 0, 0, 0, 3, 0], [0x9F], 3));		// wrong flags
	refuses(g, spi([0x14, 0x0A, 0, 0, 3, 17], [0x9F], 3));	// wrong chip select
	refuses(g, spi([0x14, 0x0B, 0, 0, 3, 18], [0x9F], 3));	// another controller
	refuses(g, spi(PROG, [0x9F], 4));
	const f = packet(1);
	refuses(g, Uint8Array.of(...f.subarray(0, 5), 0x04));	// malformed
	const bad = packet(2, Uint8Array.of(0x14, 0, 0, 0x18, 0, 4));
	bad[4] ^= 1;
	refuses(g, bad);											// checksum
	refuses(g, Uint8Array.of(0x02, 0x01, 0x00, 0x01, 0x00, 0x03));	// length mismatch
	refuses(g, packet(1, Uint8Array.of(0)));
});

test("monitor: every write, erase, program, status, poke, restart, other peek or config is refused", async () => {
	const g = await monitorGuard();
	g.setLimit("progmem", 0x100000);
	g.setLimit("q128", 0x1000000);
	const refusedFrames = [
		spi(PROG, [0x06], 0),									// write enable
		spi(PROG, [0x05], 1),									// status read (allowed only in the write gate)
		spi(PROG, [0x20, 0x00, 0xC0, 0x00], 0),					// sector erase
		spi(PROG, [0x02, 0x00, 0xC0, 0x00, ...new Array(256).fill(0)], 0),	// page program
		spi(PROG, [0xD8, 0, 0, 0], 0), spi(PROG, [0x52, 0, 0, 0], 0), spi(PROG, [0xC7], 0), spi(PROG, [0x60], 0),
		spi(DATA, [0x06], 0), spi(DATA, [0x20, 0x71, 0x00, 0x00], 0),
		spi(PROG, [0x01, 0x00], 0),								// write status register
		spi(PROG, [0xB9], 0), spi(PROG, [0xAB], 0),
		packet(3, concat(be32(0x11000000), Uint8Array.of(0, 0, 0, 0))),	// SYS_SOFT_RSTN
		packet(3, concat(be32(0x18007EF4), Uint8Array.of(0x53, 0x4F, 0x46, 0x54))),
		packet(3, concat(be32(0x14010000), Uint8Array.of(0, 0x72, 0xDA, 0x5A))),
		packet(2, Uint8Array.of(0x14, 0, 0, 0x1C, 0, 4)),		// another peek
		packet(2, Uint8Array.of(0x18, 0, 0, 0, 0x10, 0)),
		packet(0x0E, concat(Uint8Array.of(...PROG), be32(0xC000), new Uint8Array(4096))),	// whole-sector write
		packet(0x0D, concat(be32(24e6), be32(24e6), Uint8Array.of(0xFF, 0xFF, 0x21, 0x20, 1, 1, 3, 0))),	// NAND flag
		packet(0x0D, concat(be32(24e6), be32(24e6), Uint8Array.of(0xFF, 0xFF, 0x21, 0x20, 0, 0, 3, 0))),	// board 0
		packet(0x0D, concat(be32(24e6), be32(25e6), Uint8Array.of(0xFF, 0xFF, 0x21, 0x20, 1, 0, 3, 0))),	// two clocks
		packet(0x0D, concat(be32(1e6), be32(1e6), Uint8Array.of(0xFF, 0xFF, 0x21, 0x20, 1, 0, 3, 0))),	// clock at the bound
		packet(0x0D, concat(be32(4e8), be32(4e8), Uint8Array.of(0xFF, 0xFF, 0x21, 0x20, 1, 0, 3, 0))),
		packet(0x04), packet(0x06), packet(0x08), packet(0x0A), packet(0x0B), packet(0x0C), packet(0x0F), packet(0x10),
		packet(0x1A), packet(0xFF),
	];
	for (const f of refusedFrames) refuses(g, f);
	assert.deepEqual(g.counts, {});
});

test("GatedPort: a refused frame never reaches the stream; counts per kind", async () => {
	const img = await monitorImage();
	const written = [];
	const stream = { write: async (d) => written.push(d), buf: new Uint8Array(0), lost: false };
	const port = new GatedPort(stream, await InstallGate.create(img));
	assert.equal(await port.send(ROM_REPLY), "rom_greeting");
	await assert.rejects(port.send(packet(3, new Uint8Array(8))), (e) => e.code === "guard_refused");
	await assert.rejects(port.send(romGo()), (e) => e.code === "guard_refused");
	assert.equal(written.length, 1);
	assert.deepEqual(port.guard.counts, { rom_greeting: 1 });
	assert.ok(Object.isFrozen(port));
	assert.equal(port.stream, undefined);
	assert.equal(port.raw, undefined);
});
