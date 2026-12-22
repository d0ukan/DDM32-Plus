// SPDX-License-Identifier: GPL-3.0-or-later
// The page: one button per step, Turkish and English, a log the user can save. Connect, enter the loader, read twice,
// check, choose firmware, fix the plan, write and verify (a red warning, "I understand", a second confirmation, and an
// extra one for a downgrade), restart, finish. No network except the site's own files (the RAM monitor and
// releases/), no telemetry. All radio logic is in flow.js and the modules under it; this page never sees the port's
// writer or the write gate's plan (install-gate.js).

import { sha256, toHex } from "./bytes.js?v=229eac7a42ca01bf";
import { UpdateSession, recoveryKey } from "./flow.js?v=229eac7a42ca01bf";
import { LEVEL_PREFIX, ed25519Line, environmentChecks, monitorFailureLines, releaseLines } from "./env.js?v=229eac7a42ca01bf";
import { checkedMonitorImage } from "./guard.js?v=229eac7a42ca01bf";
import { openGatedSerial, requestCablePort, serialErrorCode, serialSupported } from "./install-gate.js?v=229eac7a42ca01bf";
import { errorText, getLang, has, setLang, t } from "./i18n.js?v=229eac7a42ca01bf";
import { ROM_TIMING } from "./link-config.js?v=229eac7a42ca01bf";
import { CURRENT, PUBLIC_KEY_ID, hasWebCryptoEd25519, sigName, verifyManifest } from "./manifest.js?v=229eac7a42ca01bf";
import { openPackage } from "./package.js?v=229eac7a42ca01bf";
import { fetchSiteBytes, loadReleaseSet } from "./releases.js?v=229eac7a42ca01bf";

const $ = (id) => document.getElementById(id);

const state = {
	monitor: null,		// the pinned monitor image
	releases: { releases: [], entries: [], skipped: [] },
	extraEntries: [],	// entries of hand-picked manifests (for check 6)
	port: null,
	session: null,
	live: null,
	liveSha: "",
	build: null,
	pkg: null,
	busy: false,
	writing: false,		// erase/program running: leaving the page now can leave the radio unable to start
	writesStarted: false,
	writesDone: false,	// every planned frame sent and every sector read back OK; the final check may still be open
	verified: false,
	restarted: false,
	prepared: null,
	recovery: null,		// the i18n key of the recovery text shown, if any
	wakeLock: null,
	logLines: [],
	status: {},			// step id -> [{key, params, level} | {text, level}]
};

// ---- log and status ------------------------------------------------------------------------------------------------

function log(line) {
	const ts = new Date().toISOString().slice(11, 23);
	state.logLines.push(`${ts} ${line}`);
	const el = $("log");
	el.textContent = state.logLines.join("\n");
	el.scrollTop = el.scrollHeight;
}

function say(step, key, params = {}, level = "info", { replace = false } = {}) {
	if (replace || !state.status[step]) state.status[step] = [];
	state.status[step].push({ key, params, level });
	renderStatus(step);
	if (key) log(`[${step}] ${t(key, resolve(params))}`);
}

// a parameter given as {tkey} is itself a text, rendered in the current language
const resolve = (params) => Object.fromEntries(Object.entries(params || {}).map(([k, v]) => [k, v && typeof v === "object" && "tkey" in v ? (v.tkey ? t(v.tkey) : "") : v]));

// whether the radio may already hold written sectors (the gate's frozen view, or what the run reported)
const writesStartedNow = () => !!(state.writesStarted || state.port?.guard?.writesStarted);

function sayError(step, e) {
	if (!state.status[step]) state.status[step] = [];
	state.status[step].push({ error: e, written: writesStartedNow() || !!e?.writesStarted, level: "error" });
	renderStatus(step);
	log(`[${step}] ERROR ${e?.code || ""}: ${e?.message || e}`);
}

function clearStatus(step) {
	state.status[step] = [];
	renderStatus(step);
}

