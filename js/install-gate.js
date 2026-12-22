// SPDX-License-Identifier: GPL-3.0-or-later
// The write gate of the web flasher: the only module that opens the serial transport, holds its writer, builds a
// flash write, erase, status or restart frame, or sends one. Ported from the Rust installer
// (rust/crates/ddm32-core/src/radio/guards.rs:197-430 InstallPort; tools.rs:637-670 run_writes; monitor.rs:727-824
// reset_chip, write_cmd, wait_ready, status_reg; monitor.rs:826-861 MonitorRadio::guard; fast_install.rs path B).
//
// - The plan is fixed once, from two equal live reads of the 1 MiB program flash and the chosen verified release
//   application, into an exact, ordered list of frames (makePlan in image.js gives the sector order, the same code the
//   page shows). Only changed 4 KiB sectors in 0xC000..0xE8000; when anything changes, 0xC000 is erased first and
//   programmed last. The boot area, the codec slot and the data chip are never in it.
// - The gate sends those frames byte for byte, in order, once. While writing it also lets the status read through.
//   Every other frame must pass the read-only allow-list (guard.js). After a plan is fixed, any refused frame locks
//   the session: from then on nothing at all passes.
// - The restart frames (the 7 register pokes of reset_chip) are unlocked only after the final verification passed:
//   the whole 1 MiB read back equal to the target, the codec slot unchanged byte for byte, the 4096 data-chip sector
//   CRCs equal to the ones read before.
// - No retry of any write-side frame (retries = 0, tools.rs run_writes): any mismatch locks the session.
// - The data chip is never written: unlike the Rust guard (two calibration ranges), here no erase or program frame
//   for the data chip can be built at all (lastCheck), and the allow-list refuses every one.
//
// Other modules get a GatedPort: send() goes through the gate, the read side is the transport's. The gate itself, its
// plan and the transport's writer are private to this module (a WeakMap and closures); tests/structure.test.js checks
// that no other module imports transport.js or builds these frames.

import { be32, concat, equal, filled, isBlank, le32, sha256, sleep } from "./bytes.js?v=229eac7a42ca01bf";
import { FlashError, dumpError, valueError } from "./errors.js?v=229eac7a42ca01bf";
import { ReadOnlyGuard, SSI_PROG } from "./guard.js?v=229eac7a42ca01bf";
import { DATA_SIZE, SECTOR, SIZE, SLOT, START, changedSectors, makePlan, slotCheck, withApplication } from "./image.js?v=229eac7a42ca01bf";
import { SERIAL_OPTIONS } from "./link-config.js?v=229eac7a42ca01bf";
import { packet } from "./monitor.js?v=229eac7a42ca01bf";
import { CABLE_FILTERS, SerialTransport, requestCablePort, serialErrorCode, serialSupported } from "./transport.js?v=229eac7a42ca01bf";

export { CABLE_FILTERS, requestCablePort, serialErrorCode, serialSupported };

export const PAGE = 256, READBACK = 1024;
// generic SPI NOR commands, as monitor.rs write_cmd / status_reg send them
export const WREN = 0x06, RDSR = 0x05, SE = 0x20, PP = 0x02;
// tools.rs run_writes: erase 3 s, page program 1 s
export const WRITE_TIMING = Object.freeze({ eraseLimitMs: 3000, programLimitMs: 1000 });
// The final 1 MiB read after the writes may read a damaged frame again, as Rust's read after finish_writes does
// (retries back to 3): a read is idempotent. Any content mismatch still locks.
export const VERIFY_READ_RETRIES = 3;

// monitor.rs:175-182 and reset_chip :728-738, in this order; the last one gets no reply (the SoC resets)
export const RESTART_REGISTERS = Object.freeze([
	Object.freeze([0x18007EF4, 0x54464F53]),	// CRASH_SOFT_MARK = CRASH_BOOT_SOFT
	Object.freeze([0x14010000, 0x5ADA7200]),	// WDT_LOCK = WDT_KEY
	Object.freeze([0x14010010, 0]),				// WDT_EN
	Object.freeze([0x14010000, 0]),				// WDT_LOCK
	Object.freeze([0x1100005C, 0]),				// QUAD_ENABLE
	Object.freeze([0x11000030, 4]),				// LCSFC_BAUDR
	Object.freeze([0x11000000, 0]),				// SYS_SOFT_RSTN
]);

