// SPDX-License-Identifier: GPL-3.0-or-later
// Round 2: the write gate and the update against the simulated radio. The happy paths (a real update, the entry
// sector changed or not, a downgrade, the same version with zero writes), every refusal and every injected fault. In
// each: the exact frame order (0xC000 erased first and programmed last), no frame below 0xC000, at or past 0xE8000 or
// for the data chip, no retry of a write-side frame, and no restart frame after any failure.

import { test } from "node:test";
import assert from "node:assert/strict";
import { concat, equal } from "../js/bytes.js";
import { InstallGate, RESTART_REGISTERS, lastCheck, prepareInstall, restartFrames, runInstall, spiPacket } from "../js/install-gate.js";
import { romBlocks, romGo } from "../js/guard.js";
import { recoveryKey } from "../js/flow.js";
import { packet } from "../js/monitor.js";
import { openPackage } from "../js/package.js";
import { makeSession, monitorImage, runTo } from "./session.js";
import { SECTOR, SLOT, START, makeData, makeRelease, pattern, program, rep, testPublicHex, text } from "./helpers.js";

const PROGSEL = [0x04, 0x00, 0x00, 0x00, 0x01, 0x00];
const DATASEL = [0x14, 0x0A, 0x00, 0x00, 0x03, 0x12];
// the frames as the Rust rm::spi_packet builds them, written out here independently of install-gate.js
const spi = (sel, tx, rx) => packet(5, Uint8Array.of(...sel, tx.length >> 8, tx.length & 255, rx >> 8, rx & 255, ...tx));
const WREN = spi(PROGSEL, [0x06], 0), RDSR = spi(PROGSEL, [0x05], 1);
const se = (a) => spi(PROGSEL, [0x20, a >> 16, (a >> 8) & 255, a & 255], 0);
const pp = (q, page) => spi(PROGSEL, [0x02, q >> 16, (q >> 8) & 255, q & 255, ...page], 0);
const WRITE_CMDS = [0x06, 0x20, 0x02];

let releases = null;
async function rel() {
	if (!releases) {
		releases = {
			r100: await makeRelease("1.0.0"),
			r110: await makeRelease("1.1.0", { extra: 0x9000 }),
			// a build whose first sector (the vector table) differs from 1.0.0's
			r200: await makeRelease("2.0.0", { app: concat(pattern(0x800, 3), rep(0x6000), text("DDM32 Plus test build 2.0.0")) }),
			key: await testPublicHex(),
		};
	}
	return releases;
}

const pkgOf = async (r, key) => openPackage({ zipBytes: r.zipBytes, manifestBytes: r.manifestBytes, sigBytes: r.sigBytes, hexKey: key });

// A session read and checked on a radio running `from`, with `to` chosen and its plan fixed
async function prepared(from, to, opts = {}) {
	const R = await rel();
	const s = await makeSession({ prog: program(from.app), ...opts });
	await runTo(s, "data");
	await s.session.checkInstalled([R.r100.entry, R.r110.entry, R.r200.entry]);
	const pkg = await pkgOf(to, R.key);
	const prep = await s.session.prepare(pkg);
	return { s, pkg, prep, target: program(to.app) };
}

const CONFIRM = { understood: true, confirmed: true };

// The expected erase/program frames of an update, from first principles: changed sectors in 0xC000..0xE8000; if any,
// 0xC000 is erased first, the others erased and programmed in ascending order, 0xC000 programmed last; blank pages
// are not programmed; each command after its own write enable
function expectedWrites(live, target) {
	const changed = [];
	for (let a = START; a < 0x100000; a += SECTOR) if (!equal(live.subarray(a, a + SECTOR), target.subarray(a, a + SECTOR))) changed.push(a);
	if (!changed.length) return [];
	const out = [];
	const pages = (a) => {
		const qs = [];
		for (let q = a; q < a + SECTOR; q += 256) qs.push(q);
		// 0xC000's first page (the start of the vector table) is the very last write
		if (a === START) qs.push(qs.shift());
		for (const q of qs) {
			const page = target.subarray(q, q + 256);
			if (page.some((b) => b !== 0xFF)) out.push(WREN, pp(q, page));
		}
	};
	out.push(WREN, se(START));
	for (const a of changed.filter((x) => x !== START)) {
		out.push(WREN, se(a));
		pages(a);
	}
	pages(START);
	return out;
}

