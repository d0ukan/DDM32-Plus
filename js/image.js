// SPDX-License-Identifier: GPL-3.0-or-later
// Checks on a 1 MiB program flash image, read live from the radio, and the sector plan of an update. Ported from
// rust/crates/ddm32-core/src/radio/plan.rs (slot_check :34-55, with_application :115-121, todo :163-165, make_plan
// :168-203, capacity :318-334), codec.rs parse_slot (:168-207), unit_image.rs detect (:201-269) and
// fast_install.rs require_ddm32 (:28-42). Pure functions: no port, no DOM.

import { crc32, equal, isBlank, sha256, u32le } from "./bytes.js?v=229eac7a42ca01bf";
import { valueError } from "./errors.js?v=229eac7a42ca01bf";

export const START = 0xC000, SIZE = 0x100000, SECTOR = 4096, SLOT = 0xE8000;
export const DATA_SIZE = 0x1000000;
export const SLOT_MAGIC = 0x43524444, SLOT_V2 = 2;
export const HEADER_LEN = 128, REL_MAX = 64;
export const CODEC_SIG = [0x152514D8, 0x74C776CD];
export const PROGMEM_JEDEC = "c84014", DATA_JEDEC = "ef4018";

// plan.rs capacity: manufacturer and type not 00/FF, density in the allow-list; the byte count
export function capacity(jedecHex, memory) {
	const j = jedecHex.length === 6 ? [0, 2, 4].map((i) => parseInt(jedecHex.substr(i, 2), 16)) : [];
	if (j.length !== 3 || j[0] === 0 || j[0] === 255 || j[1] === 0 || j[1] === 255) throw valueError("jedec_malformed", "Missing/malformed flash JEDEC ID", { memory, jedec: jedecHex });
	const allowed = memory === "progmem" ? [20, 21] : memory === "q128" ? [24] : [];
	if (!allowed.includes(j[2])) throw valueError("jedec_density", `Unsupported ${memory} JEDEC density ${jedecHex}; do not assume a capacity`, { memory, jedec: jedecHex });
	return 2 ** j[2];
}

// The web flasher pins the two chips exactly (stricter than Rust's density allow-list; install_plus.py:273-277):
// program flash c84014 (1 MiB, also path B's "exactly 1 MiB", fast_install.rs:207) and data flash ef4018 (16 MiB)
export function checkChips(progmemJedec, dataJedec) {
	const prog = capacity(progmemJedec, "progmem");
	const data = capacity(dataJedec, "q128");
	if (progmemJedec !== PROGMEM_JEDEC || prog !== SIZE) throw valueError("jedec_progmem", `Program flash JEDEC ${progmemJedec}: expected ${PROGMEM_JEDEC} (1 MiB)`, { jedec: progmemJedec });
	if (dataJedec !== DATA_JEDEC || data !== DATA_SIZE) throw valueError("jedec_data", `Data flash JEDEC ${dataJedec}: expected ${DATA_JEDEC} (16 MiB)`, { jedec: dataJedec });
	return { progmem: prog, q128: data };
}

// plan.rs slot_check: the prepared codec slot's header, version and its own CRC; returns its stock tag
export function slotCheck(program) {
	const s = program.subarray(SLOT, SIZE);
	const w = (off) => u32le(s, off);
	if (w(0) !== SLOT_MAGIC || w(4) !== SLOT_V2) throw valueError("slot_missing", "No prepared codec slot (v2) at 0xE8000: not the Classic layout");
	const [codeOff, codeLen, tabOff, tabLen] = [w(8), w(12), w(20), w(24)];
	const [relOff, relCount, crc] = [w(0x44), w(0x48), w(0x40)];
	for (const [off, n] of [[codeOff, codeLen], [tabOff, tabLen], [relOff, 4 * relCount]]) {
		if (off + n > s.length) throw valueError("slot_bounds", "Codec slot parts run past the slot");
	}
	const part = (o, n) => s.subarray(o, o + n);
	const got = crc32(part(relOff, 4 * relCount), crc32(part(tabOff, tabLen), crc32(part(codeOff, codeLen))));
	if (got !== crc) throw valueError("slot_crc", "Codec slot CRC mismatch");
	return w(0x3C);
}

