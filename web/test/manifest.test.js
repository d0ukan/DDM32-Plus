// SPDX-License-Identifier: GPL-3.0-or-later
// Ed25519 (RFC 8032 vectors, the Python results the Rust tests use, node:crypto as an independent implementation),
// the signed manifest (every Python manifest case with its exact error, the real published manifests in
// pc/dist/release-*/ with the embedded key, tampered copies), the version order and the check 17 warnings.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createPrivateKey, createPublicKey, sign as nodeSign, verify as nodeVerify } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fromHex, toHex } from "../js/bytes.js";
import * as ed from "../js/ed25519.js";
import {
	CURRENT, LEGACY, PUBLIC_KEY_HEX, PUBLIC_KEY_ID, compareVersions, compatibility, hasWebCryptoEd25519, keyId,
	needsSecondConfirm, parseVersion, setWebCryptoEd25519, verifyManifest, verifySignature,
} from "../js/manifest.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FIXTURES = `${ROOT}rust/tests/fixtures/python-results.json`;
const DIST = `${ROOT}pc/dist/`;

const RFC8032 = [
	["9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60", "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a", "",
		"e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"],
	["4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb", "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c", "72",
		"92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00"],
	["c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7", "fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025", "af82",
		"6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a"],
	["833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42", "ec172b93ad5e563bf4932c70e1245034c35467ef2efd4d64ebf819683467e2bf",
		"ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f",
		"dc2a4459e7369633a52b1bf277839a00201009a3efbf3ecb69bea2186c26b58909351fc9ac90b3ecfdfbc7c66431e0303dca179c138ac17ad9bef1177331a704"],
];

let pyCache = null;
async function python() {
	if (!pyCache) pyCache = JSON.parse(await readFile(FIXTURES, "utf8"));
	return pyCache;
}
const b64 = (s) => new Uint8Array(Buffer.from(s, "base64"));

const nodeKey = (secret) => createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(secret)]), format: "der", type: "pkcs8" });
const nodePub = (pub) => createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(pub)]), format: "der", type: "spki" });

test("Ed25519: RFC 8032 section 7.1 vectors (sign, public key, verify) and node:crypto agrees", async () => {
	for (const [sk, pk, msg, sig] of RFC8032) {
		assert.equal(toHex(await ed.publicKey(fromHex(sk))), pk);
		assert.equal(toHex(await ed.sign(fromHex(sk), fromHex(msg))), sig);
		assert.ok(await ed.verify(fromHex(pk), fromHex(msg), fromHex(sig)));
		assert.equal(nodeSign(null, Buffer.from(fromHex(msg)), nodeKey(fromHex(sk))).toString("hex"), sig);
	}
});

test("Ed25519: bad signatures are refused (as the Rust tests)", async () => {
	const [, pk, msg, sig] = RFC8032[2];
	const p = fromHex(pk), m = fromHex(msg), g = fromHex(sig);
	assert.equal(await ed.verify(p, Uint8Array.of(...m, 0), g), false);
	for (const i of [0, 31, 32, 63]) {
		const bad = g.slice();
		bad[i] ^= 1;
		assert.equal(await ed.verify(p, m, bad), false);
	}
	assert.equal(await ed.verify(p, m, g.subarray(0, 63)), false);
	await assert.rejects(ed.verify(p.subarray(0, 31), m, g));
	// s >= q (s + q has the same point equation in a lax verifier)
	const q = (1n << 252n) + 27742317777372353535851937790883648493n;
	let s = 0n;
	for (let i = 63; i >= 32; i--) s = (s << 8n) | BigInt(g[i]);
	const big = g.slice();
	let v = s + q;
	for (let i = 32; i < 64; i++) { big[i] = Number(v & 0xFFn); v >>= 8n; }
	assert.equal(await ed.verify(p, m, big), false);
});

test("Ed25519: the 36 Python signatures and the 16 Python verify answers", async () => {
	const py = await python();
	assert.equal(py.ed25519.sign.length, 36);
	for (const c of py.ed25519.sign) {
		assert.equal(toHex(await ed.publicKey(fromHex(c.secret))), c.public);
		assert.equal(toHex(await ed.sign(fromHex(c.secret), fromHex(c.msg))), c.sig);
		assert.ok(await ed.verify(fromHex(c.public), fromHex(c.msg), fromHex(c.sig)));
	}
	for (const c of py.ed25519.verify) {
		let ok;
		try { ok = await ed.verify(fromHex(c.public), fromHex(c.msg), fromHex(c.sig)); } catch { ok = false; }
		assert.equal(ok, c.ok, `case ${c.name}`);
		// the combined check (ours and WebCrypto) never accepts what Python refuses
		let both;
		try { both = c.public.length === 64 ? await verifySignature(fromHex(c.public), fromHex(c.msg), fromHex(c.sig)) : false; } catch { both = false; }
		assert.equal(both, c.ok, `case ${c.name} (combined)`);
	}
});

test("the embedded key and its id", async () => {
	assert.equal(await keyId(fromHex(PUBLIC_KEY_HEX)), PUBLIC_KEY_ID);
	const py = await python();
	assert.equal(py.release_public_key, PUBLIC_KEY_HEX);
	assert.equal(py.release_key_id, PUBLIC_KEY_ID);
	assert.ok(await hasWebCryptoEd25519(), "Node 24 WebCrypto has Ed25519");
});

