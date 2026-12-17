// SPDX-License-Identifier: GPL-3.0-or-later
// The read-only session of round 1, without the page around it (the DOM lives in ui.js, so the tests run this file
// against the simulated radio). The order follows the Rust update path B (rust/crates/ddm32-core/src/radio/
// fast_install.rs:170-228) up to, not including, the first write:
//   1. the boot ROM greets, the pinned monitor is loaded and started (monitor.js)
//   2. the monitor is configured for the DM-32UV and must report board 1, flags 0
//   3. JEDEC of both chips: program flash c84014 (1 MiB) and data flash ef4018 (16 MiB), exactly
//   4. the 1 MiB program flash read twice; both reads must be equal (and not blank, not two equal halves)
//   5. the 4096 sector CRCs of the data chip (its content is never read)
//   6. checks on the live image: Classic layout, DDM32 marker, valid codec slot, and a build listed in our signed
//      manifests (check 6 of docs/web-flasher-plan.md)
//   7. the chosen firmware, its signature, the version warnings and the sector plan: shown only
// The session ends with the radio still running the monitor: the user switches it off and on (as the Rust backup tool
// says at its end, tools.rs:328). No restart register is written in round 1.

import { equal, sha256 } from "./bytes.js";
import { valueError } from "./errors.js";
import { DATA_SIZE, SIZE, checkChips, detect, identifyBuild, makePlan, readLooksWrong, requireDdm32, slotCheck, withApplication } from "./image.js";
import { compatibility } from "./manifest.js";
import { DM32_BOARD, MonitorHost } from "./monitor.js";

export class ReadOnlySession {
	// port: a GuardedPort (guard.js); monitorImage: the pinned monitor, already hash-checked by the guard
	constructor(port, monitorImage, { log = () => {}, timing = {}, retries = 3 } = {}) {
		this.port = port;
		this.image = monitorImage;
		this.log = log;
		this.host = new MonitorHost(port, { log, timing, retries });
		this.chips = null;
	}

	async enter({ waitMs = 120000, signal, onProgress = () => {} } = {}) {
		this.log("waiting for the boot ROM: switch the radio on now");
		await this.host.waitForRom(waitMs, { signal });
		return this.host.loadThroughRom(this.image, onProgress);
	}

	// plan.rs check_monitor: board 1, flags 0, configuration confirmed
	async configure() {
		const hz = await this.host.configure(DM32_BOARD);
		const v = this.host.v6;
		if (!(v && v.board === 1 && v.flags === 0 && this.host.configured)) throw valueError("board_config", "Monitor configuration/identity did not validate");
		return { clockHz: hz, footprint: { ...v } };
	}

	async identifyChips() {
		const progmem = await this.host.checkId("progmem");
		const q128 = await this.host.checkId("q128");
		this.log(`program flash JEDEC ${progmem}, data flash JEDEC ${q128}`);
		const caps = checkChips(progmem, q128);
		this.port.guard.setLimit("progmem", caps.progmem);
		this.port.guard.setLimit("q128", caps.q128);
		this.host.progmemSize = caps.progmem;
		this.chips = { progmem, q128 };
		return this.chips;
	}

	// Check 7: two full reads of the program flash, equal byte for byte
	async readProgramTwice(onProgress = () => {}) {
		if (!this.chips) throw valueError("order", "identify the chips first");
		const passes = [];
		for (const pass of [1, 2]) {
			this.log(`program flash read ${pass} of 2`);
			const data = await this.host.dump("progmem", 0, SIZE, { progress: (done, total) => onProgress(pass, done, total) });
			if (data.length !== SIZE) throw valueError("read_incomplete", "Incomplete program readback");
			passes.push(data);
			this.log(`read ${pass}: SHA-256 ${await sha256(data)}`);
		}
		if (!equal(passes[0], passes[1])) {
			let first = 0;
			while (passes[0][first] === passes[1][first]) first++;
			throw valueError("reads_differ", `The two reads of the program flash differ (first at 0x${first.toString(16)}): the cable or the connection is not reliable`, { addr: first });
		}
		const look = readLooksWrong(passes[0]);
		if (look.blank || look.repeated) throw valueError("read_suspicious", "The read is blank or its two halves are equal (address aliasing?): not a usable read");
		return { live: passes[0], sha256: await sha256(passes[0]) };
	}

	// The data chip's 4096 sector CRCs (op 0x07), read only; its content is never read here
	async dataCrcs(onProgress = () => {}) {
		if (!this.chips) throw valueError("order", "identify the chips first");
		const crcs = await this.host.deviceCrcs("q128", DATA_SIZE, onProgress);
		const bytes = new Uint8Array(crcs.buffer.slice(0));
		return { crcs, sha256: await sha256(bytes) };
	}
}

// Checks 5 and 6 on the live image: {detection, slotTag, build}; throws on any refusal
export async function checkLive(live, releaseEntries) {
	const detection = detect(live);
	requireDdm32(detection);
	const slotTag = slotCheck(live);
	const build = await identifyBuild(live, releaseEntries);
	if (!build) {
		throw valueError("build_unlisted", "The radio's firmware is not a build listed in a signed DDM32 Plus release (a local build, a half-written radio or other firmware): use the Windows program");
	}
	return { detection, slotTag, build };
}

// Check 17 and the plan for a chosen package ({entry, app} from package.js): display only
export async function planFor(live, pkg, liveBuild) {
	const target = withApplication(live, pkg.app);
	const plan = await makePlan(live, target);
	const tagBefore = slotCheck(live), tagAfter = slotCheck(target);
	if (tagBefore !== tagAfter) throw valueError("plan_slot", "Refusing: the plan would touch the codec slot");
	return { target, plan, warnings: compatibility(liveBuild, pkg.entry) };
}
