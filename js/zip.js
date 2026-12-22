// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The RadioFoundry Authors
// Derived from RadioFoundry site/static/js/flasher/zip.js unzip() (pin dfbaf20c, MIT; full notice in
// LICENSES/RadioFoundry-MIT.txt). DDM32 Plus changes: bounds checks on every offset, a size limit per member checked
// before inflating and after, the local header signature, encrypted and zip64 entries refused, duplicate names refused.
// A small zip reader for release packages: stored or deflated entries (the browser's DecompressionStream
// "deflate-raw", Chrome 103+ and Node 18+). Every member's CRC-32 is checked.

import { crc32 } from "./bytes.js?v=229eac7a42ca01bf";
import { valueError } from "./errors.js?v=229eac7a42ca01bf";

export const MAX_ZIP = 64 << 20;
export const MAX_MEMBER = 64 << 20;	// rust releases/mod.rs MAX_PACKAGE_MEMBER

const bad = (m) => valueError("zip_invalid", m, { detail: m });

async function inflate(b, limit) {
	const s = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
	const reader = s.getReader();
	const parts = [];
	let n = 0;
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		n += value.length;
		if (n > limit) {
			await reader.cancel().catch(() => {});
			throw bad("A file in the package is too large");
		}
		parts.push(value);
	}
	const out = new Uint8Array(n);
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}

// Uint8Array -> Map(name -> Uint8Array)
export async function unzip(bytes, { maxMember = MAX_MEMBER } = {}) {
	if (bytes.length > MAX_ZIP) throw bad("The package is too large");
	if (bytes.length < 22) throw bad("not a zip file");
	const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const in_ = (off, n) => off >= 0 && off + n <= bytes.length;
	let e = bytes.length - 22;
	const stop = Math.max(0, bytes.length - 22 - 0xFFFF);
	while (e >= stop && v.getUint32(e, true) !== 0x06054B50) e--;
	if (e < stop) throw bad("not a zip file");
	const count = v.getUint16(e + 10, true);
	if (count === 0xFFFF || v.getUint32(e + 16, true) === 0xFFFFFFFF) throw bad("zip64 is not supported");
	let p = v.getUint32(e + 16, true);
	const out = new Map();
	const dec = new TextDecoder("utf-8", { fatal: false });
	for (let i = 0; i < count; i++) {
		if (!in_(p, 46) || v.getUint32(p, true) !== 0x02014B50) throw bad("damaged zip directory");
		const flags = v.getUint16(p + 8, true);
		const method = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true);
		const csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true);
		const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
		const lho = v.getUint32(p + 42, true);
		if (!in_(p + 46, nlen)) throw bad("damaged zip directory");
		const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
		if (flags & 1) throw bad(`${name}: encrypted entries are not supported`);
		if (usize > maxMember) throw bad("A file in the package is too large");
		if (out.has(name)) throw bad(`${name}: listed twice`);
		if (!in_(lho, 30) || v.getUint32(lho, true) !== 0x04034B50) throw bad(`${name}: damaged local header`);
		const dataAt = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true);
		if (!in_(dataAt, csize)) throw bad(`${name}: runs past the end of the file`);
		const body = bytes.subarray(dataAt, dataAt + csize);
		let data;
		if (method === 0) data = body.slice();
		else if (method === 8) data = await inflate(body, maxMember);
		else throw bad(`${name}: unsupported compression ${method}`);
		if (data.length !== usize) throw bad(`${name}: size differs from the zip directory`);
		if (crc32(data) !== crc) throw bad(`${name}: CRC mismatch, the file is damaged`);
		out.set(name, data);
		p += 46 + nlen + xlen + clen;
	}
	return out;
}