// The write-side frames the radio received, as bytes
const writeFrames = (fake) => fake.frames.filter((f) => f.op === 5 && f.payload.length > 10 && WRITE_CMDS.includes(f.payload[10])).map((f) => packet(5, f.payload));

// No frame for the data chip other than JEDEC, no write below 0xC000 or at/after 0xE8000, no unknown op
function assertSafe(fake) {
	for (const f of fake.frames) {
		assert.ok([0x01, 0x02, 0x03, 0x05, 0x07, 0x09, 0x0D].includes(f.op), `op 0x${f.op.toString(16)} was sent`);
		if (f.op !== 5) continue;
		const sel = [...f.payload.subarray(0, 6)];
		const cmd = f.payload[10];
		if (equal(Uint8Array.from(sel), Uint8Array.from(DATASEL))) {
			assert.equal(cmd, 0x9F, `data chip SPI command 0x${cmd.toString(16)}`);
			continue;
		}
		assert.deepEqual(sel, PROGSEL);
		assert.ok([0x9F, 0x03, 0x06, 0x05, 0x20, 0x02].includes(cmd), `SPI command 0x${cmd.toString(16)}`);
		if (cmd === 0x20 || cmd === 0x02) {
			const a = (f.payload[11] << 16) | (f.payload[12] << 8) | f.payload[13];
			assert.ok(a >= START && a < SLOT, `write at 0x${a.toString(16)}`);
			if (cmd === 0x02) assert.ok(a % 256 === 0 && f.payload.length === 10 + 4 + 256 && a + 256 <= SLOT);
		}
	}
	for (const [m, , a] of fake.writes) {
		assert.equal(m, "progmem", "the data chip was written");
		assert.ok(a >= START && a < SLOT);
	}
	// every write-side frame went out at most once in a row (no resend after a failure)
	const w = writeFrames(fake);
	for (let i = 1; i < w.length; i++) if (w[i][16] !== 0x06) assert.ok(!equal(w[i], w[i - 2] || new Uint8Array(0)), "a command was sent twice");
}

// After a failure: the gate is locked, nothing more goes out, no restart frame was or can be sent
async function assertLockedNoRestart(s) {
	assert.deepEqual(s.fake.pokes, [], "a restart register was written");
	assert.equal(s.port.guard.state, "locked");
	assert.ok(s.port.guard.locked);
	const before = s.fake.raw.length;
	await assert.rejects(s.port.send(packet(1)), (e) => e.code === "guard_refused");
	for (const f of restartFrames()) await assert.rejects(s.port.send(f), (e) => e.code === "guard_refused");
	await assert.rejects(s.session.restartRadio(), (e) => e.code === "order" || e.code === "install_order");
	assert.equal(s.fake.raw.length, before, "a frame reached the cable after the lock");
	assert.deepEqual(s.fake.pokes, []);
}

// Each WREN is followed by the status read (write-enable-stuck test) and then its command, then status polls
function assertWriteCmdShape(fake) {
	const ops = fake.frames.filter((f) => f.op === 5 && [0x06, 0x05, 0x20, 0x02].includes(f.payload[10])).map((f) => f.payload[10]);
	for (let i = 0; i < ops.length; i++) {
		if (ops[i] !== 0x06) continue;
		assert.equal(ops[i + 1], 0x05, "no status read after write enable");
		assert.ok([0x20, 0x02].includes(ops[i + 2]), "write enable not followed by its command");
		assert.equal(ops[i + 3], 0x05, "no busy poll after the command");
	}
}

async function expectCode(promise, code) {
	let err = null;
	await assert.rejects(promise, (e) => {
		assert.equal(e.code, code, `expected ${code}, got ${e.code}: ${e.message}`);
		err = e;
		return true;
	});
	return err;
}