function renderStatus(step) {
	const el = $(step);
	if (!el) return;
	el.replaceChildren(...(state.status[step] || []).map((s) => {
		const d = document.createElement("div");
		d.className = s.level;
		// the level in words too, not by colour alone (an error already starts with "Stopped:")
		const prefix = !s.error && LEVEL_PREFIX[s.level] ? t(LEVEL_PREFIX[s.level]) : "";
		d.textContent = prefix + (s.error ? t("error_prefix") + errorText(s.error, { written: s.written }) : s.notes ? notesText(s.notes) : s.text ?? t(s.key, resolve(s.params)));
		return d;
	}));
}

// "stable" / "beta" in the page's language
const channelText = (c) => (has(`channel_${c}`) ? t(`channel_${c}`) : c);
// a release's own notes, in the page's language (the other one when that is empty)
const notesText = (n) => (getLang() === "en" ? n.en || n.tr : n.tr || n.en) || "";

function renderTexts() {
	document.documentElement.lang = getLang();
	document.title = t("title");
	for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
	$("lang").textContent = t("lang_switch");
	// the button's own text is in the other language
	$("lang").lang = getLang() === "tr" ? "en" : "tr";
	for (const pr of document.querySelectorAll("progress")) setProgress(pr, pr.value, pr.max);
	$("keyid").textContent = t("key_id", { id: PUBLIC_KEY_ID });
	if (state.recovery) $("recoverytext").textContent = t(state.recovery);
	for (const step of Object.keys(state.status)) renderStatus(step);
	renderBundled();
}

// ---- busy, wake lock, hidden tab, leaving -------------------------------------------------------------------------

const BUTTONS = ["connect", "radiooff", "read", "check", "usebundled", "plan", "understood", "extra", "write", "restart", "finish", "files"];
const RADIO_STEPS = ["radiooff", "read", "check", "plan", "understood", "extra", "write", "restart", "finish"];

async function busy(on) {
	state.busy = on;
	for (const id of BUTTONS) $(id).disabled = on || $(id).dataset.enabled !== "1";
	if (on && "wakeLock" in navigator && !state.wakeLock) {
		try { state.wakeLock = await navigator.wakeLock.request("screen"); } catch { state.wakeLock = null; }
	}
	if (!on && state.wakeLock) {
		try { await state.wakeLock.release(); } catch { /* released */ }
		state.wakeLock = null;
	}
}

function enable(id, on = true) {
	$(id).dataset.enabled = on ? "1" : "0";
	$(id).disabled = !on || state.busy;
}

// A progress bar's value, also as words for screen readers ("45%")
function setProgress(pr, value, max = pr.max) {
	pr.max = max;
	pr.value = value;
	const pct = Math.floor((100 * value) / (max || 1));
	pr.setAttribute("aria-valuetext", t("progress_text", { pct }));
}

document.addEventListener("visibilitychange", async () => {
	if (document.hidden && state.busy) {
		$("hidden").hidden = false;
		log("WARNING: the tab went to the background during a radio step");
	}
	if (!document.hidden) {
		$("hidden").hidden = true;
		if (state.busy && !state.wakeLock && "wakeLock" in navigator) {
			try { state.wakeLock = await navigator.wakeLock.request("screen"); } catch { /* no lock */ }
		}
	}
});

window.addEventListener("beforeunload", (ev) => {
	if (state.busy || state.writing) {
		const text = t(state.writing ? "writing_leave" : "busy_leave");
		ev.preventDefault();
		ev.returnValue = text;
		return text;
	}
	return undefined;
});

// The recovery box: after the first write the radio may not start until it is reinstalled
function showRecovery(key) {
	state.recovery = key;
	$("recoverytext").textContent = t(key);
	$("recovery").hidden = false;
	log(`RECOVERY: ${t(key)}`);
}

// After a failed write or restart: the gate is locked; only closing the port (and a new connection) is left
// The recovery text for what is known now: the page's own state and the gate's frozen view
function currentRecovery() {
	const g = state.port?.guard;
	if (g?.writesStarted) state.writesStarted = true;
	if (g?.writesDone) state.writesDone = true;
	return recoveryKey({ restarted: state.restarted, verified: state.verified, writesDone: state.writesDone, writesStarted: state.writesStarted });
}

