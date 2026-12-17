// SPDX-License-Identifier: GPL-3.0-or-later
// The Web Serial transport against a mock SerialPort (no real port): open options and signals, the writer held for
// the transport's whole life (nothing else in the page can write to the port), close releasing both streams; and the
// GatedPort's read-only view of its gate.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ROM_REPLY } from "../js/guard.js";
import { GatedPort, InstallGate } from "../js/install-gate.js";
import { SerialTransport } from "../js/transport.js";
import { monitorImage } from "./session.js";

// A SerialPort as Chrome's Web Serial shows it: open(), setSignals(), close() and the two streams
class MockSerialPort extends EventTarget {
	constructor() {
		super();
		this.calls = [];
		this.written = [];
		this.readable = null;
		this.writable = null;
	}

	async open(opts) {
		if (this.readable) {
			const e = new Error("The port is already open.");
			e.name = "InvalidStateError";
			throw e;
		}
		this.calls.push(["open", opts]);
		this.readable = new ReadableStream({ start: (c) => { this.rc = c; } });
		this.writable = new WritableStream({ write: (chunk) => { this.written.push(chunk.slice()); } });
	}

	async setSignals(s) { this.calls.push(["setSignals", s]); }

	async close() {
		if (this.readable?.locked || this.writable?.locked) {
			const e = new Error("Cannot close a locked stream");
			e.name = "InvalidStateError";
			throw e;
		}
		this.calls.push(["close"]);
		this.readable = null;
		this.writable = null;
	}
}

test("SerialTransport: 115200 8N1, no flow control, DTR/RTS low, the writer held until close", async () => {
	const port = new MockSerialPort();
	const s = await SerialTransport.open(port);
	assert.deepEqual(port.calls[0], ["open", { baudRate: 115200, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none", bufferSize: 65536 }]);
	assert.deepEqual(port.calls[1], ["setSignals", { dataTerminalReady: false, requestToSend: false }]);
	// nothing else can take a writer while the transport is open
	assert.ok(port.writable.locked);
	assert.throws(() => port.writable.getWriter(), TypeError);
	await s.write(Uint8Array.of(1, 2, 3));
	await s.write(Uint8Array.of(4));
	assert.deepEqual(port.written.map((b) => [...b]), [[1, 2, 3], [4]]);
	// the pump reads what arrives
	port.rc.enqueue(Uint8Array.of(9, 8));
	assert.deepEqual([...(await s.readExact(2, 500))], [9, 8]);
	await s.close();
	assert.deepEqual(port.calls.at(-1), ["close"]);
	await assert.rejects(s.write(Uint8Array.of(5)), (e) => e.code === "lost");
});

test("SerialTransport: a port still open in this page is closed and opened again", async () => {
	const port = new MockSerialPort();
	await port.open({ baudRate: 9600 });
	const s = await SerialTransport.open(port);
	assert.equal(port.calls.filter((c) => c[0] === "open").at(-1)[1].baudRate, 115200);
	await s.close();
});

test("GatedPort: the page sees a read-only view of the gate; setLimit takes only real capacities", async () => {
	const img = await monitorImage();
	const sent = [];
	const stream = { write: async (d) => { sent.push(d); }, close: async () => {}, lost: false, lostReason: "" };
	const port = new GatedPort(stream, await InstallGate.create(img));
	const view = port.guard;
	assert.ok(Object.isFrozen(view));
	assert.equal(view.blocks, undefined);
	assert.throws(() => { "use strict"; view.monitor = true; }, TypeError);
	assert.equal(port.guard.monitor, false);
	assert.throws(() => port.guard.setLimit("progmem", 0x7FFFFFFF), (e) => e.code === "guard_refused");
	assert.throws(() => port.guard.setLimit("q128", 0x2000000), (e) => e.code === "guard_refused");
	port.guard.setLimit("progmem", 0x100000);
	port.guard.setLimit("q128", 0x1000000);
	assert.deepEqual({ ...port.guard.limits }, { progmem: 0x100000, q128: 0x1000000 });
	assert.equal(await port.send(ROM_REPLY), "rom_greeting");
	assert.equal(port.guard.counts.rom_greeting, 1);
	await port.close();
	assert.ok(port.isLost());
	await assert.rejects(port.send(ROM_REPLY), (e) => e.code === "lost");
	assert.equal(sent.length, 1);
	await port.close();	// twice is harmless
});