test("real update 1.0.0 -> 1.1.0: exact frames in order, 0xC000 erased first and programmed last, verified, then the 7 restart writes", async () => {
	const R = await rel();
	const { s, prep, target } = await prepared(R.r100, R.r110);
	const live = program(R.r100.app);
	assert.ok(prep.plan.sectors.length > 1);
	assert.equal(prep.plan.entrySectorForced, true, "1.0.0 and 1.1.0 share their first sector");
	assert.equal(prep.plan.frames, expectedWrites(live, target).length);
	assert.deepEqual(prep.warnings, []);
	assert.equal(prep.needsExtra, false);
	assert.ok(Object.isFrozen(prep.plan));
	assert.deepEqual(s.fake.writes, [], "nothing written before the confirmations");

	const receipt = await s.session.install(CONFIRM);
	assert.equal(receipt.verified, true);
	assert.ok(equal(s.fake.images.progmem, target), "the radio holds the target");
	assert.equal(receipt.afterSha256, prep.plan.targetSha256);
	const sent = writeFrames(s.fake);
	const want = expectedWrites(live, target);
	assert.equal(sent.length, want.length);
	sent.forEach((f, i) => assert.ok(equal(f, want[i]), `frame ${i} differs`));
	assert.ok(equal(sent[1], se(0xC000)), "0xC000 erased first");
	const lastAddr = (sent.at(-1)[17] << 16) | (sent.at(-1)[18] << 8) | sent.at(-1)[19];
	assert.ok(sent.at(-1)[16] === 0x02 && lastAddr === 0xC000, "0xC000 programmed last, its first page the very last write");
	assertWriteCmdShape(s.fake);
	assertSafe(s.fake);
	assert.deepEqual(s.fake.errors, []);
	assert.deepEqual(s.fake.pokes, [], "no restart before the user asks");
	assert.equal(s.port.guard.state, "verified");
	// the final verify read the whole flash again: sector reads after the last write
	const lastWrite = s.fake.frames.findLastIndex((f) => f.op === 5 && [0x20, 0x02].includes(f.payload[10]));
	assert.ok(s.fake.frames.slice(lastWrite).filter((f) => f.op === 9).length >= 16, "the whole flash was read again (16 x 16 sectors)");
	assert.ok(s.fake.frames.slice(lastWrite).filter((f) => f.op === 7 && f.payload[0] === 0x14).length >= 256, "data chip CRCs read again");

	await s.session.restartRadio();
	assert.deepEqual(s.fake.pokes, RESTART_REGISTERS.map(([a, v]) => [a, v]));
	assert.ok(s.fake.restarted);
	assert.equal(s.port.guard.state, "restarted");
	await assert.rejects(s.port.send(packet(1)), (e) => e.code === "guard_refused");
	await assert.rejects(s.session.restartRadio(), (e) => e.code === "install_order");
	assert.equal(s.fake.pokes.length, 7);
	for (const k of ["CHECKPOINT plan fixed", "CHECKPOINT writes started", "CHECKPOINT sector 0xC000", "CHECKPOINT verified", "CHECKPOINT restart sent"]) {
		assert.ok(s.logs.some((l) => l.startsWith(k)), `log lacks "${k}"`);
	}
	assert.ok(s.logs.some((l) => l.includes(prep.plan.targetSha256)));
	await s.port.close();
});

test("update where 0xC000 changes: still erased first and programmed last, once each", async () => {
	const R = await rel();
	const { s, prep, target } = await prepared(R.r100, R.r200);
	assert.equal(prep.plan.entrySectorForced, false);
	await s.session.install(CONFIRM);
	assert.ok(equal(s.fake.images.progmem, target));
	const sent = writeFrames(s.fake);
	const want = expectedWrites(program(R.r100.app), target);
	assert.deepEqual(sent.map((f) => [...f]), want.map((f) => [...f]));
	assert.equal(sent.filter((f) => equal(f, se(0xC000))).length, 1, "0xC000 erased once");
	assertSafe(s.fake);
	await s.port.close();
});

test("downgrade 1.1.0 -> 1.0.0: refused without the extra confirmation; with it the sectors past the old app are only erased", async () => {
	const R = await rel();
	const { s, prep, target } = await prepared(R.r110, R.r100);
	assert.ok(prep.warnings.some((w) => w.code === "compat_downgrade"));
	assert.equal(prep.needsExtra, true);
	await expectCode(s.session.install(CONFIRM), "confirm_downgrade");
	assert.deepEqual(s.fake.writes, []);
	assert.equal(s.port.guard.state, "planned");
	await s.session.install({ ...CONFIRM, extra: true });
	assert.ok(equal(s.fake.images.progmem, target));
	const erases = s.fake.writes.filter((w) => w[1] === 0x20).map((w) => w[2]);
	const programs = new Set(s.fake.writes.filter((w) => w[1] === 0x02).map((w) => w[2] - (w[2] % SECTOR)));
	const tail = erases.filter((a) => !programs.has(a));
	assert.ok(tail.length > 0, "sectors that become blank are erased, not programmed");
	assertSafe(s.fake);
	await s.port.close();
});