function afterWriteFailure(e) {
	if (e?.writesStarted) state.writesStarted = true;
	if (e?.writesDone) state.writesDone = true;
	if (e?.verified) state.verified = true;
	const key = currentRecovery();
	if (key) showRecovery(key);
	for (const id of RADIO_STEPS) enable(id, false);
	enable("finish", !!state.port);
	enable("connect", true);
}

// Runs a step with busy on; errors go to the step's status
async function step(stepId, fn) {
	await busy(true);
	try {
		await fn();
	} catch (e) {
		sayError(stepId, e);
		if (["st7", "st8"].includes(stepId)) {
			afterWriteFailure(e);
			if (!state.writesStarted && !state.verified) say(stepId, "power_cycle_after", {}, "warning");
			if (e?.code === "lost" || state.port?.isLost?.()) onLost();
		} else if (e?.code === "lost" || state.port?.isLost?.()) onLost();
		else if (state.session && ["st2", "st3"].includes(stepId)) {
			say(stepId, "power_cycle_after", {}, "warning");
			// the loader may already run (the guard then refuses a second load): start again from "connect", which
			// closes this port first
			if (state.port?.guard?.monitor) enable("radiooff", false);
			enable("connect", true);
		} else if (state.session && ["st4", "st6"].includes(stepId)) {
			// a refused check or plan: nothing was written, but the radio still waits in loader mode
			say(stepId, "stuck_hint", {}, "warning");
		}
	} finally {
		await busy(false);
	}
}

function onLost() {
	const key = currentRecovery();
	if (state.restarted) {
		// the radio restarted: the cable's end of the line closing is expected
	} else if (key) showRecovery(key);
	else say("st9", "lost_text", {}, "error");
	for (const id of RADIO_STEPS) enable(id, false);
	enable("connect", true);
	state.session = null;
	// release the port, so that a new connection can open it again
	const p = state.port;
	state.port = null;
	p?.close().catch(() => {});
}

// ---- startup ---------------------------------------------------------------------------------------------------------

async function start() {
	// the module runs: the static "the page did not start" notice goes
	$("nostart").hidden = true;
	renderTexts();
	// frame-busting: the page never runs inside another site's frame (that site could drive the clicks)
	let framed = true;
	try { framed = window.top !== window.self; } catch { framed = true; }
	if (framed) {
		say("env", "env_framed", {}, "error");
		return;
	}
	const env = environmentChecks({
		framed: false,
		secure: window.isSecureContext,
		protocol: location.protocol,
		hostname: location.hostname,
		serial: serialSupported(),
		subtle: !!globalThis.crypto?.subtle,
		modern: typeof Array.prototype.at === "function" && typeof DecompressionStream === "function" && typeof Blob.prototype.stream === "function",
		chromium: ["Chrome/", "Chromium/", "Edg/"].some((x) => (navigator.userAgent || "").includes(x)),
		picker: "showSaveFilePicker" in window,
	});
	for (const l of env.lines) say("env", l.key, l.params, l.level);
	if (env.stop) return;
	let ok = env.connect;
	say("env", ed25519Line(await hasWebCryptoEd25519()).key, {}, "info");
	try {
		state.monitor = await checkedMonitorImage(await fetchSiteBytes("assets/ram-monitor.bin"));
		say("env", "monitor_loaded", {}, "ok");
	} catch (e) {
		log(`monitor: ${e?.message || e}`);
		for (const l of monitorFailureLines(e)) {
			if (l.error) sayError("env", l.error);
			else say("env", l.key, l.params, l.level);
		}
		ok = false;
	}
	let set = null, failure = null;
	try {
		set = await loadReleaseSet(fetchSiteBytes, { log });
		state.releases = set;
	} catch (e) {
		failure = e;
		log(`releases: ${e?.message || e}`);
	}
	for (const l of releaseLines(set, failure)) say("env", l.key, l.params, l.level);
	renderBundled();
	enable("connect", ok);
	enable("files", env.files);
}

