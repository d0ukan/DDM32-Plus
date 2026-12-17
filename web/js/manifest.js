// SPDX-License-Identifier: GPL-3.0-or-later
// The signed DDM32 Plus release manifest in the browser, ported from rust/crates/ddm32-core/src/releases/
// (signed_manifest.rs, mod.rs, version.rs) and pc/ddm32_app/releases.py (the version warnings). The manifest file's
// exact bytes are signed with Ed25519; the .sig file holds the signature as 128 hex digits. The signature is checked
// before the JSON is parsed. Both schemas are read: ddm32-manifest/1 and the legacy ddm25-manifest/1 of v1.0.0-beta.1
// (listed and verified, used to recognise the installed build, never offered for install).
//
// Ed25519: our own BigInt port of the Rust verifier (ed25519.js) always runs; when the browser's WebCrypto has
// Ed25519 too, it must also accept. A signature passes only when every available verifier accepts it, so this page
// never accepts a signature the Rust/Python/C# programs refuse.

import { fromHex, sha256, toHex } from "./bytes.js";
import { valueError } from "./errors.js";
import * as ed from "./ed25519.js";

export const PUBLIC_KEY_HEX = "70fce9e822ac07f0787a991795b27ab7650f35dfc83bcd7ef0ad550fa675b411";
export const PUBLIC_KEY_ID = "dda8c4a85c4600df";
export const CURRENT = { name: "current", format: "ddm32-manifest/1", repo: "d0ukan/DDM32-Plus", manifestName: "ddm32-manifest.json", legacy: false };
export const LEGACY = { name: "legacy", format: "ddm25-manifest/1", repo: "d0ukan/DDM25-Plus", manifestName: "ddm25-manifest.json", legacy: true };
export const SCHEMAS = [CURRENT, LEGACY];
export const sigName = (schema) => `${schema.manifestName}.sig`;
export const urlPrefix = (schema) => `https://github.com/${schema.repo}/releases/download/`;

export const CHANNELS = ["beta", "stable"];
export const MAX_MANIFEST = 1 << 20;
export const MAX_SIG = 1024;
export const MAX_ASSET_SIZE = 512 << 20;
export const APP_START = 0xC000, CODEC_SLOT = 0xE8000;
export const REF_PACK_SCHEMA = 1, REF_PACK_MAX = 0x10000;

const err = (m) => valueError("manifest_invalid", m, { detail: m });
const need = (cond, what) => {
	if (!cond) throw err(`Manifest field invalid: ${what}`);
};

// The text a `^...$` pattern checks: Python's `$` also matches before one final newline
const body = (s) => (s.endsWith("\n") ? s.slice(0, -1) : s);
export const isHex64 = (s) => typeof s === "string" && /^[0-9a-f]{64}$/.test(body(s));
export const isSafeFileName = (s) => typeof s === "string" && /^[0-9A-Za-z][0-9A-Za-z._-]{0,120}$/.test(body(s)) && !body(s).includes("\n");

export async function keyId(keyBytes) {
	return (await sha256(keyBytes)).slice(0, 16);
}

// Python str.strip() whitespace for ASCII text
const pyStrip = (s) => s.replace(/^[\s\u001c-\u001f\u0085]+|[\s\u001c-\u001f\u0085]+$/g, "");

export function publicKeyBytes(hexKey = PUBLIC_KEY_HEX) {
	const t = pyStrip(hexKey).toLowerCase();
	if (!t) throw err("No release signing key is embedded in this program yet; nothing can be verified");
	if (!isHex64(t) || t.length !== 64) throw err("The embedded release public key is malformed");
	return fromHex(t);
}

// The 64 signature bytes from the .sig file's bytes (ASCII hex, surrounding whitespace allowed)
export function signatureFromBytes(bytes) {
	if (bytes.length > MAX_SIG) throw err("The manifest signature file is malformed");
	let s = "";
	for (const b of bytes) s += b < 0x80 ? String.fromCharCode(b) : "\uFFFD";
	s = pyStrip(s).toLowerCase();
	if (!/^[0-9a-f]{128}$/.test(s)) throw err("The manifest signature file is malformed");
	return fromHex(s);
}

// ---- Ed25519 verification ------------------------------------------------------------------------------------------

let webCryptoEd25519 = null;	// null: not tested yet; true / false after the feature test

export async function hasWebCryptoEd25519() {
	if (webCryptoEd25519 !== null) return webCryptoEd25519;
	try {
		await crypto.subtle.importKey("raw", publicKeyBytes(), { name: "Ed25519" }, false, ["verify"]);
		webCryptoEd25519 = true;
	} catch {
		webCryptoEd25519 = false;
	}
	return webCryptoEd25519;
}

