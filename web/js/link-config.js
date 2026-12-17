// SPDX-License-Identifier: GPL-3.0-or-later
// Every parameter of the cable connection and of the boot ROM entry, in one place. The owner's first read-only test
// on the radio may change the DTR/RTS handling or the ROM timing: change them here, nowhere else. transport.js (port
// options, signals) and monitor.js (ROM answers, load, HELLO wait) take their values from this file; no other module
// has its own copy. Values are from the Rust host (rust/crates/ddm32-core/src/radio/port.rs:149-165, monitor.rs) and
// RadioFoundry's flasher (link.js / stub.js, "slow cable mode").

// Web Serial open() options. Fixed 115200 8N1, no flow control; there is no other baud rate anywhere in the page
// (plan check 1). Chrome's default 255-byte buffer is too small for a 64 KB read burst.
export const SERIAL_OPTIONS = Object.freeze({
	baudRate: 115200,
	dataBits: 8,
	stopBits: 1,
	parity: "none",
	flowControl: "none",
	bufferSize: 65536,
});

// The modem lines right after open(). Web Serial may already raise DTR/RTS inside open() before this call can lower
// them (untested on the owner's CH340 cable; plan section 3, "Web Serial gaps").
export const SIGNALS_AFTER_OPEN = Object.freeze({ dataTerminalReady: false, requestToSend: false });

// WCH CH340 / CH341 cables (port.rs:253 cable_ports); "show all ports" in the page skips this filter
export const CABLE_FILTERS = Object.freeze([
	Object.freeze({ usbVendorId: 0x1A86, usbProductId: 0x7523 }),
	Object.freeze({ usbVendorId: 0x1A86, usbProductId: 0x5523 }),
]);

// Boot ROM entry and monitor start (milliseconds unless named otherwise)
export const ROM_TIMING = Object.freeze({
	entryWaitMs: 120000,	// how long the page waits for the ROM greeting after "the radio is off"
	romRepeatMs: 30,		// the greeting answer goes out this often (the ROM waits only about 48 ms)
	romRepeatAfterMs: 150,	// and on for this long after the greeting was seen
	settleMs: 50,			// pause after the ROM took the answer, before looking at the line
	quietMs: 100,			// the line must be quiet this long before the first load block
	quietMaxMs: 1500,		// but no longer than this in total
	romAckMs: 1000,			// wait for the ROM's acknowledgement of one 256-byte block or of the start command
	blockAttempts: 3,		// tries per load block (a write to a fixed RAM address, before any flash access)
	helloWithinMs: 3000,	// the started monitor must answer HELLO within this
});