// the program flash selector of every planned frame: SSI_PROG, flags 1 (serial), chip select 0
const PROG_SELECTOR = concat(be32(SSI_PROG), Uint8Array.of(1, 0));

const refused = (message) => new FlashError("guard_refused", message, { kind: "guard", params: { detail: message } });
const hx = (n) => `0x${n.toString(16).toUpperCase()}`;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

// rm::spi_packet: a program flash SPI transaction (op 0x05). Program flash only: there is no data-chip variant.
export function spiPacket(tx, rx) {
	return packet(0x05, concat(PROG_SELECTOR, Uint8Array.of(tx.length >> 8, tx.length & 0xFF, rx >> 8, rx & 0xFF), tx));
}

export const STATUS_FRAME = spiPacket(Uint8Array.of(RDSR), 1);
const WREN_FRAME = spiPacket(Uint8Array.of(WREN), 0);

// The restart frames: op 0x03, big-endian address, little-endian value (InstallPort::allow_reset)
export function restartFrames() {
	return RESTART_REGISTERS.map(([a, v]) => packet(0x03, concat(be32(a), le32(v))));
}

// The last check before a flash command is built or sent (MonitorRadio::guard, made stricter): only the program
// flash, only write enable, a 4 KiB sector erase or one whole 256-byte page program, only inside 0xC000..0xE8000.
// Every data-chip command, chip erase (60/C7), 32/64 KiB block erase (52/D8), status-register write and anything
// else is refused.
export function lastCheck(memory, tx) {
	const op = tx[0];
	if (memory !== "progmem") throw valueError("write_refused", `refusing a flash command (0x${op?.toString(16)}) for the ${memory}: the data chip is never written`, { detail: `${memory} 0x${op?.toString(16)}` });
	if (op === WREN && tx.length === 1) return;
	const a = tx.length >= 4 ? (tx[1] << 16) | (tx[2] << 8) | tx[3] : -1;
	const n = op === SE ? SECTOR : op === PP ? tx.length - 4 : 0;
	const ok = (op === SE && tx.length === 4 && a % SECTOR === 0) || (op === PP && n === PAGE && a % PAGE === 0);
	if (!ok || a < START || a + n > SLOT) {
		throw valueError("write_refused", `refusing flash command 0x${op?.toString(16)} at ${hx(Math.max(a, 0))}: only 4 KiB erases and whole page programs inside 0xC000..0xE8000`, { detail: `0x${op?.toString(16)} ${hx(Math.max(a, 0))}` });
	}
}

// {memory, tx} of a planned op 0x05 frame
function decodeSpi(frame) {
	if (frame.length < 16 || frame[1] !== 0x05) throw valueError("write_refused", "not an SPI frame", { detail: "op" });
	const payload = frame.subarray(6);
	const memory = ReadOnlyGuard.memory(payload);
	const txLen = (payload[6] << 8) | payload[7];
	const rxLen = (payload[8] << 8) | payload[9];
	const tx = payload.subarray(10);
	if (tx.length !== txLen || rxLen !== 0) throw valueError("write_refused", "malformed planned frame", { detail: "length" });
	return { memory, tx };
}

