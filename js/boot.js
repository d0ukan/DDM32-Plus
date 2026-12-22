// SPDX-License-Identifier: GPL-3.0-or-later
// A classic script, not a module, so it still runs when the page's modules do not load. A browser that keeps a stale or
// failed copy of one module file (HTTP cache, max-age 600 on GitHub Pages) never runs ui.js, and the static "the page
// did not start" notice stays. After the page load this script looks once: if ui.js did not start, it fetches the page
// and its script and style files again past the cache (cache: "reload" replaces the cached copies) and reloads the page
// once. If the page still does not start, it shows the "press Ctrl+Shift+R" line. It never touches the serial port and
// fetches only the site's own files. The published site adds ?v=<commit> to every file URL (web/tools/build_site.mjs),
// so a new deploy never reuses the files of an older one.
(function () {
	"use strict";
	var KEY = "ddm32-web-boot-retry";

	function storage(win) {
		try { return win.sessionStorage || null; } catch (e) { return null; }
	}

	// the site's own script and style files this page asked for
	function ownFiles(win, doc) {
		var origin = win.location.origin;
		var seen = {};
		var out = [];
		function add(raw) {
			var u;
			try { u = new URL(raw, win.location.href); } catch (e) { return; }
			if (u.origin !== origin || !/\.(js|css)$/.test(u.pathname)) return;
			u.hash = "";
			if (!seen[u.href]) { seen[u.href] = true; out.push(u.href); }
		}
		var nodes = doc.querySelectorAll("script[src], link[rel='stylesheet'][href]");
		for (var i = 0; i < nodes.length; i++) add(nodes[i].getAttribute("src") || nodes[i].getAttribute("href"));
		try {
			var entries = win.performance.getEntriesByType("resource");
			for (var j = 0; j < entries.length; j++) add(entries[j].name);
		} catch (e) { /* no resource timing: the elements above still cover the entry files */ }
		return out;
	}

	// "started" | "reloading" | "shown"
	function check(win, doc) {
		var store = storage(win);
		var notice = doc.getElementById("nostart");
		if (!notice || notice.hidden) {
			try { if (store) store.removeItem(KEY); } catch (e) { /* nothing to clear */ }
			return "started";
		}
		var tried = true;
		try { tried = !store || store.getItem(KEY) === "1"; } catch (e) { tried = true; }
		var stored = false;
		if (!tried && win.location.protocol !== "file:" && typeof win.fetch === "function") {
			try { store.setItem(KEY, "1"); stored = true; } catch (e) { stored = false; }
		}
		if (!stored) {
			var hint = doc.getElementById("nocache");
			if (hint) hint.hidden = false;
			return "shown";
		}
		var urls = [win.location.href.split("#")[0]].concat(ownFiles(win, doc));
		var done = false;
		var again = function () { if (!done) { done = true; win.location.reload(); } };
		// a fetch that never settles must not leave the page without a way on: reload after 10 s anyway
		win.setTimeout(again, 10000);
		Promise.all(urls.map(function (u) {
			return win.fetch(u, { cache: "reload", credentials: "same-origin", redirect: "error" }).catch(function () { return null; });
		})).then(again, again);
		return "reloading";
	}

	window.addEventListener("load", function () { check(window, document); });
})();
