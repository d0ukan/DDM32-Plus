// SPDX-License-Identifier: GPL-3.0-or-later
// Synthetic test data, after the Rust test helpers (rust/crates/ddm32-core/tests/common/mod.rs: pattern, rep, boot,
// make_slot, program, make_data, firmware_entry, manifest, signed). Never the owner's backups: every image here is made
// up. The signing key is the published TEST key (secret bytes 0..31, as rtfixtures.py), so nothing it signs is a
// release; the page itself only trusts the embedded release key.

import { concat, crc32, sha256, toHex } from "../js/bytes.js";
import * as ed from "../js/ed25519.js";
import { CURRENT, LEGACY, urlPrefix } from "../js/manifest.js";
import { DATA_SIZE, SECTOR, SIZE, SLOT, START } from "../js/image.js";
import { zip } from "./zipwrite.js";

export const TEST_SECRET = Uint8Array.from({ length: 32 }, (_, i) => i);
export const OTHER_SECRET = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
let testPub = null;
export async function testPublicHex() {
	if (!testPub) testPub = toHex(await ed.publicKey(TEST_SECRET));
	return testPub;
}

export const pattern = (n, k) => Uint8Array.from({ length: n }, (_, i) => (i * k + (i >> 8) + 1) & 255);
export const rep = (n) => Uint8Array.from({ length: n }, (_, i) => i & 255);
export const ff = (n) => new Uint8Array(n).fill(0xFF);
export const text = (s) => new TextEncoder().encode(s);
const le = (words) => concat(...words.map((w) => Uint8Array.of(w & 255, (w >>> 8) & 255, (w >>> 16) & 255, (w >>> 24) & 255)));

export const boot = () => concat(pattern(0x1000, 7), rep(0xB000));

// rtfixtures.make_slot: a codec slot v2 as hrc7000_codec builds it
export function makeSlot(tag = 47, magic = 0x43524444) {
	const code = concat(le([0x152514D8, 0x74C776CD]), pattern(0x800 - 8, 5));
	const tables = pattern(0x302, 11);
	const rels = le([8, 0x40, 0x100]);
	const codeOff = 128;
	const tabOff = codeOff + code.length;
	const relOff = tabOff + ((tables.length + 3) & ~3);
	const crc = crc32(rels, crc32(tables, crc32(code)));
	const hdr = le([magic, 2, codeOff, code.length, 0x16cdc, tabOff, tables.length, 0x18000e48, 0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x70, tag, crc, relOff, rels.length / 4]);
	return concat(hdr, new Uint8Array(128 - hdr.length), code, tables, ff(relOff - tabOff - tables.length), rels);
}

export function program(app, slot = makeSlot()) {
	const p = ff(SIZE);
	p.set(boot(), 0);
	p.set(app, START);
	p.set(slot, SLOT);
	return p;
}

// A DDM32 Plus application of a given version (the marker string inside, as the real builds carry it)
export function releaseApp(version, extra = 0x5000) {
	return concat(pattern(0x800, 9), rep(extra), text(`DDM32 Plus test build ${version}`));
}

let dataImage = null;
// rtfixtures.make_data: mostly blank, two marked areas (shared, never changed by the tests)
export function makeData() {
	if (!dataImage) {
		dataImage = ff(DATA_SIZE);
		dataImage.set(pattern(SECTOR, 13), 0);
		dataImage.set(pattern(3 * SECTOR, 17), 0x800000);
	}
	return dataImage;
}

export const MAP_TEXT = [
	"# DDM32 Plus test: codec layout symbols from the linker map",
	"                0x030e8000                        __codec_slot = 0x30e8000",
	"                0x03100000                        __codec_slot_end = 0x3100000",
	"                0x00043a00                        __codec_run_lo = 0x43a00",
	"                0x00058000                        __codec_run_hi = 0x58000",
	"                0x18000e48                        __codec_tab_lo = 0x18000e48",
	"                0x18003e38                        __codec_tab_hi = 0x18003e38",
	"",
].join("\n");

