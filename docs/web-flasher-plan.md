# Web flasher (GitHub Pages) - plan

Status (2026-12-18): v1 complete in `web/` (round 1 read only, 0ba1a91; round 2 write gate, writes, final verify,
restart and recovery, 7ef9889; final polish: TR/EN texts, help block, licence footer). Tested only against the
simulated radio and clicked through in a browser without a port; **not run on a real radio**. Owner's radio test:
`docs/web-updater-radio-test.md` (W1-W4). Nothing published, GitHub Pages not enabled. Owner decisions so far:

1. Study the upstream web Firmware Utility first.
2. The first web version only **updates a radio that already runs DDM32 Plus**. A first install from stock stays in the
   Windows program.
3. Nothing is published before the owner has tested it on his radio.

Sources: the upstream survey and our installer survey (2026-12-18, summarised here); `rust/crates/ddm32-core/src/radio/`,
`tools/install_plus.py`, AGENTS.md rule 4.

## 1. What upstream does

Upstream's web tool is Open25-DM32's "Flasher v3", served at kd8zmm.com/open25-dm32/v3/firmware.html and linked from
the r14 README. It has about 3,060 lines of ES modules. Its serial core (`link.js`, `stub.js`) comes from RadioFoundry's
flasher (`research/upstream/radiofoundry/site/static/js/flasher/`, `docs/dev/web-flasher.md`).

- **Entry:** Web Serial at 115200 8N1.
  - The user switches the radio off and on with the cable in. The page answers the boot ROM every 30 ms, because the
    ROM waits only about 48 ms.
  - The page then uploads the pinned 7,784-byte RAM monitor (RadioFoundry stub, SHA-256 `eae5b986…aee9`) and jumps to
    it. This is the same monitor our installers embed (`rust/crates/ddm32-core/data/ram-monitor.bin`).
- **Backup:**
  - Two full passes of both chips, compared, with a SHA-256 per sector.
  - Saved with `showSaveFilePicker`, then read back from the file.
  - Required only for its migration and reset paths, not for a plain install.
- **Writes:**
  - Range 0xC000-0xE8000 only; every address is checked (≥ 0xC000, 4 KiB aligned, no duplicates). Sector 0xC000 is
    written last.
  - Every sector in the range is rewritten; there is no diff against the flash.
  - Verify is a CRC32 per sector computed by the radio. There is no retry, and the session locks after an error.
- **Codec slot (0xE8000-):** an update only reads and checks it (header, signature, CRC32); it never writes it.
- **Firmware file:** a ZIP with `firmware.json` and `application.bin`.
  - The ZIP is fetched from its own site (`redirect:'error'`) or picked by the user.
  - The SHA-256 inside the ZIP only catches errors; there is **no signature check**.
  - v3 has an opt-in telemetry POST. We will not copy it.
- **Licence:**
  - RadioFoundry flasher files: MIT headers. We may reuse them in GPL-3.0-or-later, keeping the notice.
  - v3 files: GPL-3.0-or-later SPDX headers, but no public source repository and no LICENSE file was found under /v3/.
  - **Decision:** build on the MIT RadioFoundry files, and use v3 only as a behaviour reference (no copied code).
  - The monitor is MIT (rust/THIRD_PARTY.md); its source is not published upstream. We already ship it.

## 2. What our flasher must do (update only)

The browser has no stored backup of the radio, so the web flasher follows **path B** of AGENTS.md rule 4, made
stricter. It reads the 1 MiB program flash live before it plans anything. The data chip is never written.