test("same version: no erase, no program, still the full verification; the restart may follow", async () => {
	const R = await rel();
	const { s, prep, target } = await prepared(R.r100, R.r100);
	assert.equal(prep.plan.changedSectors, 0);
	assert.deepEqual([...prep.plan.sectors], []);
	assert.equal(prep.plan.frames, 0);
	assert.ok(prep.warnings.some((w) => w.code === "compat_same"));
	const framesBefore = s.fake.frames.length;
	const receipt = await s.session.install(CONFIRM);
	assert.equal(receipt.verified, true);
	assert.deepEqual(writeFrames(s.fake), []);
	assert.deepEqual(s.fake.writes, []);
	assert.ok(equal(s.fake.images.progmem, target));
	assert.ok(s.fake.frames.slice(framesBefore).filter((f) => f.op === 9).length >= 16, "the whole flash was read again");
	await s.session.restartRadio();
	assert.equal(s.fake.pokes.length, 7);
	assertSafe(s.fake);
	await s.port.close();
});

test("confirmations: both are needed before the first write; nothing goes out without them", async () => {
	const R = await rel();
	const { s } = await prepared(R.r100, R.r110);
	await expectCode(s.session.install(), "confirm_missing");
	await expectCode(s.session.install({ understood: true }), "confirm_missing");
	await expectCode(s.session.install({ confirmed: true }), "confirm_missing");
	await expectCode(s.session.install({ understood: "yes", confirmed: 1 }), "confirm_missing");
	assert.deepEqual(writeFrames(s.fake), []);
	// the gate itself refuses writes without the confirmation flag
	await expectCode(runInstall(s.port, s.session.host, { confirmed: false }), "install_order");
	assert.deepEqual(writeFrames(s.fake), []);
	assert.equal(s.port.guard.state, "planned");
	await s.port.close();
});

test("plan refusals: order, fixed once, the app size, two reads that differ, a forged port", async () => {
	const R = await rel();
	const s = await makeSession({ prog: program(R.r100.app) });
	const pkg = await pkgOf(R.r110, R.key);
	await expectCode(s.session.prepare(pkg), "order");
	await runTo(s, "chips");
	await expectCode(s.session.checkInstalled([R.r100.entry]), "order");
	await s.session.readProgramTwice();
	await s.session.dataCrcs();
	await s.session.checkInstalled([R.r100.entry]);
	const [a, b] = s.session.reads;
	const data = s.session.dataBefore;
	const other = b.slice();
	other[0x20000] ^= 1;
	await expectCode(prepareInstall(s.port, a, other, pkg.app, data), "reads_differ");
	await expectCode(prepareInstall(s.port, a, b, new Uint8Array(SLOT - START + 1).fill(1), data), "app_size");
	await expectCode(prepareInstall(s.port, a, b, new Uint8Array(0), data), "app_size");
	await expectCode(prepareInstall(s.port, a, b, pkg.app, new Uint32Array(10)), "install_order");
	await expectCode(prepareInstall(s.port, a.subarray(0, 0x80000), b, pkg.app, data), "image_size");
	const forged = { send: s.port.send, guard: s.port.guard };
	await expectCode(prepareInstall(forged, a, b, pkg.app, data), "install_order");
	await expectCode(runInstall(forged, s.session.host, { confirmed: true }), "install_order");
	assert.equal(s.port.guard.state, "readonly");
	await s.session.prepare(pkg);
	await expectCode(s.session.prepare(pkg), "gate_plan_fixed");
	await expectCode(prepareInstall(s.port, a, b, pkg.app, data), "gate_plan_fixed");
	// the read limits are fixed with the plan
	assert.throws(() => s.port.guard.setLimit("progmem", 0x200000), (e) => e.code === "guard_refused");
	assert.deepEqual(s.fake.writes, []);
	await s.port.close();
});

// ---- faults: each stops the run, locks the session, never retries, never restarts -------------------------------------

