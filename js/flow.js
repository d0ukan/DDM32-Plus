// SPDX-License-Identifier: GPL-3.0-or-later
// The update session, without the page around it (the DOM lives in ui.js, so the tests run this file against the
// simulated radio). The order follows the Rust update path B (rust/crates/ddm32-core/src/radio/fast_install.rs:170-268),
// made stricter as docs/web-flasher-plan.md section 2 says:
//   1. the boot ROM greets, the pinned monitor is loaded and started (monitor.js)
//   2. the monitor is configured for the DM-32UV and must report board 1, flags 0
//   3. JEDEC of both chips: program flash c84014 (1 MiB) and data flash ef4018 (16 MiB), exactly
//   4. the 1 MiB program flash read twice; both reads must be equal (and not blank, not two equal halves)
//   5. the 4096 sector CRCs of the data chip (its content is never read)
//   6. checks on the live image: Classic layout, DDM32 marker, valid codec slot, and a build listed in our signed
//      manifests (check 6)
//   7. the chosen firmware, its signature, the version check (check 17) and the plan, fixed once in the write gate
//   8. after the user's confirmations: the planned writes, the final verification (install-gate.js runInstall)
//   9. the restart, only after the verification passed (install-gate.js restartRadio)
// Every write and the restart are in install-gate.js; this file only calls it.

import { equal, sha256 } from "./bytes.js?v=229eac7a42ca01bf";
import { valueError } from "./errors.js?v=229eac7a42ca01bf";
import { DATA_SIZE, SIZE, checkChips, detect, identifyBuild, makePlan, readLooksWrong, requireDdm32, slotCheck, withApplication } from "./image.js?v=229eac7a42ca01bf";
import { prepareInstall, restartRadio, runInstall } from "./install-gate.js?v=229eac7a42ca01bf";
import { compatibility, needsExtraConfirm } from "./manifest.js?v=229eac7a42ca01bf";
import { DM32_BOARD, MonitorHost } from "./monitor.js?v=229eac7a42ca01bf";

export class ReadOnlySession {
	// port: a GatedPort (install-gate.js); monitorImage: the pinned monitor, already hash-checked by the gate
	constructor(port, monitorImage, { log = () => {}, timing = {}, retries = 3 } = {}) {
		this.port = port;
		this.image = monitorImage;
		this.log = log;
		this.timing = timing;
		this.host = new MonitorHost(port, { log, timing, retries });
		this.chips = null;
		this.reads = null;
		this.dataBefore = null;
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
		// both reads go to the write gate, which compares them again before it fixes a plan
		this.reads = [passes[0].slice(), passes[1].slice()];
		return { live: passes[0], sha256: await sha256(passes[0]) };
	}

	// The data chip's 4096 sector CRCs (op 0x07), read only; its content is never read here
	async dataCrcs(onProgress = () => {}) {
		if (!this.chips) throw valueError("order", "identify the chips first");
		const crcs = await this.host.deviceCrcs("q128", DATA_SIZE, onProgress);
		this.dataBefore = crcs.slice();
		const bytes = new Uint8Array(crcs.buffer.slice(0));
		return { crcs, sha256: await sha256(bytes) };
	}
}

// The write steps on top of the read-only ones
export class UpdateSession extends ReadOnlySession {
	constructor(port, monitorImage, opts = {}) {
		super(port, monitorImage, opts);
		this.liveBuild = null;
		this.prepared = null;
		this.receipt = null;
	}

	// Checks 5 and 6 on the first live read
	async checkInstalled(releaseEntries) {
		if (!this.reads || !this.dataBefore) throw valueError("order", "read the radio first");
		const r = await checkLive(this.reads[0], releaseEntries);
		this.liveBuild = r.build;
		return r;
	}

	// Check 17 and the plan, fixed once in the write gate from both live reads and the chosen package ({entry, app}
	// from package.js). What this returns is what the page shows and what runInstall sends.
	async prepare(pkg) {
		if (!this.liveBuild) throw valueError("order", "check the installed firmware first");
		if (this.prepared) throw valueError("gate_plan_fixed", "The write plan is fixed once; to choose other firmware, start again from step 1");
		const warnings = compatibility(this.liveBuild, pkg.entry);
		const plan = await prepareInstall(this.port, this.reads[0], this.reads[1], pkg.app, this.dataBefore);
		this.prepared = { entry: pkg.entry, plan, warnings, needsExtra: needsExtraConfirm(warnings) };
		this.log(`CHECKPOINT plan fixed: ${plan.sectors.length} sector(s) [${plan.sectors.map((a) => `0x${a.toString(16).toUpperCase()}`).join(" ")}], ${plan.frames} frame(s); target ${pkg.entry.version} program flash SHA-256 ${plan.targetSha256}, application SHA-256 ${pkg.entry.application_sha256}; live SHA-256 ${plan.liveSha256}`);
		return this.prepared;
	}

	// The writes and the final verification, after the red warning: "I understand" and the second confirmation, and
	// for a downgrade (or a format going back) the extra one
	async install({ understood = false, confirmed = false, extra = false } = {}, { onProgress = () => {} } = {}) {
		if (!this.prepared) throw valueError("order", "fix the plan first");
		if (understood !== true || confirmed !== true) throw valueError("confirm_missing", "Both confirmations are needed before the first write");
		if (this.prepared.needsExtra && extra !== true) throw valueError("confirm_downgrade", "Going back to an older version needs the extra confirmation");
		this.receipt = await runInstall(this.port, this.host, { confirmed: true, log: this.log, onProgress, timing: this.timing });
		return this.receipt;
	}

	async restartRadio() {
		if (!this.receipt?.verified) throw valueError("order", "the restart comes after a verified install");
		return restartRadio(this.port, this.host, { log: this.log });
	}
}

// The recovery text (an i18n key) after a run stopped, or null: from what the page and the gate's frozen view know.
// restarted: the radio restarted (the line closing is expected); verified: written and verified, only the restart
// failed; writesDone: every planned frame was sent and every sector read back OK, but the final check did not finish
// or did not pass; writesStarted: the write stopped part way.
export function recoveryKey({ restarted = false, verified = false, writesDone = false, writesStarted = false } = {}) {
	if (restarted) return null;
	if (verified) return "recovery_verified";
	if (writesDone) return "recovery_unverified";
	if (writesStarted) return "recovery_written";
	return null;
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

// Check 17 and the plan for a chosen package ({entry, app} from package.js): display only (UpdateSession.prepare fixes
// the plan the gate executes, with the same makePlan)
export async function planFor(live, pkg, liveBuild) {
	const target = withApplication(live, pkg.app);
	const plan = await makePlan(live, target);
	const tagBefore = slotCheck(live), tagAfter = slotCheck(target);
	if (tagBefore !== tagAfter) throw valueError("plan_slot", "Refusing: the plan would touch the codec slot");
	return { target, plan, warnings: compatibility(liveBuild, pkg.entry) };
}
