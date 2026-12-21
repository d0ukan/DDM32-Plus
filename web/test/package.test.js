// SPDX-License-Identifier: GPL-3.0-or-later
// The chosen firmware package (zip + manifest + .sig) and the bundled release set: signature first, the zip as the
// signed entry lists it, exactly the three files, the build checks, the release gate; the real published releases
// in pc/dist/release-* open with the embedded key.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sha256 } from "../js/bytes.js";
import { checkLive, planFor } from "../js/flow.js";
import { identifyBuild } from "../js/image.js";
import { CURRENT, LEGACY, verifyManifest } from "../js/manifest.js";
import { openPackage } from "../js/package.js";
import { loadReleaseSet } from "../js/releases.js";
import { unzip } from "../js/zip.js";
import { zip } from "./zipwrite.js";
import {
	OTHER_SECRET, firmwareEntry, makeRelease, manifestDoc, packageFiles, program, releaseApp, releaseSite, signed,
	siteFetcher, testPublicHex, text,
} from "./helpers.js";

const DIST = fileURLToPath(new URL("../../pc/dist/", import.meta.url));

async function open(r, over = {}) {
	return openPackage({ zipBytes: r.zipBytes, manifestBytes: r.manifestBytes, sigBytes: r.sigBytes, hexKey: await testPublicHex(), ...over });
}
const code = (c) => (e) => {
	assert.equal(e.code, c, `${e.code}: ${e.message}`);
	return true;
};

test("a good package opens (deflated and stored)", async () => {
	for (const deflate of [true, false]) {
		const r = await makeRelease("1.1.0", { deflate });
		const pkg = await open(r);
		assert.equal(pkg.entry.version, "1.1.0");
		assert.deepEqual(pkg.app, r.app);
	}
});

test("signature: another key, a changed manifest or a changed .sig are refused before anything else", async () => {
	const r = await makeRelease("1.1.0");
	const other = await makeRelease("1.1.0", { secret: OTHER_SECRET, app: r.app });
	await assert.rejects(open(other), code("manifest_signature"));
	const m = r.manifestBytes.slice();
	m[40] ^= 1;
	await assert.rejects(open(r, { manifestBytes: m }), code("manifest_signature"));
	await assert.rejects(open(r, { sigBytes: text("00".repeat(64)) }), code("manifest_signature"));
	await assert.rejects(open(r, { sigBytes: text("zz") }), code("manifest_invalid"));
	// the embedded release key does not accept the test key's signature
	await assert.rejects(openPackage({ zipBytes: r.zipBytes, manifestBytes: r.manifestBytes, sigBytes: r.sigBytes }), code("manifest_signature"));
});

test("a legacy (DDM25) release verifies but is never installable", async () => {
	const r = await makeRelease("1.0.0-beta.1", { schema: LEGACY });
	await assert.rejects(open(r), code("legacy_not_installable"));
});

test("the zip must be the one the signed entry lists", async () => {
	const r = await makeRelease("1.1.0");
	const z = r.zipBytes.slice();
	z[z.length - 30] ^= 1;
	await assert.rejects(open(r, { zipBytes: z }), code("package_not_listed"));
	const other = await makeRelease("1.2.0");
	await assert.rejects(open(r, { zipBytes: other.zipBytes }), code("package_not_listed"));
});

// A release signed over a zip with other contents (the zip hash then matches the manifest)
async function signedOver(zipBytes, app, version = "1.1.0") {
	const entry = await firmwareEntry(app, version, zipBytes);
	const s = await signed(manifestDoc([entry], `v${version}`));
	return { zipBytes, ...s };
}

test("package contents: exactly the three files, build manifest, map, application", async () => {
	const app = releaseApp("1.1.0");
	const files = await packageFiles(app);
	const cases = [
		[[...files, { name: "extra.txt", data: "x" }], "package_contents"],
		[files.slice(0, 2), "package_contents"],
		[[files[0], files[1], { name: "rfoundry_dm32.MAP", data: files[2].data }], "package_contents"],
		[await packageFiles(app, { json: { plus_enabled: false } }), "package_build"],
		[await packageFiles(app, { json: { forced_rebuild_identical: 0 } }), "package_build"],
		[await packageFiles(app, { json: { outputs: { "rfoundry_dm32.bin": "00".repeat(32) } } }), "package_build"],
		[await packageFiles(app, { map: "0x030e8000 __codec_slot =\n" }), "package_build"],
		[await packageFiles(app, { map: (await import("./helpers.js")).MAP_TEXT.replace("0x18003e38                        __codec_tab_hi", "0x18003e28                        __codec_tab_hi") }), "package_build"],
	];
	for (const [members, c] of cases) {
		const z = await zip(members);
		await assert.rejects(open(await signedOver(z, app)), code(c));
	}
	// the application in the zip differs from the signed application
	const z = await zip(files);
	const entry = await firmwareEntry(releaseApp("other"), "1.1.0", z);
	const s = await signed(manifestDoc([entry], "v1.1.0"));
	await assert.rejects(open({ zipBytes: z, ...s }), code("package_app_mismatch"));
	// outputs keyed by a path still count (basename), as in plan.rs
	const pathKeyed = await packageFiles(app, { json: { outputs: { "build\\x\\rfoundry_dm32.bin": await sha256(app), "a/b/rfoundry_dm32.map": await sha256(text((await import("./helpers.js")).MAP_TEXT)) } } });
	const zp = await zip(pathKeyed);
	assert.equal((await open(await signedOver(zp, app))).entry.version, "1.1.0");
});

