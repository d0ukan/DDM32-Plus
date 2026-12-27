#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Fills web/releases/ for the web flasher: every published release's signed manifest and .sig (ddm32-manifest.json,
// and the legacy ddm25-manifest.json of v1.0.0-beta.1), plus the firmware zips of the newest releases, and an
// index.json the page reads. Everything is verified before it is written (the embedded release key, the schema, each
// zip's SHA-256 and size against its signed entry, the package's three files and build checks); a release that does
// not verify is left out and reported. The page verifies everything again in the browser.
//
//   node web/tools/fetch_releases.mjs                       read-only GETs to the public GitHub API and its assets
//   node web/tools/fetch_releases.mjs --from-local pc/dist  from local release folders (release-*/), no network
//   options: --out DIR (default web/releases), --zips N (newest distinct firmware versions with a zip, default 3)
//   (a beta counts only while it is the newest release: an older beta's zip is left out, its manifest stays)
//
// Network use: only GET, no token, no cookies; only api.github.com, github.com and GitHub's release asset hosts.

import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "../js/bytes.js";
import { CURRENT, LEGACY, PUBLIC_KEY_HEX, PUBLIC_KEY_ID, compareVersions, isSafeFileName, sigName, verifyManifest } from "../js/manifest.js";
import { openPackage } from "../js/package.js";
import { INDEX_FORMAT } from "../js/releases.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_OUT = path.resolve(HERE, "..", "releases");
export const API_URL = "https://api.github.com/repos/d0ukan/DDM32-Plus/releases?per_page=100";
export const ALLOWED_HOSTS = ["api.github.com", "github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"];
const MAX_API = 8 << 20, MAX_MANIFEST = 1 << 20, MAX_ZIP = 16 << 20;

