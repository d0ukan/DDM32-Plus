// SPDX-License-Identifier: GPL-3.0-or-later
// Portions derived from RadioFoundry site/static/js/flasher/link.js (pin dfbaf20c, MIT, Copyright (c) 2026 The
// RadioFoundry Authors; full notice in LICENSES/RadioFoundry-MIT.txt): the Web Serial read pump that survives framing,
// parity, overrun and break errors, and the port re-open on InvalidStateError.
//
// The byte transport under the monitor host. Web Serial has no per-read timeout and no reset_input_buffer, which the
// Rust host (rust/crates/ddm32-core/src/radio/port.rs, monitor.rs) relies on; ByteStream gives both: readExact(n, ms)
// returns what arrived by an explicit deadline, clear() drops what is buffered, drain(ms) drops what still streams in
// until the line was quiet that long. The port is fixed at 115200 8N1 with DTR and RTS low (port.rs:149-165); there is
// no way to change the baud rate here. Only js/guard.js may create or hold a transport: every frame goes through its
// allow-list first (tests/structure.test.js checks that no other module imports this one).

import { concat, sleep } from "./bytes.js";
import { FlashError } from "./errors.js";

export const BAUD = 115200;
// WCH CH340 / CH341 cables (rust/crates/ddm32-core/src/radio/port.rs:253 cable_ports)
export const CABLE_FILTERS = [
	{ usbVendorId: 0x1A86, usbProductId: 0x7523 },
	{ usbVendorId: 0x1A86, usbProductId: 0x5523 },
];

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

// A receive buffer with deadlines. Subclasses implement rawWrite(bytes) and push() what arrives.
export class ByteStream {
	constructor() {
		this.buf = new Uint8Array(0);
		this.waiters = new Set();
		this.lost = false;
		this.lostReason = "";
		this.closed = false;
		this.received = 0;
		this.lostHandlers = [];
	}

	push(data) {
		if (!data.length) return;
		this.buf = this.buf.length ? concat(this.buf, data) : data.slice();
		this.received += data.length;
		this.wake();
	}

	wake() {
		for (const w of [...this.waiters]) w();
	}

	markLost(reason) {
		if (this.lost || this.closed) return;
		this.lost = true;
		this.lostReason = reason;
		this.wake();
		for (const h of this.lostHandlers) {
			try { h(reason); } catch { /* a handler must not stop the others */ }
		}
	}

	onLost(handler) { this.lostHandlers.push(handler); }

	get available() { return this.buf.length; }

	take(n) {
		const k = Math.min(n, this.buf.length);
		const out = this.buf.slice(0, k);
		this.buf = this.buf.subarray(k);
		return out;
	}

	// reset_input_buffer()
	clear() { this.buf = new Uint8Array(0); }

	// Resolves when bytes arrive, the stream is lost or ms passed
	waitData(ms) {
		return new Promise((resolve) => {
			let timer = null;
			const done = () => {
				clearTimeout(timer);
				this.waiters.delete(done);
				resolve();
			};
			timer = setTimeout(done, Math.max(0, ms));
			this.waiters.add(done);
		});
	}

	// Up to n bytes: all n, or what came by the deadline (the Rust MonitorRadio::read_exact)
	async readExact(n, timeoutMs) {
		const until = now() + timeoutMs;
		while (this.buf.length < n && !this.lost) {
			const left = until - now();
			if (left <= 0) break;
			await this.waitData(left);
		}
		return this.take(n);
	}

	// Drops what still streams in until the line was quiet for quietMs, then clears (MonitorRadio::drain)
	async drain(quietMs) {
		let last = now();
		while (now() - last < quietMs && !this.lost) {
			if (this.buf.length) {
				this.clear();
				last = now();
			}
			await this.waitData(quietMs - (now() - last));
		}
		this.clear();
	}

	async write(data) {
		if (this.lost || this.closed) throw new FlashError("lost", "the connection to the cable was lost", { kind: "lost" });
		await this.rawWrite(data);
	}

	// eslint-disable-next-line no-unused-vars
	async rawWrite(_data) { throw new Error("rawWrite not implemented"); }

	async close() { this.closed = true; this.wake(); }
}

// Web Serial's read errors that end only the current reader (link.js SOFT_READ_ERRORS): a cable on a radio that is
// switched off and on sees breaks and framing errors; the pump takes a fresh reader and reads on.
const SOFT_READ_ERRORS = new Set(["FramingError", "ParityError", "BreakError", "BufferOverrunError"]);
const GLITCH_BURST = 20, GLITCH_PAUSE = 20;