async function faultRun(inject, code) {
	const R = await rel();
	const { s, prep } = await prepared(R.r100, R.r110, { inject });
	const e = await expectCode(s.session.install(CONFIRM), code);
	await assertLockedNoRestart(s);
	assertSafe(s.fake);
	// what was sent is a prefix of the plan: never out of order, never repeated
	const sent = writeFrames(s.fake);
	const want = expectedWrites(program(R.r100.app), program(R.r110.app));
	assert.ok(sent.length <= want.length);
	sent.forEach((f, i) => assert.ok(equal(f, want[i]), `frame ${i} is not the planned one`));
	assert.ok(s.logs.some((l) => l.startsWith("CHECKPOINT STOPPED")));
	return { s, e, prep, sent };
}

test("fault: an erase never finishes -> flash_busy after the limit, no further command", async () => {
	const { s, e, sent } = await faultRun({ eraseHangs: true }, "flash_busy");
	assert.equal(e.writesStarted, true);
	assert.equal(sent.length, 2, "only the write enable and the 0xC000 erase");
	assert.ok(equal(sent[1], se(0xC000)));
	await s.port.close();
});

test("fault: write enable does not stick (status bit 1) -> wel_not_set before any erase", async () => {
	const { s, e, sent } = await faultRun({ welNeverSets: true }, "wel_not_set");
	assert.deepEqual(sent.map((f) => [...f]), [[...WREN]], "only the write enable went out");
	assert.deepEqual(s.fake.writes, []);
	assert.equal(e.writesStarted, true, "the write enable counts as started");
	// the stuck test read the status twice (check and report), as monitor.rs write_cmd
	const st = s.fake.frames.filter((f) => f.op === 5 && f.payload[10] === 0x05);
	assert.equal(st.length, 2);
	await s.port.close();
});

test("fault: a page programs wrong -> readback_mismatch at that sector, nothing after it", async () => {
	// 1.0.0 -> 1.1.0 changes the sectors from 0x11000 up (and 0xC000, forced)
	const { s, e } = await faultRun({ programFlip: { addr: 0x12123, mask: 0x10 } }, "readback_mismatch");
	assert.equal(e.params.addr, 0x12000);
	const last = s.fake.writes.at(-1);
	assert.equal(last[2] - (last[2] % SECTOR), 0x12000, "stopped in sector 0x12000");
	await s.port.close();
});

test("fault: the flash is right but its read back is wrong -> readback_mismatch, no retry of the read", async () => {
	const { s, e } = await faultRun({ readFlip: { addr: 0x13010, mask: 0x01 } }, "readback_mismatch");
	assert.equal(e.params.addr, 0x13000);
	const reads = s.fake.frames.filter((f) => f.op === 5 && f.payload[10] === 0x03 && f.payload[11] === 0x01 && f.payload[12] === 0x30 && f.payload[13] === 0);
	assert.equal(reads.length, 1, "the readback was not read again");
	await s.port.close();
});

test("fault: the cable is pulled mid-sector -> lost, locked, no restart", async () => {
	const { s, e } = await faultRun({ pullAfterWrites: 5 }, "lost");
	assert.equal(e.writesStarted, true);
	assert.ok(s.port.isLost());
	await s.port.close();
});

test("fault: the cable is pulled before the very last write -> 0xC000's first page (the start address) is still blank", async () => {
	const R = await rel();
	const total = expectedWrites(program(R.r100.app), program(R.r110.app)).length / 2;
	const { s, e } = await faultRun({ pullAfterWrites: total }, "lost");
	assert.equal(e.writesStarted, true);
	const img = s.fake.images.progmem, target = program(R.r110.app);
	assert.ok(img.subarray(START, START + 256).every((b) => b === 0xFF), "the first page of 0xC000 was written before the rest");
	assert.ok(equal(img.subarray(START + 256, START + SECTOR), target.subarray(START + 256, START + SECTOR)), "the rest of 0xC000 is written");
	await s.port.close();
});

test("fault: a garbled reply to a page program -> monitor_no_reply, the command is not sent again", async () => {
	const { s, sent } = await faultRun({ garbleFlashCommand: 3 }, "monitor_no_reply");
	const cmds = sent.filter((f) => f[16] !== 0x06);
	assert.equal(cmds.length, 3);
	assert.equal(new Set(cmds.map((f) => f.join())).size, 3);
	await s.port.close();
});

