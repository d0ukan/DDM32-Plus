// SPDX-License-Identifier: GPL-3.0-or-later
// web/tools/fetch_releases.mjs: the site folder from local release folders (the real pc/dist/release-* when present,
// and synthetic ones), what the page then loads from it, and the network side against a fake fetch (host allow-list,
// pagination). No real network access.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildReleaseSite, githubSources, httpGet, localSources } from "../tools/fetch_releases.mjs";
import { loadReleaseSet } from "../js/releases.js";
import { openPackage } from "../js/package.js";
import { LEGACY } from "../js/manifest.js";
import { makeRelease, testPublicHex, text } from "./helpers.js";

const DIST = fileURLToPath(new URL("../../pc/dist/", import.meta.url));

const dirFetcher = (root) => async (p) => new Uint8Array(await readFile(path.join(root, p.replace(/^releases\//, ""))));

test("local release folders -> site: all manifests, newest distinct zips, page loads it", async (t) => {
	if (!existsSync(DIST)) {
		t.skip("pc/dist not present");
		return;
	}
	const tmp = await mkdtemp(path.join(os.tmpdir(), "ddm32-web-"));
	const out = path.join(tmp, "releases");
	try {
		const { index } = await buildReleaseSite(await localSources(DIST), { outDir: out, zips: 3, log: () => {} });
		assert.ok(index.releases.length >= 20);
		assert.ok(index.releases.some((r) => r.schema === "legacy"));
		const zipVersions = index.releases.flatMap((r) => r.zips);
		assert.equal(zipVersions.length, 3);
		assert.equal(new Set(zipVersions).size, 3);
		const set = await loadReleaseSet(dirFetcher(out));
		assert.equal(set.skipped.length, 0);
		assert.equal(set.releases.length, index.releases.length);
		for (const r of set.releases.filter((x) => x.zips.length)) {
			const zipBytes = new Uint8Array(await readFile(path.join(out, r.dir, r.zips[0])));
			const pkg = await openPackage({ zipBytes, manifestBytes: r.manifestBytes, sigBytes: r.sigBytes });
			assert.ok(pkg.app.length > 0);
		}
	} finally {
		await rm(tmp, { recursive: true, force: true });
	}
});

test("synthetic sources: bad signature and a zip that does not match are left out and reported", async () => {
	const key = await testPublicHex();
	const a = await makeRelease("1.0.0"), b = await makeRelease("1.1.0"), legacy = await makeRelease("1.0.0-beta.1", { schema: LEGACY });
	const src = (dir, r, over = {}) => ({
		dir,
		files: new Map(Object.entries({
			[r.schema.manifestName]: r.manifestBytes, [`${r.schema.manifestName}.sig`]: r.sigBytes, [r.entry.file]: r.zipBytes, ...over,
		}).map(([k, v]) => [k, async () => v])),
	});
	const tmp = await mkdtemp(path.join(os.tmpdir(), "ddm32-web-"));
	const out = path.join(tmp, "releases");
	try {
		const { index, problems } = await buildReleaseSite([
			src("v1.0.0", a, { [a.entry.file]: b.zipBytes }),
			src("v1.1.0", b),
			src("v1.0.0-beta.1", legacy),
			src("bad", b, { "ddm32-manifest.json.sig": text("00".repeat(64)) }),
		], { outDir: out, hexKey: key, log: () => {} });
		assert.deepEqual(index.releases.map((r) => r.dir).sort(), ["v1.0.0", "v1.0.0-beta.1", "v1.1.0"]);
		assert.deepEqual(index.releases.find((r) => r.dir === "v1.1.0").zips, [b.entry.file]);
		assert.deepEqual(index.releases.find((r) => r.dir === "v1.0.0").zips, []);
		assert.ok(problems.some((p) => p.startsWith("bad/")));
		assert.ok(problems.some((p) => p.includes("SHA-256 or size differs")));
		const set = await loadReleaseSet(dirFetcher(out), { hexKey: key });
		assert.equal(set.entries.length, 3);
		// a second run replaces the folder; a foreign non-empty folder is never replaced
		await buildReleaseSite([src("v1.1.0", b)], { outDir: out, hexKey: key, log: () => {} });
		assert.equal(JSON.parse(await readFile(path.join(out, "index.json"), "utf8")).releases.length, 1);
		const foreign = path.join(tmp, "other");
		await mkdir(foreign);
		await writeFile(path.join(foreign, "keep.txt"), "x");
		await assert.rejects(buildReleaseSite([src("v1.1.0", b)], { outDir: foreign, hexKey: key, log: () => {} }), /refusing/);
		assert.ok(existsSync(path.join(foreign, "keep.txt")));
	} finally {
		await rm(tmp, { recursive: true, force: true });
	}
});

test("zips: an older beta gives its place to a stable; its manifest stays", async () => {
	const key = await testPublicHex();
	const beta2 = await makeRelease("1.2.4-beta.2", { channel: "beta" }), beta1 = await makeRelease("1.2.4-beta.1", { channel: "beta" });
	const s3 = await makeRelease("1.2.3"), s2 = await makeRelease("1.2.2"), s1 = await makeRelease("1.2.1");
	const src = (dir, r) => ({
		dir,
		files: new Map(Object.entries({ [r.schema.manifestName]: r.manifestBytes, [`${r.schema.manifestName}.sig`]: r.sigBytes, [r.entry.file]: r.zipBytes })
			.map(([k, v]) => [k, async () => v])),
	});
	const tmp = await mkdtemp(path.join(os.tmpdir(), "ddm32-web-"));
	try {
		// newest first (equal created_utc: the order given)
		const { index } = await buildReleaseSite([src("b2", beta2), src("b1", beta1), src("s3", s3), src("s2", s2), src("s1", s1)],
			{ outDir: path.join(tmp, "releases"), zips: 3, hexKey: key, log: () => {} });
		const zipsOf = Object.fromEntries(index.releases.map((r) => [r.dir, r.zips]));
		assert.deepEqual(zipsOf, { b2: [beta2.entry.file], b1: [], s3: [s3.entry.file], s2: [s2.entry.file], s1: [] });
		// a beta that is not the newest (a stable after it) carries no zip either
		const { index: i2 } = await buildReleaseSite([src("s3", s3), src("b1", beta1), src("s2", s2)],
			{ outDir: path.join(tmp, "releases"), zips: 3, hexKey: key, log: () => {} });
		assert.deepEqual(Object.fromEntries(i2.releases.map((r) => [r.dir, r.zips])), { s3: [s3.entry.file], b1: [], s2: [s2.entry.file] });
	} finally {
		await rm(tmp, { recursive: true, force: true });
	}
});

test("network side: GET only, allowed hosts on every redirect, pagination", async () => {
	const calls = [];
	const resp = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, arrayBuffer: async () => text(body).buffer });
	const fake = async (url, opts) => {
		calls.push([url, opts.method, opts.redirect, opts.headers?.Authorization]);
		if (url.includes("page=2")) return resp(200, JSON.stringify([{ tag_name: "v1.0.0", draft: false, assets: [{ name: "ddm32-manifest.json", browser_download_url: "https://github.com/d0ukan/DDM32-Plus/releases/download/v1.0.0/ddm32-manifest.json" }] }]));
		if (url.startsWith("https://api.github.com/")) return resp(200, JSON.stringify([{ tag_name: "v1.1.0", draft: false, assets: [] }, { tag_name: "draft", draft: true, assets: [] }]), { link: '<https://api.github.com/repos/d0ukan/DDM32-Plus/releases?per_page=100&page=2>; rel="next"' });
		if (url.startsWith("https://github.com/")) return resp(302, "", { location: "https://evil.example.com/x" });
		return resp(404, "");
	};
	const sources = await githubSources(fake);
	assert.deepEqual(sources.map((s) => s.dir), ["v1.1.0", "v1.0.0"]);
	await assert.rejects(sources[1].files.get("ddm32-manifest.json")(1000), /refusing to fetch from evil\.example\.com/);
	assert.ok(calls.every(([, method, redirect, auth]) => method === "GET" && redirect === "manual" && auth === undefined));
	await assert.rejects(httpGet("http://api.github.com/x", 10, fake), /refusing/);
	await assert.rejects(httpGet("https://example.com/x", 10, fake), /refusing/);
});
