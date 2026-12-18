// SPDX-License-Identifier: GPL-3.0-or-later
// The page's start-up cases (js/env.js): insecure context, file://, an old browser, no Web Serial, no WebCrypto
// Ed25519, the RAM monitor missing or damaged, and every state of the release list (missing, broken, unreachable,
// none valid, some left out, no zips). Each gives a Turkish and English line; the hand-picked files keep working
// whenever the browser can check signatures at all.

import { test } from "node:test";
import assert from "node:assert/strict";
import { LEVEL_PREFIX, ed25519Line, environmentChecks, monitorFailureLines, releaseLines } from "../js/env.js";
import { TEXTS, setLang, t } from "../js/i18n.js";
import { loadReleaseSet } from "../js/releases.js";
import { valueError } from "../js/errors.js";
import { verifySignature, setWebCryptoEd25519, hasWebCryptoEd25519 } from "../js/manifest.js";
import * as ed from "../js/ed25519.js";
import { TEST_SECRET } from "./helpers.js";

const GOOD = Object.freeze({ framed: false, secure: true, protocol: "https:", hostname: "example.org", serial: true, subtle: true, modern: true, chromium: true, picker: true });
const keys = (r) => r.lines.map((l) => l.key);

// every line names a text in both languages, with the parameters it uses
function texts(lines) {
	for (const l of lines) {
		if (l.error) continue;
		assert.ok(TEXTS[l.key], `unknown text ${l.key}`);
		for (const lang of ["tr", "en"]) {
			setLang(lang);
			assert.ok(!/\{\w+\}/.test(t(l.key, l.params)), `${l.key}.${lang} leaves a placeholder`);
		}
	}
	setLang("tr");
}

test("a suitable browser: connect and files on", () => {
	const r = environmentChecks(GOOD);
	assert.deepEqual([r.connect, r.files, r.stop], [true, true, false]);
	assert.deepEqual(keys(r), ["env_ok"]);
	texts(r.lines);
});

test("plain http on another host (insecure context): stops with the host named, nothing enabled", () => {
	for (const f of [{ ...GOOD, secure: false, protocol: "http:", hostname: "192.168.1.20", serial: false, subtle: false }, { ...GOOD, subtle: false }]) {
		const r = environmentChecks(f);
		assert.deepEqual([r.connect, r.files, r.stop], [false, false, true]);
		assert.deepEqual(keys(r), ["env_insecure"]);
		texts(r.lines);
	}
	setLang("en");
	const line = environmentChecks({ ...GOOD, secure: false, protocol: "http:", hostname: "192.168.1.20" }).lines[0];
	assert.match(t(line.key, line.params), /192\.168\.1\.20/);
	assert.match(t(line.key, line.params), /127\.0\.0\.1/);
	setLang("tr");
});

test("opened as a file, or inside another site's frame: stops", () => {
	assert.deepEqual(keys(environmentChecks({ ...GOOD, protocol: "file:", secure: true })), ["env_file"]);
	assert.deepEqual(keys(environmentChecks({ ...GOOD, framed: true })), ["env_framed"]);
	texts(environmentChecks({ ...GOOD, protocol: "file:" }).lines);
});

test("an old browser (missing language or stream features) stops before anything", () => {
	const r = environmentChecks({ ...GOOD, modern: false, serial: false });
	assert.deepEqual([r.connect, r.files, r.stop], [false, false, true]);
	assert.deepEqual(keys(r), ["env_old_browser"]);
	texts(r.lines);
});

test("no Web Serial: an old Chrome/Edge and another browser get their own text; the files still work", () => {
	const chrome = environmentChecks({ ...GOOD, serial: false });
	assert.deepEqual([chrome.connect, chrome.files, chrome.stop], [false, true, false]);
	assert.deepEqual(keys(chrome), ["env_old_serial", "env_files_only"]);
	const firefox = environmentChecks({ ...GOOD, serial: false, chromium: false, picker: false });
	assert.deepEqual(keys(firefox), ["env_no_serial", "env_files_only", "env_no_picker"]);
	texts([...chrome.lines, ...firefox.lines]);
});