test("fault: the cable is pulled during the final verify read -> lost after all writes; writesDone, recovery_unverified, no restart", async () => {
	const R = await rel();
	const { s, e, sent } = await faultRun({ pullAtVerifyRead: 0x80000 }, "lost");
	assert.equal(sent.length, expectedWrites(program(R.r100.app), program(R.r110.app)).length, "all writes done");
	assert.ok(equal(s.fake.images.progmem, program(R.r110.app)), "the radio holds the target");
	assert.equal(e.writesStarted, true);
	assert.equal(e.writesDone, true);
	assert.equal(s.port.guard.writesDone, true, "the frozen view keeps writesDone after the lock");
	assert.ok(s.logs.some((l) => l.startsWith("CHECKPOINT all ")), "the run reached the final check");
	assert.ok(!s.logs.some((l) => l.startsWith("CHECKPOINT verified")));
	// the page's choice from the gate's view, as ui.js makes it
	const view = s.port.guard;
	assert.equal(recoveryKey({ writesStarted: view.writesStarted, writesDone: view.writesDone }), "recovery_unverified");
	assert.deepEqual(s.fake.pokes, []);
	assert.ok(!s.fake.restarted);
	await s.port.close();
});

test("recovery text: unverified after all writes, written part way, none before writes or after a restart", async () => {
	assert.equal(recoveryKey({}), null);
	assert.equal(recoveryKey({ writesStarted: true }), "recovery_written");
	assert.equal(recoveryKey({ writesStarted: true, writesDone: true }), "recovery_unverified");
	assert.equal(recoveryKey({ writesStarted: true, writesDone: true, verified: true }), "recovery_verified");
	assert.equal(recoveryKey({ writesStarted: true, writesDone: true, verified: true, restarted: true }), null);
	// a cable pulled mid-sector: writes started, not done
	const { s, e } = await faultRun({ pullAfterWrites: 5 }, "lost");
	assert.equal(e.writesDone, false);
	assert.equal(s.port.guard.writesDone, false);
	assert.equal(recoveryKey({ writesStarted: s.port.guard.writesStarted, writesDone: s.port.guard.writesDone }), "recovery_written");
	await s.port.close();
});

test("fault: a data-chip sector CRC changes -> verify_data after all writes, no restart", async () => {
	const { s, e, sent } = await faultRun({ dataCrcChangeAfterErase: 0x800000 }, "verify_data");
	assert.equal(e.params.addr, 0x800000);
	// a failed final check: every write was done, so the page shows recovery_unverified, not "stopped part way"
	assert.equal(e.writesDone, true);
	assert.equal(recoveryKey({ writesStarted: true, writesDone: s.port.guard.writesDone }), "recovery_unverified");
	assert.equal(sent.length, expectedWrites(program((await rel()).r100.app), program((await rel()).r110.app)).length, "all writes done");
	await s.port.close();
});

test("fault: the codec slot changes -> verify_slot, no restart", async () => {
	await (await faultRun({ slotChangeOnErase: { addr: SLOT + 0x300, byte: 0x00 } }, "verify_slot")).s.port.close();
});

test("fault: a write-side frame refused by the gate locks the session; the radio gets nothing more", async () => {
	const R = await rel();
	const { s } = await prepared(R.r100, R.r110);
	// the plan's first command out of order, before writes are enabled
	await assert.rejects(s.port.send(se(0xC000)), (e) => e.code === "guard_refused");
	assert.equal(s.port.guard.state, "locked");
	await expectCode(s.session.install(CONFIRM), "install_order");
	await assertLockedNoRestart(s);
	assert.deepEqual(writeFrames(s.fake), []);
	await s.port.close();
});

// ---- the gate on its own ----------------------------------------------------------------------------------------------

async function monitorGate() {
	const img = await monitorImage();
	const g = await InstallGate.create(img);
	for (const b of romBlocks(img)) g.validate(b);
	g.validate(romGo());
	g.ro.setLimit("progmem", 0x100000);
	g.ro.setLimit("q128", 0x1000000);
	return g;
}

const refuses = (g, f) => assert.throws(() => g.validate(f), (e) => e.code === "guard_refused");

async function plannedGate(fromApp, toApp) {
	const g = await monitorGate();
	const live = program(fromApp);
	await g.fixPlan(live, live.slice(), toApp, new Uint32Array(4096));
	return { g, live, target: program(toApp) };
}