// The fixed plan's frames and the steps that send them: from makePlan's steps (the page shows the same), for each
// erase or non-blank page a write enable and the command (InstallPort::set_images, reordered: 0xC000 erased first,
// programmed last)
function buildFrames(target, steps) {
	const frames = [], ops = [];
	const write = (tx, limit, what, addr) => {
		lastCheck("progmem", tx);
		frames.push(WREN_FRAME);
		frames.push(spiPacket(tx, 0));
		return { wren: frames.length - 2, cmd: frames.length - 1, limit, what, addr };
	};
	const erase = (a) => write(Uint8Array.of(SE, (a >> 16) & 0xFF, (a >> 8) & 0xFF, a & 0xFF), "eraseLimitMs", `erase ${hx(a)}`, a);
	// 0xC000's own pages: its first page (the start of the vector table) goes last of all, so a run stopped while
	// 0xC000 is being programmed still leaves no start address
	const order = (a) => {
		const qs = [];
		for (let q = a; q < a + SECTOR; q += PAGE) qs.push(q);
		return a === START ? [...qs.slice(1), a] : qs;
	};
	const pages = (a) => {
		const out = [];
		for (const q of order(a)) {
			const page = target.subarray(q, q + PAGE);
			if (isBlank(page)) continue;
			out.push(write(concat(Uint8Array.of(PP, (q >> 16) & 0xFF, (q >> 8) & 0xFF, q & 0xFF), page), "programLimitMs", `program ${hx(q)}`, q));
		}
		return out;
	};
	for (const s of steps) {
		if (s.op === "erase") ops.push({ kind: s.op, addr: s.addr, writes: [erase(s.addr)], readback: "blank" });
		else if (s.op === "erase_program") ops.push({ kind: s.op, addr: s.addr, writes: [erase(s.addr), ...pages(s.addr)], readback: "target" });
		else if (s.op === "program") ops.push({ kind: s.op, addr: s.addr, writes: pages(s.addr), readback: "target" });
		else throw valueError("plan_self_check", `unknown plan step ${s.op}`);
	}
	return { frames, ops };
}

// The plan applied to the live image in a model of the flash (erase sets 0xFF, program only clears bits) must give
// the target exactly, touch only the planned sectors and keep 0xC000's order
function selfCheck(original, target, frames, steps) {
	const model = original.slice();
	const touched = new Set();
	for (let i = 0; i < frames.length; i += 2) {
		if (!equal(frames[i], WREN_FRAME)) throw valueError("plan_self_check", "a planned command lacks its write enable");
		const { memory, tx } = decodeSpi(frames[i + 1]);
		lastCheck(memory, tx);
		const a = (tx[1] << 16) | (tx[2] << 8) | tx[3];
		if (tx[0] === SE) model.fill(0xFF, a, a + SECTOR);
		else for (let k = 0; k < PAGE; k++) model[a + k] &= tx[4 + k];
		touched.add(a - (a % SECTOR));
	}
	if (!equal(model, target)) throw valueError("plan_self_check", "the plan applied to the live image does not give the target");
	const changed = changedSectors(original, target);
	if (changed.some((a) => !touched.has(a)) || [...touched].some((a) => a < START || a >= SLOT)) throw valueError("plan_self_check", "the plan does not cover exactly the changed sectors");
	if (frames.length) {
		const first = decodeSpi(frames[1]).tx, last = decodeSpi(frames.at(-1)).tx;
		if (first[0] !== SE || ((first[1] << 16) | (first[2] << 8) | first[3]) !== START) throw valueError("plan_self_check", "0xC000 is not erased first");
		if (last[0] !== PP || ((last[1] << 16) | (last[2] << 8) | last[3]) !== START) throw valueError("plan_self_check", "0xC000 is not programmed last");
		if (steps[0].op !== "erase" || steps.at(-1).op !== "program") throw valueError("plan_self_check", "plan order");
	}
}

const KIND = { [WREN]: "program_write_enable", [SE]: "program_sector_erase", [PP]: "program_page" };

// The gate's states: readonly -> planned -> writing -> written -> verified -> restarted; any failure -> locked
export class InstallGate {
	constructor(ro) {
		this.ro = ro;
		this.state = "readonly";
		this.fixing = false;
		this.frames = [];
		this.ops = [];
		this.index = 0;
		this.reset = [];
		this.resetIndex = 0;
		this.lockReason = "";
		// every planned frame was sent and every sector read back OK (stays true after a later lock): the page then
		// tells the user the final check did not finish, not that the write stopped part way
		this.writesDone = false;
		this.original = null;
		this.target = null;
		this.dataBefore = null;
		this.summary = null;
	}

