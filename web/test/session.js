// SPDX-License-Identifier: GPL-3.0-or-later
// An update session against the simulated radio, with short timeouts so the error paths run fast.

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { GatedPort, InstallGate } from "../js/install-gate.js";
import { UpdateSession } from "../js/flow.js";
import { FakeRadio } from "./fake-radio.js";
import { makeData, program, releaseApp } from "./helpers.js";

export const FAST = { timerSpanMs: 30, drainQuietMs: 20, firstRecordMs: 400, nextRecordMs: 300, requestMs: 150, helloWithinMs: 600, romAckMs: 200, eraseLimitMs: 150, programLimitMs: 60 };

let monitor = null;
export async function monitorImage() {
	if (!monitor) monitor = new Uint8Array(await readFile(fileURLToPath(new URL("../assets/ram-monitor.bin", import.meta.url))));
	return monitor;
}

// {fake, port, session, logs}; program defaults to a DDM32 Plus 1.0.0 image
export async function makeSession({ prog = null, inject = {}, timing = {} } = {}) {
	const image = await monitorImage();
	const fake = new FakeRadio(prog || program(releaseApp("1.0.0")), makeData(), { monitorImage: image, inject });
	const gate = await InstallGate.create(image);
	const port = new GatedPort(fake, gate);
	const logs = [];
	const session = new UpdateSession(port, image, { log: (s) => logs.push(s), timing: { ...FAST, ...timing } });
	return { fake, port, gate, session, logs };
}

// Up to the chosen step: "enter", "configure", "chips", "read", "data"
export async function runTo(s, step) {
	await s.session.enter({ waitMs: 3000 });
	if (step === "enter") return {};
	await s.session.configure();
	if (step === "configure") return {};
	await s.session.identifyChips();
	if (step === "chips") return {};
	const read = await s.session.readProgramTwice();
	if (step === "read") return { read };
	const data = await s.session.dataCrcs();
	return { read, data };
}

// The read-only proof: only read-only monitor ops and SPI commands went out, nothing was written, poked or erased
export function assertReadOnly(t, fake, assert) {
	const { ops, spi } = fake.summary();
	for (const op of ops) assert.ok([0x01, 0x02, 0x05, 0x07, 0x09, 0x0D].includes(op), `monitor op 0x${op.toString(16)} was sent`);
	for (const c of spi) assert.ok([0x9F, 0x03].includes(c), `SPI command 0x${c.toString(16)} was sent`);
	assert.deepEqual(fake.writes, [], "flash was changed");
	assert.deepEqual(fake.pokes, [], "a register was poked");
	for (const f of fake.frames) {
		if (f.op === 0x02) assert.deepEqual([...f.payload], [0x14, 0x00, 0x00, 0x18, 0x00, 0x04], "a peek other than the timer");
	}
}
