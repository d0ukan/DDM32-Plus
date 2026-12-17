// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The RadioFoundry Authors
// Test helpers derived from RadioFoundry site/static/js/flasher/zip.js zip() and lz4.js encodeBlock() (pin dfbaf20c,
// MIT; full notice in LICENSES/RadioFoundry-MIT.txt): a zip writer for synthetic release packages (stored or deflated
// entries) and the greedy LZ4 block encoder the simulated radio uses. Tests only; never loaded by the page.

import { concat, crc32 } from "../js/bytes.js";

const enc = new TextEncoder();

async function streamBytes(bytes, transform) {
	const s = new Blob([bytes]).stream().pipeThrough(transform);
	return new Uint8Array(await new Response(s).arrayBuffer());
}

function header(fields) {
	const size = fields.reduce((a, [n]) => a + n, 0);
	const out = new Uint8Array(size);
	const v = new DataView(out.buffer);
	let o = 0;
	for (const [n, val] of fields) {
		if (n === 2) v.setUint16(o, val, true);
		else if (n === 4) v.setUint32(o, val, true);
		else out.set(val, o);
		o += n;
	}
	return out;
}

// entries: [{name, data: Uint8Array | string}] -> Uint8Array; deflate: compress members (as our release zips do)
export async function zip(entries, { deflate = true } = {}) {
	const local = [], central = [];
	let offset = 0;
	for (const e of entries) {
		const data = typeof e.data === "string" ? enc.encode(e.data) : e.data;
		const name = enc.encode(e.name);
		const crc = crc32(data);
		let body = data, method = 0;
		if (deflate) {
			body = await streamBytes(data, new CompressionStream("deflate-raw"));
			method = 8;
		}
		const lh = header([[4, 0x04034B50], [2, 20], [2, 0x0800], [2, method], [2, 0], [2, 0x5821], [4, crc],
			[4, body.length], [4, data.length], [2, name.length], [2, 0], [name.length, name]]);
		local.push(lh, body);
		central.push(header([[4, 0x02014B50], [2, 20], [2, 20], [2, 0x0800], [2, method], [2, 0], [2, 0x5821], [4, crc],
			[4, body.length], [4, data.length], [2, name.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, offset],
			[name.length, name]]));
		offset += lh.length + body.length;
	}
	const cd = concat(...central);
	const eocd = header([[4, 0x06054B50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, cd.length], [4, offset], [2, 0]]);
	return concat(...local, cd, eocd);
}

export function encodeBlock(src) {
	const out = [];
	const seen = new Map();
	let ip = 0, anchor = 0;
	const n = src.length;
	const ext = (v) => {
		while (v >= 255) {
			out.push(255);
			v -= 255;
		}
		out.push(v);
	};
	const literals = (from, to) => { for (let k = from; k < to; k++) out.push(src[k]); };
	while (n >= 13 && ip <= n - 12) {
		const key = (src[ip] | (src[ip + 1] << 8) | (src[ip + 2] << 16) | (src[ip + 3] << 24)) >>> 0;
		const ref = seen.get(key);
		seen.set(key, ip);
		if (ref !== undefined && ip - ref < 65536) {
			let ml = 4;
			while (ip + ml < n - 5 && src[ref + ml] === src[ip + ml]) ml++;
			const lit = ip - anchor;
			out.push((Math.min(lit, 15) << 4) | Math.min(ml - 4, 15));
			if (lit >= 15) ext(lit - 15);
			literals(anchor, ip);
			out.push((ip - ref) & 0xFF, (ip - ref) >> 8);
			if (ml - 4 >= 15) ext(ml - 19);
			ip += ml;
			anchor = ip;
			continue;
		}
		ip++;
	}
	const lit = n - anchor;
	out.push(Math.min(lit, 15) << 4);
	if (lit >= 15) ext(lit - 15);
	literals(anchor, n);
	return Uint8Array.from(out);
}