// For the tests: force the WebCrypto path off (null: test again)
export function setWebCryptoEd25519(v) { webCryptoEd25519 = v; }

export async function verifySignature(keyBytes, data, sig) {
	const ours = await ed.verify(keyBytes, data, sig);
	if (!ours) return false;
	if (await hasWebCryptoEd25519()) {
		try {
			const k = await crypto.subtle.importKey("raw", keyBytes, { name: "Ed25519" }, false, ["verify"]);
			return await crypto.subtle.verify({ name: "Ed25519" }, k, sig, data);
		} catch {
			return false;
		}
	}
	return true;
}

// ---- JSON as Python's json.loads reads it, as far as the checks need -------------------------------------------------

const FLOAT = Symbol("float");

// Strict UTF-8, no BOM, nesting at most 1000; numbers written with '.', 'e' or 'E' are marked as floats where the
// browser gives the reviver the source text (JSON.parse source text access); elsewhere Number.isInteger decides
export function parseJson(data) {
	let text;
	try {
		text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
	} catch {
		return null;
	}
	if (text.startsWith("\uFEFF") || nesting(text) > 1000) return null;
	try {
		return JSON.parse(text, function (k, v, ctx) {
			if (typeof v === "number" && ctx && typeof ctx.source === "string" && /[.eE]/.test(ctx.source)) return { [FLOAT]: v };
			return v;
		});
	} catch {
		return null;
	}
}