// The three package files; overrides change the build manifest or the map
export async function packageFiles(app, { json = {}, map = MAP_TEXT } = {}) {
	const mapBytes = text(map);
	const build = {
		kind: "DDM32 Plus release",
		plus_enabled: true,
		forced_rebuild_identical: true,
		outputs: { "rfoundry_dm32.bin": await sha256(app), "rfoundry_dm32.map": await sha256(mapBytes) },
		...json,
	};
	return [
		{ name: "rfoundry_dm32.bin", data: app },
		{ name: "rfoundry_dm32.json", data: JSON.stringify(build, null, 2) },
		{ name: "rfoundry_dm32.map", data: mapBytes },
	];
}

export async function releaseZip(app, opts = {}) {
	return zip(await packageFiles(app, opts), { deflate: opts.deflate ?? true });
}

// firmware_entry with the real zip's hash and size
export async function firmwareEntry(app, version, zipBytes, { channel = "stable", settings = 1, codeplug = 1, minc = version, schema = CURRENT } = {}) {
	const file = `${schema.legacy ? "ddm25" : "ddm32"}-plus-${version}.zip`;
	return {
		version, channel, file,
		url: `${urlPrefix(schema)}v${version}/${file}`,
		sha256: await sha256(zipBytes), size: zipBytes.length,
		application_sha256: await sha256(app), application_size: app.length,
		settings_format: settings, codeplug_format: codeplug, min_compatible_version: minc,
		notes: { tr: `Sürüm ${version}`, en: `Version ${version}` },
	};
}

export function manifestDoc(firmware, release, schema = CURRENT) {
	return { format: schema.format, repo: schema.repo, release, created_utc: "2026-11-20T00:00:00Z", firmware };
}

// (manifest bytes, .sig bytes) signed with the test key unless another secret is given
export async function signed(doc, secret = TEST_SECRET) {
	const data = text(JSON.stringify(doc, null, 2) + "\n");
	const sig = text(toHex(await ed.sign(secret, data)) + "\n");
	return { manifestBytes: data, sigBytes: sig };
}

// A whole release: app, zip, entry, signed manifest
export async function makeRelease(version, opts = {}) {
	const app = opts.app || releaseApp(version, opts.extra);
	const zipBytes = await releaseZip(app, opts);
	const entry = await firmwareEntry(app, version, zipBytes, opts);
	const schema = opts.schema || CURRENT;
	const { manifestBytes, sigBytes } = await signed(manifestDoc([entry], `v${version}`, schema), opts.secret);
	return { version, app, zipBytes, entry, manifestBytes, sigBytes, schema };
}

// A fetchBytes over an in-memory site: {path: Uint8Array}
export function siteFetcher(files) {
	return async (path) => {
		if (!(path in files)) {
			const e = new Error(`${path}: HTTP 404`);
			e.code = "fetch_failed";
			throw e;
		}
		return files[path];
	};
}

// The web/releases/ site of a list of makeRelease() results
export function releaseSite(releases, { zipsFor = null } = {}) {
	const files = {};
	const index = { format: "ddm32-web-releases/1", generated_utc: "2026-12-18T00:00:00Z", releases: [] };
	for (const r of releases) {
		const dir = `v${r.version}`;
		const mname = r.schema.manifestName;
		files[`releases/${dir}/${mname}`] = r.manifestBytes;
		files[`releases/${dir}/${mname}.sig`] = r.sigBytes;
		const zips = !zipsFor || zipsFor.includes(r.version) ? [r.entry.file] : [];
		for (const z of zips) files[`releases/${dir}/${z}`] = r.zipBytes;
		index.releases.push({ dir, release: `v${r.version}`, schema: r.schema.legacy ? "legacy" : "current", created_utc: "2026-11-20T00:00:00Z", zips });
	}
	files["releases/index.json"] = text(JSON.stringify(index));
	return { files, index };
}

export { CURRENT, LEGACY, SIZE, SLOT, START, SECTOR, DATA_SIZE };
