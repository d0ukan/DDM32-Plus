// SPDX-License-Identifier: GPL-3.0-or-later
// Source checks on web/: only the write gate (install-gate.js) reaches the serial transport and builds or sends a write,
// erase, program, status or restart frame; only the transport writes to the port; the connection parameters live in
// link-config.js only; network use is limited to the site's own files; every error code has a Turkish and English
// text; every file carries its SPDX line.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEXTS, errorText, setLang } from "../js/i18n.js";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const JS = path.join(WEB, "js");

async function sources(dir) {
	const out = {};
	for (const n of await readdir(dir)) if (n.endsWith(".js") || n.endsWith(".mjs")) out[n] = await readFile(path.join(dir, n), "utf8");
	return out;
}
// the code without comments and strings is not needed: the checks look at code shapes that comments do not hold
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const GATE = "install-gate.js";
const importsOf = (src, mod) => {
	const out = [];
	for (const m of src.matchAll(new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*["']\\./${mod.replace(".", "\\.")}["']`, "g"))) out.push(...m[1].split(",").map((x) => x.trim()).filter(Boolean));
	return out;
};

test("only install-gate.js imports the serial transport or makes a gate; only transport.js touches the port's streams", async () => {
	const js = await sources(JS);
	for (const [n, s] of Object.entries(js)) {
		if (n !== GATE) {
			assert.ok(!/from\s+["']\.\/transport\.js["']/.test(s), `${n} imports transport.js`);
			assert.ok(!/new\s+(GatedPort|InstallGate)\b|InstallGate\.create/.test(code(s)), `${n} makes a gated port or a gate`);
		}
		if (n !== GATE && n !== "guard.js") assert.ok(!/\bReadOnlyGuard\b/.test(code(s)), `${n} uses the allow-list directly`);
		if (n !== "transport.js") {
			assert.ok(!/\.(writable|readable)\b/.test(code(s)), `${n} uses a port stream`);
			assert.ok(!/getWriter|navigator\.serial/.test(code(s)), `${n} reaches the serial API`);
		}
	}
	// what the other modules may take from the gate module: the page opens a port, the session runs the plan
	assert.deepEqual(importsOf(js["ui.js"], GATE).sort(), ["openGatedSerial", "requestCablePort", "serialErrorCode", "serialSupported"]);
	assert.deepEqual(importsOf(js["flow.js"], GATE).sort(), ["prepareInstall", "restartRadio", "runInstall"]);
	for (const [n, s] of Object.entries(js)) if (!["ui.js", "flow.js", GATE].includes(n)) assert.deepEqual(importsOf(s, GATE), [], `${n} imports the gate module`);
	// the connection parameters live in one place
	assert.ok(!/import/.test(code(js["link-config.js"])), "link-config.js is plain data");
	for (const [n, s] of Object.entries(js)) {
		if (n === "link-config.js") continue;
		const c = code(s);
		assert.ok(!/baudRate\s*:/.test(c), `${n} sets a baud rate`);
		assert.ok(!/dataTerminalReady|requestToSend/.test(c), `${n} sets the modem lines`);
		assert.ok(!/romRepeatMs\s*:|romAckMs\s*:|helloWithinMs\s*:/.test(c), `${n} has its own ROM timing`);
	}
	// the gate keeps its plan and the writer private: no export of the map of gates, no getter of the stream
	const gate = code(js[GATE]);
	assert.ok(!/export\s+(const|let|var)\s+GATES/.test(gate));
	assert.ok(!/export\s*\{[^}]*\bGATES\b/.test(gate));
	assert.ok(!/(this|port)\.(raw|stream|writer|gate)\s*=/.test(gate), "the gated port exposes its stream or gate");
});

test("write, erase, program, status, poke and restart frames are built and sent only in install-gate.js", async () => {
	const js = await sources(JS);
	for (const [n, raw] of Object.entries(js)) {
		if (n === GATE) continue;
		const s = code(raw);
		assert.ok(!/packet\(\s*(0x0?3|3|0x0?E|14|0x0?4|4|0x0?6|6|0x0?8|8)\s*[,)]/.test(s), `${n} builds a poke/write op`);
		assert.ok(!/\b(poke|eraseSector|programPage|writeEnable|writeSector|writeCmd|sendPlanned|readStatus|waitReady|restart|softReset|reset_chip)\s*\(/i.test(s), `${n} has a write helper`);
		assert.ok(!/\b(spiPacket|restartFrames|lastCheck|STATUS_FRAME|RESTART_REGISTERS|InstallGate|GATES)\b/.test(s), `${n} uses a write builder of the gate`);
		assert.ok(!/0x(11000000|1100005C|11000030|14010000|14010010|18007EF4|5ADA7200|54464F53)\b/i.test(s), `${n} names a restart register`);
		for (const m of s.matchAll(/\.spi\(\s*[^,]+,\s*Uint8Array\.of\(\s*(0x[0-9A-Fa-f]+)/g)) {
			assert.ok(["0x9F", "0x03"].includes(m[1].toUpperCase().replace("0X", "0x")), `${n} sends SPI command ${m[1]}`);
		}
	}
	const mon = code(js["monitor.js"]);
	assert.ok(/Uint8Array\.of\(0x9F\)/.test(mon));
	assert.ok(!/Uint8Array\.of\(\s*(0x06|0x05|0x20|0x02|0xD8|0x52|0xC7|0x60|0x01)\s*[,)]/.test(mon.replace(/Uint8Array\.of\(0x02, (op|0x18|0x1B)/g, "")), "monitor.js builds a flash write/status command");
	for (const op of ["0x03", "0x0E"]) assert.ok(!new RegExp(`OP_\\w+\\s*=\\s*${op}\\b`).test(mon), `monitor.js names op ${op}`);

	// inside the gate: only ops 0x05 (SPI) and 0x03 (the restart registers); only 06, 05, 20, 02; no data-chip selector;
	// no chip or block erase; every request it makes goes out with retries 0
	const gate = code(js[GATE]);
	const ops = [...gate.matchAll(/packet\(\s*(0x[0-9A-Fa-f]+|\d+)\s*,/g)].map((m) => Number(m[1]));
	assert.deepEqual([...new Set(ops)].sort(), [0x03, 0x05]);
	assert.ok(!/\bSSI_DATA\b|\b0x140A0000\b|\b0x12\b/i.test(gate), "the gate names the data chip's selector");
	assert.ok(!/\b0x(60|C7|D8|52|01|B9|AB)\b/i.test(gate), "the gate names another flash command");
	assert.match(gate, /WREN = 0x06, RDSR = 0x05, SE = 0x20, PP = 0x02/);
	const requests = gate.match(/\.request\(/g) || [];
	const zero = gate.match(/\.request\([^;]*\{\s*retries:\s*0\s*\}\)/g) || [];
	assert.ok(requests.length >= 3);
	assert.equal(zero.length, requests.length, "a request in the gate without retries 0");
	// write timing as tools.rs: erase 3 s, page program 1 s
	assert.match(gate, /eraseLimitMs: 3000, programLimitMs: 1000/);
});

// A name called but never declared or imported (a rename the page missed throws only in the browser, at that click)
const CALL_GLOBALS = new Set(("if for while switch catch function return typeof await new super import export async String Number Boolean Array " +
	"Object Math Date JSON Promise Error TypeError RangeError Uint8Array Uint32Array Uint16Array DataView ArrayBuffer Map Set WeakMap Symbol BigInt " +
	"parseInt parseFloat isNaN isFinite setTimeout clearTimeout setInterval clearInterval setImmediate queueMicrotask structuredClone fetch atob " +
	"btoa TextEncoder TextDecoder Blob URL encodeURIComponent decodeURIComponent console crypto performance navigator window document " +
	"requestAnimationFrame alert confirm DecompressionStream").split(" "));
function undeclaredCalls(raw) {
	const s = code(raw).replace(/`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
	const decl = new Set();
	const ids = (x) => [...(x || "").matchAll(/[A-Za-z_$][\w$]*/g)].map((m) => m[0]);
	for (const m of s.matchAll(/import\s*\{([^}]*)\}/g)) for (const x of m[1].split(",")) decl.add(x.trim().split(/\s+as\s+/).at(-1));
	for (const m of s.matchAll(/\b(?:function\*?|class)\s+([\w$]+)/g)) decl.add(m[1]);
	for (const m of s.matchAll(/\b(?:const|let|var)\s+([^=;]+?)\s*(?:=|;|\bof\b|\bin\b)/g)) ids(m[1]).forEach((x) => decl.add(x));
	for (const m of s.matchAll(/\(([^()]*)\)\s*=>|([\w$]+)\s*=>/g)) ids(m[1] || m[2]).forEach((x) => decl.add(x));
	for (const m of s.matchAll(/\bfunction\*?\s*[\w$]*\s*\(([^)]*)\)/g)) ids(m[1]).forEach((x) => decl.add(x));
	for (const m of s.matchAll(/^\s*(?:static\s+)?(?:async\s+)?([\w$]+)\s*\([^)]*\)\s*\{/gm)) decl.add(m[1]);
	for (const m of s.matchAll(/([\w$]+)\s*=(?![=>])/g)) decl.add(m[1]);
	const bad = new Set();
	for (const m of s.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) if (!decl.has(m[1]) && !CALL_GLOBALS.has(m[1])) bad.add(m[1]);
	return [...bad];
}

test("the page and the gate call only names they declare or import", async () => {
	const js = await sources(JS);
	for (const n of ["ui.js", "env.js", "install-gate.js", "guard.js", "image.js", "manifest.js", "package.js", "releases.js", "bytes.js"]) {
		assert.deepEqual(undeclaredCalls(js[n]), [], `${n} calls an undeclared name`);
	}
	// the check itself finds a missed rename
	assert.deepEqual(undeclaredCalls(`import { openGatedSerial } from "./install-gate.js";\nconst p = await openGuardedSerial(x);`), ["openGuardedSerial"]);
});

test("network: the page fetches only its own files; no telemetry", async () => {
	const js = await sources(JS);
	for (const [n, raw] of Object.entries(js)) {
		const s = code(raw);
		const fetches = s.match(/\bfetch\s*\(/g) || [];
		// releases.js: the site's own files; boot.js: the page's own files again past the cache, once, when ui.js did not start
		if (n === "releases.js" || n === "boot.js") assert.equal(fetches.length, 1);
		else assert.equal(fetches.length, 0, `${n} calls fetch`);
		assert.ok(!/https?:\/\//.test(s.replace(/`https:\/\/github\.com\/\$\{schema\.repo\}\/releases\/download\/`/g, "")), `${n} names a URL`);
		assert.ok(!/sendBeacon|XMLHttpRequest|WebSocket|EventSource|localStorage|document\.cookie/.test(s), `${n} sends or stores data`);
		// boot.js keeps one retry mark for the tab; no other file stores anything
		if (n !== "boot.js") assert.ok(!/sessionStorage|indexedDB/.test(s), `${n} stores data`);
	}
	const html = await readFile(path.join(WEB, "index.html"), "utf8");
	assert.ok(html.includes("connect-src 'self'"));
	// two scripts, both files: the module ui.js and the classic boot.js (no inline script)
	assert.deepEqual([...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]), ['<script src="js/boot.js" defer>', '<script type="module" src="js/ui.js">']);
});

test("every error code thrown in web/js has a Turkish and English text", async () => {
	const js = await sources(JS);
	const codes = new Set();
	for (const s of Object.values(js)) {
		for (const m of s.matchAll(/(?:new FlashError|frameError|dumpError|valueError|guardError|fail)\(\s*"([a-z0-9_]+)"/g)) codes.add(m[1]);
	}
	assert.ok(codes.size > 30, `${codes.size} codes found`);
	const missing = [...codes].filter((c) => !TEXTS[`err_${c}`]);
	assert.deepEqual(missing, []);
	for (const [k, v] of Object.entries(TEXTS)) {
		assert.ok(v.tr && v.en, `${k} lacks a language`);
		const ph = (x) => [...x.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
		assert.equal(ph(v.tr), ph(v.en), `${k}: placeholders differ`);
	}
	const html = await readFile(path.join(WEB, "index.html"), "utf8");
	for (const m of html.matchAll(/data-t="(\w+)"/g)) assert.ok(TEXTS[m[1]], `index.html uses unknown text ${m[1]}`);
	const ui = js["ui.js"];
	for (const m of ui.matchAll(/(?:say\("\w+",\s*|\bt\()"(\w+)"/g)) assert.ok(TEXTS[m[1]], `ui.js uses unknown text ${m[1]}`);
});

test("every source file carries an SPDX line; MIT-derived files say so", async () => {
	const files = [];
	for (const d of ["js", "test", "tools"]) for (const n of await readdir(path.join(WEB, d))) files.push(path.join(d, n));
	files.push("index.html", "style.css");
	const mit = ["js/bytes.js", "js/lz4.js", "js/zip.js", "test/zipwrite.js"];
	for (const f of files) {
		const head = (await readFile(path.join(WEB, f), "utf8")).split("\n").slice(0, 4).join("\n");
		assert.match(head, /SPDX-License-Identifier: (GPL-3\.0-or-later|MIT)/, f);
		if (mit.includes(f.replace(/\\/g, "/"))) assert.match(head, /SPDX-License-Identifier: MIT/, f);
	}
});

test("the page has the help block, the licence footer and no leftover development wording", async () => {
	const html = await readFile(path.join(WEB, "index.html"), "utf8");
	assert.match(html, /<details id="help">/);
	for (const k of ["help_does", "help_not", "help_browser", "help_port", "help_close", "help_entry", "help_front", "help_stop", "help_map", "help_official"]) {
		assert.ok(html.includes(`data-t="${k}"`), `help item ${k}`);
	}
	// the footer's licence links point at files that exist
	const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => h !== "style.css");
	assert.ok(links.includes("LICENSES/GPL-3.0-or-later.txt") && links.includes("LICENSES/RadioFoundry-MIT.txt"));
	for (const h of links) {
		assert.ok(!/^[a-z]+:/i.test(h), `${h} leaves the site`);
		await readFile(path.join(WEB, h));
	}
	for (const [k, v] of Object.entries(TEXTS)) {
		for (const l of ["tr", "en"]) assert.ok(!/\b(round|tur) ?[12]\b|TODO|lorem/i.test(v[l]), `${k}.${l} has development wording`);
	}
	// the buttons named inside texts are the buttons' own texts
	for (const l of ["tr", "en"]) {
		for (const b of ["btn_connect", "btn_radio_off", "btn_finish"]) {
			const name = TEXTS[b][l];
			const uses = Object.entries(TEXTS).filter(([k, v]) => k !== b && v[l].includes(`"${name}"`));
			assert.ok(uses.length >= 1, `no text names the ${b} button as "${name}"`);
		}
	}
});

test("frame-busting: the page stops at the very start when it runs inside another site's frame", async () => {
	const ui = code(await readFile(path.join(JS, "ui.js"), "utf8"));
	const body = ui.slice(ui.indexOf("async function start()"));
	const check = body.indexOf("window.top !== window.self");
	assert.ok(check > 0, "start() compares window.top with window.self");
	// before anything else of the start: before the port button can be enabled or a file is fetched
	for (const later of ["isSecureContext", "fetchSiteBytes", "enable(\"connect\""]) assert.ok(check < body.indexOf(later), `the frame check comes after ${later}`);
	assert.match(body.slice(check, body.indexOf("isSecureContext")), /say\("env", "env_framed", \{\}, "error"\);\s*return;/);
	assert.ok(TEXTS.env_framed.tr && TEXTS.env_framed.en);
});

test("guard_refused says nothing was written only when no write had started", () => {
	const e = { code: "guard_refused", params: { detail: "x" } };
	for (const l of ["tr", "en"]) {
		setLang(l);
		const before = errorText(e), after = errorText(e, { written: true });
		assert.equal(before, TEXTS.err_guard_refused[l].replace("{detail}", "x"));
		assert.equal(after, TEXTS.err_guard_refused_written[l].replace("{detail}", "x"));
		assert.ok(!/Nothing was written|Telsize yazılmadı/.test(after));
	}
	setLang("tr");
	// codes without a _written text are unchanged
	assert.equal(errorText({ code: "lost" }, { written: true }), TEXTS.err_lost.tr);
});

test("the Windows program is named by the Rust programmer's own labels (ddm32-gui i18n.rs), never the retired C# ones", async () => {
	const rust = await readFile(path.join(WEB, "..", "rust", "crates", "ddm32-gui", "src", "i18n.rs"), "utf8");
	const label = (key) => {
		const m = rust.match(new RegExp(`\\("${key}",\\s*"([^"]*)",\\s*"([^"]*)"\\)`));
		assert.ok(m, `i18n.rs has ${key}`);
		return { tr: m[1], en: m[2] };
	};
	const want = { home_update: label("home_update"), c_quick: label("c_quick"), c_none: label("c_none") };
	assert.equal(want.c_quick.tr, "Son yedeği kullan (hızlı güncelleme)");
	for (const k of ["help_stop", "recovery_written"]) {
		for (const l of ["tr", "en"]) for (const w of Object.values(want)) assert.ok(TEXTS[k][l].includes(`"${w[l]}"`), `${k}.${l} lacks "${w[l]}"`);
	}
	for (const k of ["write_warning", "recovery_unverified"]) {
		for (const l of ["tr", "en"]) for (const w of [want.home_update, want.c_quick]) assert.ok(TEXTS[k][l].includes(`"${w[l]}"`), `${k}.${l} lacks "${w[l]}"`);
	}
	const retired = /son yedeğini kullan|Yedeksiz yükle|önerilmez|Use my last backup|Install without backup \(not|canlı panel|live panel|"Yedek al"|"Back up"/i;
	for (const [k, v] of Object.entries(TEXTS)) for (const l of ["tr", "en"]) assert.ok(!retired.test(v[l]), `${k}.${l} names a C# program label`);
	const docs = [path.join(WEB, "README.md"), path.join(WEB, "..", "docs", "web-updater-radio-test.md"), path.join(JS, "i18n.js")];
	for (const f of docs) assert.ok(!retired.test(await readFile(f, "utf8")), `${path.basename(f)} names a C# program label`);
});

// ---- accessibility ---------------------------------------------------------------------------------------------------

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].slice(1).map((m) => [m[1], m[2] ?? ""]));
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((m) => attrs(m[0]));

test("accessibility: every input and select has a label; statuses are live regions; progress bars are named", async () => {
	const html = await readFile(path.join(WEB, "index.html"), "utf8");
	const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
	const labelled = new Set([...html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
	// an input wrapped in a <label> is labelled too
	for (const m of html.matchAll(/<label\b[^>]*>\s*<input\b[^>]*\bid="([^"]+)"/g)) labelled.add(m[1]);
	for (const el of [...tags(html, "input"), ...tags(html, "select")]) assert.ok(labelled.has(el.id), `#${el.id} has no label`);
	for (const f of labelled) assert.ok(ids.has(f), `a label points at missing #${f}`);
	const statuses = [...html.matchAll(/<div\b[^>]*class="status"[^>]*>/g)].map((m) => attrs(m[0]));
	assert.equal(statuses.length, 10);
	for (const s of statuses) assert.ok(s.role === "status" && s["aria-live"] === "polite", `#${s.id} is not a live region`);
	for (const id of ["recovery", "hidden"]) assert.match(html, new RegExp(`id="${id}"[^>]*role="alert"|role="alert"[^>]*id="${id}"`), `#${id} is not an alert`);
	const bars = tags(html, "progress");
	assert.equal(bars.length, 3);
	for (const p of bars) assert.ok(ids.has(p["aria-labelledby"]), `#${p.id} has no name`);
	const ui = code(await readFile(path.join(JS, "ui.js"), "utf8"));
	// progress goes through one helper that also sets the words for screen readers
	assert.ok(!/\bpr\.(value|max)\s*=/.test(ui.replace(/function setProgress[\s\S]*?\n\}/, "")), "a progress bar set without setProgress");
	assert.match(ui, /setAttribute\("aria-valuetext"/);
	// the log can be scrolled by keyboard
	assert.ok(tags(html, "pre").every((p) => p.tabindex === "0" && ids.has(p["aria-labelledby"])));
});

test("accessibility: buttons are real buttons, no positive tabindex, focus is visible", async () => {
	const html = await readFile(path.join(WEB, "index.html"), "utf8");
	for (const b of tags(html, "button")) assert.equal(b.type, "button", `#${b.id} is not type=button`);
	assert.ok(!/tabindex="[1-9]/.test(html), "a positive tabindex changes the focus order");
	assert.ok(!/onclick=|<div[^>]*role="button"/.test(html), "a clickable non-button");
	// the steps come in order in the document, so the tab order follows them
	const order = [...html.matchAll(/<section id="s(\d)"/g)].map((m) => Number(m[1]));
	assert.deepEqual(order, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
	const css = await readFile(path.join(WEB, "style.css"), "utf8");
	assert.match(css, /:focus-visible\s*\{[^}]*outline:\s*3px solid/);
	assert.ok(!/outline:\s*(none|0)\b/.test(css), "an outline is removed");
});

// WCAG relative luminance and contrast ratio
const lum = (hex) => {
	const h = hex.replace("#", "");
	const c = (h.length === 3 ? [...h].map((x) => x + x).join("") : h).match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("accessibility: the red warning, the write button and every status colour have contrast 4.5:1 or more", async () => {
	const css = await readFile(path.join(WEB, "style.css"), "utf8");
	const rule = (sel) => {
		const m = css.match(new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`));
		assert.ok(m, `style.css has ${sel}`);
		const get = (p) => m[2].match(new RegExp(`(?:^|;|\\s)${p}:\\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\\b`))?.[1];
		return { color: get("color"), background: get("background") };
	};
	const body = rule("body"), section = "#ffffff";
	const pairs = [
		[".warn", rule(".warn").color || body.color, rule(".warn").background],
		[".banner", body.color, rule(".banner").background],
		["button.danger", rule("button.danger").color, rule("button.danger").background],
		["button.danger:disabled", rule("button.danger:disabled").color, rule("button.danger:disabled").background],
		[".small", rule(".small").color, body.background],
		["footer", rule("footer").color, body.background],
		["header", rule("header").color, rule("header").background],
		["pre#log", rule("pre#log").color, rule("pre#log").background],
	];
	for (const lvl of ["ok", "info", "warning", "danger, .status .error"]) pairs.push([`.status .${lvl}`, rule(`.status .${lvl}`).color, section]);
	for (const [sel, fg, bg] of pairs) {
		assert.ok(fg && bg, `${sel}: colours not found`);
		assert.ok(contrast(fg, bg) >= 4.5, `${sel}: ${fg} on ${bg} is ${contrast(fg, bg).toFixed(2)}:1`);
	}
});

test("accessibility: the page language follows TR/EN; status levels are words, not colour alone", async () => {
	const ui = code(await readFile(path.join(JS, "ui.js"), "utf8"));
	const render = ui.slice(ui.indexOf("function renderTexts()"));
	assert.match(render, /document\.documentElement\.lang = getLang\(\)/);
	assert.match(render, /document\.title = t\("title"\)/);
	assert.match(render, /\$\("lang"\)\.lang = /);
	assert.match(ui, /LEVEL_PREFIX\[s\.level\]/);
	const html = await readFile(path.join(WEB, "index.html"), "utf8");
	assert.match(html, /<html lang="tr">/);
	// the static notice for a browser that cannot run the page is in both languages and is hidden at start
	assert.match(html, /<div id="nostart"[^>]*>\s*<p lang="tr">Sayfa başlamadı\.[\s\S]*?<p lang="en">The page did not start\.[\s\S]*?<div id="nocache" hidden>\s*<p lang="tr">[\s\S]*?<p lang="en">/);
	assert.match(ui.slice(ui.indexOf("async function start()")), /^[^]*?\$\("nostart"\)\.hidden = true;/);
	// the port button and the file picker start disabled: only the start checks enable them
	assert.match(html, /<button id="connect"[^>]*\bdisabled\b/);
	assert.match(html, /<input type="file" id="files"[^>]*\bdisabled\b/);
});