	static async create(image) {
		return new InstallGate(await ReadOnlyGuard.create(image));
	}

	lock(reason) {
		if (this.state === "locked") return;
		this.state = "locked";
		this.lockReason = String(reason || "stopped");
	}

	// The kind of an allowed frame; anything else throws, is never sent, and (once a plan is fixed) locks the session
	validate(data) {
		if (this.state === "locked") throw refused(`the session is locked (${this.lockReason}): nothing more is sent; switch the radio off and on`);
		try {
			return this.check(data);
		} catch (e) {
			if (this.state !== "readonly") this.lock(e.message);
			throw e;
		}
	}

	check(data) {
		if (this.state === "restarted") throw refused("the radio was restarted: nothing more is sent");
		if (this.ro.monitor) {
			if (this.state === "writing") {
				if (equal(data, STATUS_FRAME)) return "program_status_read";
				if (this.index < this.frames.length && equal(data, this.frames[this.index])) {
					this.index++;
					return KIND[data[16]];
				}
			}
			if (this.state === "verified" && this.resetIndex < this.reset.length && equal(data, this.reset[this.resetIndex])) {
				this.resetIndex++;
				if (this.resetIndex === this.reset.length) this.state = "restarted";
				return "verified_restart_register";
			}
		}
		return this.ro.validate(data);
	}

	// Fixes the write plan, once, before any write (InstallPort::set_images + plan.rs make_plan): two equal live reads,
	// the chosen application, the data chip's sector CRCs read before
	async fixPlan(readA, readB, app, dataBefore) {
		if (this.state !== "readonly" || this.fixing) throw valueError("gate_plan_fixed", "The write plan is fixed once, before any write");
		this.fixing = true;
		try {
			if (!this.ro.monitor || this.ro.limits.progmem !== SIZE || this.ro.limits.q128 !== DATA_SIZE) {
				throw valueError("install_order", "The monitor must run and both chips must be identified before a plan is fixed");
			}
			for (const r of [readA, readB]) if (!(r instanceof Uint8Array) || r.length !== SIZE) throw valueError("image_size", "Exact 1 MiB live reads required");
			if (!equal(readA, readB)) throw valueError("reads_differ", "The two live reads differ: no plan", { addr: readA.findIndex((x, i) => x !== readB[i]) });
			if (!(app instanceof Uint8Array) || !app.length || app.length > SLOT - START) throw valueError("app_size", "The application must end before the codec slot (at most 0xDC000 bytes)");
			if (!(dataBefore instanceof Uint32Array) || dataBefore.length !== DATA_SIZE / SECTOR) throw valueError("install_order", "The data chip's 4096 sector CRCs must be read before a plan is fixed");
			const original = readA.slice();
			const target = withApplication(original, app);
			const plan = await makePlan(original, target);
			if (!equal(original.subarray(SLOT), target.subarray(SLOT)) || slotCheck(original) !== slotCheck(target)) throw valueError("plan_slot", "Refusing: the plan would touch the codec slot");
			const { frames, ops } = buildFrames(target, plan.steps);
			selfCheck(original, target, frames, plan.steps);
			if (this.state !== "readonly") throw valueError("gate_plan_fixed", "The write plan is fixed once, before any write");
			this.original = original;
			this.target = target;
			this.frames = frames;
			this.ops = ops;
			this.dataBefore = dataBefore.slice();
			this.summary = Object.freeze({
				...plan,
				sectors: Object.freeze([...plan.sectors]),
				steps: Object.freeze(plan.steps.map((s) => Object.freeze({ ...s }))),
				frames: frames.length,
				writes: frames.length / 2,
				pages: ops.reduce((n, o) => n + o.writes.filter((w) => w.limit === "programLimitMs").length, 0),
				targetSha256: await sha256(target),
				liveSha256: await sha256(original),
			});
			this.state = "planned";
			return this.summary;
		} finally {
			this.fixing = false;
		}
	}