async function checkCase(c) {
	const schema = c.schema === "legacy" ? LEGACY : CURRENT;
	const r = verifyManifest(b64(c.data), b64(c.sig), schema, c.key ?? PUBLIC_KEY_HEX);
	if (c.ok) {
		const m = await r;
		assert.equal(m.release, c.release, c.name);
		assert.deepEqual(m.firmware.map((f) => f.version), c.versions, c.name);
	} else {
		await assert.rejects(r, (e) => {
			assert.equal(e.message, c.error, `case '${c.name}'`);
			return true;
		});
	}
}

for (const webcrypto of [true, false]) {
	test(`every Python manifest case gives the same answer and error (WebCrypto Ed25519 ${webcrypto ? "on" : "off"})`, async () => {
		setWebCryptoEd25519(webcrypto ? null : false);
		try {
			const py = await python();
			assert.ok(py.manifests.length > 70);
			for (const c of py.manifests) await checkCase(c);
			for (const c of py.legacy) await checkCase(c);
		} finally {
			setWebCryptoEd25519(null);
		}
	});
}

async function distReleases() {
	if (!existsSync(DIST)) return [];
	const out = [];
	for (const d of (await readdir(DIST)).filter((n) => n.startsWith("release-")).sort()) {
		for (const schema of [CURRENT, LEGACY]) {
			const mp = `${DIST}${d}/${schema.manifestName}`;
			if (existsSync(mp) && existsSync(`${mp}.sig`)) out.push({ dir: d, schema, data: new Uint8Array(await readFile(mp)), sig: new Uint8Array(await readFile(`${mp}.sig`)) });
		}
	}
	return out;
}

test("the real published manifests (pc/dist/release-*) verify with the embedded key; tampered copies do not", async (t) => {
	const all = await distReleases();
	if (!all.length) {
		t.skip("pc/dist/release-* not present");
		return;
	}
	assert.ok(all.length >= 20, `found ${all.length}`);
	assert.ok(all.some((r) => r.schema === LEGACY));
	for (const webcrypto of [true, false]) {
		setWebCryptoEd25519(webcrypto ? null : false);
		try {
			for (const r of all) {
				const m = await verifyManifest(r.data, r.sig, r.schema);
				assert.ok(m.firmware.length >= 1, r.dir);
				// one byte changed in the manifest, the signature, or the other schema: refused
				const data = r.data.slice();
				data[data.length >> 1] ^= 0x01;
				await assert.rejects(verifyManifest(data, r.sig, r.schema), /signature is not valid/, r.dir);
				const sigText = new TextDecoder().decode(r.sig).trim();
				const flipped = (sigText[5] === "0" ? "1" : "0");
				const sig = new TextEncoder().encode(sigText.slice(0, 5) + flipped + sigText.slice(6));
				await assert.rejects(verifyManifest(r.data, sig, r.schema), /signature is not valid/, r.dir);
				await assert.rejects(verifyManifest(r.data, r.sig, r.schema === CURRENT ? LEGACY : CURRENT), /Manifest field invalid: format/, r.dir);
				// node:crypto agrees on the real signatures
				assert.ok(nodeVerify(null, Buffer.from(r.data), nodePub(fromHex(PUBLIC_KEY_HEX)), Buffer.from(fromHex(sigText))));
			}
		} finally {
			setWebCryptoEd25519(null);
		}
	}
});

test("versions: Python's valid, invalid and every pair's order (the fixture)", async () => {
	const { versions: v } = await python();
	for (const s of v.valid) parseVersion(s);
	for (const s of v.invalid) assert.throws(() => parseVersion(s), undefined, JSON.stringify(s));
	for (let i = 0; i < v.valid.length; i++) {
		for (let j = 0; j < v.valid.length; j++) assert.equal(compareVersions(v.valid[i], v.valid[j]), v.compare[i][j], `${v.valid[i]} vs ${v.valid[j]}`);
	}
});

test("check 17: compatibility warnings (releases.py rules)", () => {
	const e = (version, s = 1, c = 1, minc = "1.0.0", channel = "stable") => ({ version, settings_format: s, codeplug_format: c, min_compatible_version: minc, channel });
	assert.deepEqual(compatibility(e("1.0.0"), e("1.1.0")), []);
	assert.deepEqual(compatibility(e("1.1.0"), e("1.1.0")).map((w) => w.code), ["compat_same"]);
	assert.deepEqual(compatibility(null, e("1.1.0")).map((w) => w.code), ["compat_unknown_current"]);
	assert.deepEqual(compatibility(e("1.0.0"), e("1.1.0", 2, 1)).map((w) => w.code), ["compat_format_up"]);
	assert.deepEqual(compatibility(e("1.0.0"), e("1.1.0-beta.1", 1, 1, "1.0.0", "beta")).map((w) => w.code), ["compat_beta"]);
	const down = compatibility(e("1.2.0", 2, 3, "1.1.0"), e("1.0.0", 1, 1));
	assert.deepEqual(down.map((w) => w.code), ["compat_downgrade", "compat_settings_back", "compat_codeplug_back", "compat_min_version"]);
	assert.ok(needsSecondConfirm(down));
	const plain = compatibility(e("1.2.0", 1, 1, "1.0.0"), e("1.1.0"));
	assert.deepEqual(plain.map((w) => w.code), ["compat_downgrade"]);
	assert.equal(needsSecondConfirm(plain), false);
});