function renderBundled() {
	const sel = $("bundled");
	const items = state.releases.releases.flatMap((r) => r.manifest.firmware.filter((e) => r.zips.includes(e.file)).map((e) => ({ r, e })));
	sel.replaceChildren(...(items.length ? items : [null]).map((it, i) => {
		const o = document.createElement("option");
		o.value = String(i);
		o.textContent = it ? `${it.e.version} (${channelText(it.e.channel)}, ${it.r.manifest.created_utc.slice(0, 10)})` : t("no_bundled");
		return o;
	}));
	// preselect the newest stable release; a beta is offered but only chosen by hand
	const stable = items.findIndex((it) => it.e.channel !== "beta");
	if (stable > 0) sel.value = String(stable);
	sel.disabled = !items.length;
	state.bundledItems = items;
}

// ---- steps -------------------------------------------------------------------------------------------------------------

$("lang").addEventListener("click", () => {
	setLang(getLang() === "tr" ? "en" : "tr");
	renderTexts();
});

$("connect").addEventListener("click", () => step("st1", async () => {
	clearStatus("st1");
	if (state.port) {
		try { await state.port.close(); } catch { /* closed */ }
		state.port = null;
	}
	let serialPort;
	try {
		serialPort = await requestCablePort({ showAll: $("showall").checked });
	} catch (e) {
		throw Object.assign(e, { code: serialErrorCode(e) || e.code });
	}
	try {
		state.port = await openGatedSerial(serialPort, state.monitor, log);
	} catch (e) {
		throw Object.assign(e, { code: serialErrorCode(e) || e.code });
	}
	state.port.onLost((why) => {
		log(`connection lost: ${why}`);
		onLost();
	});
	state.session = new UpdateSession(state.port, state.monitor, { log });
	state.prepared = null;
	state.writesStarted = state.writesDone = state.verified = state.restarted = false;
	state.recovery = null;
	$("recovery").hidden = true;
	for (const id of ["st2", "st3", "st4", "st5", "st6", "st7", "st8", "st9"]) clearStatus(id);
	say("st1", "connected", {}, "ok");
	enable("radiooff", true);
	enable("connect", false);
}));

$("radiooff").addEventListener("click", () => step("st2", async () => {
	clearStatus("st2");
	say("st2", "now_power_on", {}, "warning");
	const pr = $("pr2");
	pr.hidden = false;
	await state.session.enter({
		waitMs: ROM_TIMING.entryWaitMs,
		onProgress: (done, total) => setProgress(pr, done, total),
	});
	const { clockHz } = await state.session.configure();
	const chips = await state.session.identifyChips();
	say("st2", "monitor_ready", { mhz: (clockHz / 1e6).toFixed(0), prog: chips.progmem, data: chips.q128 }, "ok");
	enable("radiooff", false);
	enable("read", true);
	enable("finish", true);
}));

$("read").addEventListener("click", () => step("st3", async () => {
	clearStatus("st3");
	const pr = $("pr3");
	pr.hidden = false;
	setProgress(pr, 0, 3);
	let last = -1;
	const { live, sha256: sha } = await state.session.readProgramTwice((pass, done, total) => {
		setProgress(pr, pass - 1 + done / total);
		const pct = Math.floor((done * 100) / total);
		if (Math.floor(pct / 25) !== last) {
			last = Math.floor(pct / 25);
			log(t("reading", { pass, pct }));
		}
	});
	state.live = live;
	state.liveSha = sha;
	say("st3", "read_ok", { sha }, "ok");
	const data = await state.session.dataCrcs((done, total) => setProgress(pr, 2 + done / total));
	say("st3", "data_ok", { sha: data.sha256.slice(0, 16) }, "ok");
	enable("save", true);
	enable("read", false);
	enable("check", true);
}));

$("save").addEventListener("click", async () => {
	if (!state.live) return;
	const d = new Date();
	const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
	const name = `ddm32-program-flash-${stamp}.bin`;
	try {
		await saveBytes(name, state.live, "application/octet-stream", ".bin");
		say("st3", "saved", { name }, "ok");
		log(`saved read: ${name}, SHA-256 ${state.liveSha}`);
	} catch (e) {
		if (e?.name !== "AbortError") sayError("st3", e);
	}
});

async function saveBytes(name, bytes, type, ext) {
	if ("showSaveFilePicker" in window) {
		const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: name, accept: { [type]: [ext] } }] });
		const w = await h.createWritable();
		await w.write(bytes);
		await w.close();
		return;
	}
	const url = URL.createObjectURL(new Blob([bytes], { type }));
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10000);
}

