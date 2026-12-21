// SPDX-License-Identifier: GPL-3.0-or-later
// Errors of the web flasher. `code` names a text in i18n.js (shown in Turkish or English); `message` is the English
// text for the log and the tests. `kind` mirrors the Rust ToolError kinds the monitor host relies on: "frame" (a damaged
// or short reply, worth reading again), "dump" (no clean reply, stop), "value" (a refused check), "guard" (a frame the
// transport refused: never reaches the port), "lost" (the cable or port went away).

export class FlashError extends Error {
	constructor(code, message, { kind = "value", params = {} } = {}) {
		super(message);
		this.code = code;
		this.kind = kind;
		this.params = params;
	}
	get isFrame() { return this.kind === "frame"; }
}

export const frameError = (message) => new FlashError("monitor_frame", message, { kind: "frame", params: { detail: message } });
export const dumpError = (code, message, params = {}) => new FlashError(code, message, { kind: "dump", params });
export const valueError = (code, message, params = {}) => new FlashError(code, message, { kind: "value", params });
