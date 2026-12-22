// SPDX-License-Identifier: GPL-3.0-or-later
// The published site from web/: index.html, style.css, js/*.js, assets/ and LICENSES/ copied into a site folder (the
// gh-pages work tree), with ?v=<version> added to every script, style and module import URL. A returning visitor then
// gets each deploy as one consistent set: a new deploy never reuses a cached (or cached failed) file of an older one,
// and every module of one deploy imports the others under the same URL (one module instance each). The page's checks
// are unchanged: the CSP allows 'self' URLs with a query, and the release files (releases/, from fetch_releases.mjs)
// are fetched with cache: "no-store" anyway. This tool does not touch releases/ or any other file in the site folder.
//
// The version is not a commit id but the first 16 hex digits of a SHA-256 over the page files (index.html, style.css,
// js/*.js): any change, committed or not, gives a new ?v, and the same files always give the same one. --out must be
// the gh-pages work tree (it must hold .nojekyll), so a wrong folder is never overwritten.
//
//   node web/tools/build_site.mjs --out ../ddm32-site

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("..", import.meta.url));
export const VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$/;

// every static import/export statement of a module (at a line start, so text in strings and comments is left alone):
// `import ... from "./x.js"`; a bare `import "./x.js"` and import() are refused
const STMT_RE = /^((?:import|export)\b[^;"']*?\bfrom\s*)"([^"]*)"/gm;

export function stampModule(name, src, version) {
	if (/\bimport\s*\(/.test(src) || /^\s*import\s*"/m.test(src)) throw new Error(`${name}: dynamic or bare import, cannot stamp`);
	const out = src.replace(STMT_RE, (m, head, spec) => {
		if (!spec.startsWith("./")) throw new Error(`${name}: import ${spec} not stamped`);
		if (!/^\.\/[a-z0-9-]+\.js$/.test(spec)) throw new Error(`${name}: unexpected import ${spec}`);
		return `${head}"${spec}?v=${version}"`;
	});
	// a multi-line import the pattern above missed would stay unstamped: refuse any import/export left without ?v=
	// (single-quoted specifiers included: the pattern above takes double quotes only)
	for (const m of out.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s*["']([^"']*)["']/gm)) {
		if (!m[1].endsWith(`.js?v=${version}`)) throw new Error(`${name}: import ${m[1]} not stamped`);
	}
	return out;
}

const HTML_URLS = [
	['<link rel="stylesheet" href="style.css">', (v) => `<link rel="stylesheet" href="style.css?v=${v}">`],
	['<script src="js/boot.js" defer></script>', (v) => `<script src="js/boot.js?v=${v}" defer></script>`],
	['<script type="module" src="js/ui.js"></script>', (v) => `<script type="module" src="js/ui.js?v=${v}"></script>`],
];

export function stampHtml(src, version) {
	let out = src;
	for (const [from, to] of HTML_URLS) {
		if (out.split(from).length !== 2) throw new Error(`index.html: expected exactly one ${from}`);
		out = out.replace(from, to(version));
	}
	const refs = [...out.matchAll(/\b(?:src|href)="([^"#:]+)"/g)].map((m) => m[1]);
	for (const r of refs) if (/\.(js|css)$/.test(r)) throw new Error(`index.html: ${r} not stamped`);
	return out;
}

// the content version of the page files in srcDir
export async function contentVersion(srcDir = WEB) {
	const h = createHash("sha256");
	const files = ["index.html", "style.css", ...(await readdir(path.join(srcDir, "js"))).filter((n) => n.endsWith(".js")).sort().map((n) => `js/${n}`)];
	for (const f of files) {
		const b = await readFile(path.join(srcDir, f));
		h.update(`${f}\0${b.length}\0`);
		h.update(b);
	}
	return h.digest("hex").slice(0, 16);
}

// writes the stamped site into outDir (an existing site folder holding .nojekyll); returns {version, written}
export async function buildSite({ outDir, srcDir = WEB, version }) {
	version ??= await contentVersion(srcDir);
	if (!VERSION_RE.test(version)) throw new Error("version must be 1-40 characters of [0-9A-Za-z._-]");
	const out = path.resolve(outDir);
	const src = path.resolve(srcDir);
	if (out === src || out.startsWith(src + path.sep)) throw new Error("--out must be outside web/");
	if (!existsSync(path.join(out, ".nojekyll"))) throw new Error("--out must be the site folder (it holds .nojekyll)");
	const written = [];
	await writeFile(path.join(out, "index.html"), stampHtml(await readFile(path.join(src, "index.html"), "utf8"), version));
	written.push("index.html");
	await writeFile(path.join(out, "style.css"), await readFile(path.join(src, "style.css")));
	written.push("style.css");
	// js/ is replaced as a whole: a module removed from web/js does not linger on the site
	await rm(path.join(out, "js"), { recursive: true, force: true });
	await mkdir(path.join(out, "js"));
	for (const n of (await readdir(path.join(src, "js"))).sort()) {
		if (!n.endsWith(".js")) continue;
		await writeFile(path.join(out, "js", n), stampModule(n, await readFile(path.join(src, "js", n), "utf8"), version));
		written.push(`js/${n}`);
	}
	for (const d of ["assets", "LICENSES"]) {
		await rm(path.join(out, d), { recursive: true, force: true });
		await cp(path.join(src, d), path.join(out, d), { recursive: true });
		written.push(`${d}/`);
	}
	return { version, written };
}

async function main(argv) {
	const arg = (name) => {
		const i = argv.indexOf(name);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	const outDir = arg("--out");
	if (!outDir) throw new Error("usage: node web/tools/build_site.mjs --out SITE_DIR");
	const { version, written } = await buildSite({ outDir });
	console.log(`site written to ${path.resolve(outDir)} (v=${version}): ${written.join(", ")}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main(process.argv.slice(2)).catch((e) => {
		console.error(e.message);
		process.exit(1);
	});
}