$("check").addEventListener("click", () => step("st4", async () => {
	clearStatus("st4");
	const r = await state.session.checkInstalled([...state.releases.entries, ...state.extraEntries]);
	state.build = r.build;
	// the firmware version ("1.2.3"), not a release tag such as "v1.2.3-app3.2.1"
	say("st4", "check_ok", { tag: r.slotTag, version: r.build.version }, "ok");
	if (r.build.release) log(`installed build listed in signed release ${r.build.release}`);
	enable("usebundled", !!state.bundledItems?.length);
	updatePlanButton();
}));

function updatePlanButton() {
	enable("plan", !!(state.build && state.pkg && !state.prepared));
}

async function chooseTarget(open) {
	clearStatus("st5");
	clearStatus("st6");
	state.pkg = null;
	const pkg = await open();
	state.pkg = pkg;
	say("st5", "target_ok", { version: pkg.entry.version, channel: has(`channel_${pkg.entry.channel}`) ? { tkey: `channel_${pkg.entry.channel}` } : pkg.entry.channel, sha: pkg.entry.application_sha256.slice(0, 16) }, "ok");
	if (notesText(pkg.entry.notes || {})) state.status.st5.push({ notes: pkg.entry.notes, level: "info" });
	renderStatus("st5");
	updatePlanButton();
}

$("usebundled").addEventListener("click", () => step("st5", async () => {
	const it = state.bundledItems[Number($("bundled").value)];
	if (!it) return;
	await chooseTarget(async () => openPackage({
		zipBytes: await fetchSiteBytes(`releases/${it.r.dir}/${it.e.file}`),
		manifestBytes: it.r.manifestBytes,
		sigBytes: it.r.sigBytes,
	}));
}));

$("files").addEventListener("change", () => step("st5", async () => {
	// a new pick replaces the earlier choice, also when it fails
	state.pkg = null;
	clearStatus("st5");
	clearStatus("st6");
	updatePlanButton();
	const files = [...$("files").files];
	const by = (pred) => files.find(pred);
	const zipF = by((f) => f.name.toLowerCase().endsWith(".zip"));
	const manF = by((f) => f.name === CURRENT.manifestName);
	const sigF = by((f) => f.name === sigName(CURRENT));
	if (!manF || !sigF) {
		say("st5", "manual_need", {}, "warning", { replace: true });
		return;
	}
	const read = async (f) => new Uint8Array(await f.arrayBuffer());
	const manifestBytes = await read(manF), sigBytes = await read(sigF);
	// the hand-picked manifest also counts for recognising the installed build (check 6)
	const m = await verifyManifest(manifestBytes, sigBytes, CURRENT);
	for (const e of m.firmware) if (!state.extraEntries.some((x) => x.application_sha256 === e.application_sha256)) state.extraEntries.push({ ...e, release: m.release, legacy: false });
	say("st5", "manual_added", { release: m.release }, "info", { replace: true });
	if (!zipF) return;
	await chooseTarget(async () => openPackage({ zipBytes: await read(zipF), manifestBytes, sigBytes }));
}));

$("plan").addEventListener("click", () => step("st6", async () => {
	clearStatus("st6");
	const p = await state.session.prepare(state.pkg);
	state.prepared = p;
	const plan = p.plan;
	for (const w of p.warnings) say("st6", w.code, w.params, w.level === "danger" ? "danger" : w.level === "warn" ? "warning" : "info");
	if (!plan.changedSectors) {
		say("st6", "plan_none", {}, "ok");
	} else {
		const h = (x) => x.toString(16).toUpperCase();
		say("st6", "plan_summary", { n: plan.sectors.length, first: h(plan.sectors[0]), last: h(plan.sectors.at(-1)), boot: { tkey: plan.bootAreaUnchanged ? "yes" : "no" }, slot: { tkey: plan.codecSlotUnchanged ? "yes" : "no" } }, "info");
		if (plan.entrySectorForced) say("st6", "plan_forced", {}, "info");
		say("st6", "plan_order", {}, "info");
		log(`plan: ${plan.steps.map((x) => `${x.op} 0x${h(x.addr)}`).join(", ")}`);
	}
	say("st6", "plan_target", { sha: plan.targetSha256 }, "info");
	say("st6", "plan_fixed", {}, "warning");
	// the plan is fixed once: no other firmware in this connection
	for (const id of ["plan", "usebundled", "files"]) enable(id, false);
	$("extrabox").hidden = !p.needsExtra;
	$("understood").checked = false;
	$("extra").checked = false;
	enable("understood", true);
	enable("extra", p.needsExtra);
	updateWriteButton();
}));

