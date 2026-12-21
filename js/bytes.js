// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The RadioFoundry Authors
// Derived from RadioFoundry site/static/js/flasher/bytes.js (pin dfbaf20c, MIT; full notice in
// LICENSES/RadioFoundry-MIT.txt). DDM32 Plus changes (also MIT, so the whole file stays MIT): big-endian
// helpers, sum8, hexSpaced, find, isBlank and a WebCrypto SHA-256 that works in browsers and in Node.
// Byte helpers shared by the web flasher modules. Runs in browsers and in Node (web/test).

export const hex = (n, width = 0) => "0x" + (n >>> 0).toString(16).toUpperCase().padStart(width, "0");

export function toHex(bytes) {
	let s = "";
	for (const b of bytes) s += b.toString(16).padStart(2, "0");
	return s;
}

export function fromHex(s) {
	if (s.length % 2 || /[^0-9a-fA-F]/.test(s)) throw new Error("not a hex string");
	const out = new Uint8Array(s.length / 2);
	for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(2 * i, 2), 16);
	return out;
}

export const hexSpaced = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(" ");

export async function sha256(bytes) {
	return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

export const u32le = (b, off) => (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
export const u32be = (b, off) => ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
export const u16le = (b, off) => b[off] | (b[off + 1] << 8);
export const u16be = (b, off) => (b[off] << 8) | b[off + 1];

export function le32(n) {
	return new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]);
}

export function be32(n) {
	return new Uint8Array([(n >>> 24) & 0xFF, (n >>> 16) & 0xFF, (n >>> 8) & 0xFF, n & 0xFF]);
}

export const be16 = (n) => new Uint8Array([(n >> 8) & 0xFF, n & 0xFF]);

export function concat(...parts) {
	const n = parts.reduce((a, p) => a + p.length, 0);
	const out = new Uint8Array(n);
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}

export function filled(n, value = 0xFF) {
	return new Uint8Array(n).fill(value);
}

export function equal(a, b) {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

export const isBlank = (b) => b.every((x) => x === 0xFF);

// The first index of pat in buf, or -1
export function find(buf, pat) {
	outer: for (let i = 0; i + pat.length <= buf.length; i++) {
		for (let k = 0; k < pat.length; k++) if (buf[i + k] !== pat[k]) continue outer;
		return i;
	}
	return -1;
}

// zlib.crc32(data, crc)
let crcTable = null;
export function crc32(bytes, crc = 0) {
	if (!crcTable) {
		crcTable = new Uint32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
			crcTable[n] = c >>> 0;
		}
	}
	crc = ~crc >>> 0;
	for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
	return ~crc >>> 0;
}

// The monitor's 8-bit checksum
export const sum8 = (b) => {
	let s = 0;
	for (const x of b) s = (s + x) & 0xFF;
	return s;
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const ascii = (bytes) => String.fromCharCode(...bytes);
