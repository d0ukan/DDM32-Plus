// SPDX-License-Identifier: GPL-3.0-or-later
// The read-only session against the simulated radio: the happy path and every refusal, and in each the proof that no
// erase, program, write-enable, status, poke or restart frame went out.

import { test } from "node:test";
import assert from "node:assert/strict";
import { equal, sha256 } from "../js/bytes.js";
import { checkLive, planFor } from "../js/flow.js";
import { openPackage } from "../js/package.js";
import { loadReleaseSet } from "../js/releases.js";
import { assertReadOnly, makeSession, runTo } from "./session.js";
import { makeRelease, makeSlot, pattern, program, releaseApp, releaseSite, siteFetcher, testPublicHex } from "./helpers.js";

async function expectCode(promise, code) {
	await assert.rejects(promise, (e) => {
		assert.equal(e.code, code, `expected ${code}, got ${e.code}: ${e.message}`);
		return true;
	});
}

test("happy path: ROM, monitor, board, chips, two equal reads, data CRCs, checks, plan; nothing written", async (t) => {
	const r100 = await makeRelease("1.0.0");
	const r110 = await makeRelease("1.1.0", { extra: 0x9000 });
	const s = await makeSession({ prog: program(r100.app) });
	const { read, data } = await runTo(s, "data");
	assert.equal(read.live.length, 0x100000);
	assert.ok(equal(read.live, s.fake.images.progmem));
	assert.equal(read.sha256, await sha256(s.fake.images.progmem));
	assert.equal(data.crcs.length, 4096);
	assert.equal(s.session.chips.progmem, "c84014");
	assert.equal(s.session.chips.q128, "ef4018");
	assert.deepEqual(s.fake.errors, []);
	assert.equal(s.port.guard.counts.ram_execute, 1);
	assert.equal(s.port.guard.counts.dm32_config, 1);
	assert.ok(s.port.guard.counts.sector_read >= 32);
	assert.ok(s.port.guard.counts.rom_greeting >= 1);
	// the CONFIG frame carried the exact DM32 tail and a rounded 24 MHz clock
	assert.deepEqual([...s.fake.config.subarray(8)], [0xFF, 0xFF, 0x21, 0x20, 0x01, 0x00, 0x03, 0x00]);
	assert.equal((s.fake.config[0] << 24 | s.fake.config[1] << 16 | s.fake.config[2] << 8 | s.fake.config[3]) >>> 0, 24_000_000);
	assertReadOnly(t, s.fake, assert);

	const site = releaseSite([r100, r110]);
	const set = await loadReleaseSet(siteFetcher(site.files), { hexKey: await testPublicHex() });
	const live = await checkLive(read.live, set.entries);
	assert.equal(live.build.version, "1.0.0");
	assert.equal(live.slotTag, 47);
	const pkg = await openPackage({ zipBytes: r110.zipBytes, manifestBytes: r110.manifestBytes, sigBytes: r110.sigBytes, hexKey: await testPublicHex() });
	const { plan, warnings } = await planFor(read.live, pkg, live.build);
	assert.ok(plan.changedSectors > 0);
	assert.equal(plan.sectors[0], 0xC000);
	assert.deepEqual(plan.steps[0], { op: "erase", addr: 0xC000 });
	assert.deepEqual(plan.steps.at(-1), { op: "program", addr: 0xC000 });
	assert.equal(plan.bootAreaUnchanged, true);
	assert.equal(plan.codecSlotUnchanged, true);
	assert.deepEqual(warnings, []);
	// still nothing written after planning
	assertReadOnly(t, s.fake, assert);
	await s.port.close();
});

test("a cable that echoes during the boot ROM load still works", async (t) => {
	const s = await makeSession({ inject: { echo: true } });
	await runTo(s, "chips");
	assert.ok(s.session.host.echo);
	assertReadOnly(t, s.fake, assert);
});

