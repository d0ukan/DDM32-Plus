// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The RadioFoundry Authors
// Derived from RadioFoundry site/static/js/flasher/lz4.js (pin dfbaf20c, MIT; full notice in
// LICENSES/RadioFoundry-MIT.txt), itself a port of lz4_block() in stub/stubtool.py. DDM32 Plus change: returns null
// for a corrupt block (as rust/crates/ddm32-core/src/radio/monitor.rs lz4_block) instead of throwing. The encoder used by
// the simulated radio lives in web/test/lz4enc.js.

// One LZ4 block decoded to exactly `size` bytes, or null when it is corrupt or decodes to another size
export function decodeBlock(src, size) {
	const out = new Uint8Array(size);
	let i = 0, o = 0;
	const n = src.length;
	const ext = (v) => {
		for (;;) {
			if (i >= n) return -1;
			const b = src[i++];
			v += b;
			if (b !== 255) return v;
		}
	};
	while (i < n) {
		const tok = src[i++];
		let lit = tok >> 4;
		if (lit === 15) lit = ext(lit);
		if (lit < 0 || i + lit > n || o + lit > size) return null;
		out.set(src.subarray(i, i + lit), o);
		i += lit;
		o += lit;
		if (i >= n) break;
		if (i + 2 > n) return null;
		const off = src[i] | (src[i + 1] << 8);
		i += 2;
		let ml = tok & 15;
		if (ml === 15) ml = ext(ml);
		if (ml < 0) return null;
		ml += 4;
		if (off === 0 || off > o || o + ml > size) return null;
		for (let k = 0; k < ml; k++, o++) out[o] = out[o - off];
	}
	return o === size ? out : null;
}