// GET with the host allow-list on every hop; bytes, at most limit
export async function httpGet(url, limit, fetchImpl = fetch) {
	let u = url;
	for (let hop = 0; hop < 5; hop++) {
		const host = new URL(u).hostname;
		if (new URL(u).protocol !== "https:" || !ALLOWED_HOSTS.includes(host)) throw new Error(`refusing to fetch from ${host}`);
		const r = await fetchImpl(u, { method: "GET", redirect: "manual", headers: { "User-Agent": "ddm32-web-release-fetch", Accept: u.startsWith("https://api.github.com/") ? "application/vnd.github+json" : "application/octet-stream" } });
		if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
			u = new URL(r.headers.get("location"), u).toString();
			continue;
		}
		if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`);
		const b = new Uint8Array(await r.arrayBuffer());
		if (b.length > limit) throw new Error(`${u}: larger than ${limit} bytes`);
		return { bytes: b, link: r.headers.get("link") || "" };
	}
	throw new Error(`${url}: too many redirects`);
}

// Sources from the GitHub API: [{dir, files: Map(name -> () => Promise<bytes>)}]
export async function githubSources(fetchImpl = fetch) {
	const releases = [];
	let url = API_URL;
	for (let page = 0; url && page < 20; page++) {
		const { bytes, link } = await httpGet(url, MAX_API, fetchImpl);
		releases.push(...JSON.parse(new TextDecoder().decode(bytes)));
		const next = /<([^>]+)>;\s*rel="next"/.exec(link);
		url = next ? next[1] : null;
	}
	return releases.filter((r) => !r.draft && isSafeFileName(r.tag_name || "")).map((r) => {
		const files = new Map();
		for (const a of r.assets || []) {
			if (isSafeFileName(a.name) && /^https:\/\/github\.com\//.test(a.browser_download_url)) {
				files.set(a.name, (limit) => httpGet(a.browser_download_url, limit, fetchImpl).then((x) => x.bytes));
			}
		}
		return { dir: r.tag_name, files };
	});
}

// Sources from local release folders (release-*/ under root)
export async function localSources(root) {
	const out = [];
	for (const d of (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory() && e.name.startsWith("release-")).map((e) => e.name).sort()) {
		const dir = d.slice("release-".length);
		if (!isSafeFileName(dir)) continue;
		const files = new Map();
		for (const name of await readdir(path.join(root, d))) {
			files.set(name, async (limit) => {
				const b = new Uint8Array(await readFile(path.join(root, d, name)));
				if (b.length > limit) throw new Error(`${name}: larger than ${limit} bytes`);
				return b;
			});
		}
		out.push({ dir, files });
	}
	return out;
}

// Verifies the sources and writes the site folder: {index, problems}
export async function buildReleaseSite(sources, { outDir = DEFAULT_OUT, zips = 3, hexKey = PUBLIC_KEY_HEX, log = console.log } = {}) {
	const problems = [];
	const verified = [];
	for (const src of sources) {
		for (const schema of [CURRENT, LEGACY]) {
			if (!src.files.has(schema.manifestName)) continue;
			try {
				if (!src.files.has(sigName(schema))) throw new Error(`no ${sigName(schema)}`);
				const manifestBytes = await src.files.get(schema.manifestName)(MAX_MANIFEST);
				const sigBytes = await src.files.get(sigName(schema))(1024);
				const manifest = await verifyManifest(manifestBytes, sigBytes, schema, hexKey);
				verified.push({ src, schema, manifest, manifestBytes, sigBytes });
			} catch (e) {
				problems.push(`${src.dir}/${schema.manifestName}: ${e.message}`);
			}
		}
	}
	// newest first: created_utc, then the release's version
	verified.sort((a, b) => (a.manifest.created_utc < b.manifest.created_utc ? 1 : a.manifest.created_utc > b.manifest.created_utc ? -1 : 0));
	const seenDirs = new Set();
	const wantedVersions = new Set();
	const zipsOf = new Map();
	for (const v of verified) {
		if (seenDirs.has(v.src.dir)) {
			problems.push(`${v.src.dir}: listed twice, the older copy is left out`);
			v.skip = true;
			continue;
		}
		seenDirs.add(v.src.dir);
		zipsOf.set(v, []);
		if (v.schema.legacy) continue;
		for (const e of v.manifest.firmware) {
			if (wantedVersions.has(e.version) || wantedVersions.size >= zips || !v.src.files.has(e.file)) continue;
			// a beta's zip only while it is the newest: a beta with a newer release after it would take a stable's place
			if (e.channel === "beta" && wantedVersions.size > 0) continue;
			try {
				const zipBytes = await v.src.files.get(e.file)(MAX_ZIP);
				if (zipBytes.length !== e.size || (await sha256(zipBytes)) !== e.sha256) throw new Error("SHA-256 or size differs from the signed entry");
				await openPackage({ zipBytes, manifestBytes: v.manifestBytes, sigBytes: v.sigBytes, hexKey });
				zipsOf.get(v).push({ name: e.file, bytes: zipBytes });
				wantedVersions.add(e.version);
			} catch (err) {
				problems.push(`${v.src.dir}/${e.file}: ${err.message}`);
			}
		}
	}
	const kept = verified.filter((v) => !v.skip);
	const index = {
		format: INDEX_FORMAT,
		generated_utc: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
		key_id: PUBLIC_KEY_ID,
		releases: kept.map((v) => ({
			dir: v.src.dir,
			release: v.manifest.release,
			schema: v.schema.legacy ? "legacy" : "current",
			created_utc: v.manifest.created_utc,
			versions: v.manifest.firmware.map((e) => e.version).sort(compareVersions),
			zips: zipsOf.get(v).map((z) => z.name),
		})),
	};
	// written to a fresh folder next to outDir, then swapped in
	if (existsSync(outDir) && (await readdir(outDir)).length && !existsSync(path.join(outDir, "index.json"))) {
		throw new Error(`${outDir} is not empty and holds no index.json: refusing to replace it`);
	}
	const tmp = `${outDir}.partial`;
	await rm(tmp, { recursive: true, force: true });
	await mkdir(tmp, { recursive: true });
	for (const v of kept) {
		const d = path.join(tmp, v.src.dir);
		await mkdir(d, { recursive: true });
		await writeFile(path.join(d, v.schema.manifestName), v.manifestBytes);
		await writeFile(path.join(d, sigName(v.schema)), v.sigBytes);
		for (const z of zipsOf.get(v)) await writeFile(path.join(d, z.name), z.bytes);
	}
	await writeFile(path.join(tmp, "index.json"), JSON.stringify(index, null, 2) + "\n");
	if (existsSync(outDir)) await rm(outDir, { recursive: true, force: true });
	await rename(tmp, outDir);
	log(`${kept.length} signed manifests, ${[...zipsOf.values()].flat().length} firmware zips -> ${outDir}`);
	for (const p of problems) log(`left out: ${p}`);
	return { index, problems };
}

function args(argv) {
	const out = { zips: 3, outDir: DEFAULT_OUT, local: null };
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === "--from-local") out.local = argv[++i];
		else if (argv[i] === "--out") out.outDir = path.resolve(argv[++i]);
		else if (argv[i] === "--zips") out.zips = Number(argv[++i]);
		else throw new Error(`unknown argument ${argv[i]}`);
	}
	if (!Number.isInteger(out.zips) || out.zips < 0 || out.zips > 20) throw new Error("--zips takes 0..20");
	return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const a = args(process.argv.slice(2));
	const sources = a.local ? await localSources(path.resolve(a.local)) : await githubSources();
	const { problems } = await buildReleaseSite(sources, { outDir: a.outDir, zips: a.zips });
	process.exitCode = problems.length ? 1 : 0;
}