test("ROM gives up (00 10 00 03): the radio started its firmware", async (t) => {
	const s = await makeSession({ inject: { romGivesUp: "always" } });
	await expectCode(s.session.enter({ waitMs: 2000 }), "rom_booted");
	assert.equal(s.fake.frames.length, 0);
	assertReadOnly(t, s.fake, assert);
});

test("no greeting within the wait", async () => {
	const s = await makeSession({ inject: { powerOnAfterMs: 10_000 } });
	await expectCode(s.session.enter({ waitMs: 200 }), "rom_timeout");
});

test("a monitor block NAKed twice is sent again; three NAKs stop the load", async (t) => {
	const ok = await makeSession({ inject: { nakBlock: { index: 5, times: 2 } } });
	await runTo(ok, "configure");
	assertReadOnly(t, ok.fake, assert);
	const bad = await makeSession({ inject: { nakBlock: { index: 5, times: 3 } } });
	await expectCode(bad.session.enter({ waitMs: 2000 }), "rom_load");
	assert.equal(bad.fake.state, "rom");
});

test("the monitor started but does not answer HELLO", async () => {
	const s = await makeSession({ inject: { silentOps: [0x01] } });
	await expectCode(s.session.enter({ waitMs: 2000 }), "monitor_silent");
});

test("a garbled reply is asked again", async (t) => {
	const s = await makeSession({ inject: { garbleOnce: [0x07, 0x05] } });
	await runTo(s, "read");
	assert.ok(s.session.host.retried >= 2);
	assertReadOnly(t, s.fake, assert);
});

test("board configuration not taken (board 0 or NAND flag) is refused", async () => {
	for (const echo of [{ board: 0, flags: 0 }, { board: 1, flags: 1 }, { board: 2, flags: 0 }]) {
		const s = await makeSession({ inject: { boardEcho: echo } });
		await s.session.enter({ waitMs: 2000 });
		await expectCode(s.session.configure(), "board_config");
	}
});

test("an older monitor protocol (no v6 footprint) is refused", async () => {
	const s = await makeSession({ inject: { version: 5 } });
	await s.session.enter({ waitMs: 2000 });
	await expectCode(s.session.configure(), "monitor_protocol");
});

test("an insane timer clock is refused before CONFIG goes out", async () => {
	for (const hz of [500_000, 5e8]) {
		const s = await makeSession({ inject: { timerHz: hz } });
		await s.session.enter({ waitMs: 2000 });
		await expectCode(s.session.configure(), "timer_insane");
		assert.ok(!s.fake.frames.some((f) => f.op === 0x0D));
	}
});

test("JEDEC: silent, malformed, wrong program flash or wrong data flash is refused before any read", async () => {
	const cases = [
		[{ progmem: [0xFF, 0xFF, 0xFF], q128: [0xEF, 0x40, 0x18] }, "jedec_silent"],
		[{ progmem: [0, 0, 0], q128: [0xEF, 0x40, 0x18] }, "jedec_silent"],
		[{ progmem: [0xC8, 0x40, 0x14], q128: [0xFF, 0xFF, 0xFF] }, "jedec_silent"],
		[{ progmem: [0xC8, 0x40, 0x15], q128: [0xEF, 0x40, 0x18] }, "jedec_progmem"],
		[{ progmem: [0xEF, 0x40, 0x14], q128: [0xEF, 0x40, 0x18] }, "jedec_progmem"],
		[{ progmem: [0xC8, 0x40, 0x13], q128: [0xEF, 0x40, 0x18] }, "jedec_density"],
		[{ progmem: [0xC8, 0x40, 0x14], q128: [0xEF, 0x40, 0x17] }, "jedec_density"],
		[{ progmem: [0xC8, 0x40, 0x14], q128: [0xC8, 0x40, 0x18] }, "jedec_data"],
		[{ progmem: [0xC8, 0xFF, 0x14], q128: [0xEF, 0x40, 0x18] }, "jedec_malformed"],
	];
	for (const [jedec, code] of cases) {
		const s = await makeSession({ inject: { jedec } });
		await runTo(s, "configure");
		await expectCode(s.session.identifyChips(), code);
		// the guard's read limits stay 0: no flash read can pass
		assert.equal(s.port.guard.limits.progmem, 0);
		assert.ok(!s.fake.frames.some((f) => f.op === 0x09 || f.op === 0x07));
	}
});

