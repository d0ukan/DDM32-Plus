// SPDX-License-Identifier: GPL-3.0-or-later
// Checks on the program image and the sector plan (plan.rs, codec.rs parse_slot, unit_image.rs detect), the LZ4
// decoder and CRC-32.

import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32, sha256 } from "../js/bytes.js";
import { decodeBlock } from "../js/lz4.js";
import {
	START, SLOT, SIZE, applicationEnd, capacity, changedSectors, checkChips, detect, identifyBuild, makePlan, parseSlot,
	readLooksWrong, slotCheck, withApplication,
} from "../js/image.js";
import { encodeBlock } from "./zipwrite.js";
import { makeSlot, pattern, program, releaseApp, rep, text } from "./helpers.js";

test("CRC-32 is zlib's", () => {
	assert.equal(crc32(text("123456789")), 0xCBF43926);
	assert.equal(crc32(new Uint8Array(0)), 0);
	assert.equal(crc32(text("6789"), crc32(text("12345"))), 0xCBF43926);
});

test("LZ4: round trip, and corrupt or wrong-size blocks give null", () => {
	for (const src of [pattern(4096, 3), rep(4096), new Uint8Array(4096), text("x".repeat(4096))]) {
		const z = encodeBlock(src);
		assert.deepEqual(decodeBlock(z, 4096), src);
		assert.equal(decodeBlock(z, 4095), null);
		assert.equal(decodeBlock(z.subarray(0, z.length - 3), 4096), null);
	}
	assert.equal(decodeBlock(Uint8Array.of(0x0F, 0x00, 0x00), 4096), null);	// offset 0
	assert.equal(decodeBlock(Uint8Array.of(0x1F, 0x41, 0x05, 0x00), 4096), null);	// offset past the output
	assert.equal(decodeBlock(Uint8Array.of(0xF0), 4096), null);	// truncated literal length
});

test("slot check: the synthetic slot passes; magic, version, bounds and CRC are refused", () => {
	const p = program(releaseApp("1.0.0"));
	assert.equal(slotCheck(p), 47);
	assert.equal(parseSlot(p.subarray(SLOT)).tag, 47);
	const bad = (mut, code) => {
		const q = p.slice();
		mut(q);
		assert.throws(() => slotCheck(q), (e) => e.code === code);
		assert.equal(parseSlot(q.subarray(SLOT)), null);
	};
	bad((q) => { q[SLOT] ^= 1; }, "slot_missing");
	bad((q) => { q[SLOT + 4] = 3; }, "slot_missing");
	bad((q) => { q[SLOT + 200] ^= 1; }, "slot_crc");
	bad((q) => { q[SLOT + 0x40] ^= 1; }, "slot_crc");
	bad((q) => { q.set([0xFF, 0xFF, 0xFF, 0x00], SLOT + 12); }, "slot_bounds");
	// the stricter parse also wants the code signature
	const sig = makeSlot();
	sig[128] ^= 1;
	const q = program(releaseApp("1.0.0"), sig);
	assert.throws(() => slotCheck(q));
	assert.equal(parseSlot(q.subarray(SLOT)), null);
});

test("detect: DDM32 / DDM25 markers, Classic markers, unknown; no slot is never 'classic' layout", () => {
	assert.deepEqual(detect(program(releaseApp("1.0.0"))).firmware, "ddm32");
	assert.equal(detect(program(text("xx DDM25 yy".repeat(10)))).firmware, "ddm32");
	assert.equal(detect(program(text("open25-classic r13 ".repeat(10)))).firmware, "classic");
	assert.equal(detect(program(pattern(0x4000, 5))).firmware, "unknown");
	const d = detect(program(releaseApp("1.0.0"), makeSlot(47, 0)));
	assert.equal(d.layout, "unknown");
	assert.equal(d.firmware, "classic");
	assert.throws(() => detect(new Uint8Array(10)));
	const app = releaseApp("1.0.0");
	assert.equal(applicationEnd(program(app)), START + app.length);
});

test("identify the live build: exact hash of application_size bytes and 0xFF up to the slot", async () => {
	const app = releaseApp("1.2.0");
	const live = program(app);
	const entry = { version: "1.2.0", application_sha256: await sha256(app), application_size: app.length };
	const other = { version: "1.1.0", application_sha256: await sha256(releaseApp("1.1.0")), application_size: app.length };
	assert.equal((await identifyBuild(live, [other, entry])).version, "1.2.0");
	// a size one byte short or long: no match
	assert.equal(await identifyBuild(live, [{ ...entry, application_size: app.length - 1 }]), null);
	assert.equal(await identifyBuild(live, [{ ...entry, application_size: app.length + 1 }]), null);
	// trailing bytes after the listed size
	const dirty = live.slice();
	dirty[SLOT - 1] = 0x55;
	assert.equal(await identifyBuild(dirty, [entry]), null);
	// an application that itself ends in 0xFF bytes is still matched by its exact size (no trimming)
	const ffApp = new Uint8Array([...app, 0xFF, 0xFF]);
	const ffEntry = { version: "x", application_sha256: await sha256(ffApp), application_size: ffApp.length };
	assert.equal((await identifyBuild(program(ffApp), [ffEntry])).version, "x");
	// a bad size never matches
	assert.equal(await identifyBuild(live, [{ ...entry, application_size: 0 }, { ...entry, application_size: SLOT }]), null);
	// two signed lists name the same application: the plain vX.Y.Z release wins, whatever the order
	const app3 = { ...entry, release: "v1.2.0-app3.2.1" }, plain = { ...entry, release: "v1.2.0" };
	assert.equal((await identifyBuild(live, [app3, plain])).release, "v1.2.0");
	assert.equal((await identifyBuild(live, [plain, app3])).release, "v1.2.0");
	assert.equal((await identifyBuild(live, [app3])).release, "v1.2.0-app3.2.1");
});

