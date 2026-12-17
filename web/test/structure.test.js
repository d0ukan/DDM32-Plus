// SPDX-License-Identifier: GPL-3.0-or-later
// Source checks on web/: only the guard reaches the serial transport, only the transport writes to the port, no
// builder of a write, erase, program, poke, restart or sector-write frame exists in round 1, network use is limited
// to the site's own files, every error code has a Turkish and English text, and every file carries its SPDX line.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEXTS } from "../js/i18n.js";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const JS = path.join(WEB, "js");

async function sources(dir) {
	const out = {};
	for (const n of await readdir(dir)) if (n.endsWith(".js") || n.endsWith(".mjs")) out[n] = await readFile(path.join(dir, n), "utf8");
	return out;
}
// the code without comments and strings is not needed: the checks look at code shapes that comments do not hold
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("only guard.js imports the serial transport; only transport.js touches the port's streams", async () => {
	const js = await sources(JS);
	for (const [n, s] of Object.entries(js)) {
		if (n !== "guard.js") assert.ok(!/from\s+["']\.\/transport\.js["']/.test(s), `${n} imports transport.js`);
		if (n !== "transport.js") {
			assert.ok(!/\.(writable|readable)\b/.test(code(s)), `${n} uses a port stream`);
			assert.ok(!/getWriter|navigator\.serial/.test(code(s)), `${n} reaches the serial API`);
		}
	}
});

test("no write, erase, program, status, poke, restart or sector-write frame is built anywhere in web/js", async () => {
	const js = await sources(JS);
	for (const [n, raw] of Object.entries(js)) {
		const s = code(raw);
		assert.ok(!/packet\(\s*(0x0?3|3|0x0?E|14|0x0?4|4|0x0?6|6|0x0?8|8)\s*[,)]/.test(s), `${n} builds a poke/write op`);
		assert.ok(!/\b(poke|eraseSector|programPage|writeEnable|writeSector|restart|softReset)\s*\(/i.test(s), `${n} has a write helper`);
		for (const m of s.matchAll(/\.spi\(\s*[^,]+,\s*Uint8Array\.of\(\s*(0x[0-9A-Fa-f]+)/g)) {
			assert.ok(["0x9F", "0x03"].includes(m[1].toUpperCase().replace("0X", "0x")), `${n} sends SPI command ${m[1]}`);
		}
	}
	const mon = code(js["monitor.js"]);
	assert.ok(/\.spi\(\s*memory,\s*Uint8Array\.of\(0x9F\)/.test(mon) || /Uint8Array\.of\(0x9F\)/.test(mon));
	assert.ok(!/Uint8Array\.of\(\s*(0x06|0x05|0x20|0x02|0xD8|0x52|0xC7|0x60|0x01)\s*[,)]/.test(mon.replace(/Uint8Array\.of\(0x02, (op|0x18|0x1B)/g, "")), "monitor.js builds a flash write/status command");
	for (const op of ["0x03", "0x0E"]) assert.ok(!new RegExp(`OP_\\w+\\s*=\\s*${op}\\b`).test(mon), `monitor.js names op ${op}`);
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
