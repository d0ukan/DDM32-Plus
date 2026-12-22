// SPDX-License-Identifier: GPL-3.0-or-later
// web/tools/build_site.mjs (every script, style and module URL of the published site carries ?v=<version>, and the
// stamped modules still link and run) and web/js/boot.js (one cache-bypassing reload when ui.js did not start, then the
// Ctrl+Shift+R line), the latter against a fake window. No network, no serial port.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSite, contentVersion, stampHtml, stampModule } from "../tools/build_site.mjs";

const WEB = fileURLToPath(new URL("..", import.meta.url));

test("build_site: every module import and page URL carries the version; the stamped modules link and run", async () => {
	const tmp = await mkdtemp(path.join(os.tmpdir(), "ddm32-site-"));
	try {
		// a file the tool must leave alone, and a stale module it must remove
		await mkdir(path.join(tmp, "releases"));
		await writeFile(path.join(tmp, "releases", "index.json"), "{}");
		await mkdir(path.join(tmp, "js"));
		await writeFile(path.join(tmp, "js", "old.js"), "");
		await writeFile(path.join(tmp, ".nojekyll"), "");
		const { version: v } = await buildSite({ outDir: tmp });
		// the version comes from the page files: same files, same version; 16 hex digits
		assert.match(v, /^[0-9a-f]{16}$/);
		assert.equal(v, await contentVersion());
		assert.equal(await readFile(path.join(tmp, "releases", "index.json"), "utf8"), "{}");
		assert.ok(!existsSync(path.join(tmp, "js", "old.js")));
		const srcJs = (await readdir(path.join(WEB, "js"))).filter((n) => n.endsWith(".js")).sort();
		assert.deepEqual((await readdir(path.join(tmp, "js"))).sort(), srcJs);
		let imports = 0;
		for (const n of srcJs) {
			const s = await readFile(path.join(tmp, "js", n), "utf8");
			for (const m of s.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s*"([^"]*)"/gm)) {
				imports++;
				assert.match(m[1], new RegExp(`^\\./[a-z0-9-]+\\.js\\?v=${v}$`), `${n}: ${m[1]}`);
				assert.ok(srcJs.includes(m[1].slice(2, m[1].indexOf("?"))), `${n} imports a missing file ${m[1]}`);
			}
			// only the URLs change
			assert.equal(s.replaceAll(`?v=${v}"`, '"'), await readFile(path.join(WEB, "js", n), "utf8"));
		}
		assert.ok(imports > 40, `${imports} imports`);
		const html = await readFile(path.join(tmp, "index.html"), "utf8");
		assert.ok(html.includes(`<link rel="stylesheet" href="style.css?v=${v}">`));
		assert.ok(html.includes(`<script src="js/boot.js?v=${v}" defer></script>`));
		assert.ok(html.includes(`<script type="module" src="js/ui.js?v=${v}"></script>`));
		// the CSP and the rest of the page are unchanged
		assert.equal(html.replaceAll(`?v=${v}"`, '"'), await readFile(path.join(WEB, "index.html"), "utf8"));
		assert.equal(await readFile(path.join(tmp, "style.css"), "utf8"), await readFile(path.join(WEB, "style.css"), "utf8"));
		for (const d of ["assets", "LICENSES"]) assert.deepEqual((await readdir(path.join(tmp, d))).sort(), (await readdir(path.join(WEB, d))).sort());
		// the stamped graph links: the release and package code (no DOM needed) loads and works from the site copy
		const rel = await import(pathToFileURL(path.join(tmp, "js", "releases.js")).href + `?v=${v}`);
		const pkg = await import(pathToFileURL(path.join(tmp, "js", "package.js")).href + `?v=${v}`);
		assert.equal(rel.INDEX_FORMAT, "ddm32-web-releases/1");
		assert.equal(typeof pkg.openPackage, "function");
	} finally {
		await rm(tmp, { recursive: true, force: true });
	}
});

test("build_site refuses what it cannot stamp safely", async () => {
	assert.throws(() => stampModule("a.js", 'const m = await import("./b.js");', "v1"), /dynamic or bare/);
	assert.throws(() => stampModule("a.js", 'import "./b.js";', "v1"), /dynamic or bare/);
	assert.throws(() => stampModule("a.js", 'import { x } from "../b.js";', "v1"), /not stamped/);
	assert.throws(() => stampModule("a.js", 'import { x } from "./b.mjs";', "v1"), /unexpected import/);
	assert.throws(() => stampHtml('<link rel="stylesheet" href="style.css">', "v1"), /exactly one/);
	await assert.rejects(buildSite({ outDir: os.tmpdir(), version: "bad version" }), /version must/);
	await assert.rejects(buildSite({ outDir: os.tmpdir(), version: "../x" }), /version must/);
	await assert.rejects(buildSite({ outDir: path.join(WEB, "site"), version: "v1" }), /outside web/);
	// a folder that is not the site work tree is never written
	const tmp = await mkdtemp(path.join(os.tmpdir(), "ddm32-site-"));
	try {
		await assert.rejects(buildSite({ outDir: tmp }), /\.nojekyll/);
		assert.deepEqual(await readdir(tmp), []);
	} finally {
		await rm(tmp, { recursive: true, force: true });
	}
	// any change to a page file gives a new version
	const src = await mkdtemp(path.join(os.tmpdir(), "ddm32-src-"));
	try {
		await mkdir(path.join(src, "js"));
		await writeFile(path.join(src, "index.html"), "a");
		await writeFile(path.join(src, "style.css"), "b");
		await writeFile(path.join(src, "js", "x.js"), "c");
		const v1 = await contentVersion(src);
		await writeFile(path.join(src, "js", "x.js"), "d");
		assert.notEqual(await contentVersion(src), v1);
	} finally {
		await rm(src, { recursive: true, force: true });
	}
	// a single-quoted import is refused, not published unstamped
	assert.throws(() => stampModule("a.js", "import { x } from './b.js';", "v1"), /not stamped/);
});