test("zip reader: damaged data, a CRC mismatch, a truncated file", async () => {
	const z = await zip([{ name: "a.bin", data: new Uint8Array(1000).fill(7) }], { deflate: false });
	assert.deepEqual([...(await unzip(z)).keys()], ["a.bin"]);
	const crcBad = z.slice();
	crcBad[30 + 5 + 10] ^= 1;
	await assert.rejects(unzip(crcBad), code("zip_invalid"));
	await assert.rejects(unzip(z.subarray(0, 100)), code("zip_invalid"));
	await assert.rejects(unzip(text("not a zip at all, just text")), code("zip_invalid"));
	const big = await zip([{ name: "a.bin", data: new Uint8Array(5000) }]);
	await assert.rejects(unzip(big, { maxMember: 4000 }), code("zip_invalid"));
	const dup = await zip([{ name: "a", data: "1" }, { name: "a", data: "2" }]);
	await assert.rejects(unzip(dup), code("zip_invalid"));
});

test("bundled release set: verified manifests, legacy entries for identification, bad ones left out", async () => {
	const rels = [await makeRelease("1.0.0-beta.1", { schema: LEGACY }), await makeRelease("1.0.0"), await makeRelease("1.1.0")];
	const site = releaseSite(rels, { zipsFor: ["1.1.0"] });
	const key = await testPublicHex();
	let set = await loadReleaseSet(siteFetcher(site.files), { hexKey: key });
	assert.equal(set.releases.length, 3);
	assert.deepEqual(set.entries.map((e) => [e.version, e.legacy, e.hasZip]), [["1.0.0-beta.1", true, false], ["1.0.0", false, false], ["1.1.0", false, true]]);
	// the legacy build is recognised on the radio
	assert.equal((await identifyBuild(program(rels[0].app), set.entries)).version, "1.0.0-beta.1");
	// a damaged .sig: that release is left out, the others stay
	site.files["releases/v1.0.0/ddm32-manifest.json.sig"] = text("00".repeat(64));
	const logs = [];
	set = await loadReleaseSet(siteFetcher(site.files), { hexKey: key, log: (s) => logs.push(s) });
	assert.deepEqual(set.entries.map((e) => e.version), ["1.0.0-beta.1", "1.1.0"]);
	assert.equal(set.skipped[0].dir, "v1.0.0");
	assert.ok(logs[0].includes("left out"));
	// a missing file is left out too; a bad index is refused
	delete site.files["releases/v1.1.0/ddm32-manifest.json"];
	set = await loadReleaseSet(siteFetcher(site.files), { hexKey: key });
	assert.deepEqual(set.entries.map((e) => e.version), ["1.0.0-beta.1"]);
	for (const bad of [{}, { format: "x", releases: [] }, { format: "ddm32-web-releases/1", releases: [{ dir: "../x", schema: "current", zips: [] }] },
		{ format: "ddm32-web-releases/1", releases: [{ dir: "v1", schema: "other", zips: [] }] },
		{ format: "ddm32-web-releases/1", releases: [{ dir: "v1", schema: "current", zips: ["../a.zip"] }] }]) {
		site.files["releases/index.json"] = text(JSON.stringify(bad));
		await assert.rejects(loadReleaseSet(siteFetcher(site.files), { hexKey: key }), code("index_invalid"));
	}
});

// ---- the real published releases ---------------------------------------------------------------------------------

async function realReleases() {
	if (!existsSync(DIST)) return [];
	const out = [];
	for (const d of (await readdir(DIST)).filter((n) => n.startsWith("release-")).sort()) {
		const folder = `${DIST}${d}/`;
		if (!existsSync(`${folder}ddm32-manifest.json`)) continue;
		const manifestBytes = new Uint8Array(await readFile(`${folder}ddm32-manifest.json`));
		const sigBytes = new Uint8Array(await readFile(`${folder}ddm32-manifest.json.sig`));
		const m = await verifyManifest(manifestBytes, sigBytes, CURRENT);
		for (const e of m.firmware) {
			if (existsSync(`${folder}${e.file}`)) out.push({ dir: d, entry: e, manifestBytes, sigBytes, zipBytes: new Uint8Array(await readFile(`${folder}${e.file}`)) });
		}
	}
	return out;
}

test("the real release zips open with the embedded key; a synthetic radio holding one is identified", async (t) => {
	const all = await realReleases();
	if (!all.length) {
		t.skip("pc/dist/release-* not present");
		return;
	}
	const latest = all.slice(-3);
	const entries = all.map((r) => r.entry);
	for (const r of latest) {
		const pkg = await openPackage(r);
		assert.equal(pkg.entry.version, r.entry.version, r.dir);
		// a made-up radio (synthetic boot area and slot) running this public application
		const live = program(pkg.app);
		assert.equal((await identifyBuild(live, entries)).version, r.entry.version);
		const checked = await checkLive(live, entries);
		assert.equal(checked.build.application_sha256, r.entry.application_sha256);
		// planning the same version: no sector changes
		const same = await planFor(live, pkg, checked.build);
		assert.equal(same.plan.changedSectors, 0);
		assert.deepEqual(same.warnings.map((w) => w.code), r.entry.channel === "beta" ? ["compat_beta", "compat_same"] : ["compat_same"]);
	}
	// a real update between two releases with different applications
	const [a, b] = [all[0], all.at(-1)];
	if (a.entry.application_sha256 !== b.entry.application_sha256) {
		const pa = await openPackage(a), pb = await openPackage(b);
		const live = program(pa.app);
		const { plan, warnings } = await planFor(live, pb, (await checkLive(live, entries)).build);
		assert.ok(plan.changedSectors > 0);
		assert.equal(plan.sectors[0], 0xC000);
		assert.ok(plan.sectors.every((s) => s >= 0xC000 && s < 0xE8000));
		assert.ok(Array.isArray(warnings));
	}
});