test("reads before the chips are identified are refused by the guard", async () => {
	const s = await makeSession();
	await runTo(s, "configure");
	await assert.rejects(s.session.host.dump("progmem", 0, 0x100000), (e) => e.code === "guard_refused");
	await assert.rejects(s.session.readProgramTwice(), (e) => e.code === "order");
});

test("a sector with a wrong CRC once is read again; LZ4 off from the second try", async (t) => {
	const s = await makeSession({ inject: { corruptOnce: [0xC000, 0xE8000] } });
	const { read } = await runTo(s, "read");
	assert.ok(equal(read.live, s.fake.images.progmem));
	assert.ok(s.session.host.retried >= 2);
	assertReadOnly(t, s.fake, assert);
});

test("a sector that never matches its CRC stops the read", async () => {
	const s = await makeSession({ inject: { corruptAlways: [0x10000] } });
	await runTo(s, "chips");
	await expectCode(s.session.readProgramTwice(), "read_failed");
});

test("op 0x07 re-compare after the full read: a persistent mismatch stops", async () => {
	const s = await makeSession({ inject: { sumsLie: [0x20000] } });
	await runTo(s, "chips");
	await expectCode(s.session.readProgramTwice(), "read_crc_mismatch");
});

test("the two reads differ: refused", async () => {
	const s = await makeSession({ inject: { changeAfterRead: { addr: 0xD123, byte: 0x00 } } });
	await runTo(s, "chips");
	await expectCode(s.session.readProgramTwice(), "reads_differ");
});

test("a blank program flash or two equal halves is refused", async () => {
	const blank = new Uint8Array(0x100000).fill(0xFF);
	let s = await makeSession({ prog: blank });
	await runTo(s, "chips");
	await expectCode(s.session.readProgramTwice(), "read_suspicious");
	const half = pattern(0x80000, 3);
	const twice = new Uint8Array(0x100000);
	twice.set(half, 0);
	twice.set(half, 0x80000);
	s = await makeSession({ prog: twice });
	await runTo(s, "chips");
	await expectCode(s.session.readProgramTwice(), "read_suspicious");
});

test("the cable is pulled during the read", async () => {
	const s = await makeSession({ inject: { disconnectAfterFrames: 30 } });
	await runTo(s, "chips");
	await expectCode(s.session.readProgramTwice(), "lost");
});

test("the cable is pulled during the data CRCs", async () => {
	const s = await makeSession({ inject: { disconnectAfterFrames: 120 } });
	await runTo(s, "read");
	await expectCode(s.session.dataCrcs(), "lost");
});

test("checkLive refuses a non-DDM32 radio, a broken slot and an unlisted build", async () => {
	const r100 = await makeRelease("1.0.0");
	const site = releaseSite([r100]);
	const set = await loadReleaseSet(siteFetcher(site.files), { hexKey: await testPublicHex() });
	// classic firmware (no DDM32 marker)
	const classic = program(new TextEncoder().encode("Open25 classic build ".repeat(100)));
	await expectCode(checkLive(classic, set.entries), "not_ddm32");
	// stock / damaged slot
	const noSlot = program(r100.app, makeSlot(47, 0x11111111));
	await expectCode(checkLive(noSlot, set.entries), "not_ddm32");
	// a DDM32 Plus build that is in no signed manifest (a local build)
	const local = program(releaseApp("9.9.9-local"));
	await expectCode(checkLive(local, set.entries), "build_unlisted");
	// a listed build with a stray byte after its end (half-written radio)
	const stray = program(r100.app);
	stray[0xC000 + r100.app.length + 100] = 0x00;
	await expectCode(checkLive(stray, set.entries), "build_unlisted");
	// the listed build itself
	assert.equal((await checkLive(program(r100.app), set.entries)).build.version, "1.0.0");
});