export const serialSupported = () => typeof navigator !== "undefined" && "serial" in navigator;

// The i18n code for a browser error from requestPort/open (link.js browserErrorKey, narrowed to Web Serial)
export function serialErrorCode(e) {
	const raw = e?.message || String(e);
	switch (e?.name) {
	case "NotFoundError": return /disconnect/i.test(raw) ? "lost" : "no_port_chosen";
	case "SecurityError": return /user gesture/i.test(raw) ? "gesture" : "security";
	case "InvalidStateError": return "port_open_here";
	case "NotAllowedError": return "not_allowed";
	case "NetworkError": return /open serial port/i.test(raw) ? "port_busy" : "lost";
	case "BufferOverrunError": case "BreakError": case "FramingError": case "ParityError": return "lost";
	default: return null;
	}
}

// The browser's port chooser: CH340 cables only, or every port when showAll (some drivers report other IDs)
export async function requestCablePort({ showAll = false } = {}) {
	return showAll ? navigator.serial.requestPort() : navigator.serial.requestPort({ filters: CABLE_FILTERS });
}

export class SerialTransport extends ByteStream {
	constructor(port, log) {
		super();
		this.port = port;
		this.log = log;
		this.reader = null;
		this.writer = null;
		this.onDisconnect = () => this.markLost("the USB cable was unplugged");
	}

	// 115200 8N1, no flow control, DTR and RTS low. Chrome's default 255-byte buffer is too small for a 64 KB burst.
	static async open(port, log = () => {}) {
		const opts = { baudRate: BAUD, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none", bufferSize: 65536 };
		try {
			await port.open(opts);
		} catch (e) {
			if (e?.name !== "InvalidStateError") throw e;
			// still open from an earlier connection of this page: close it and open afresh with these settings
			try { await port.close(); } catch { throw e; }
			log("serial port was still open in this page: closed and opened again");
			await port.open(opts);
		}
		const s = new SerialTransport(port, log);
		try {
			await port.setSignals({ dataTerminalReady: false, requestToSend: false });
		} catch (e) {
			await port.close().catch(() => {});
			throw e;
		}
		// The transport takes the port's writer for its whole life: while it is open nothing else in the page can get
		// a writer for this port (getWriter() on a locked stream throws), so the guard stays the only way out
		try {
			s.writer = port.writable.getWriter();
		} catch (e) {
			await port.close().catch(() => {});
			throw e;
		}
		port.addEventListener?.("disconnect", s.onDisconnect);
		s.pumping = s.pump();
		return s;
	}

	async pump() {
		let glitches = 0;
		while (!this.closed && this.port.readable) {
			this.reader = this.port.readable.getReader();
			try {
				for (;;) {
					const { value, done } = await this.reader.read();
					if (done) break;
					if (value?.length) {
						glitches = 0;
						this.push(value);
					}
				}
			} catch (e) {
				const soft = SOFT_READ_ERRORS.has(e?.name);
				if (soft) glitches++;
				if (!this.closed && (!soft || glitches <= GLITCH_BURST)) this.log(`serial read error (${e?.name || e}), ${soft ? "reading on" : "stopped"}`);
				if (!soft) break;
			} finally {
				this.reader.releaseLock();
			}
			if (glitches > GLITCH_BURST) await sleep(GLITCH_PAUSE);
		}
		if (!this.closed) this.markLost("the serial port stopped reading");
	}

	async rawWrite(data) {
		if (!this.writer || !this.port.writable) {
			this.markLost("the serial port has no writable stream");
			throw new FlashError("lost", "the connection to the cable was lost", { kind: "lost" });
		}
		try {
			await this.writer.write(data);
		} catch (e) {
			this.markLost(String(e?.message || e));
			throw new FlashError("lost", "the connection to the cable was lost", { kind: "lost" });
		}
	}

	async close() {
		this.closed = true;
		this.wake();
		this.port.removeEventListener?.("disconnect", this.onDisconnect);
		try { await this.reader?.cancel(); } catch { /* gone */ }
		await Promise.race([this.pumping, sleep(2000)]);
		// port.close() refuses while a stream is locked
		try { this.writer?.releaseLock(); } catch { /* released */ }
		this.writer = null;
		try { await this.port.close(); } catch (e) { this.log(`serial port did not close: ${e?.message || e}`); }
	}
}