// ---- boot.js against a fake window ---------------------------------------------------------------------------------

function fakePage({ hang = false, started = false, store = new Map(), protocol = "https:", noStorage = false, entries = [] } = {}) {
	const els = {
		nostart: { hidden: started },
		nocache: { hidden: true },
	};
	const calls = { fetch: [], reload: 0, timers: [] };
	let onload = null;
	const win = {
		location: {
			href: `${protocol}//site.example/DDM32-Plus/#x`, origin: `${protocol}//site.example`, protocol,
			reload: () => { calls.reload++; },
		},
		get sessionStorage() {
			if (noStorage) throw new Error("blocked");
			return { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
		},
		performance: { getEntriesByType: () => entries.map((name) => ({ name })) },
		fetch: (url, opts) => { calls.fetch.push([url, opts]); return hang ? new Promise(() => {}) : Promise.resolve({ ok: true }); },
		setTimeout: (f, ms) => { calls.timers.push([f, ms]); },
		addEventListener: (ev, f) => { if (ev === "load") onload = f; },
	};
	const doc = {
		getElementById: (id) => els[id] || null,
		querySelectorAll: () => [
			{ getAttribute: (a) => (a === "src" ? "js/ui.js?v=1" : null) },
			{ getAttribute: (a) => (a === "src" ? "js/boot.js?v=1" : null) },
			{ getAttribute: (a) => (a === "href" ? "style.css?v=1" : null) },
		],
	};
	return { win, doc, els, calls, store, load: () => onload() };
}

async function runBoot(page) {
	const src = await readFile(path.join(WEB, "js", "boot.js"), "utf8");
	vm.runInNewContext(src, { window: page.win, document: page.doc, URL, Promise });
	page.load();
	await new Promise((r) => setTimeout(r, 0));
}

test("boot.js: ui.js started -> nothing fetched, the retry mark cleared", async () => {
	const p = fakePage({ started: true, store: new Map([["ddm32-web-boot-retry", "1"]]) });
	await runBoot(p);
	assert.equal(p.calls.fetch.length, 0);
	assert.equal(p.calls.reload, 0);
	assert.equal(p.store.size, 0);
	assert.equal(p.els.nocache.hidden, true);
});

test("boot.js: ui.js did not start -> the page and its own files fetched past the cache, one reload", async () => {
	const p = fakePage({ entries: ["https://site.example/DDM32-Plus/js/env.js?v=1", "https://other.example/x.js", "https://site.example/DDM32-Plus/releases/index.json"] });
	await runBoot(p);
	assert.equal(p.calls.reload, 1);
	assert.equal(p.store.get("ddm32-web-boot-retry"), "1");
	assert.deepEqual(p.calls.fetch.map(([u]) => u), [
		"https://site.example/DDM32-Plus/",
		"https://site.example/DDM32-Plus/js/ui.js?v=1",
		"https://site.example/DDM32-Plus/js/boot.js?v=1",
		"https://site.example/DDM32-Plus/style.css?v=1",
		"https://site.example/DDM32-Plus/js/env.js?v=1",
	]);
	for (const [, o] of p.calls.fetch) assert.deepEqual({ ...o }, { cache: "reload", credentials: "same-origin", redirect: "error" });
	assert.equal(p.els.nocache.hidden, true);
});

test("boot.js: still not started after the reload, no storage, or a file: page -> the Ctrl+Shift+R line, no loop", async () => {
	for (const opts of [{ store: new Map([["ddm32-web-boot-retry", "1"]]) }, { noStorage: true }, { protocol: "file:" }]) {
		const p = fakePage(opts);
		await runBoot(p);
		assert.equal(p.calls.reload, 0, JSON.stringify(Object.keys(opts)));
		assert.equal(p.calls.fetch.length, 0);
		assert.equal(p.els.nocache.hidden, false);
	}
});

test("boot.js: a fetch that never settles still reloads (once) after 10 s", async () => {
	const p = fakePage({ hang: true });
	await runBoot(p);
	assert.equal(p.calls.reload, 0);
	assert.equal(p.calls.timers.length, 1);
	assert.equal(p.calls.timers[0][1], 10000);
	p.calls.timers[0][0]();
	p.calls.timers[0][0]();
	assert.equal(p.calls.reload, 1);
});

test("boot.js: storage that refuses the mark -> the hint, no reload", async () => {
	const p = fakePage();
	Object.defineProperty(p.win, "sessionStorage", { get: () => ({ getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => {} }) });
	await runBoot(p);
	assert.equal(p.calls.reload, 0);
	assert.equal(p.calls.fetch.length, 0);
	assert.equal(p.els.nocache.hidden, false);
});
