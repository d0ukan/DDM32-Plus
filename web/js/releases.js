// SPDX-License-Identifier: GPL-3.0-or-later
// The signed releases shipped with the page (web/releases/, filled by web/tools/fetch_releases.mjs): every historic
// signed manifest with its .sig, and the firmware zips of the newest releases. Each manifest is verified here again;
// one that does not verify is left out (and logged). The set serves two purposes:
//   - check 6: the radio's live application must be a build listed in one of these manifests;
//   - the firmware choice: the bundled zips (the user may also pick files by hand).
// Only the site's own files are fetched (same origin, no redirects, no cache).

import { valueError } from "./errors.js";
import { CURRENT, LEGACY, PUBLIC_KEY_HEX, isSafeFileName, sigName, verifyManifest } from "./manifest.js";

export const INDEX_FORMAT = "ddm32-web-releases/1";
export const MAX_INDEX = 256 << 10;

// The site's own file as bytes
export async function fetchSiteBytes(path) {
	const r = await fetch(path, { cache: "no-store", redirect: "error", credentials: "same-origin" });
	if (!r.ok) throw valueError("fetch_failed", `${path}: HTTP ${r.status}`, { path, status: r.status });
	return new Uint8Array(await r.arrayBuffer());
}

export function checkIndex(index) {
	if (!index || index.format !== INDEX_FORMAT || !Array.isArray(index.releases)) throw valueError("index_invalid", "releases/index.json has an unknown format");
	for (const r of index.releases) {
		const schema = r?.schema === "legacy" ? LEGACY : r?.schema === "current" ? CURRENT : null;
		if (!schema || !isSafeFileName(r.dir) || r.dir.includes("..")) throw valueError("index_invalid", "releases/index.json lists a bad release folder");
		if (!Array.isArray(r.zips) || !r.zips.every((z) => isSafeFileName(z) && !z.includes("..") && z.endsWith(".zip"))) throw valueError("index_invalid", "releases/index.json lists a bad file");
	}
	return index;
}

// {releases: [{dir, schema, manifest, manifestBytes, sigBytes, zips}], entries: [firmware entry + {dir, legacy, release}],
//  skipped: [{dir, reason}]}
export async function loadReleaseSet(fetchBytes = fetchSiteBytes, { base = "releases/", log = () => {}, hexKey = PUBLIC_KEY_HEX } = {}) {
	const raw = await fetchBytes(`${base}index.json`);
	if (raw.length > MAX_INDEX) throw valueError("index_invalid", "releases/index.json is too large");
	let index;
	try {
		index = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
	} catch {
		throw valueError("index_invalid", "releases/index.json is not valid JSON");
	}
	checkIndex(index);
	const releases = [], entries = [], skipped = [];
	for (const r of index.releases) {
		const schema = r.schema === "legacy" ? LEGACY : CURRENT;
		try {
			const manifestBytes = await fetchBytes(`${base}${r.dir}/${schema.manifestName}`);
			const sigBytes = await fetchBytes(`${base}${r.dir}/${sigName(schema)}`);
			const manifest = await verifyManifest(manifestBytes, sigBytes, schema, hexKey);
			const zips = r.zips.filter((z) => manifest.firmware.some((e) => e.file === z));
			releases.push({ dir: r.dir, schema, manifest, manifestBytes, sigBytes, zips });
			for (const e of manifest.firmware) entries.push({ ...e, dir: r.dir, legacy: schema.legacy, release: manifest.release, hasZip: zips.includes(e.file) });
		} catch (e) {
			skipped.push({ dir: r.dir, reason: e.message });
			log(`release ${r.dir} left out: ${e.message}`);
		}
	}
	return { releases, entries, skipped };
}
