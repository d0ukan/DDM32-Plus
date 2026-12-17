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
	for (const n of ["ui.js", "install-gate.js", "guard.js", "image.js", "manifest.js", "package.js", "releases.js", "bytes.js"]) {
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
		if (n === "releases.js") assert.equal(fetches.length, 1);
		else assert.equal(fetches.length, 0, `${n} calls fetch`);
		assert.ok(!/https?:\/\//.test(s.replace(/`https:\/\/github\.com\/\$\{schema\.repo\}\/releases\/download\/`/g, "")), `${n} names a URL`);
		assert.ok(!/sendBeacon|XMLHttpRequest|WebSocket|EventSource|localStorage|document\.cookie/.test(s), `${n} sends or stores data`);
	}
	const html = await readFile(path.join(WEB, "index.html"), "utf8");
	assert.ok(html.includes("connect-src 'self'"));
	assert.ok(!/<script(?![^>]*src="js\/ui\.js")/.test(html));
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
