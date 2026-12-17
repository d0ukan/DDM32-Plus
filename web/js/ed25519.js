// SPDX-License-Identifier: GPL-3.0-or-later
// Ed25519 (RFC 8032, PureEdDSA) in plain JavaScript BigInt: a line-by-line port of our Rust verifier
// (rust/crates/ddm32-core/src/crypto/ed25519.rs, itself a port of pc/radiotools/ed25519.py, the reference code of
// RFC 8032 section 6). It refuses what the Rust, Python and C# programs refuse: a non-canonical public key or R,
// s >= q, a wrong signature length; it uses the cofactorless equation. `verify` handles public data only, so timing
// does not matter; `sign` and `publicKey` exist for the tests (not constant-time, never used with a real secret).
// SHA-512 comes from WebCrypto (browsers and Node).

const P = (1n << 255n) - 19n;
const Q = (1n << 252n) + 27742317777372353535851937790883648493n;

const md = (x) => {
	const r = x % P;
	return r < 0n ? r + P : r;
};

function modPow(base, exp, m) {
	let r = 1n, b = ((base % m) + m) % m, e = exp;
	while (e > 0n) {
		if (e & 1n) r = (r * b) % m;
		b = (b * b) % m;
		e >>= 1n;
	}
	return r;
}

const inv = (x) => modPow(md(x), P - 2n, P);
const D = md(-121665n * inv(121666n));
const SQRT_M1 = modPow(2n, (P - 1n) / 4n, P);

function recoverX(y, sign) {
	if (y >= P) return null;
	const x2 = md((y * y - 1n) * inv(D * y * y + 1n));
	if (x2 === 0n) return sign ? null : 0n;
	let x = modPow(x2, (P + 3n) / 8n, P);
	if (md(x * x - x2) !== 0n) x = md(x * SQRT_M1);
	if (md(x * x - x2) !== 0n) return null;
	if (Number(x & 1n) !== sign) x = P - x;
	return x;
}

const GY = md(4n * inv(5n));
const GX = recoverX(GY, 0);
const G = { x: GX, y: GY, z: 1n, t: md(GX * GY) };

function add(p, q) {
	const a = md((p.y - p.x) * (q.y - q.x));
	const b = md((p.y + p.x) * (q.y + q.x));
	const c = md(2n * p.t * q.t * D);
	const dd = md(2n * p.z * q.z);
	const e = b - a, f = dd - c, g = dd + c, h = b + a;
	return { x: md(e * f), y: md(g * h), z: md(f * g), t: md(e * h) };
}

function mul(s, p) {
	let q = { x: 0n, y: 1n, z: 1n, t: 0n };
	while (s > 0n) {
		if (s & 1n) q = add(q, p);
		p = add(p, p);
		s >>= 1n;
	}
	return q;
}

const pointEqual = (p, q) => md(p.x * q.z - q.x * p.z) === 0n && md(p.y * q.z - q.y * p.z) === 0n;

function fromLittle(b) {
	let v = 0n;
	for (let i = b.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(b[i]);
	return v;
}

function toLittle32(v) {
	const out = new Uint8Array(32);
	for (let i = 0; i < 32; i++) {
		out[i] = Number(v & 0xFFn);
		v >>= 8n;
	}
	if (v) throw new Error("value too large");
	return out;
}

function compress(p) {
	const zi = inv(p.z);
	const x = md(p.x * zi), y = md(p.y * zi);
	return toLittle32(y | ((x & 1n) << 255n));
}

function decompress(s) {
	if (s.length !== 32) return null;
	let y = fromLittle(s);
	const sign = Number(y >> 255n);
	y &= (1n << 255n) - 1n;
	const x = recoverX(y, sign);
	if (x === null) return null;
	return { x, y, z: 1n, t: md(x * y) };
}

async function sha512(...parts) {
	const n = parts.reduce((a, p) => a + p.length, 0);
	const all = new Uint8Array(n);
	let o = 0;
	for (const p of parts) {
		all.set(p, o);
		o += p.length;
	}
	return new Uint8Array(await crypto.subtle.digest("SHA-512", all));
}

const sha512ModQ = async (...parts) => fromLittle(await sha512(...parts)) % Q;

// True only for a valid signature of msg by the 32-byte public key (Rust ed25519::verify); a key that is not
// 32 bytes throws
export async function verify(publicKey, msg, signature) {
	if (publicKey.length !== 32) throw new Error("Ed25519 public key must be 32 bytes");
	if (signature.length !== 64) return false;
	const a = decompress(publicKey);
	if (!a) return false;
	const rs = signature.subarray(0, 32);
	const r = decompress(rs);
	if (!r) return false;
	const s = fromLittle(signature.subarray(32));
	if (s >= Q) return false;
	const h = await sha512ModQ(rs, publicKey, msg);
	return pointEqual(mul(s, G), add(r, mul(h, a)));
}

async function expand(secret) {
	if (secret.length !== 32) throw new Error("Bad size of private key");
	const h = await sha512(secret);
	let a = fromLittle(h.subarray(0, 32));
	a &= (1n << 254n) - 8n;
	a |= 1n << 254n;
	return { a, prefix: h.subarray(32) };
}

// Tests only
export async function publicKey(secret) {
	const { a } = await expand(secret);
	return compress(mul(a, G));
}

// Tests only (not constant-time)
export async function sign(secret, msg) {
	const { a, prefix } = await expand(secret);
	const pub = compress(mul(a, G));
	const r = await sha512ModQ(prefix, msg);
	const rs = compress(mul(r, G));
	const h = await sha512ModQ(rs, pub, msg);
	const s = (r + h * a) % Q;
	const out = new Uint8Array(64);
	out.set(rs, 0);
	out.set(toLittle32(s), 32);
	return out;
}
