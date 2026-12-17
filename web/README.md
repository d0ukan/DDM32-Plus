# DDM32 Plus web updater (round 2: writes, not yet tested on a radio)

A browser page that updates a DM-32UV that already runs DDM32 Plus over the programming cable (Web Serial). Round 2
adds writing. **Nothing of it has run on a real radio yet**: everything below is tested only against the simulated
radio in `test/`. Plan and checks table: `docs/web-flasher-plan.md`.

Steps: enter the boot ROM loader and load the pinned RAM monitor (`assets/ram-monitor.bin`, SHA-256 checked); read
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

Only for a radio that already runs DDM32 Plus. A first install from stock firmware stays with the Windows program.

## Browsers

Chrome or Edge on a desktop computer (Web Serial). Firefox and Safari have no Web Serial. The page needs a secure
context: `https://` or `http://localhost` / `127.0.0.1`.

## Run it locally

```sh
node web/tools/fetch_releases.mjs --from-local pc/dist   # or without --from-local: public GitHub releases (GET only)
cd web && python -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/. `fetch_releases.mjs` fills `web/releases/` (git-ignored): every release's signed
manifest and `.sig` (also the legacy `ddm25-manifest.json` of 1.0.0-beta.1, for recognising that build) and the
zips of the newest 3 firmware versions, plus `index.json`. It verifies everything before writing; the page
verifies it all again. Without `web/releases/` the page still works with hand-picked files.

## Tests

```sh
node --test "web/test/*.test.js"
```

Node 24, no npm packages. The tests use a simulated radio (`test/fake-radio.js`: SPI NOR semantics for write enable,
status, erase and page program, and injected faults: erase timeout, wrong program, write enable not sticking, wrong
read-back, cable pulled mid-sector, garbled reply, data-chip CRC change, codec slot change) and only synthetic images;
no test opens a serial port. `test/install.test.js` covers the writes. They also check the real signed manifests and zips in
`pc/dist/release-*` when that folder exists.