test("WebCrypto Ed25519 missing: the page's own verifier still decides alone", async () => {
	assert.equal(ed25519Line(true).key, "env_ed25519_both");
	assert.equal(ed25519Line(false).key, "env_ed25519_own");
	texts([ed25519Line(true), ed25519Line(false)]);
	const data = new TextEncoder().encode("signed text");
	const pub = await ed.publicKey(TEST_SECRET);
	const sig = await ed.sign(TEST_SECRET, data);
	setWebCryptoEd25519(false);
	try {
		assert.equal(await hasWebCryptoEd25519(), false);
		assert.equal(await verifySignature(pub, data, sig), true);
		const bad = sig.slice();
		bad[0] ^= 1;
		assert.equal(await verifySignature(pub, data, bad), false);
	} finally {
		setWebCryptoEd25519(null);
	}
});

test("the RAM monitor missing or damaged: a clear line, the radio steps off", () => {
	const missing = monitorFailureLines(valueError("fetch_failed", "assets/ram-monitor.bin: HTTP 404", { path: "assets/ram-monitor.bin", status: 404 }));
	assert.deepEqual(missing.map((l) => l.key), ["monitor_missing"]);
	assert.equal(missing[0].params.detail, "HTTP 404");
	texts(missing);
	const offline = monitorFailureLines(new TypeError("Failed to fetch"));
	assert.equal(offline[0].params.detail, "Failed to fetch");
	const bad = monitorFailureLines(valueError("monitor_hash", "hash"));
	assert.equal(bad[0].error.code, "monitor_hash");
	assert.equal(bad[1].key, "monitor_bad");
	assert.ok(TEXTS.err_monitor_hash);
});

const fetcher = (files) => async (p) => {
	if (!(p in files)) throw valueError("fetch_failed", `${p}: HTTP 404`, { path: p, status: 404 });
	if (files[p] instanceof Error) throw files[p];
	return new TextEncoder().encode(files[p]);
};

test("the release list: missing, broken, unreachable; the page says to pick files by hand", async () => {
	const outcome = async (files) => {
		try {
			return releaseLines(await loadReleaseSet(fetcher(files)), null);
		} catch (e) {
			return releaseLines(null, e);
		}
	};
	assert.deepEqual((await outcome({})).map((l) => l.key), ["releases_missing"]);
	assert.deepEqual((await outcome({ "releases/index.json": "{not json" })).map((l) => l.key), ["releases_broken"]);
	assert.deepEqual((await outcome({ "releases/index.json": JSON.stringify({ format: "other" }) })).map((l) => l.key), ["releases_broken"]);
	assert.deepEqual((await outcome({ "releases/index.json": new TypeError("Failed to fetch") })).map((l) => l.key), ["releases_unreachable"]);
	const server = await outcome({ "releases/index.json": valueError("fetch_failed", "HTTP 500", { status: 500 }) });
	assert.deepEqual(server.map((l) => [l.key, l.params.detail]), [["releases_unreachable", "HTTP 500"]]);
	// a listed release whose manifest is gone is left out: none valid
	const gone = await outcome({ "releases/index.json": JSON.stringify({ format: "ddm32-web-releases/1", releases: [{ dir: "v9.9.9", schema: "current", zips: [] }] }) });
	assert.deepEqual(gone.map((l) => [l.key, l.params.k]), [["releases_none_valid", 1]]);
	assert.deepEqual((await outcome({ "releases/index.json": JSON.stringify({ format: "ddm32-web-releases/1", releases: [] }) })).map((l) => l.key), ["releases_empty"]);
	for (const lines of [await outcome({}), gone, server]) {
		texts(lines);
		for (const l of lines) for (const lang of ["tr", "en"]) assert.match(TEXTS[l.key][lang], /5\. ad[ıi]m|step 5/, `${l.key}.${lang} points to step 5`);
	}
});

test("the release list loaded: counts, some left out, no zips", () => {
	const set = (n, z, k) => ({ releases: Array.from({ length: n }, (_, i) => ({ zips: i < z ? ["a.zip"] : [] })), skipped: Array.from({ length: k }, () => ({})) });
	assert.deepEqual(releaseLines(set(3, 2, 0)).map((l) => l.key), ["releases_loaded"]);
	assert.deepEqual(releaseLines(set(3, 2, 0))[0].params, { n: 3, z: 2 });
	assert.deepEqual(releaseLines(set(3, 0, 1)).map((l) => l.key), ["releases_loaded", "releases_some_skipped", "releases_no_zips"]);
	texts(releaseLines(set(3, 0, 1)));
});

test("status levels are named in words, in both languages", () => {
	for (const k of Object.values(LEVEL_PREFIX)) assert.ok(TEXTS[k].tr.trim() && TEXTS[k].en.trim(), k);
	assert.deepEqual(Object.keys(LEVEL_PREFIX).sort(), ["danger", "error", "ok", "warning"]);
});
