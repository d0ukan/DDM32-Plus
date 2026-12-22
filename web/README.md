# DDM32 Plus web updater (v1, beta)

A browser page that updates a DM-32UV that already runs DDM32 Plus over the programming cable (Web Serial). This is
the complete v1: reading, checks, the write, the final verify, the restart, Turkish and English texts and a help
block. **Beta, published at https://d0ukan.github.io/DDM32-Plus/ (branch `gh-pages`, site files only).** On the owner's
radio (2026-12-21, CH340, Chrome) W1 read only, W2 same-version rewrite and W3 the update 1.2.2 -> 1.2.3 passed; a
cable lost during the final check or a write (W4a/W4b) has not been tried yet. Recovery is with the Windows program.
Plan and checks table: `docs/web-flasher-plan.md`. The owner's radio
test (W1 read only, W2 same version, W3 real update (an upgrade; W3b downgrade optional), W4a cable pulled during the
final check, W4b cable pulled mid-write (optional, later)): `docs/web-updater-radio-test.md`. "The Windows program"
means the DDM32 Plus Rust programmer 3.2.x; the C# programmer is retired (CHANGELOG v1.0.4), and every Windows label the
page names is the Rust GUI's own (`rust/crates/ddm32-gui/src/i18n.rs`, checked by `test/structure.test.js`).

The page's steps and buttons (the same names in the help block and the test sheet): 1 "Portu seç ve aç" (Choose and
open the port), 2 "Telsiz kapalı: başla" (The radio is off: start), 3 "İki kez oku" (Read twice) and the optional
"Okumayı dosyaya kaydet", 4 "Denetle" (Check), 5 "Bunu kullan" (Use this) or three files picked by hand, 6 "Planı
hazırla" (Make the plan), 7 the "Anladım" box and "Yaz" (Write), 8 "Yeniden başlat" (Restart), 9 "Portu kapat" (Close
the port); "Günlüğü kaydet" (Save the log) at the bottom.

What happens: enter the boot ROM loader and load the pinned RAM monitor (`assets/ram-monitor.bin`, SHA-256 checked); read
the 1 MiB program flash twice and compare; read the 4096 data-chip sector CRCs; check the Classic layout and that the
installed build is a signed DDM32 Plus release; verify the chosen firmware (signed manifest, zip, build checks) and
the version/format rules; fix the plan; after a red warning, "I understand" and a second confirmation (and an extra
one for a downgrade) write only the changed 4 KiB sectors of 0xC000..0xE8000 (0xC000 erased first, programmed last),
each read back; read the whole 1 MiB again, check it equals the target, the codec slot is unchanged and the data-chip
CRCs are unchanged; only then the restart (7 register writes) is allowed. A same-version run writes nothing but still
verifies. Any failure stops at once, locks the session (no retry, no restart) and shows the recovery steps.

- `js/install-gate.js` is the only module that opens the serial port, holds its writer, and builds or sends an erase,
  program, status or restart frame (a port of the Rust `InstallPort`). The plan is fixed once into an exact frame
  list; the gate sends those frames byte for byte, in order, once. Every other frame must pass the read-only
  allow-list in `js/guard.js` (HELLO, timer peek, DM-32UV config, JEDEC, bounded reads, sector CRCs). No data-chip
  write frame can be built at all.
- `js/link-config.js` holds every connection parameter (port options, DTR/RTS after open, cable USB IDs, boot ROM
  timing). Change ROM timing or modem-line handling there only.
- After an update the map pack is not refreshed: load it by DOTA or with the Windows program if its version differs.
- If a write stops part way the page locks and points to the Windows program's "Telsizi güncelle" (Update the radio)
  page: first "Son yedeği kullan (hızlı güncelleme)" (Use the last backup (quick update); path A, works on a
  half-written radio: it checks only chip IDs, boot area and codec slot). "Yedeksiz kur (riskli)" (Install without a
  backup (risky); path B) looks for DDM32 Plus in the live image and will probably refuse a half-written radio; then
  stop and send the log. This page itself refuses a half-written radio (check 6).
- If every planned frame was sent and every sector read back OK but the final check did not finish (cable pulled during
  the final read) or did not pass, the page shows a different recovery text (`recovery_unverified`): do not retry
  here, power-cycle the radio, and if it starts run steps 1-4 ("Denetle") again to confirm the version; if it does not
  start, use the Windows program. The gate's frozen view carries `writesDone` for this; no restart is sent.