// codec.rs parse_slot: the stricter parse detect() uses (header length, code signature, relocation bounds), or null
export function parseSlot(slot) {
	if (slot.length < HEADER_LEN) return null;
	const f = Array.from({ length: 19 }, (_, i) => u32le(slot, i * 4));
	const [magic, version, codeOff, codeLen, , tabOff, tabLen] = f;
	if (magic !== SLOT_MAGIC || version !== SLOT_V2) return null;
	const n = slot.length;
	if (codeOff < HEADER_LEN || codeOff + codeLen > n || tabOff + tabLen > n || codeLen === 0) return null;
	const code = slot.subarray(codeOff, codeOff + codeLen);
	const tables = slot.subarray(tabOff, tabOff + tabLen);
	let crc = crc32(tables, crc32(code));
	const relOff = f[17], relCount = f[18];
	if (relCount > REL_MAX || relOff % 4 !== 0 || relOff + 4 * relCount > n) return null;
	crc = crc32(slot.subarray(relOff, relOff + 4 * relCount), crc);
	if (code.length < 8 || crc !== f[16] || u32le(code, 0) !== CODEC_SIG[0] || u32le(code, 4) !== CODEC_SIG[1]) return null;
	return { version, tag: f[15], crc: f[16] };
}

const enc = (s) => new TextEncoder().encode(s);
const DDM32_MARKERS = ["DDM32 Plus", "DDM32", "DDM25 Plus", "DDM25"].map(enc);
const CLASSIC_MARKERS = ["open25-classic", "Open25", "open25-"].map(enc);

function anyMarker(app, markers) {
	return markers.some((m) => {
		outer: for (let i = 0; i + m.length <= app.length; i++) {
			if (app[i] !== m[0]) continue;
			for (let k = 1; k < m.length; k++) if (app[i + k] !== m[k]) continue outer;
			return true;
		}
		return false;
	});
}

// unit_image.rs application_end: the end of the last non-0xFF byte below the slot
export function applicationEnd(program) {
	let i = SLOT - 1;
	while (i >= START && program[i] === 0xFF) i--;
	return i + 1;
}

// unit_image.rs detect, for the update path only: "classic" layout when the slot parses, then "ddm32" / "classic" /
// "unknown" by the marker strings; anything without a valid slot is "unknown" here (the stock-profile detection needs
// the codec tables, which the web flasher does not ship: a first install from stock stays in the Windows program)
export function detect(program) {
	if (program.length !== SIZE) throw valueError("image_size", "Expected a 1 MiB program flash image");
	const app = program.subarray(START, SLOT);
	const out = { layout: "unknown", firmware: "unknown", codecTag: null, applicationEnd: applicationEnd(program) };
	const slot = parseSlot(program.subarray(SLOT, SIZE));
	if (slot) {
		out.layout = "classic";
		out.codecTag = slot.tag;
		out.firmware = anyMarker(app, DDM32_MARKERS) ? "ddm32" : anyMarker(app, CLASSIC_MARKERS) ? "classic" : "unknown";
	} else if (anyMarker(app, [...DDM32_MARKERS, ...CLASSIC_MARKERS])) {
		out.firmware = "classic";
	}
	return out;
}

// fast_install.rs require_ddm32: only an update over an installed DDM32 Plus
export function requireDdm32(detection) {
	if (detection.layout !== "classic" || detection.firmware !== "ddm32") {
		throw valueError("not_ddm32", `This page only updates a radio that runs DDM32 Plus: the radio holds ${detection.firmware} (${detection.layout})`, { firmware: detection.firmware, layout: detection.layout });
	}
}