test("capacity and the exact chip IDs", () => {
	assert.equal(capacity("c84014", "progmem"), 1 << 20);
	assert.equal(capacity("c84015", "progmem"), 2 << 20);
	assert.equal(capacity("ef4018", "q128"), 16 << 20);
	assert.throws(() => capacity("c84016", "progmem"), (e) => e.code === "jedec_density");
	assert.throws(() => capacity("004014", "progmem"), (e) => e.code === "jedec_malformed");
	assert.throws(() => capacity("ff4014", "progmem"), (e) => e.code === "jedec_malformed");
	assert.throws(() => capacity("c80014", "progmem"), (e) => e.code === "jedec_malformed");
	assert.throws(() => capacity("c840", "progmem"), (e) => e.code === "jedec_malformed");
	assert.deepEqual(checkChips("c84014", "ef4018"), { progmem: 1 << 20, q128: 16 << 20 });
	assert.throws(() => checkChips("c84015", "ef4018"), (e) => e.code === "jedec_progmem");
	assert.throws(() => checkChips("ef4014", "ef4018"), (e) => e.code === "jedec_progmem");
	assert.throws(() => checkChips("c84014", "c84018"), (e) => e.code === "jedec_data");
});

test("read sanity: blank and repeated halves", () => {
	assert.deepEqual(readLooksWrong(new Uint8Array(SIZE).fill(0xFF)), { blank: true, repeated: false });
	const h = pattern(SIZE / 2, 3);
	const r = new Uint8Array(SIZE);
	r.set(h);
	r.set(h, SIZE / 2);
	assert.deepEqual(readLooksWrong(r), { blank: false, repeated: true });
	assert.deepEqual(readLooksWrong(program(releaseApp("1"))), { blank: false, repeated: false });
});

test("plan: only changed sectors, 0xC000 erased first and programmed last (also when it did not change)", async () => {
	const a = releaseApp("1.0.0", 0x9000), b = a.slice();
	b[0x5123] ^= 1;	// one sector in the middle changes; 0xC000 does not
	const live = program(a);
	const target = withApplication(live, b);
	assert.deepEqual(changedSectors(live, target), [0x11000]);
	const plan = await makePlan(live, target);
	assert.equal(plan.changedSectors, 1);
	assert.equal(plan.entrySectorForced, true);
	assert.deepEqual(plan.sectors, [0xC000, 0x11000]);
	assert.deepEqual(plan.steps, [{ op: "erase", addr: 0xC000 }, { op: "erase_program", addr: 0x11000 }, { op: "program", addr: 0xC000 }]);
	assert.equal(plan.codecSlotUnchanged, true);
	assert.equal(plan.bootAreaUnchanged, true);
	assert.equal(plan.dataChipWritten, false);
	assert.equal(plan.targetApplicationSha256, await sha256(target.subarray(START)));
	// the same version: nothing at all
	const same = await makePlan(live, withApplication(live, a));
	assert.equal(same.changedSectors, 0);
	assert.deepEqual(same.steps, []);
	// a shorter application: the tail sectors are erased (0xFF) and in the plan
	const short = await makePlan(live, withApplication(live, a.subarray(0, 0x1000)));
	assert.ok(short.sectors.includes(0xC000 + 0x9000));
	assert.ok(short.sectors.every((x) => x >= START && x < SLOT));
});

test("plan refusals: boot area, codec slot, sizes", async () => {
	const live = program(releaseApp("1.0.0"));
	const t1 = live.slice();
	t1[0x100] ^= 1;
	await assert.rejects(makePlan(live, t1), (e) => e.code === "plan_boot");
	const t2 = live.slice();
	t2[SLOT + 0x1000] ^= 1;
	await assert.rejects(makePlan(live, t2), (e) => e.code === "plan_slot");
	await assert.rejects(makePlan(live, live.subarray(0, SIZE - 1)), (e) => e.code === "image_size");
	assert.throws(() => withApplication(live, new Uint8Array(0)), (e) => e.code === "app_size");
	assert.throws(() => withApplication(live, new Uint8Array(SLOT - START + 1)), (e) => e.code === "app_size");
	const max = withApplication(live, new Uint8Array(SLOT - START).fill(1));
	assert.equal(max[SLOT - 1], 1);
	assert.equal(max[SLOT], live[SLOT]);
});