- The page refuses to run inside another site's frame (`window.top !== window.self`): open it directly.
- Step 4 shows the installed firmware version ("1.2.3"); when several signed lists name the same application (v1.2.3
  and v1.2.3-app3.2.1) the plain vX.Y.Z release is the one recognised.
- `js/env.js` decides at start what the page can do and says why in TR/EN (tested in `test/env.test.js`): inside a frame,
  opened as a file, plain http on another host (the browser then hides Web Serial and WebCrypto: the page stops), a
  browser too old for the page's features, no Web Serial (an old Chrome/Edge gets its own text; the files can still
  be checked), no WebCrypto Ed25519 (the page's own verifier decides alone), the RAM monitor missing or damaged (radio
  steps off), and the release list missing, damaged, unreachable or without valid entries (hand-picked files still
  work). Until `js/ui.js` runs, a static notice in both languages says the page did not start.
- Accessibility: every input has a label, statuses are polite live regions, the recovery box is an alert, progress bars
  are named and carry a percentage text, focus is always visible, each status line starts with its level in words
  (not colour alone), and the page's `lang` follows the TR/EN switch (checked by `test/structure.test.js`, including the
  colour contrast of the warnings).
- `js/i18n.js` holds every text in Turkish and English; every error code has an actionable text (checked by
  `test/structure.test.js`).

Only for a radio that already runs DDM32 Plus. A first install from stock firmware, backups, restore and data packs
stay with the Windows program. Open the page only from its official address or from 127.0.0.1: the page checks the
firmware's signature, not its own code.

Licence: GPL-3.0-or-later; the serial core and the RAM monitor are from RadioFoundry (MIT). Texts in `LICENSES/`,
linked from the page's footer.

## Browsers

Chrome or Edge on a desktop computer (Web Serial). Firefox and Safari have no Web Serial. The page needs a secure
context: `https://` or `http://localhost` / `127.0.0.1`.

## Run it locally

```sh
node web/tools/fetch_releases.mjs --from-local pc/dist   # or without --from-local: public GitHub releases (GET only)
cd web && python -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ in Chrome or Edge. `fetch_releases.mjs` fills `web/releases/` (git-ignored): every release's signed
manifest and `.sig` (also the legacy `ddm25-manifest.json` of 1.0.0-beta.1, for recognising that build) and the
zips of the newest 3 firmware versions, plus `index.json`. It verifies everything before writing; the page
verifies it all again. Without `web/releases/` the page still works with hand-picked files.

## Publish (gh-pages)

The site on the `gh-pages` branch is built, not copied, so a returning visitor never mixes cached files of two
deploys (GitHub Pages sends `max-age=600`):

```sh
node web/tools/build_site.mjs --out ../ddm32-site   # the gh-pages work tree (it must hold .nojekyll)
node web/tools/fetch_releases.mjs --out ../ddm32-site/releases   # published GitHub releases only
```

`build_site.mjs` adds `?v=<version>` to the style sheet, both scripts and every module import (the version is a
SHA-256 of the page files, so any change gives a new one, committed or not); nothing else in the
files changes, and it leaves `releases/`, `README.md` and `.nojekyll` alone. The release files are fetched with
`cache: "no-store"`. If a browser still keeps a stale or failed copy of a module, `js/boot.js` (a classic script, so it
runs when the modules do not) fetches the page's own files once more past the cache and reloads once; if the page still
does not start, it shows the "reload with Ctrl+Shift+R" line.

## Tests

```sh
node --test "web/test/*.test.js"
```

Node 24, no npm packages. The tests use a simulated radio (`test/fake-radio.js`: SPI NOR semantics for write enable,
status, erase and page program, and injected faults: erase timeout, wrong program, write enable not sticking, wrong
read-back, cable pulled mid-sector, cable pulled during the final verify read, garbled reply, data-chip CRC change, codec
slot change) and only synthetic images;
no test opens a serial port. `test/install.test.js` covers the writes. They also check the real signed manifests and zips in
`pc/dist/release-*` when that folder exists. CI (`.github/workflows/web-tests.yml`) runs them on Node 24 without `pc/dist`, so those checks skip there.