	// InstallPort::authorize for path B: the plan was fixed from this radio's live read; the caller says the user
	// confirmed (the confirmations themselves are checked in flow.js)
	enableWrites({ confirmed = false } = {}) {
		if (this.state !== "planned" || confirmed !== true) {
			throw valueError("install_order", "Writes need a fixed plan and the user's confirmations");
		}
		this.state = "writing";
	}

	finishWrites() {
		if (this.state !== "writing" || this.index !== this.frames.length) {
			this.lock("write plan incomplete");
			throw valueError("writes_incomplete", "Write plan incomplete");
		}
		this.state = "written";
		this.writesDone = true;
	}

	// InstallPort::authorize_reset and fast_install.rs's slot check: the whole program flash equals the target, the
	// codec slot is unchanged byte for byte, the data chip's sector CRCs are unchanged. Only then the restart frames.
	authorizeRestart(after, dataAfter) {
		if (this.state !== "written") {
			this.lock("verification out of order");
			throw valueError("install_order", "Verification comes after all planned writes");
		}
		const fail = (code, message, params) => {
			this.lock(message);
			return valueError(code, message, params);
		};
		if (!(after instanceof Uint8Array) || after.length !== SIZE) throw fail("verify_program", "Post-write read is not 1 MiB; restart disabled", { addr: 0 });
		let tagOk = false;
		try { tagOk = slotCheck(after) === slotCheck(this.original); } catch { tagOk = false; }
		if (!equal(after.subarray(SLOT), this.original.subarray(SLOT)) || !tagOk) {
			throw fail("verify_slot", "Codec slot changed; restart disabled");
		}
		if (!equal(after, this.target)) {
			const addr = after.findIndex((x, i) => x !== this.target[i]);
			throw fail("verify_program", `Post-write read differs from the target at ${hx(addr)}; restart disabled`, { addr });
		}
		if (!(dataAfter instanceof Uint32Array) || dataAfter.length !== this.dataBefore.length) throw fail("verify_data", "Data chip CRCs incomplete; restart disabled", { addr: 0 });
		const bad = dataAfter.findIndex((x, i) => x !== this.dataBefore[i]);
		if (bad >= 0) throw fail("verify_data", `Data chip sector ${hx(bad * SECTOR)} changed; restart disabled`, { addr: bad * SECTOR });
		this.reset = restartFrames();
		this.state = "verified";
	}
}

const GATES = new WeakMap();

// The only path from the monitor host to the cable: send() checks every frame with the gate first
export class GatedPort {
	constructor(stream, gate) {
		if (!(gate instanceof InstallGate)) throw valueError("install_order", "A GatedPort needs an InstallGate");
		// private: no other module can reach the raw stream's write or the gate's plan; the page sees only a frozen view
		let raw = stream;
		GATES.set(this, gate);
		Object.defineProperty(this, "guard", {
			get: () => Object.freeze({
				monitor: gate.ro.monitor,
				counts: Object.freeze({ ...gate.ro.counts }),
				limits: Object.freeze({ ...gate.ro.limits }),
				setLimit: (m, bytes) => {
					if (gate.state !== "readonly") throw refused("the read limits are fixed with the plan");
					gate.ro.setLimit(m, bytes);
				},
				state: gate.state,
				index: gate.index,
				planFrames: gate.frames.length,
				resetIndex: gate.resetIndex,
				locked: gate.state === "locked",
				lockReason: gate.lockReason,
				writesStarted: gate.index > 0,
				writesDone: gate.writesDone,
			}),
		});
		Object.defineProperty(this, "send", {
			value: async (data) => {
				const kind = gate.validate(data);
				if (!raw) {
					gate.lock("the serial port is closed");
					throw new FlashError("lost", "the serial port is closed", { kind: "lost" });
				}
				try {
					await raw.write(data);
				} catch (e) {
					if (gate.state !== "readonly") gate.lock(e?.message || "write failed");
					throw e;
				}
				gate.ro.counts[kind] = (gate.ro.counts[kind] || 0) + 1;
				return kind;
			},
		});
		// read side
		this.readExact = (n, ms) => raw.readExact(n, ms);
		this.clear = () => raw.clear();
		this.drain = (ms) => raw.drain(ms);
		this.take = (n) => raw.take(n);
		this.peek = () => raw.buf;
		this.waitData = (ms) => raw.waitData(ms);
		this.isLost = () => !raw || raw.lost;
		this.lostReason = () => (raw ? raw.lostReason : "the serial port is closed");
		this.onLost = (h) => raw.onLost((why) => {
			if (gate.state !== "readonly") gate.lock(`connection lost: ${why}`);
			h(why);
		});
		this.close = async () => {
			if (!raw) return;
			const r = raw;
			raw = null;
			if (gate.state !== "readonly" && gate.state !== "restarted") gate.lock("the serial port was closed");
			await r.close();
		};
		Object.freeze(this);
	}
}