test("gate: write frames refused before a plan; the plan's frames stay in program flash 0xC000..0xE8000", async () => {
	const g = await monitorGate();
	for (const f of [WREN, RDSR, se(0xC000), pp(0xC000, new Uint8Array(256)), ...restartFrames()]) refuses(g, f);
	assert.equal(g.state, "readonly", "a refusal before the plan does not lock (round 1 behaviour)");
	const R = await rel();
	const live = program(R.r100.app);
	await g.fixPlan(live, live.slice(), R.r200.app, new Uint32Array(4096));
	assert.equal(g.state, "planned");
	assert.ok(g.frames.length > 0);
	for (const f of g.frames) {
		assert.deepEqual([...f.subarray(6, 12)], PROGSEL, "a planned frame not for the program flash");
		const cmd = f[16];
		assert.ok([0x06, 0x20, 0x02].includes(cmd));
		if (cmd !== 0x06) {
			const a = (f[17] << 16) | (f[18] << 8) | f[19];
			assert.ok(a >= START && a < SLOT);
		}
	}
	// the inputs are copied: changing them afterwards changes nothing
	const before = g.original[0x10];
	assert.notEqual(before, 0);
	live.fill(0);
	assert.equal(g.original[0x10], before);
});

test("gate: only the next planned frame passes; out of order, duplicate and extra frames are refused and lock", async () => {
	const R = await rel();
	for (const bad of ["skip", "duplicate", "status-before", "extra"]) {
		const { g } = await plannedGate(R.r100.app, R.r110.app);
		refuses(g, g.frames[0]);	// not yet enabled
		assert.equal(g.state, "locked");
		const { g: h } = await plannedGate(R.r100.app, R.r110.app);
		h.enableWrites({ confirmed: true });
		assert.equal(h.validate(RDSR), "program_status_read");
		assert.equal(h.validate(h.frames[0]), "program_write_enable");
		assert.equal(h.validate(RDSR), "program_status_read");
		if (bad === "skip") refuses(h, h.frames[2]);
		else if (bad === "duplicate") refuses(h, h.frames[0]);
		else if (bad === "status-before") {
			assert.equal(h.validate(h.frames[1]), "program_sector_erase");
			refuses(h, h.frames[1]);
		} else {
			for (let i = 1; i < h.frames.length; i++) h.validate(h.frames[i]);
			refuses(h, h.frames.at(-1));
		}
		assert.equal(h.state, "locked", bad);
		refuses(h, packet(1));	// nothing at all passes once locked
		refuses(h, RDSR);
	}
});

test("gate: restart frames only after the verification, in order, once; never after a failed verification", async () => {
	const R = await rel();
	const { g, target } = await plannedGate(R.r100.app, R.r110.app);
	g.enableWrites({ confirmed: true });
	for (const f of g.frames) g.validate(f);
	for (const f of restartFrames()) assert.throws(() => g.check(f), (e) => e.code === "guard_refused");
	g.finishWrites();
	const data = new Uint32Array(4096);
	g.authorizeRestart(target.slice(), data);
	assert.equal(g.state, "verified");
	const rs = restartFrames();
	refuses(g, rs[1]);	// out of order
	assert.equal(g.state, "locked");

	const { g: h, target: t2 } = await plannedGate(R.r100.app, R.r110.app);
	h.enableWrites({ confirmed: true });
	for (const f of h.frames) h.validate(f);
	h.finishWrites();
	h.authorizeRestart(t2.slice(), new Uint32Array(4096));
	for (const f of rs) assert.equal(h.validate(f), "verified_restart_register");
	assert.equal(h.state, "restarted");
	refuses(h, rs[0]);

	for (const [what, after, crcs] of [
		["program", (() => { const x = t2.slice(); x[0x10000] ^= 1; return x; })(), new Uint32Array(4096)],
		["boot", (() => { const x = t2.slice(); x[0x100] ^= 1; return x; })(), new Uint32Array(4096)],
		["slot", (() => { const x = t2.slice(); x[SLOT + 0x400] ^= 1; return x; })(), new Uint32Array(4096)],
		["data", t2.slice(), (() => { const c = new Uint32Array(4096); c[7] = 1; return c; })()],
	]) {
		const { g: k } = await plannedGate(R.r100.app, R.r110.app);
		k.enableWrites({ confirmed: true });
		for (const f of k.frames) k.validate(f);
		k.finishWrites();
		assert.throws(() => k.authorizeRestart(after, crcs), (e) => e.code === `verify_${what === "boot" ? "program" : what}`, what);
		assert.equal(k.state, "locked");
		for (const f of rs) refuses(k, f);
	}
	// writes not complete: no verification, locked
	const { g: m } = await plannedGate(R.r100.app, R.r110.app);
	m.enableWrites({ confirmed: true });
	m.validate(m.frames[0]);
	assert.throws(() => m.finishWrites(), (e) => e.code === "writes_incomplete");
	assert.equal(m.state, "locked");
});

