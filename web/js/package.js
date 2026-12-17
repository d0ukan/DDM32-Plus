// SPDX-License-Identifier: GPL-3.0-or-later
// The firmware a user chooses: a signed release's zip (rfoundry_dm32.bin, .json, .map) with its manifest and .sig.
// Ported from rust/crates/ddm32-core/src/radio/plan.rs build_application (:67-105) and plus_application (:107-112),
// releases/client.rs download_into (:385-440: zip SHA-256 and size equal the signed entry, exactly the three files,
// the application equal the signed application) and signed_manifest.rs release_gate (:183-189).
// Where the files came from is not trusted: the signature is always checked here.

import { sha256 } from "./bytes.js";
import { valueError } from "./errors.js";
import { CURRENT, LEGACY, PUBLIC_KEY_HEX, verifyManifest } from "./manifest.js";
import { unzip } from "./zip.js";
import { SLOT, START } from "./image.js";

export const PACKAGE_FILES = ["rfoundry_dm32.bin", "rfoundry_dm32.json", "rfoundry_dm32.map"];
export const CODEC_SYMBOLS = [
	["__codec_slot", 0x030e8000n],
	["__codec_slot_end", 0x03100000n],
	["__codec_run_lo", 0x43a00n],
	["__codec_run_hi", 0x58000n],
	["__codec_tab_lo", 0x18000e48n],
	["__codec_tab_hi", 0x18003e38n],
];

// plan.rs json_true (Python truthiness as the Rust port reads it)
function jsonTrue(m, k) {
	const v = m?.[k];
	if (v === undefined || v === null || v === false) return false;
	if (typeof v === "number") return v !== 0;
	if (typeof v === "string") return v.length > 0;
	return true;
}

// plan.rs build_application: the build manifest says Plus and reproducible, the .bin and .map hashes match it, the
// linker map keeps the reserved codec layout, the application ends before the codec slot
export async function buildApplication(files) {
	const app = files.get("rfoundry_dm32.bin");
	let m;
	try {
		m = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(files.get("rfoundry_dm32.json")));
	} catch {
		throw valueError("package_json", "The build manifest in the package is not valid JSON");
	}
	if (!jsonTrue(m, "plus_enabled") || !jsonTrue(m, "forced_rebuild_identical")) throw valueError("package_build", "Expected a reproducible DDM32 Plus build manifest");
	const outputs = new Map();
	if (m && typeof m.outputs === "object" && m.outputs !== null && !Array.isArray(m.outputs)) {
		for (const [k, v] of Object.entries(m.outputs)) {
			const name = k.replace(/\\/g, "/").split("/").pop();
			outputs.set(name, typeof v === "string" ? v : null);
		}
	}
	if (outputs.get("rfoundry_dm32.bin") !== (await sha256(app))) throw valueError("package_build", "Application differs from its build manifest");
	const mapping = files.get("rfoundry_dm32.map");
	if (outputs.get("rfoundry_dm32.map") !== (await sha256(mapping))) throw valueError("package_build", "Linker map differs from its build manifest");
	let text;
	try {
		text = new TextDecoder("utf-8", { fatal: true }).decode(mapping);
	} catch {
		throw valueError("package_build", "the linker map is not UTF-8");
	}
	const symbols = new Map();
	for (const c of text.matchAll(/(0x[0-9a-fA-F]+)\s+(__codec_\w+)\s*=/g)) symbols.set(c[2], BigInt(c[1]));
	if (CODEC_SYMBOLS.some(([k, v]) => symbols.get(k) !== v)) throw valueError("package_build", "Linker layout differs from the reserved codec location");
	if (!app.length || app.length > SLOT - START) throw valueError("app_size", "The application must end before the codec slot");
	return app;
}

// A chosen release: {manifest, entry, app}. The manifest's signature and schema first, then the zip as the signed
// entry lists it, then the three files, the build checks and the release gate.
export async function openPackage({ zipBytes, manifestBytes, sigBytes, hexKey = PUBLIC_KEY_HEX }) {
	let manifest;
	try {
		manifest = await verifyManifest(manifestBytes, sigBytes, CURRENT, hexKey);
	} catch (e) {
		// a legacy (DDM25) manifest verifies but is never installable
		let legacy = false;
		try {
			await verifyManifest(manifestBytes, sigBytes, LEGACY, hexKey);
			legacy = true;
		} catch { /* not legacy either: report the first error */ }
		if (legacy) throw valueError("legacy_not_installable", "This release uses the old DDM25 names; it cannot be installed by this page");
		throw e;
	}
	const zipSha = await sha256(zipBytes);
	const entry = manifest.firmware.find((e) => e.sha256 === zipSha && e.size === zipBytes.length);
	if (!entry) throw valueError("package_not_listed", "The firmware file's SHA-256 does not match the signed list");
	const files = await unzip(zipBytes);
	const names = [...files.keys()].sort();
	if (names.length !== 3 || names.join("|") !== [...PACKAGE_FILES].sort().join("|")) {
		throw valueError("package_contents", "The release package does not hold the three expected files");
	}
	const app = await buildApplication(files);
	if ((await sha256(app)) !== entry.application_sha256 || app.length !== entry.application_size) {
		throw valueError("package_app_mismatch", "This application is not listed in the signed DDM32 Plus release manifest");
	}
	return { manifest, entry, app };
}