function nesting(text) {
	let depth = 0, max = 0, inStr = false, esc = false;
	for (const c of text) {
		if (inStr) {
			if (esc) esc = false;
			else if (c === "\\") esc = true;
			else if (c === "\"") inStr = false;
			continue;
		}
		if (c === "\"") inStr = true;
		else if (c === "[" || c === "{") max = Math.max(max, ++depth);
		else if (c === "]" || c === "}") depth = Math.max(0, depth - 1);
	}
	return max;
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v) && !(FLOAT in v);
const get = (o, k) => (isObj(o) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const str = (v) => (typeof v === "string" ? v : undefined);

// The value when Python's json would give an int (a bool too when allowBool), else undefined
function pyInt(v, allowBool) {
	if (typeof v === "boolean") return allowBool ? (v ? 1 : 0) : undefined;
	if (typeof v === "number" && Number.isInteger(v)) return v;
	return undefined;
}

// ---- versions (version.rs) -----------------------------------------------------------------------------------------

// The digit zero of every Unicode Nd block outside ASCII (Unicode 15.1): Python's \d takes them (version.rs)
const UNICODE_DIGIT_ZEROS = [
	0x0660, 0x06F0, 0x07C0, 0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66, 0x0DE6, 0x0E50,
	0x0ED0, 0x0F20, 0x1040, 0x1090, 0x17E0, 0x1810, 0x1946, 0x19D0, 0x1A80, 0x1A90, 0x1B50, 0x1BB0, 0x1C40, 0x1C50,
	0xA620, 0xA8D0, 0xA900, 0xA9D0, 0xA9F0, 0xAA50, 0xABF0, 0xFF10, 0x104A0, 0x10D30, 0x11066, 0x110F0, 0x11136,
	0x111D0, 0x112F0, 0x11450, 0x114D0, 0x11650, 0x116C0, 0x11730, 0x118E0, 0x11950, 0x11C50, 0x11D50, 0x11DA0,
	0x11F50, 0x16A60, 0x16AC0, 0x16B50, 0x1D7CE, 0x1D7D8, 0x1D7E2, 0x1D7EC, 0x1D7F6, 0x1E140, 0x1E2F0, 0x1E4F0,
	0x1E950, 0x1FBF0,
];

function decimalValue(c) {
	const cp = c.codePointAt(0);
	if (cp >= 0x30 && cp <= 0x39) return cp - 0x30;
	if (cp < 0x80) return -1;
	for (const z of UNICODE_DIGIT_ZEROS) if (cp >= z && cp < z + 10) return cp - z;
	return -1;
}

// MAJOR.MINOR.PATCH[-PRERELEASE] (version.rs try_parse, Python's
// ^(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:-([0-9A-Za-z.-]{1,40}))?$ where $ also matches before a final "\n")
export function parseVersion(text) {
	const fail = () => valueError("version_invalid", `Bad version '${text}'`, { version: String(text) });
	if (typeof text !== "string") throw fail();
	const chars = [...body(text)];
	let i = 0;
	const nums = [0, 0, 0];
	for (let k = 0; k < 3; k++) {
		const start = i;
		let v = 0;
		while (i < chars.length && i - start < 5) {
			const d = decimalValue(chars[i]);
			if (d < 0) break;
			v = v * 10 + d;
			i++;
		}
		const n = i - start;
		if (n === 0 || n > 4) throw fail();
		nums[k] = v;
		if (k < 2) {
			if (i >= chars.length || chars[i] !== ".") throw fail();
			i++;
		}
	}
	let pre = null;
	if (i !== chars.length) {
		if (chars[i] !== "-") throw fail();
		const rest = chars.slice(i + 1);
		if (rest.length < 1 || rest.length > 40 || !rest.every((c) => /^[0-9A-Za-z.-]$/.test(c))) throw fail();
		pre = rest.join("");
	}
	const parts = pre === null ? [] : pre.split(".").map((s) => (/^[0-9]+$/.test(s) ? { n: BigInt(s) } : { t: s }));
	return { text, major: nums[0], minor: nums[1], patch: nums[2], pre, parts };
}

function cmpPart(a, b) {
	if ("n" in a && "n" in b) return a.n < b.n ? -1 : a.n > b.n ? 1 : 0;
	if ("n" in a) return -1;
	if ("n" in b) return 1;
	return a.t < b.t ? -1 : a.t > b.t ? 1 : 0;
}

export function compareVersions(x, y) {
	const a = typeof x === "string" ? parseVersion(x) : x, b = typeof y === "string" ? parseVersion(y) : y;
	for (const k of ["major", "minor", "patch"]) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
	const ta = a.pre === null ? 1 : 0, tb = b.pre === null ? 1 : 0;
	if (ta !== tb) return ta < tb ? -1 : 1;
	for (let i = 0; i < Math.min(a.parts.length, b.parts.length); i++) {
		const c = cmpPart(a.parts[i], b.parts[i]);
		if (c) return c;
	}
	return a.parts.length < b.parts.length ? -1 : a.parts.length > b.parts.length ? 1 : 0;
}

// ---- schema (signed_manifest.rs check_manifest) ---------------------------------------------------------------------

function asset(entry, w, schema) {
	need(isObj(entry), w);
	const version = str(get(entry, "version"));
	need(version !== undefined, `${w}.version`);
	parseVersion(version);
	const file = str(get(entry, "file"));
	need(file !== undefined && isSafeFileName(file) && !file.includes(".."), `${w}.file`);
	const url = str(get(entry, "url"));
	const prefix = urlPrefix(schema);
	need(url !== undefined && url.startsWith(prefix) && url.endsWith(`/${file}`) && !url.includes("..") && !url.includes("?") && !url.includes("#"), `${w}.url`);
	const sha = str(get(entry, "sha256"));
	need(isHex64(sha), `${w}.sha256`);
	const size = pyInt(get(entry, "size"), true);
	need(size !== undefined && size > 0 && size <= MAX_ASSET_SIZE, `${w}.size`);
	return { version, file, url, sha256: sha, size };
}

function checkRefPack(r, w, schema) {
	need(isObj(r), w);
	const sv = pyInt(get(r, "schema"), false);
	need(sv !== undefined && sv >= 1, `${w}.schema`);
	if (sv > REF_PACK_SCHEMA) return null;
	const a = asset(r, w, schema);
	need(a.size <= REF_PACK_MAX, `${w}.size`);
	const f = body(a.file);
	let refOk = false;
	if (f.startsWith("ddm32-ref-") && f.endsWith(".dpk")) {
		try { parseVersion(f.slice(10, -4)); refOk = true; } catch { refOk = false; }
	}
	need(refOk, `${w}.file`);
	const small = (name, lo, hi) => {
		const v = pyInt(get(r, name), false);
		need(v !== undefined && v >= lo && v <= hi, `${w}.${name}`);
		return v;
	};
	small("pack_type", 3, 3);
	small("pack_format", 1, 1);
	small("dir_version", 1, 255);
	const coord = str(get(r, "coord_crc"));
	need(coord !== undefined && /^0x[0-9a-f]{8}$/.test(body(coord)), `${w}.coord_crc`);
	const date = str(get(r, "date"));
	need(date !== undefined && /^[0-9]{8}$/.test(body(date)), `${w}.date`);
	const minf = str(get(r, "min_firmware"));
	need(minf !== undefined, `${w}.min_firmware`);
	parseVersion(minf);
	return a;
}

function appAsset(el, k, schema) {
	const a = asset(el, k, schema);
	const n = get(el, "notes");
	if (n !== undefined) need(isObj(n), `${k}.notes`);
	return a;
}

export function checkManifest(m, schema) {
	need(isObj(m) && str(get(m, "format")) === schema.format, "format");
	need(str(get(m, "repo")) === schema.repo, "repo");
	const release = str(get(m, "release"));
	need(release !== undefined && isSafeFileName(release), "release");
	const created = str(get(m, "created_utc"));
	need(created !== undefined, "created_utc");
	const fw = get(m, "firmware");
	need(Array.isArray(fw), "firmware");
	const seen = new Set();
	const firmware = fw.map((e, i) => {
		const w = `firmware[${i}]`;
		const a = asset(e, w, schema);
		const channel = str(get(e, "channel"));
		need(channel !== undefined && CHANNELS.includes(channel), `${w}.channel`);
		const appSha = str(get(e, "application_sha256"));
		need(isHex64(appSha), `${w}.application_sha256`);
		const appSize = pyInt(get(e, "application_size"), true);
		need(appSize !== undefined && appSize > 0 && appSize <= CODEC_SLOT - APP_START, `${w}.application_size`);
		const formats = ["settings_format", "codeplug_format"].map((name) => {
			const v = pyInt(get(e, name), false);
			need(v !== undefined && v >= 0 && v < 1 << 16, `${w}.${name}`);
			return v;
		});
		const minc = str(get(e, "min_compatible_version"));
		need(minc !== undefined, `${w}.min_compatible_version`);
		parseVersion(minc);
		const notes = get(e, "notes");
		need(isObj(notes) && str(get(notes, "tr")) !== undefined && str(get(notes, "en")) !== undefined, `${w}.notes`);
		need(!seen.has(a.version), `${w}.version (duplicate)`);
		seen.add(a.version);
		const rp = get(e, "ref_pack");
		if (rp !== undefined && rp !== null) {
			const r = checkRefPack(rp, `${w}.ref_pack`, schema);
			if (r) need(r.version === a.version, `${w}.ref_pack.version`);
		}
		return {
			...a,
			channel,
			application_sha256: appSha,
			application_size: appSize,
			settings_format: formats[0],
			codeplug_format: formats[1],
			min_compatible_version: minc,
			notes: { tr: notes.tr, en: notes.en },
		};
	});
	for (const k of ["app", "app_net"]) {
		const el = get(m, k);
		if (el !== undefined && el !== null) appAsset(el, k, schema);
	}
	const rs = get(m, "app_rs");
	if (rs !== undefined && rs !== null) {
		need(isObj(rs), "app_rs");
		for (const [platform, v] of Object.entries(rs)) {
			need(isSafeFileName(platform), "app_rs");
			appAsset(v, `app_rs.${platform}`, schema);
		}
	}
	return { schema: schema.name, legacy: schema.legacy, release, created_utc: created, firmware };
}

// The parsed manifest when the signature over data verifies with the key and the schema holds (verify_bytes)
export async function verifyManifest(data, sigBytes, schema = CURRENT, hexKey = PUBLIC_KEY_HEX) {
	const keyBytes = publicKeyBytes(hexKey);
	if (data.length > MAX_MANIFEST) throw err("Manifest too large or not bytes");
	const sig = signatureFromBytes(sigBytes);
	if (!(await verifySignature(keyBytes, data, sig))) throw valueError("manifest_signature", "Manifest signature is not valid");
	const doc = parseJson(data);
	if (doc === null) throw err("Signed manifest is not valid JSON");
	const m = checkManifest(doc, schema);
	m.manifestSha256 = await sha256(data);
	return m;
}

// ---- check 17: version and format warnings (pc/ddm32_app/releases.py compatibility warnings) ------------------------

// current: the manifest entry of the installed build (identifyBuild), or null; target: the chosen entry.
// [{level: "info" | "warn" | "danger", code, params}]; a "danger" needs a second confirmation (round 2)
export function compatibility(current, target) {
	const out = [];
	if (target.channel === "beta") out.push({ level: "warn", code: "compat_beta", params: {} });
	if (!current) {
		out.push({ level: "warn", code: "compat_unknown_current", params: {} });
		return out;
	}
	const c = compareVersions(target.version, current.version);
	if (c === 0) {
		out.push({ level: "info", code: "compat_same", params: { version: target.version } });
		return out;
	}
	if (c < 0) {
		out.push({ level: "warn", code: "compat_downgrade", params: { from: current.version, to: target.version } });
		if (target.settings_format < current.settings_format) out.push({ level: "danger", code: "compat_settings_back", params: { from: current.settings_format, to: target.settings_format } });
		if (target.codeplug_format < current.codeplug_format) out.push({ level: "danger", code: "compat_codeplug_back", params: { from: current.codeplug_format, to: target.codeplug_format } });
		if (compareVersions(target.version, current.min_compatible_version) < 0) {
			out.push({ level: "danger", code: "compat_min_version", params: { current: current.version, min: current.min_compatible_version, target: target.version } });
		}
	} else if (target.settings_format > current.settings_format || target.codeplug_format > current.codeplug_format) {
		out.push({ level: "info", code: "compat_format_up", params: {} });
	}
	return out;
}

export const needsSecondConfirm = (warnings) => warnings.some((w) => w.level === "danger");

export { toHex };
