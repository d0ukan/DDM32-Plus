# DDM32 Plus web updater (round 1: read only)

A browser page that talks to a DM-32UV over the programming cable (Web Serial). This round **writes nothing**:
it enters the boot ROM loader, loads the pinned RAM monitor (`assets/ram-monitor.bin`, SHA-256 checked), reads the
1 MiB program flash twice and compares, reads the 4096 data-chip sector CRCs, checks the Classic layout and that
the installed build is a signed DDM32 Plus release, verifies a chosen firmware package (signed manifest, zip, build
checks) and shows the sector plan. Writing (erase/program) comes in round 2. Plan: `docs/web-flasher-plan.md`.

Every frame goes through a read-only guard (`js/guard.js`, a port of the Rust `ReadOnlyPort`): only the ROM
greeting answer, the monitor upload, HELLO, the timer peek, the DM-32UV config, JEDEC ID, flash reads, sector reads
and sector CRCs pass. Anything else is refused before it reaches the port.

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

Node 24, no npm packages. The tests use a simulated radio (`test/fake-radio.js`) with error injection and only
synthetic images; no test opens a serial port. They also check the real signed manifests and zips in
`pc/dist/release-*` when that folder exists.