// The backup tool's sanity flags (tools.rs file_record): an all-blank read or two equal halves (address aliasing)
export function readLooksWrong(program) {
	const blank = isBlank(program);
	const half = program.length / 2;
	const repeated = equal(program.subarray(0, half), program.subarray(half));
	return { blank, repeated: repeated && !blank };
}

// Check 6: the live application is a build listed in one of our signed manifests. Rule per entry: SHA-256 of
// live[0xC000 .. 0xC000 + application_size] equals application_sha256, and the rest up to 0xE8000 is all 0xFF.
// entries: [{application_sha256, application_size, version, ...}] from verified manifests. Returns the entry or null.
export async function identifyBuild(live, entries) {
	const cache = new Map();
	let first = null;
	for (const e of entries) {
		const size = e.application_size;
		if (!Number.isInteger(size) || size <= 0 || size > SLOT - START) continue;
		if (!isBlank(live.subarray(START + size, SLOT))) continue;
		if (!cache.has(size)) cache.set(size, await sha256(live.subarray(START, START + size)));
		if (cache.get(size) !== e.application_sha256) continue;
		// several signed lists may name the same application (v1.2.3 and v1.2.3-app3.2.1): the plain vX.Y.Z wins
		if (e.release === `v${e.version}`) return e;
		first ??= e;
	}
	return first;
}

// plan.rs with_application: boot area + application + 0xFF up to the slot + the slot of base
export function withApplication(base, app) {
	if (!app.length || app.length > SLOT - START) throw valueError("app_size", "The application must end before the codec slot");
	const t = new Uint8Array(SIZE).fill(0xFF);
	t.set(base.subarray(0, START), 0);
	t.set(app, START);
	t.set(base.subarray(SLOT, SIZE), SLOT);
	return t;
}

// plan.rs todo: the 4 KiB sectors from 0xC000 up whose bytes differ
export function changedSectors(original, target) {
	const out = [];
	for (let a = START; a < SIZE; a += SECTOR) if (!equal(original.subarray(a, a + SECTOR), target.subarray(a, a + SECTOR))) out.push(a);
	return out;
}

// plan.rs make_plan for "install_plus_no_backup", plus the web flasher's order (plan doc check 11): when anything
// changes, sector 0xC000 (the vector table) is always in the plan, erased first and programmed last, so an interrupted
// run leaves no start address. Only the plan: the write gate (install-gate.js) sends it.
export async function makePlan(original, target) {
	if (original.length !== SIZE || target.length !== SIZE) throw valueError("image_size", "Exact 1 MiB images required");
	const todo = changedSectors(original, target);
	if (todo.some((a) => a >= SLOT)) throw valueError("plan_slot", "Refusing: the plan would touch the codec slot");
	if (todo.some((a) => a < START) || !equal(original.subarray(0, START), target.subarray(0, START))) {
		throw valueError("plan_boot", "Refusing: the plan would touch the boot area");
	}
	const entryForced = todo.length > 0 && !todo.includes(START);
	const sectors = todo.length ? [START, ...todo.filter((a) => a !== START)] : [];
	// the write order: erase 0xC000; then each other sector erase + program, ascending; then program 0xC000
	const steps = sectors.length ? [{ op: "erase", addr: START }, ...sectors.slice(1).map((a) => ({ op: "erase_program", addr: a })), { op: "program", addr: START }] : [];
	return {
		mode: "install_plus_no_backup",
		changedSectors: todo.length,
		sectors,
		entrySectorForced: entryForced,
		first: todo.length ? todo[0] : null,
		last: todo.length ? todo[todo.length - 1] : null,
		steps,
		targetApplicationSha256: await sha256(target.subarray(START)),
		bootAreaUnchanged: equal(original.subarray(0, START), target.subarray(0, START)),
		codecSlotUnchanged: equal(original.subarray(SLOT), target.subarray(SLOT)),
		dataChipWritten: false,
	};
}