| # | Check (port from) | In the web version |
|---|---|---|
| 1 | Fixed 115200 8N1, DTR/RTS low; any change of baud refused (`port.rs:149-165`, `guards.rs:162`) | Yes |
| 2 | Pinned monitor: SHA-256 checked before upload (`monitor.rs:121-131`) | Yes (WebCrypto SHA-256) |
| 3 | Board config must report board 1 with flags 0 | Yes |
| 4 | JEDEC IDs. Rust accepts program-flash density byte 20 or 21, Python pins `c84014`; path B requires exactly 1 MiB (`plan.rs:318`, `fast_install.rs:207`, `install_plus.py:273`) | Yes: program flash `c84014` (1 MiB), data chip `ef4018` |
| 5 | Live image has the Classic layout and a DDM32 / DDM25 marker; codec slot header and CRC valid (`plan.rs:34-55`, `unit_image.rs:201-269`) | Yes. The marker is a weak substring test, so see 6 |
| 6 | **Stronger than path B:** the live application must be a build listed in one of our signed manifests (a known DDM32 Plus build). The page ships **all** historic signed manifests and their `.sig` files (about 3 KB each; each lists only its own release), including the legacy `ddm25-manifest.json` of beta.1. Match rule per entry: SHA-256 of `live[0xC000 .. 0xC000+application_size]` equals `application_sha256`, and the rest up to 0xE8000 is all 0xFF (no trimming of trailing 0xFF) | New. Unlisted (the owner's local dev builds, a half-written radio, anything else): refuse and send the user to the Windows program's path B |
| 7 | Read the program flash **twice** and compare; offer the read as a download (`showSaveFilePicker`) before any write | New for the web version (cheap: 1 MiB) |
| 8 | The new firmware: Ed25519 signature over the manifest with the embedded key `70fce9e8…b411` (`releases/mod.rs:63`), checked before the JSON is parsed; schema `ddm32-manifest/1`; the application's SHA-256 and size match an entry; size ≤ 0xDC000 (`signed_manifest.rs:183-189`, size rule `:248-252`) | Yes (WebCrypto Ed25519, see 3) |
| 9 | Plan = only the changed 4 KiB sectors in 0xC000-0xE8000; refuse anything below 0xC000, at or past 0xE8000, or a changed boot area (`plan.rs:176-183`) | Yes. One write gate (section 3) |
| 10 | Data chip: CRCs of all 4096 sectors read before and after; any difference blocks the restart (`fast_install.rs:224-242`) | Yes. Also port the host-side last-check guard that refuses erase/program over the two data-chip calibration ranges (`MonitorRadio::guard`, `monitor.rs:826-861`); it is our host code, not something the RAM monitor does on the radio |
| 11 | Per sector: write-enable, erase (3 s limit), non-blank 256-byte pages (1 s limit), read back and compare (`tools.rs:649-670`) | Yes. Order: always erase 0xC000 first and program it last (also when the diff does not need it otherwise), so the vector table is never left pointing into a half-written application. Rust writes in ascending order, so its frame-sequence test vectors need this order change |
| 12 | No retry: any mismatch stops the run (`retries = 0`) | Yes. The page locks and shows recovery steps |
| 13 | After all writes: whole 1 MiB read again and equal to the target, slot unchanged, data CRCs unchanged; only then the 7 restart register writes (`guards.rs:357-376`) | Yes |
| 14 | A log of each checkpoint (receipt file) | Yes: a text log the user can save |
| 15 | Monitor handshake and sanity, from `monitor.rs`: HELLO reply `C7STUB`, the monitor's `UCFG` header and SRAM run range, timer sanity (1 MHz < clock < 400 MHz), the ROM "gave up" frame `00 10 00 03`, JEDEC all-00 / all-FF refused, a write-enable-stuck test (status bit 1), the op 0x07 CRC re-compare after each full read | Yes |
| 16 | Read-only allow-list for every frame outside the plan (`guards.rs:51-133`): memory selectors, length bounds, the exact CONFIG bytes `FF FF 21 20 01 00 03 00`, the timer-peek payload | Yes, inside the write gate |
| 17 | Version and format: the chosen release's `min_compatible_version`, `settings_format`, `codeplug_format` against the live build's manifest entry; an older release (downgrade) needs an extra warning | New for the web version (a user can pick an old signed release by hand) |

Left out of v1:

- first install from stock (it needs the stock codec bytes and the backup's slot);
- restore;
- data packs (they go over the running firmware's CPS protocol, `cps.rs`, region 0xE70000-0xEFFFFF);
- a 16 MiB data-chip backup;
- the no-power-cycle entry. Plus has `CONFIG_STUB_ENTRY=y` from Classic, but our tools do not use it and it is
  untested; it could come later.

## 3. Design

- **One write gate.** Port the Rust `InstallPort` idea (`guards.rs:197-430`) as one JS module.
  - The plan is fixed once: a list of frames, byte for byte.
  - The transport sends only those frames, in order, once.
  - The restart frames are unlocked only after the final verify.
  - Every other frame passes the read-only allow-list (check 16). In JS nothing stops other code from calling the port
    directly, so the gate owns the only reference to the port's writer, and the tests check that no other module
    imports it.
- **Code base:**
  - Serial and ROM entry from RadioFoundry's MIT `link.js` / `stub.js`.
  - Monitor protocol, plan and checks ported from our Rust code; the Rust tests serve as test vectors.
  - Small helpers: LZ4 block decoder, CRC32, a ZIP reader (stored/deflate through `DecompressionStream('deflate-raw')`, Chrome 103+; our release ZIPs
    are deflated).
- **Web Serial gaps:**
  - There is no per-read timeout and no `reset_input_buffer`, and our monitor host relies on both.
  - Build a reader with an explicit deadline and a drain step.
  - DTR/RTS with the CH340 cable must be checked on the owner's radio first.
- **Browsers:**
  - Chrome or Edge on the desktop only (Web Serial; `showSaveFilePicker`), over HTTPS. Pages gives HTTPS.
  - Firefox and Safari get a clear "use Chrome/Edge or the Windows program" message.
  - Ed25519 in WebCrypto is on by default only from Chrome/Edge 137 (mid-2025). Feature-test it at load; if it is missing, use a small vendored
    MIT library (e.g. noble-ed25519, pinned by hash) rather than refusing.
- **Cable:**
  - Windows needs the WCH CH340 driver, as the Windows program does. Linux and macOS have it built in.
  - The page shows how to check the COM port (Device Manager) and says COM ports of other devices must not be picked.
    The port picker cannot filter by name, only by USB IDs; filter on WCH vendor `1a86` (the Rust `cable_ports` accepts
    PID `7523` and `5523`, `port.rs:253`), with a "show all" fallback. RadioFoundry's own page warns that some CH340
    cables fail the backup or install (`docs/dev/web-flasher.md`).
- **UI:**
  - Turkish and English, one page, one button per step: connect, read twice, check, show plan, write, verify, restart.
  - A red warning and two confirmations before the first write, as path B in the Windows program.
- **No telemetry**, no network calls except the site's own files.
- **Run conditions:**
  - The port is already open in another tab or in the Windows program (live panel, CPS): `open()` fails, so say which
    program to close.
  - Start the 30 ms ROM answers only after the user confirms the radio is off, as RadioFoundry does.
  - A background tab throttles timers, which breaks the ROM window and the reads: keep the tab in front and warn when it
    is hidden.
  - Screen Wake Lock during the run (6-10 minutes), a `beforeunload` guard while writing, and a USB `disconnect`
    handler that stops and shows the recovery steps.
  - Web Serial may raise DTR/RTS at `open()` before `setSignals`: test on the owner's cable.
  - After an update the map pack (its version must equal the firmware's) is not refreshed: tell the user to load it by
    DOTA or the Windows program.
- **Ed25519:** cross-test WebCrypto (and the fallback library) against the Rust/Python test vectors, malformed
  signatures included; they can differ from our strict RFC 8032 check.
- **Caching:** Pages caches files for about 10 minutes; fetch manifests and `.sig` files with `cache: 'no-store'` or
  from versioned paths.

## 4. Getting the firmware onto Pages

GitHub release assets cannot be fetched by a browser page. Measured with curl:

- `github.com/.../releases/download/...` answers 302 without `Access-Control-Allow-Origin`.
- The final `release-assets.githubusercontent.com` 200 has no such header either.
- `api.github.com` and `raw.githubusercontent.com` send `*`, but the API asset path redirects to the same blob host.

Not yet tried in a real browser.

Plan:

- The release step (our `make_release.py` flow) also copies the release's signed files into the Pages site: the
  `ddm32-manifest.json`, its `.sig` and `ddm32-plus-X.zip`. They are served from the site itself, so CORS does not
  apply. Firmware ZIPs: the newest 2-3 releases (about 600 KB each). Manifests and `.sig` files: all releases, for
  check 6.
- The page also accepts a release folder or files the user downloaded and picks by hand.
- Either way the page verifies the Ed25519 signature itself. **Where the file came from is not trusted.**
- Site source: a `web/` folder on `main`, published by a GitHub Actions Pages workflow. Enabling Pages and the first
  deploy need the owner's word (publishing).

## 5. Risks

- **Bricking.** The serial boot ROM is inside the SoC, not in the flash, so ROM entry by power-cycling works whatever
  the flash holds; the flash bootloader (0-0xC000) is never written either. The Windows program can then install
  again. A run that fails after the first erase leaves a damaged application until it is reinstalled; the page must say
  exactly that and how to recover. Sector 0xC000 is written last (Rust writes it first), so an early failure leaves
  the *old* vector table pointing into a partly rewritten application: the radio may hang, reset or run a mixed image,
  not "refuse to start". Better: erase 0xC000 first and program it last, so a broken run has no start address.
  If 0xC000 is unchanged it is not in the plan at all and this ordering gives no protection.
- **A wrong radio or a wrong layout.** Path B has no outside reference for the boot area. Checks 4-7 reduce this: chip
  IDs, the Classic layout, a valid slot, a listed DDM32 Plus build, and two equal reads. A radio running anything else
  is refused and sent to the Windows program.
- **CH340 and timing.** The 48 ms ROM window and CH340 latency are untested in a browser. This is the first item on the
  owner's radio.
- **Browser changes.** Web Serial, Ed25519 and the file pickers are Chromium-only. A Chrome update can change
  behaviour.
- **Trust.** A copy of the page on another site could flash anything it wants. Users must open only our Pages URL; the
  page shows the signing key id. Our signature check protects the firmware file, not the page itself.
- **Two installers.** The web and Windows paths must keep the same rules. Share the test vectors and keep the checks
  table above in sync.

## 6. Effort (rough)

| Part | Size |
|---|---|
| Serial, ROM entry, monitor host (RadioFoundry base + our protocol) | 700-900 lines |
| Plan, write gate, verify, restart | 400-500 |
| Signed manifest + ZIP + hashes | 250-300 |
| UI (TR/EN), log, file pickers | 300-400 |
| Tests (node, fake radio from the Rust fakes' vectors) | 500+ |

- In total about 1,500-2,200 lines of JS plus tests, and 1 KB of Actions YAML.
- Agent work: about 2-3 implementer rounds, each with a separate verifier, and one hole hunt before the owner's test.
- **Owner on the radio** (each step needs its own approval):
  1. connect and read only;
  2. update to the same version (no sector changes);
  3. a real update;
  4. a forced failure: unplug the cable mid-run, then recover with the Windows program.
- Times on the radio: each 1 MiB read is roughly 1-1.5 minutes at 115200 (LZ4 makes blank areas faster), so two
  reads, the write and the final read take about 6-10 minutes in total. These are estimates and must be measured.

## 7. Open questions for the owner

1. Pages under `d0ukan.github.io/DDM32-Plus/` (default), or a custom domain?
2. Keep the "pick files by hand" input, or only the bundled releases?
3. Later: should the web version also do data packs, or first install from stock (needs the stock codec bytes from the
   user's own backup)?
