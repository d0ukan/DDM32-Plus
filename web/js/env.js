// SPDX-License-Identifier: GPL-3.0-or-later
// What the page can do in this browser and with the files the site holds, as status lines (i18n keys) and switches.
// Pure functions of plain facts, so that node tests cover every case: the page (ui.js) gathers the facts from
// window/navigator and shows the lines. Nothing here touches the port, the network or the write gate.

// The facts the page gathers at start:
//   framed: inside another site's frame; secure: window.isSecureContext; protocol, hostname: location's;
//   serial: Web Serial present; subtle: crypto.subtle present; modern: the newer language and stream features the
//   page uses (Array.prototype.at, DecompressionStream, Blob.stream); chromium: the browser says it is Chrome or Edge;
//   picker: showSaveFilePicker present.
// Returns {connect, files, lines: [{key, params, level}]}: whether the port button and the file picker may work.
export function environmentChecks(f) {
	const lines = [];
	if (f.framed) return { connect: false, files: false, stop: true, lines: [{ key: "env_framed", params: {}, level: "error" }] };
	if (f.protocol === "file:") {
		return { connect: false, files: false, stop: true, lines: [{ key: "env_file", params: {}, level: "error" }] };
	}
	if (!f.secure || !f.subtle) {
		// over plain http on another host the browser hides Web Serial and WebCrypto: nothing can be checked here
		return { connect: false, files: false, stop: true, lines: [{ key: "env_insecure", params: { host: f.hostname || "?" }, level: "error" }] };
	}
	if (!f.modern) {
		return { connect: false, files: false, stop: true, lines: [{ key: "env_old_browser", params: {}, level: "error" }] };
	}
	let connect = true;
	if (!f.serial) {
		lines.push({ key: f.chromium ? "env_old_serial" : "env_no_serial", params: {}, level: "error" });
		connect = false;
	}
	if (connect) lines.push({ key: "env_ok", params: {}, level: "ok" });
	else lines.push({ key: "env_files_only", params: {}, level: "info" });
	if (!f.picker) lines.push({ key: "env_no_picker", params: {}, level: "info" });
	return { connect, files: true, stop: false, lines };
}

// The browser's own Ed25519 (WebCrypto) is a second opinion; the page's own verifier always runs
export const ed25519Line = (webCrypto) => ({ key: webCrypto ? "env_ed25519_both" : "env_ed25519_own", params: {}, level: "info" });

// The pinned RAM monitor could not be had: the radio steps cannot run, checking files still can
export function monitorFailureLines(e) {
	if (e?.code === "monitor_hash" || e?.code === "monitor_image") return [{ error: e, level: "error" }, { key: "monitor_bad", params: {}, level: "error" }];
	return [{ key: "monitor_missing", params: { detail: e?.params?.status ? `HTTP ${e.params.status}` : e?.message || String(e) }, level: "error" }];
}

// The release list's outcome: a set ({releases, skipped}) or the error loading it. The page always works with
// hand-picked files; these lines say which case it is in.
export function releaseLines(set, error) {
	if (error) {
		if (error.code === "fetch_failed" && error.params?.status === 404) return [{ key: "releases_missing", params: {}, level: "warning" }];
		if (error.code === "index_invalid") return [{ key: "releases_broken", params: {}, level: "warning" }];
		return [{ key: "releases_unreachable", params: { detail: error.params?.status ? `HTTP ${error.params.status}` : error.message || String(error) }, level: "warning" }];
	}
	const n = set.releases.length, z = set.releases.reduce((a, r) => a + r.zips.length, 0), k = set.skipped.length;
	if (!n) return [{ key: k ? "releases_none_valid" : "releases_empty", params: { k }, level: "warning" }];
	const lines = [{ key: "releases_loaded", params: { n, z }, level: "ok" }];
	if (k) lines.push({ key: "releases_some_skipped", params: { k }, level: "warning" });
	if (!z) lines.push({ key: "releases_no_zips", params: {}, level: "info" });
	return lines;
}

// The words put before a status line, so that its level is not shown by colour alone
export const LEVEL_PREFIX = Object.freeze({ ok: "level_ok", warning: "level_warning", danger: "level_danger", error: "level_error" });