function gateOf(port) {
	const g = GATES.get(port);
	if (!g) throw valueError("install_order", "Not a gated port");
	return g;
}

// Opens the chosen Web Serial port (link-config.js: 115200 8N1, DTR/RTS low) behind the write gate
export async function openGatedSerial(serialPort, monitorImage, log = () => {}) {
	const gate = await InstallGate.create(monitorImage);
	const stream = await SerialTransport.open(serialPort, log);
	return new GatedPort(stream, gate);
}

// Fixes the plan in the port's gate; the frozen summary is what the page shows
export async function prepareInstall(port, readA, readB, app, dataBefore) {
	return gateOf(port).fixPlan(readA, readB, app, dataBefore);
}

// Locks the port's gate (the page calls it when the run must stop)
export function lockSession(port, reason) {
	gateOf(port).lock(reason);
}

// ---- the writes (tools.rs run_writes, monitor.rs write_cmd / wait_ready) -----------------------------------------------

// A planned frame, sent once with no retry; the monitor answers an SPI write with an empty OK
async function sendPlanned(host, frame) {
	const r = await host.request(frame[1], frame.subarray(6), { retries: 0 });
	if (r.length !== 0) throw dumpError("monitor_spi", `SPI reply is ${r.length} bytes, wanted 0`);
}

async function readStatus(host) {
	const r = await host.request(STATUS_FRAME[1], STATUS_FRAME.subarray(6), { retries: 0 });
	if (r.length !== 1) throw dumpError("monitor_spi", `SPI reply is ${r.length} bytes, wanted 1`);
	return r[0];
}

// monitor.rs wait_ready: status polls until the busy bit clears, or the limit passed
async function waitReady(host, what, limitMs) {
	const end = now() + limitMs;
	for (;;) {
		const st = await readStatus(host);
		if ((st & 1) === 0) return st;
		if (now() > end) throw dumpError("flash_busy", `${what}: flash still busy after ${(limitMs / 1000).toFixed(1)} s (status 0x${st.toString(16).padStart(2, "0").toUpperCase()})`, { what, status: st.toString(16) });
	}
}

// monitor.rs write_cmd: the last check, write enable, the write-enable-stuck test (status bit 1), the command, the
// busy polls
async function writeCmd(host, gate, w, t) {
	const cmd = gate.frames[w.cmd];
	const { memory, tx } = decodeSpi(cmd);
	lastCheck(memory, tx);
	await sendPlanned(host, gate.frames[w.wren]);
	if (((await readStatus(host)) & 2) === 0) {
		const st = await readStatus(host);
		throw dumpError("wel_not_set", `${w.what}: write enable did not stick (status 0x${st.toString(16).padStart(2, "0").toUpperCase()}): chip write-protected?`, { what: w.what, status: st.toString(16) });
	}
	await sendPlanned(host, cmd);
	await waitReady(host, w.what, t[w.limit]);
}

// tools.rs run_writes: the sector read back in 4 x 1024 bytes and compared with what it must hold now
async function readback(host, gate, op) {
	const want = op.readback === "blank" ? filled(SECTOR) : gate.target.subarray(op.addr, op.addr + SECTOR);
	const parts = [];
	for (let q = op.addr; q < op.addr + SECTOR; q += READBACK) parts.push(await host.readFlash("progmem", q, READBACK));
	const got = concat(...parts);
	if (!equal(got, want)) {
		const at = op.addr + got.findIndex((x, i) => x !== want[i]);
		throw valueError("readback_mismatch", `Sector readback mismatch at ${hx(op.addr)} (first at ${hx(at)}); stopped`, { addr: op.addr });
	}
}