function updateWriteButton() {
	const p = state.prepared;
	enable("write", !!(p && !state.writesStarted && !state.verified && $("understood").checked && (!p.needsExtra || $("extra").checked)));
}

$("understood").addEventListener("change", updateWriteButton);
$("extra").addEventListener("change", updateWriteButton);

$("write").addEventListener("click", async () => {
	const p = state.prepared;
	if (!p || state.busy || !$("understood").checked || (p.needsExtra && !$("extra").checked)) return;
	// the second confirmation, after the red warning and the "I understand" box
	const confirmed = window.confirm(t("write_confirm", { version: p.entry.version, n: p.plan.sectors.length }));
	if (!confirmed) {
		say("st7", "write_cancelled", {}, "info", { replace: true });
		return;
	}
	await step("st7", async () => {
		clearStatus("st7");
		for (const id of ["understood", "extra", "write"]) enable(id, false);
		const pr = $("pr7");
		pr.hidden = false;
		setProgress(pr, 0, 3);
		let last = "";
		state.writing = true;
		try {
			const receipt = await state.session.install({ understood: $("understood").checked, confirmed, extra: $("extra").checked }, {
				onProgress: (phase, done, total) => {
					if (phase === "write") state.writesStarted = true;
					else state.writing = false;
					const base = phase === "write" ? 0 : phase === "verify" ? 1 : 2;
					setProgress(pr, base + (total ? done / total : 1));
					const mark = `${phase}${Math.floor((done * 10) / (total || 1))}`;
					if (mark !== last) {
						last = mark;
						if (phase === "write") log(t("writing", { done, total }));
					}
				},
			});
			state.verified = true;
			say("st7", p.plan.changedSectors ? "write_ok" : "write_none", {}, "ok");
			say("st7", "verify_ok", { sha: receipt.afterSha256 }, "ok");
			enable("restart", true);
			enable("finish", true);
		} finally {
			state.writing = false;
		}
	});
});

$("restart").addEventListener("click", () => step("st8", async () => {
	clearStatus("st8");
	enable("restart", false);
	await state.session.restartRadio();
	state.restarted = true;
	say("st8", "restart_ok", {}, "ok");
	say("st8", "map_pack_note", {}, "warning");
	enable("finish", true);
}));

$("finish").addEventListener("click", () => step("st9", async () => {
	// read the gate's view before the port closes
	const key = currentRecovery();
	if (state.port) await state.port.close();
	state.port = null;
	state.session = null;
	for (const id of RADIO_STEPS) enable(id, false);
	enable("connect", true);
	if (state.restarted) say("st9", "finish_after_restart", {}, "ok", { replace: true });
	else if (state.verified) {
		say("st9", "finish_after_verify", {}, "ok", { replace: true });
		say("st9", "map_pack_note", {}, "warning");
	} else if (key) showRecovery(key);
	else say("st9", "finish_text", {}, "ok", { replace: true });
}));

$("savelog").addEventListener("click", async () => {
	const text = state.logLines.join("\n") + "\n";
	const name = `ddm32-web-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "")}.txt`;
	try {
		await saveBytes(name, new TextEncoder().encode(text), "text/plain", ".txt");
	} catch (e) {
		if (e?.name !== "AbortError") log(`log not saved: ${e.message}`);
	}
});

// keep the hash helpers reachable for the log of a saved read
export { sha256, toHex };

start().catch((e) => {
	log(`start failed: ${e?.message || e}`);
	enable("connect", false);
	say("env", "env_start_failed", {}, "error");
});