test("gate: the plan is fixed once; the boot area or codec slot never enter it", async () => {
	const R = await rel();
	const { g } = await plannedGate(R.r100.app, R.r110.app);
	const live = program(R.r100.app);
	await assert.rejects(g.fixPlan(live, live, R.r200.app, new Uint32Array(4096)), (e) => e.code === "gate_plan_fixed");
	// a gate before the monitor runs or before the chips are known refuses to plan
	const fresh = await InstallGate.create(await monitorImage());
	await assert.rejects(fresh.fixPlan(live, live, R.r110.app, new Uint32Array(4096)), (e) => e.code === "install_order");
	// no erase or program frame of the plan covers a sector outside 0xC000..0xE8000, whatever the application is
	const g2 = await monitorGate();
	await g2.fixPlan(live, live.slice(), new Uint8Array(SLOT - START).fill(0x5A), new Uint32Array(4096));
	const addrs = g2.frames.filter((f) => f[16] !== 0x06).map((f) => (f[17] << 16) | (f[18] << 8) | f[19]);
	assert.equal(Math.min(...addrs), START);
	assert.ok(Math.max(...addrs) < SLOT);
	assert.equal(g2.frames.filter((f) => f[16] === 0x20).length, (SLOT - START) / SECTOR);
});

test("lastCheck: only 4 KiB erases and whole pages inside 0xC000..0xE8000 of the program flash; never the data chip", () => {
	const ok = [[0x06], [0x20, 0x00, 0xC0, 0x00], [0x20, 0x0E, 0x70, 0x00], [0x02, 0x0E, 0x7F, 0x00, ...new Array(256).fill(0)]];
	for (const tx of ok) lastCheck("progmem", Uint8Array.from(tx));
	const bad = [
		["q128", [0x06]], ["q128", [0x20, 0xE7, 0x00, 0x00]], ["q128", [0x02, 0x00, 0x00, 0x00, 1]],
		["progmem", [0x20, 0x00, 0xB0, 0x00]], ["progmem", [0x20, 0x0E, 0x80, 0x00]], ["progmem", [0x20, 0x00, 0xC0, 0x01]],
		["progmem", [0x20, 0x00, 0x00, 0x00]], ["progmem", [0x02, 0x00, 0xBF, 0x00, ...new Array(256).fill(0)]],
		["progmem", [0x02, 0x0E, 0x80, 0x00, ...new Array(256).fill(0)]], ["progmem", [0x02, 0x00, 0xC0, 0x10, ...new Array(256).fill(0)]],
		["progmem", [0x02, 0x00, 0xC0, 0x00, 1, 2, 3]], ["progmem", [0x60]], ["progmem", [0xC7]], ["progmem", [0xD8, 0x01, 0, 0]],
		["progmem", [0x52, 0x01, 0, 0]], ["progmem", [0x01, 0x00]], ["progmem", [0x05]], ["progmem", [0x06, 0x00]],
	];
	for (const [m, tx] of bad) assert.throws(() => lastCheck(m, Uint8Array.from(tx)), (e) => e.code === "write_refused", `${m} ${tx.slice(0, 4)}`);
	// the builder has no data-chip variant
	assert.deepEqual([...spiPacket(Uint8Array.of(0x06), 0).subarray(6, 12)], PROGSEL);
});

test("the data image the tests share is never changed by an update", async () => {
	const before = makeData().slice(0, 0x10000);
	const R = await rel();
	const { s } = await prepared(R.r100, R.r200);
	await s.session.install(CONFIRM);
	assert.ok(equal(makeData().subarray(0, 0x10000), before));
	await s.port.close();
});