// The fixed plan, then the final verification. Returns the receipt; on any error the gate is locked, the error
// carries writesStarted, and no restart frame can go out.
export async function runInstall(port, host, { confirmed = false, log = () => {}, onProgress = () => {}, timing = {} } = {}) {
	const gate = gateOf(port);
	const t = { ...WRITE_TIMING, ...timing };
	if (host.port !== port) throw valueError("install_order", "The monitor host does not use this port");
	if (!host.configured) throw dumpError("not_configured", "the monitor's board configuration is not confirmed: refusing to write");
	gate.enableWrites({ confirmed });
	const s = gate.summary;
	const total = s.writes;
	const saved = host.retries;
	const receipt = { mode: s.mode, targetSha256: s.targetSha256, liveSha256: s.liveSha256, sectors: s.sectors.map(hx), writes: total, verified: false };
	let done = 0;
	try {
		host.retries = 0;
		log(`CHECKPOINT writes started: ${s.sectors.length} sector(s), ${total} erase/program command(s), retries 0`);
		for (const op of gate.ops) {
			for (const w of op.writes) {
				await writeCmd(host, gate, w, t);
				onProgress("write", ++done, total);
			}
			await readback(host, gate, op);
			log(`CHECKPOINT sector ${hx(op.addr)} ${op.kind.replace("_", " + ")}: read back OK`);
		}
		gate.finishWrites();
		log(`CHECKPOINT all ${total} planned command(s) sent once, in order`);
		host.retries = VERIFY_READ_RETRIES;
		const after = await host.dump("progmem", 0, SIZE, { progress: (d, n) => onProgress("verify", d, n) });
		const dataAfter = await host.deviceCrcs("q128", DATA_SIZE, (d, n) => onProgress("data", d, n));
		gate.authorizeRestart(after, dataAfter);
		receipt.verified = true;
		receipt.afterSha256 = await sha256(after);
		log(`CHECKPOINT verified: program flash SHA-256 ${receipt.afterSha256} equals the target; codec slot unchanged; 4096 data-chip sector CRCs unchanged`);
		return receipt;
	} catch (e) {
		gate.lock(e?.message || String(e));
		const started = gate.index > 0;
		log(`CHECKPOINT STOPPED (${started ? `after ${gate.index} of ${gate.frames.length} planned frames` : "before the first write"}): ${e?.message || e}`);
		throw Object.assign(e instanceof Error ? e : new Error(String(e)), { writesStarted: started, writesDone: gate.writesDone });
	} finally {
		host.retries = saved;
	}
}

// monitor.rs reset_chip, only after runInstall verified: six register pokes with a reply, the last one without (the
// SoC resets). No retry.
export async function restartRadio(port, host, { log = () => {} } = {}) {
	const gate = gateOf(port);
	if (gate.state !== "verified") throw valueError("install_order", "The restart is unlocked only after the final verification");
	const saved = host.retries;
	try {
		host.retries = 0;
		const frames = gate.reset;
		// an OK reply is enough; its body is not looked at (monitor.rs poke: request(...).map(|_| ()), stubtool.py poke)
		for (const f of frames.slice(0, -1)) await host.request(f[1], f.subarray(6), { retries: 0 });
		const last = frames.at(-1);
		port.clear();
		await port.send(last);
		await sleep(50 + (last.length * 10 * 1000) / SERIAL_OPTIONS.baudRate);
		log("CHECKPOINT restart sent (7 register writes); the radio starts the new firmware");
		return true;
	} catch (e) {
		gate.lock(e?.message || String(e));
		log(`CHECKPOINT restart STOPPED: ${e?.message || e}`);
		// the firmware is written and verified: a power cycle starts it
		throw Object.assign(e instanceof Error ? e : new Error(String(e)), { writesStarted: true, verified: true });
	} finally {
		host.retries = saved;
	}
}
