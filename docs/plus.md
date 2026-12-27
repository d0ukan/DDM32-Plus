<!-- SPDX-License-Identifier: GPL-3.0-or-later -->

# DDM32 Plus (working name until 2026-11-19: DM32 Plus)

Our own build on top of upstream Classic `0.1.0-rc1-r13` (`a13e27d`; until 2026-11-20 Classic r7, `19420686`).
Branch `ddm32` (the r7-based work: branch `plus`), remote `upstream` = `tylerwatt12/Open25-DM32`. Not published under
the Open25-DM32 Classic/Next names; runtime version string `dm32-plus-…`. Licensing: `LICENSING.md` (upstream files
MIT, Plus additions GPL-3.0-or-later, a Plus image GPL-3.0-or-later).

```sh
python3 tools/build_radiofoundry.py --plus --stack-check --verify-rebuild   # build/…/dm32-p25-plus/
python3 tools/build_radiofoundry.py --classic --feature APRS=y               # one-off RAM/flash experiment
make test
```

`--plus` takes the whole Classic preset first, the O3 speed codec and lean build included. Before 2026-11-17 it
did not (it set `classic` after the preset): that build's live P25 encoder needed ~41 ms per 20 ms frame and PTT
stopped after ~300 ms on the mic FIFO overflow (found on the radio with `tools/plus_txdiag.py`, read only).

## On the Classic r13 base (2026-11-20)

Every Plus feature was carried from Classic r7 to r13 (`git log r7..r13`: MIT relicence with the CAI library and
the fixed-point IMBE codec vendored, split RX/TX NAC (PR #14), RFKV-only P25 programming, outside-band RX-only
defaults, P25 capability in VERSION, the independent speaker FIFO on timer 6, P25 transmit timer / cleanup fixes).
Where upstream fixed or redesigned something Plus also touched, upstream's version is kept and Plus sits on top:

- **P25 channel store** (`prepare_p25_records`). Classic r13 keeps a P25 channel as a DMR base record (mode 1,
  receive only) plus an RFKV tag of kind P25 holding the P25 block (squelch, RX NAC, TX NAC with its explicit /
  inherited presence, talkgroup), and refuses every other mode byte (Start new). Plus uses that format for P25, so
  the upstream CPS and Plus read each other's P25 channels. Plus's own modes keep their records (YSF 0xA6, NXDN 0xA7,
  dPMR 0xA8): the tag paths take `RADIO_MODE_P25` only (YSF is a native-modem channel too), and the Start new gate
  ignores the mode bytes Plus reads. `CONFIG_P25_MODE2` now also reads the 0xA5 records of Classic r4-r7 and the
  r7-based Plus (as they read there: Selective squelch, TX NAC Same as RX); saving such a channel writes the RFKV form.
- **Separate RX / TX NAC** (owner's item 38): upstream's (`channel_t.p25_tx_nac_override`: 0 = Same as RX, else TX
  NAC + 1; the editor's "RX NAC" / "TX NAC" rows; `p25_lab_set_channel(rx, tx, tg, id, selective)`). Plus's own
  storage (0x5000 | NAC in an 0xA5 record's TX tone word) and its TX NAC row are gone. Kept on top: the VFO's TX NAC
  (RAM only), Home's VFO row "NAC $293>$659", `#` = Any (RX) / Same as RX (TX) and `# #` decimal entry on both rows,
  the CH_MODE 2 import's TX NAC. Upstream's rules apply: RX Any with Same as RX transmits with $293 (Plus used to make
  such a channel RX only, toast "Any NAC: RX only": gone; the VFO follows the same rule), an explicit TX NAC $F7E /
  $F7F is refused on save (Plus used to read 3966 typed there as Same as RX), unit IDs up to 16,777,214, an empty
  P25 Radio ID is "Default" (the radio's). CH_MODE 2's "hear every talkgroup" is now the Normal squelch (every group
  on the RX NAC, the talkgroup kept for TX) instead of talkgroup Any / RX only.
- **P25 CAI library** (`third_party/p25cai`, locked by `tools/sources.py verify-vendored`; `src/p25/p25.c` / `p25.h`
  are its caller binding). Plus's edits of the old p25.c moved: the unit-to-unit / emergency / other-LCF decode is
  `src/p25/p25_lcx.c` (GPL; the library's own `p25cai_lc_decode`, the frame decoded once more only for an LCF 0x03
  link control), and trunk following frames TSDUs with the library's control channel receiver
  (`p25cai_control_receiver`, as `voice.c` runs it): a TSDU comes whole at its microslot boundary, a protected TSBK
  (P bit) is dropped, "bad" counts dropped TSDUs. Its 140 B share the YSF framer's storage (a union in `p25_lab.c`;
  a trunk receive is never a YSF one).
- **Native P25 guard timer**: r12 gave timer 6 to the speaker FIFO and moved the native lease guard to timer 4, which
  APRS's AFSK owns (Classic refuses APRS with native P25). Plus builds with `HN_GUARD_ON_TIMER5`: the guard takes timer
  5 (`TIMER_BOARD`, unused on the DM-32); Classic keeps timer 4 and its refusal.
- **YSF transmit** (switch off) follows r8/r13's P25 live path: the microphone conditioning and a release wait with
  no timeout.
- **Build**: `--plus` installs its own .c files; a Classic build leaves them out and removes ones a Plus build left
  (the stack check reads every source in the tree). `tools/classic_standard.py`'s writes feed later transforms.

Measured (`--plus --stack-check --verify-rebuild`, zero warnings, forced rebuild identical): FLASH 840,764 B (r7 base:
833,604), RAM 210,584 B of 211,456 (872 B free; r7 base 210,136). What r13 added: the speaker FIFO's fourth block
+320, the C codec's sine table in RAM +1,024 against its smaller context -1,568, a microphone block +320, About's
buffer +240, `channel_t` +16 B per copy (P25 fields no longer a union with DMR's, the squelch, the TX NAC, the mode
tag: about 25 copies, +512), the editor's message buffer +64; Plus's TSDU receiver shares the YSF framer (0). Stacks:
UI 268 B free (r7 base 368: the deepest path is upstream's own RFKV read from the editor, Classic r13 itself has 288),
radio 760, p25 worker 328 (the C codec's synthesis path). Classic r13 (`--classic`) builds with the same RAM as
upstream's and its suites pass.

## RAM budget (DM-32: 211,456 B static RAM, the RTOS heap included)

Classic r7 reproduced bit for bit (`forced_rebuild_identical`): 310,460 B flash, 180,480 B RAM.
Cost of each switch Classic turns off, measured one at a time on top of Classic (2026-11-15):

| Switch | Flash +B | RAM +B |
|---|---:|---:|
| GPS | 1,440 | 400 |
| DMR_GPS (with GPS) | 752 | 0 |
| SFR | 10,400 | 1,600 |
| DMR_ROAMING | 12,364 | 2,336 |
| DUAL_WATCH | 20,044 | 5,480 |
| DMR_SIGNALING | 14,880 | 5,712 |
| DMR_EMERGENCY | 17,712 | 5,840 |
| CRASH_REPORT | 16,588 | 5,984 |
| DMR_SMS | 38,192 | 6,616 |
| HOTSPOT | 34,612 | 11,200 |
| ZONE_SHARE | 52,340 | 12,504 |
| APRS | 40,168 | 15,144 |

Combinations (shared code makes them cheaper than the sum):

| Set | RAM | Free |
|---|---:|---:|
| GPS, DMR_GPS, DUAL_WATCH, DMR_ROAMING, SFR, APRS, GPS_SKY | 206,472 | 4,984 |
| GPS, DMR_GPS, DUAL_WATCH, DMR_ROAMING, SFR, DMR_SMS, DMR_TMS, DMR_EMERGENCY | 197,936 | 13,520 |
| first set + DMR_SMS | overflow by 1,240 | — |

## Plus v1 preset

`GPS DMR_GPS DUAL_WATCH DMR_ROAMING SFR DMR_SMS DMR_TMS DMR_EMERGENCY AM_RX BCAST_FM APRS` on top of
Classic (since 2026-11-19 also `HOTSPOT` with `HOTSPOT_SPLIT=n`: "MMDVM hotspot" below), plus our own `P25_SCAN`, `SPECTRUM`, `FOX`, `CW_BEACON`, `LONE_WORKER`, `ALMANAC` and `NAV`: 462,180 B flash (51.3%),
205,664 B RAM (97.3%, 5.8 KB free), all task
stacks inside their limits, forced rebuild identical, `make test` clean (ASan/UBSan host suites).

How APRS fit: the cable diagnostics are sized for a product. `NT_TRACE_BLOCKS_CFG=1` (TX block trace,
8.4 KB at 192) and `P25_REPLAY_RECORDS=1` (bench replay, 2.3 KB at 64) gave back 10.7 KB; Classic keeps
the full sizes. RTOS heap (40.5 KB, `boards/dm32/freertos_board.h`): task stacks ~31.1 KB + control
blocks, FM ring and queues ~4.6 KB → ~3.8 KB spare by estimate; confirm `tasks.heap_min_free` on the
radio. APRS adds no task.

Largest remaining RAM users: `ucHeap` 41.5 KB, frame buffer 38.4 KB, P25 encoder 7.2 KB, voice 6.9 KB,
decoder 6.1 KB, P25 audio FIFO 5.8 KB, APRS state 7.2 KB + rings 6.2 KB. More digital modes later
need mode-exclusive sharing of these (owner agrees modes run one at a time).

### RAM map and the v1.0.2 saving (branch `ramsave`, 2026-11-24)

For the software P25 receive probe (about 4 KB wanted; `docs/upstream-survey-2026-11-24.md` finding 4) two of the
three savings of RadioFoundry 454a5b76 (#792, MIT) were ported (`tools/plus_ramsave.py`, switches `PLUS_FB_SAFE_BYTES`
and `PLUS_SHARED_SLOT_BUF` in `plus_features.PLUS_RAM_TRIM`, Plus builds only); the third, the start-up stack in the
RTOS heap, was already in (`prepare_startup_stack`). No feature removed, no task stack changed.

| Change | Freed | How |
|---|---:|---|
| Frame buffer of the safe area only | 4,300 B | `gfx.c` `fb_words` holds the 220 x 310 area inside the bezel (34,100 B) instead of the 240 x 320 panel (38,400 B). Nothing was ever drawn in the 10 / 5 px insets (every drawing call is clipped to the safe area, `gfx_clear` leaves them palette entry 0); now `display_dm32.c` writes the rows to that window (`st7789_write_window_indexed`) and paints the insets in the clear color (`fill_insets`) with the first frame, after `gfx_invalidate` and when the clear color changes. `gfx_read_rgb565` still returns the whole panel. The debug link's packed screenshot answers "unavailable" for it (the host reads the RGB565 form: same picture). `display_dm32.c` checks at build time that `PLUS_FB_SAFE_BYTES` is exactly the safe area's size and refuses web control / HTTP (not ported) |
| One settings slot buffer | 256 B | `settings.c` `next_slot` and `put_record`'s read-back share `slot_buf` (next_slot's scan ends before the read-back; under the storage lock) |
| One storage slot buffer | 256 B | `storage.c` `scan_region` and `mark` share `region_slot` (mark runs after the scan loop, or from `storage_claim`; under the storage lock) |

Measured (`--plus --stack-check --verify-rebuild`, zero warnings, forced rebuild identical, every task's stack
fits with the same free bytes as before, the least free prvIdleTask 136 B): `ddm25` ab45bbe FLASH 882,432 B, RAM
209,488 B (1,968 free); `ramsave` FLASH 883,264 B (+832), RAM 204,696 B (**-4,792 B, 6,760 B free**; the 1,500 B floor
kept). Tests: `tools/test_ramsave.py` (in classic-test): every UI simulator gallery, audit and worst-case screen (718
runs, DM-32 and DM-1701 classes, every theme) drawn with the whole-panel and the safe-area frame buffer, the emulated
panel compared after every tick (identical; a broken inset repaint fails 48 of them); gfx unit checks (odd insets,
more than 16 colors, edges, `gfx_invalidate`), the array's last byte under ASan, the panel driver's window write,
upstream's settingsTest and codeplugTest output line for line the same with the shared buffers. Only the panel itself
can prove the LCD side: docs/plus-radio-test.md FB-1 .. FB-7.

The 30 largest static RAM users after it (`csky-elf-nm -S --size-sort`, `.data` / `.bss`):

| B | Symbol | File |
|---:|---|---|
| 34,900 | ucHeap (RTOS heap: task stacks, queues) | boards/dm32/board.c |
| 34,100 | fb_words (frame buffer; was 38,400) | core/ui/gfx.c |
| 7,328 | a (APRS state) | core/aprs/aprs.c |
| 7,168 | enc_state | platform/hrc7000/vocoder.c |
| 6,144 | dec_state | platform/hrc7000/vocoder.c |
| 5,788 | fifo (P25 audio) | core/p25/p25_lab.c |
| 5,372 | voice | core/p25/p25_lab.c |
| 4,400 | rp_buf (call replay; lent to cross-band) | core/p25/p25_lab.c |
| 4,096 | buffer (sector) | core/storage/storage.c |
| 3,796 | sm | core/radio/radio_task.c |
| 2,296 | eng | platform/hrc7000/dmr_glue.c |
| 2,096 | test | core/native_modem/native_lab.c |
| 2,048 | req | core/cps/cps_openfw.c |
| 1,728 | txBursts | core/dmr/dmrDataService.c |
| 1,728 | data_store | core/hotspot/hotspot.c |
| 1,640 | b | core/radio/dota.c |
| 1,280 | spk_q | platform/hrc7000/audio_pcm.c |
| 1,280 | row_hash | core/ui/gfx.c |
| 1,032 | reply | core/debuglink/debuglink.c |
| 1,024 | rx_buf | platform/hrc7000/uart.c |
| 1,024 | full_sine (.data) | libdm32_imbe.a (fft.o) |
| 1,024 | fault_stack | platform/hrc7000/irq.c |
| 960 | recent | core/ui/ui_app.c |
| 960 | events | core/hotspot/hotspot.c |
| 900 | sfr_runner | core/dmr/sfrRunner.c |
| 848 | sector | drivers/cal/baofeng/baofeng_cal.c |
| 824 | ui_st | core/ui/ui_app.c |
| 816 | st_static | core/radio/radio_nxdn.c |
| 796 | s | core/dmr/call/dmr_call.c |
| 768 | r | core/codeplug/codeplug.c |

Left alone (a future job): the six 740 B `radio_view_t` copies (`ui.c` view, `debuglink.c` view, `ui_svc_radio.c`,
`ui_svc_storage.c`, `radio_task.c` shared_view, `ui_dual.c`), 4.4 KB together, but owned by different tasks: sharing
them needs a locking design. The interrupt-entry rows of the stack check (fifo_tick, sys, ts_*, rftx, guard, pa) share
the one interrupt stack, so they give nothing back.

### P25 scan (`CONFIG_P25_SCAN`, ours)

Classic skips P25 channels in a zone scan. Plus scans them on the FM path (the receiver's noise reading
finds the carrier, in a zone scan its signal strength too; the speaker stays muted on a P25 channel). When the
scan holds on one, the native P25 receiver takes it (`native_lab.c` `channel_service`) and gives it back:

| Case | Give back after |
|---|---|
| P25 voice heard, then silence | 1.5 s after the last voice; no cooldown, the scan's own wait for the reply follows |
| Zone scan: no P25 frame of ours at all (analog, another NAC, the carrier already gone) | 1.2 s; that channel is not retaken for 2 s, or for 8 s when the take before it heard none either; the scan moves on at once and passes the channel over meanwhile |
| Zone scan: frames, then none for 0.6 s, never voice (the take landed on a call's tail) | at once, no cooldown: the scan waits there for the reply |
| Frames go on without voice for us (another talkgroup, encrypted); dual watch and multi-watch without voice | 2.5 s; that channel is not retaken for 8 s |
| Just given back | no retake for 0.7 s, so the scan reads the channel again (a call that goes on is retaken) |
| User stops the scan, or presses PTT | the channel stays with the receiver / the transmitter |

Host tests: `tests/classic/test_scan.inc` and `tests/plus/test_zscan.inc` (built as `test_radio_scan` and
`test_radio_mwatch` by `tools/test_classic.py`).
P25 in dual watch uses the same take/give-back: the native receiver takes the P25 channel only
while the watch holds on a signal there (`SCAN_DUAL`, `SCAN_PH_HOLD`).

#### P25 in a zone scan: why calls were missed, and what changed (2026-11-19)

The owner's R3 result: a 3-5 s call was caught only on the 5th zone cycle; once caught, audio and resume were
fine. Found by reading the code and by a host simulation (below); nothing was measured on the radio yet.

| # | Cause | Sure? | Change |
|---|---|---|---|
| 1 | The worker (`p25_lab.c`) starts its receive over 0.5 s after the last valid frame and then reports "no voice heard". The scan's give back read that 0 as "this take never had voice": every call's give back was the no-voice one, with the 8 s cooldown after it. So after each call heard, the same channel was deaf for 8 s (the reply and the next overs lost), and the "1.5 s after the last voice" rule never ran. Dual watch and multi-watch had the same fault | code, reproduced on the host | `native_lab.c` keeps the take's last voice (and last frame) time itself |
| 2 | During a cooldown the scan still stopped on the channel's carrier (FM path, muted) and stayed until the carrier ended plus the resume delay, hearing nothing and scanning nothing else | code, reproduced | the radio core asks `native_lab_scan_stop()`; a channel in its cooldown is passed over |
| 3 | A take on a call's tail (too little left for voice) got the same 2.5 s + 8 s as a foreign carrier | code, reproduced | frames tell them apart: frames then silence = a tail, given back with no cooldown; no frame at all in 1.2 s = not ours, 2 s the first time, 8 s when it repeats |
| 4 | A P25 stop was found only by the FM noise reading. Upstream's gotchas 17.3: on this modem chip the noise reading stayed at its idle value during a DMR call (4FSK, like C4FM) while the strength rose; upstream added the strength for DMR stops only. If our receiver does the same on C4FM, a P25 stop sees nothing within the 150 ms dwell. P25 search finds its hits by strength | likely, **to be confirmed on the radio** (R3b) | a zone scan's P25 (and YSF) stop also counts the strength (DMR's scale: -100 dBm at squelch 5, 3 dB a level); the second poll of it in a row holds the scan |
| 5 | Late entry: voice needs the talkgroup (LDU1) and clear voice (LDU2), so it starts 0.36-0.54 s after the receiver is on the call | by design (`voice.c`: no audio before the encryption state is known) | not changed; with 1-3 it no longer costs a call |

Not changed: FM and DMR stops, the dwell, the hold / resume settings, dual watch and multi-watch stops (they
keep the 2.5 s limit; they gain only fix 1), P25 search, P25 channel receive.

Host simulation (`tests/plus/test_zscan.inc`): the real radio state machine and the real `native_lab.c` on the
fake board; the transmitter (HDU, LDUs, TDU), the FM path's readings and the worker are models. A zone of 8
(once round in 1.2 s) or 16 channels (2.4 s) with one P25 channel, 60 calls a cell at random phase; "caught" =
at least two LDUs played. Single = calls 12-20 s apart; conversation = the next over 1.5-6 s after the last.
Before -> after:

| Zone | Receiver's noise reading | Traffic | 2 s calls | 3 s | 5 s | Air time heard |
|---|---|---|---|---|---|---|
| 8 | follows the carrier | single | 100 -> 100 % | 100 -> 100 % | 100 -> 100 % | 72 -> 73 % |
| 8 | follows the carrier | conversation | 42 -> 100 % | 47 -> 100 % | 55 -> 100 % | 30 -> 80 % |
| 8 | deaf to C4FM (cause 4) | single | 0 -> 100 % | 0 -> 100 % | 0 -> 100 % | 0 -> 71 % |
| 8 | deaf to C4FM | conversation | 0 -> 100 % | 0 -> 100 % | 0 -> 100 % | 0 -> 76 % |
| 8 | around the squelch line | single | 93 -> 100 % | 98 -> 100 % | 100 -> 100 % | 67 -> 72 % |
| 8 | around the squelch line | conversation | 45 -> 100 % | 48 -> 100 % | 60 -> 100 % | 28 -> 77 % |
| 16 | follows the carrier | single | 55 -> 70 % | 100 -> 100 % | 100 -> 100 % | 56 -> 56 % |
| 16 | follows the carrier | conversation | 32 -> 65 % | 43 -> 100 % | 55 -> 100 % | 22 -> 64 % |
| 16 | deaf to C4FM | single | 0 -> 67 % | 0 -> 100 % | 0 -> 100 % | 0 -> 60 % |
| 16 | deaf to C4FM | conversation | 0 -> 65 % | 0 -> 100 % | 0 -> 100 % | 0 -> 68 % |
| 16 | around the squelch line | single | 42 -> 60 % | 90 -> 100 % | 95 -> 100 % | 47 -> 58 % |
| 16 | around the squelch line | conversation | 22 -> 63 % | 40 -> 100 % | 58 -> 100 % | 19 -> 65 % |

What is left is the scan's own round: a 2 s call in a 16-channel zone is over before the scan comes by a third
of the time, and the start of every call is lost for up to one round plus about half a second. The model's
receiver start time (60 ms) is a guess, and so are the three receivers; the radio decides (R3a-R3d).

On the radio, read only: debug link `0x21 [12]` returns a version word (1) and twelve counters (u32 each, counted
modulo 65536 since power-on): zone scan stops on a P25 channel, those with a carrier, those passed over in a
cooldown, takes, takes that heard a frame, takes that played voice, give backs by cause (call ended, tail, no
frame, frames without voice for us), and the last take's milliseconds to its first frame and to its first voice.
`tools/plus_txdiag.py` (lab repo) needs the query allowed and printed. How to read them:
`carriers` far below the calls made = cause 4 is not cured (noise and strength both miss it: check the channel's
squelch level and the strength the Home meter shows); `takes` without `synced` = the probe time (1.2 s) is too
short for this modem's start, compare `sync_ms`; `quiet` high on a channel that only carries our calls = the
same; `cooled` high = calls arriving inside a cooldown.

### Spectrum and close call (`CONFIG_SPECTRUM`, ours)

Tools > Spectrum (tool 9). The channel receiver sweeps a span around the frequency in use (250 kHz, 500 kHz,
1 MHz, 2.5 MHz; 32 points, 64 from 1 MHz up, 30 ms a point) and the screen draws each point's strength as a
bar, its peak hold as a mark, the sweep's floor (median) as a line. Close call: the strongest point at least
12 dB over the floor and -105 dBm or stronger is the hit, named under the plot.

| Key | Does |
|---|---|
| Up / Down, knob | center by a quarter span |
| Left / Right | span |
| OK | VFO to the hit (else the strongest point), sweep ends, Home |
| Back | sweep ends, screen closes |

While it runs the sweep owns the receiver (`radio_sm_poll` returns after it; speaker muted in `outputs`).
Any other user request ends it and tunes the channel again; so does the screen not reading it for 3 s
(Home, timeout). A P25 channel's native receiver waits while it runs. Code:
`integration/radiofoundry/spectrum/` (engine, screen), hooks in `tools/plus_features.py`. Tests:
`tests/plus/test_spectrum.c` (engine) and `test_plus_spectrum_sm` in `tests/classic/test_scan.inc`
(the real state machine). Not on the radio yet: the FD6818's RSSI after a 30 ms settle is unverified.

### Fox hunt (`CONFIG_FOX`, ours)

Tools > Fox hunt (tool 10): the channel in use's strength large in dBm and S units (S9 = -93 dBm), a bar with a
peak mark, and a "vario" tone in the speaker: 400 Hz every 700 ms when weak up to 2.4 kHz every 120 ms at
-45 dBm. Left / Right: virtual attenuator 0/10/20/30 dB (moves the scale so a strong signal near the fox still
changes the tone); OK clears the peak; Back turns the tone off. The tone stops by itself 5 s after the screen
was left. The tone is a new beep (`BEEP_TONE`, any pitch, `beep_set_tone`). Not on a P25 channel (the native
receiver owns it). Tests: `tests/plus/test_fox.c`, and the state machine part in `test_scan.inc`.

### CW beacon and SOS (`CONFIG_CW_BEACON`, ours; transmits)

Tools > CW beacon (tool 11): "DE <call> K", "CQ CQ DE <call> <call> K" or "SOS SOS SOS DE <call>", once or
every 30 / 60 / 180 s, keyed by the radio's CW ID keyer (FM carrier, CW tone keyed; Settings' CW speed and
pitch) on the channel's TX frequency. The callsign is the radio name's (Settings > My radio, 4-7 letters and
digits). Every channel TX check applies (TX inhibit, band, RX only, battery); a P25 channel, a hotspot or the
SFR role refuse it. PTT or any other user request stops it, a message on air is cut at once; an interval
beacon stays armed when the screen is left. Test: `Plus CW beacon` in `test_scan.inc` (once, periodic, PTT
cut, no callsign, TX inhibit, stop).

### Lone worker (`CONFIG_LONE_WORKER`, ours)

Tools > Lone worker (tool 12): Off, 5, 10, 15, 30 or 60 min (Left / Right; RAM only, off after power off). No
key and no PTT for that long: the TX time-out tone every 10 s for 30 s with "Lone worker: press a key", then
the emergency tone every 3 s ("Lone worker: ALARM") and the backlight on, until any key. Runs in the UI task
whatever screen is open (`ui.c`). Test: `tests/plus/test_lone.c`.

**On alarm** (Up / Down on the same screen; RAM only like the time, so **Sound only** after every power on: the
radio never transmits by itself unless the owner chose it for this session). The other choices are offered only
when the build has them and are shown in the warning color with "then the alarm and it TRANSMITS":

- **DMR emergency** (`CONFIG_DMR_EMERGENCY`): when the alarm stage starts, `lone.c` makes the request the
  emergency key makes (`ui_svc_emergency(true)` -> `dmr_emergency_start`), nothing of its own. Upstream then does
  what its emergency settings say (defaults: the emergency alarm CSBK 3 times, then an emergency call to the
  channel's talk target with the microphone keyed by itself for 10 s, then "in emergency" until canceled; the
  settings are changed over the debug link only). Its gates are upstream's: `data_can_send` (a DMR channel, the
  call stack running, not the hotspot, `radio_sm_tx_check` clean: TX inhibit, RX only, band, CC / slot Any, DMR
  search and trunk following; an own ID; not while roaming looks for a site), the data service sends the alarm
  only while PTT is up, and the hot mic call goes through `ptt_down` like a key press (its TX checks and the TOT apply). As
  upstream specifies, an emergency call does not wait for a busy channel.
- **APRS SOS** (`CONFIG_APRS_MSG`): `aprs_sos_set(true)`, what OK on Tools > APRS > SOS calls (that page's
  question is skipped: choosing the action was the consent). The engine sends the Mic-E emergency position at
  its next tick and every 2 minutes, on the APRS frequency with its own gates (callsign, an amateur APRS
  frequency, AFSK, a position, CSMA on a busy frequency).

The request is made at the alarm's beats (every 3 s) until it is accepted, then never again in that alarm: one
emergency / one SOS start per alarm. While it is refused the local alarm goes on and the toast and the Lone
worker screen say why: "Not sent: needs a DMR channel" (an FM or P25 channel selected, RX only, TX inhibit, no
ID...), "SOS not sent: no position", "SOS not sent: APRS not ready"; it goes as soon as the gate opens. Once it
went they say "DMR emergency sent" / "SOS position sent" (the SOS line only after the engine really sent one).
The first beat says "Lone worker: ALARM" (or the reason of a refusal known at once); the outcome shows from the
second beat (3 s).

**Cancel**: any key other than PTT ends the local alarm and cancels what the alarm started, as upstream's own
cancel does (`dmr_emergency_cancel`: the remaining alarm repeats are dropped, the hot mic is released, the radio
leaves emergency, toast "Emergency canceled"; SOS: off, toast "SOS off"). What was already sent stays sent: tell
the listeners by voice. PTT ends the tone only, so the emergency call can be answered with the emergency option
still set; the next other key cancels. An emergency or SOS the user started himself before the alarm is not
started again and is not canceled by that key. The time starts again after the key, as before.

Cost: FLASH 776,128 -> 777,200 B (+1,072), static RAM 208,024 -> 208,024 B (four one-byte states in the word
the timer already used), stacks unchanged (UI 368 B free). Host test: `test_lone.c` built a second time with
`-DLONE_TEST_TX` against upstream's unmodified `ui_svc_emergency.c` and `dmr_emergency.c` with a recording data
service and a fake APRS SOS (Sound only never asks; once per alarm; refusals and their reasons; the gate opening
in the alarm; key cancel, PTT no cancel; the user's own emergency / SOS left alone). Not done: the settings
store (the choice is not kept over power off, on purpose); a P25 or FM emergency.

### Sun & Moon (`CONFIG_ALMANAC`, ours)

Tools > Sun & Moon (tool 13): for the GPS position and the RMC date (now carried to `ui_position_t.date_dmy`),
sunrise / sunset, civil dawn / dusk, day length, and the moon drawn as it looks with its phase, lit fraction and
age. Left / Right: UTC offset in half hours (+03:00 first). The sunrise equation in single precision; checked
against published times within 3 min (Istanbul, Ankara, a polar day) and known 2024 moon phases
(`tests/plus/test_almanac.c`). Needs a GPS fix: DM-32 GPS is unverified upstream.

### Waypoints and Go-To (`CONFIG_NAV`, ours)

Tools > Go-To (tool 14): a compass rose with an arrow to the target, its distance and true bearing, and the time
to get there at the GPS speed. Targets: saved waypoints (OK saves the GPS position as WP1, WP2, ...; 8 kept, the
oldest replaced; OK held deletes the one shown) and every APRS station heard with a position. North up while
standing; heading up (GPS course) from 3 km/h. The DM-32 has no magnetic compass, so standing still the arrow is
relative to true north. Waypoints are in RAM only (gone at power off): persisting them needs a storage record
of their own. Great circle from the APRS engine. Test: `tests/plus/test_nav.c` (Istanbul-Ankara against a double
precision great circle, relative bearing, ETA).

### P25 search (`CONFIG_P25_SEARCH`, ours; receive only)

Tools > P25 search: finds P25 anywhere in a range whatever its NAC and talkgroup. Ranges: the frequency in use
+-500 kHz / +-1 MHz / +-2.5 MHz, 430-440 MHz, 144-146 MHz (Left / Right), 12.5 kHz steps.

| Stage | How |
|---|---|
| Sweep | the channel receiver steps the range, 30 ms a step (+-1 MHz: 161 steps, about 5 s a pass; 430-440 MHz: 801 steps, about 24 s), speaker muted |
| Hit | a step 10 dB over the noise floor (slow average of the quiet steps) and -115 dBm or stronger |
| Probe | the native P25 receiver takes that frequency with NAC F7E (any) and no talkgroup filter; valid P25 frames within 0.7 s (encrypted ones count too) = P25 |
| P25 | the call plays; the found list (16, newest first; 8 up to v1.0.5) gets the frequency, NAC, talkgroup and source; given back 1.5 s after the last frame and the sweep goes on from the next step |
| Not P25 | given back at once; that frequency is not probed again for 10 s |

PTT never transmits here: it is consumed and stops the search. Any other user request ends it and tunes the
channel; the search stops by itself 5 s after its screen was left. Code: `integration/radiofoundry/spectrum/p25search.*`,
`ui_p25search.c`, `native_lab.c` (`search_service`), hooks in `tools/plus_features.py` (`prepare_p25_search`).
The plus build (`CONFIG_SEARCH_SURE`) changes the hit, probe and skip rules: "Search reliability" below.
Tests: `tests/plus/test_p25search.c` (engine) and `test_plus_p25search_sm` in `tests/classic/test_scan.inc` (the real
state machine and native admission: sweep, any-NAC probe, found list, give back, skip, PTT never keys).

**Found list key (2026-11-21, owner: "how many frequencies, which NAC, which group have traffic").** The P25, DMR and
all digital searches keep ONE entry per frequency + mode + code (P25 NAC, DMR colour code, YSF DG-ID, NXDN RAN) +
group (P25 talkgroup, DMR / NXDN talkgroup or called ID; YSF none: its entry holds the last callsign), 8 at most. A
call there updates that entry (calls + 1, heard time, last source) and moves it to the top; a new key goes on top and
the oldest entry drops when the list is full. A report that doesn't know the code or the group yet (P25: the NAC reads
0xFFFF, no link control yet; DMR: no colour code / LC yet) goes to the entry the probe already holds, or the newest
entry of that frequency and mode it fits; the P25 search starts no entry without a NAC. When the group then turns out
to be another one within 1.5 s (`P25S_MOVE_MS`, `DMRS_MOVE_MS`: the call's link control came late, or a reply on the
other slot still carried the last call's talkgroup), the call just counted moves to its own entry. Two entries of one
frequency and mode therefore always differ in a code or group both know. Revisits read a frequency with several
entries once a round. The PC search log (`p25s` / `dmrs` / `alls` sections, `searchlog_view.c`) is unchanged.
Root cause of the beta.7 duplicate (159.125 NAC $178 TG 1 listed with 1 and 2 calls, the PC log flipping between
them): the P25 search keyed by frequency + NAC and took the NAC from `voice.active_nac`, which the decoder resets to
`P25_NAC_ANY` (0xFFFF) after a terminator (TDU) and a frame that failed, while the frame counter still moved; that
report started a second entry for the same frequency, with the talkgroup and source of the last caller (taken even
when no new caller had been heard on this frequency, `native_lab.c` now compares the caller sequence with the take).
Tests: `test_found_key` in `tests/plus/test_p25search.c` and `test_dmrsearch.c`, the key block in
`tests/plus/test_allsearch.c`, the terminator and stale caller steps of `test_plus_p25search_sm`.
The search screens' Up / Down pick keeps the entry's key too (not only its frequency), so every entry of a
frequency can be picked and saved. Budget (`--plus --stack-check --verify-rebuild`: zero warnings, forced rebuild
identical, the least free prvIdleTask 136 B): `ddm25` 8e4647d FLASH 844,896 B, RAM 209,608 B (1,848 free); this
branch FLASH 845,652 B (+756), RAM 209,640 B (+32, 1,816 free).

The channel scan of saved P25 channels (P25 scan above) with NAC F7E, TG 0 and RX only also listens to any NAC and
talkgroup; its dwell is 150 ms a channel (Settings: scan dwell).

### DMR search (`CONFIG_DMR_SEARCH`, ours; receive only)

Tools > DMR search: finds DMR anywhere in a range whatever its color code, timeslot and talkgroup. Same ranges and
keys as P25 search (Left / Right, OK start / stop), 12.5 kHz steps. The board stays in DMR the whole time; the call
stack is set to hear everything (hear all, any color code, either slot: the `CONFIG_DMR_ANY` filters), direct mode
framing.

| Stage | How |
|---|---|
| Sweep | a step is read three times, a poll (25 ms) apart, 30 ms after the retune; its level is the peak (a direct mode burst is on air 30 ms in every 60, so one reading lands in it). About 100 ms a step: +-1 MHz (161 steps) about 16 s a pass, 430-440 MHz (801 steps) about 80 s |
| Hit | the peak 10 dB over the noise floor (slow average of the quiet steps) and -115 dBm or stronger |
| Probe | the frequency is held; the modem's bursts with a good check since the retune are counted before any filter (`dmr_call_heard`, a hook in `rx_burst`) |
| DMR | two bursts within 600 ms (a repeater sends every 60 ms; a direct mode call has a sync once per 360 ms superframe). Noted: frequency, color code (the latest burst that names one), slots with traffic (named by BS or TDMA direct sync), RPT (BS sync seen) and / or DIR (MS sync), the last call's talkgroup and source |
| Call | a voice call plays (any talkgroup); held while it lasts and 2 s after it for a reply, then the sweep goes on from the next step. No call to play within 1.5 s of the hit (an idle repeater, data, an encrypted call, which is marked): on, probed again on the next pass |
| Not DMR | after 600 ms; that frequency is not probed again for 10 s |

The plus build (`CONFIG_SEARCH_SURE`) changes the hit, probe and skip rules of this table and of the all digital
search: "Search reliability" below.

Found list: 16 entries (8 up to v1.0.5; it scrolls: "Found lists: 16 finds, scrolling" below), newest first ("433.5000 CC1 TS2 RPT 3m", then "TG 2620 from 2620123"), kept across range
changes; every 16 steps one find in the range is read again (round robin), so a new call there is caught in about two
seconds. Up / Down pick a find; OK on it stops the search and puts the VFO there in DMR with its color code and its
slot (when one slot was seen). A repeater find puts the VFO on its output frequency, simplex: set the TX offset
before talking through it. No band plan on the find's VFO (owner decision 2026-11-22, "Pre-release hole hunt:
transmit safety"). Not over a dual / multi-watch or the air watch: "Stop the scan or watch first".

Receive only: while it runs `radio_sm_tx_check` refuses everything (PTT, data and ACKs, an SFR repeater role,
roaming probes) and no APRS job starts. PTT is consumed and stops the search (nothing keyed until the next press);
any other user request, or any retune of the channel (`tune()`), ends it and tunes the channel again; the search
stops by itself 5 s after its screen was left. A P25 channel's native receiver lets go when the search starts and
takes the channel back after it. Code: `integration/radiofoundry/spectrum/dmrsearch.*`, `ui_dmrsearch.c`, hooks in
`tools/plus_features.py` (`prepare_dmr_search`, after `prepare_dmr_any`), two guards in `native_lab.c`. Tests:
`tests/plus/test_dmrsearch.c` (engine) and `tests/plus/test_dmrsearch_sm.inc` (the real state machine with the
simulated modem: hear-all stack, sweep, found list, call played, hang, resume, PTT never keys, stops, P25 channel
kept off; built without the P25 search).

### DMR search: the color code scan (branch `dmrs3`, beta.8 candidate)

The owner's report on the beta.7 candidate `fe36611c`: a DMR search over 436.000-436.500 never finds the other radio
in the room (DMR direct mode on 436.275, CC1, TS1, TG 1, low power), while a DMR channel on the same frequency on
Home receives it and P25 search finds a P25 radio. Two host-model fixes before this (`searchfix`,
`CONFIG_SEARCH_SURE`) predicted success and the radio disproved them, so this round compared, statement by statement,
what the radio is set to do on the working channel and during the search's probe.

**Proven by code reading** (pinned RadioFoundry `dfbaf20c` plus our transforms, the built tree
`build/radiofoundry-p25`), most certain first:

| # | Channel 436.275 CC1 TS1 on Home (works) | DMR search / all digital DMR probe of 436.275 (misses) | Weight |
|---|---|---|---|
| 1 | `tune()` -> `dmr_begin` -> `dmr_configure`: `cfg.cc = 1`, `listen.any_cc` false -> `modem_config` `mc->cc = 1` (`core/dmr/call/dmr_call.c`) -> `hrc7000_dmr_set_cc_filter(1)`: LOCAL_CC = 1, cc_opt 0, dynamic sync threshold | `dmr_configure` while `dmrs_on` sets `listen.any_cc` (our hunk in `tools/plus_features.py` `prepare_dmr_search`) -> `mc->cc = -1` -> `cc_filter = -1`. In the pinned HR_C7000 driver that is a **color code scan**: `rx_tick` steps LOCAL_CC to the next code after 4 receive slot interrupts (120 ms) with no good burst and releases the slot sync each step (`drivers/modem/hrc7000/hrc7000_dmr.c` `rx_tick`, `CC_SCAN_TICKS`); one code is deframed at a time (cc_opt 0); `rx_resync` is off without a filter | **The cause, most likely.** RadioFoundry replaced this scan with LOCAL_CC cc_opt 1 in `d1a7ae4` (#583) after the SDR bench showed it "heard nothing": it steps on slot interrupts, and those stop while the chip hears a code it doesn't deframe. The sweep before the probe passes the carrier's skirt (12.5 kHz below it: slot timing, nothing usable), which steps the scan off CC1; at the probe the chip then sits on a wrong code, gets no slot interrupt, never steps back, and `dmr_call_heard` counts zero bursts for the whole 0.6-1.1 s window. The probe is left as "not DMR" and skipped 10-30 s. Explains "never", and why only DMR (P25 search uses the native receiver, not this driver) |
| 2 | the receiver on the channel's own frequency | the run's target was the middle of the strongest run: an even run of equal steps (a radio in the room raises its neighbours to the same level) gave a half step, 6.25 kHz off the channel, where the DMR modem can't decode (`searchsure.h` `sure_target`) | possible (depends on how many steps the carrier raises equally: unmeasured) |
| 3 | - | a run of 16 steps within 4 dB became the floor with no probe (`SURE_WIDE`), even with a carrier standing out in it (hole hunt A3) | possible only if the room radio raises 200 kHz flat; unmeasured |
| 4 | FD6818 in DMR (`set_mode(DMR)`), `rx(hz, ch.bw, no tone)` | the same register set and call (`dmrs_tune` / `alls_setup`), 12.5 kHz (DMR channels are 12.5 kHz) | no difference. The sweep reads the level in DMR mode (the `dmrs2` idea: flat readings); the survey found gain 0x13 identical in FM and DMR; not pursued here, the live sample below measures it |
| 5 | `cfg.ts = 1`, `rmo` false (simplex): no slot lock | `any_ts`, `rmo` false: no slot lock either; hear all | no difference for a direct mode sender with TDMA / MS sync |
| 6 | - | RadioFoundry `2093f64`: BS-synced bursts with no CACH (a simplex hotspot) numbered from a junk TC and dropped as the other slot's | not the owner's case (a handheld in direct mode sends MS or TDMA direct sync; the channel works without it); ported anyway, for hotspot reception on channels and in searches |

Why every host test passed: the radio state machine suites (`test_dmrsearch_sm.inc`, `test_allsearch_sm.inc`) use a
simulated modem that treats `cc_filter -1` as "every code heard", and the search model (`test_search_sure.c`)
decodes any DMR within 1.5 kHz. Neither ever ran the HR_C7000 driver's scan.

**Changed** (under `CONFIG_RF_FIXES` or `CONFIG_SEARCH_SURE`, both on in `--plus` / `--public`):

- Port of RadioFoundry `d1a7ae4` (#583), the driver part (`tools/plus_rfports.py` `prepare_rfports_cc_any`): no
  filter is LOCAL_CC cc_opt 1 (every code deframed, RX_TYPE_INFO names it) with RF_MODE b12 (dynamic sync threshold)
  cleared, as cc_opt 1 requires; cc_opt 0 and b12 set again (in that order: never cc_opt 1 with b12) with a filter
  and (ours) when the DMR engine halts, so FM and the native P25 / YSF receiver (which saves and restores RF_MODE but
  never touches LOCAL_CC; `dm32_native.inc` enters through `set_mode(DMR)` -> run -> `hrc_dmr_leave` -> halt) see the
  chip as Classic leaves it (verifier finding D1 on b930bd7: its halt set b12 and left cc_opt 1). No scan; the stale
  timing restart also without a filter; `set_cc_filter` switches cc_opt with no restart; every receiver restart
  applies the filter (as upstream's), so a filter set while keyed takes effect when the transmission ends. The search's probe is now set up as the channel is, except that it
  hears every code (so the fixed sync threshold). Also affects "Any" color code channels (`CONFIG_DMR_ANY`, RX only)
  and ERDM users (`cc2`); not digital monitor (ours only sets hear all there).
- Port of RadioFoundry `2093f64` (#933), the driver part (`prepare_rfports_bs_direct`): a BS burst is numbered from
  its TC only on a repeater channel or after a TC lock; otherwise `ts` 0 and an aligned reply keys as after MS sync.
- `searchsure.h`, both engines: a run of three or more steps is probed on a channel step, never a half step: its one
  step reading `SURE_PEAK_DB` (3 dB) over every other, else its middle step (an even run: the middle step nearer the
  strongest reading). Two equal steps still give the half step (6.25 kHz raster). A 16-step flat run is still the
  floor, unless one step reads 3 dB over the rest: that step is probed first and the floor takes the run's level when
  the probe ends (hole hunt A3). Known cost (verifier, not fixed: the engine keeps no per-step levels): an overloaded
  plateau of three or more equal steps around a signal on a 6.25 kHz raster (x.xx625) is now probed on a step 6.25
  kHz off it (before: the half step, right), and an even plateau around a grid channel may be probed on the central
  step 12.5 kHz off it when the tie goes the wrong way (before: 6.25 kHz off, also undecodable for DMR).

**Host-modelled**: `hrc7000DmrTest` `test_search_probe_cc1` runs the probe on the driver with the chip modelled as
RadioFoundry describes it (deframes and gives slot interrupts only for a code LOCAL_CC lets through): switch off (the
pin, beta.7) the skirt moves the scan off CC1 and 1.1 s of a CC1 sender gives **0 bursts**; RF fixes on, every burst.
It is a regression test of the hypothesis on upstream's description of the chip, not a reproduction of the radio's
failure. Plus upstream's `test_cc_any` and `test_rx_bs_direct_call` (adapted), and ours `test_native_after_search`
(a native P25 entry after the search finds cc_opt 0 and b12 set) and `test_cc_filter_after_tx`. `test_searchsure`: an even plateau is probed on
F (not F + 6.25 kHz), a run's clear peak on the peak, a wide run's 3 dB peak probed (beta.7: never), a flat wide run
still the floor. The search model (`tools/test_searchfix.py`) keeps its figures (owner's case 197 of 200, median 2.6
s; every row within a few finds of the `searchfix` table) but cannot show this fix: it never modelled the scan.

**Not proven**: cc_opt 1 itself on this radio (upstream merged it "untested on a radio"; their later DM-32UV HIL runs
pass DMR receive, not stated with no filter); that the scan really stood on a wrong code during the owner's probes
(only the live sample below can show it); items 2 and 3.

**Radio test (owner, beta.8 candidate)**: the other radio DMR direct mode on 436.275, CC1, TS1, low power, same room,
keyed in 10-20 s overs. (a) Tools > DMR search 436.000-436.500: found within about 10 s ("436.2750 DMR CC1 TS1 DIR"),
the call plays. (b) The other radio on CC7: found as CC7. (c) Tools > All digital search, same range: found as DMR.
(d) Home, the 436.275 CC1 channel: still receives and talks. (e) A P25 channel, then P25 search: still receive (the
dynamic threshold is back after DMR). Rows SX-3 / SX-6 / AD-* in [plus-radio-test.md](plus-radio-test.md) for the
rest.

**Read-only live sample** (owner's approval needed: serial port, read only, nothing keyed or written; on the beta.7
build installed now, then on beta.8). The FD6818 registers (RadioFoundry's CHIP_REG is not ported) and the HR_C7000's
(READ_MEM refuses the modem block: read-to-clear registers) can't be read directly; the read-only views tell the
cause apart. The lab repo's `tools/plus_live.py` sends GET_VIEW only; its allowlist would gain GET_DIAG (0x03, payload
the first line index; read only: the diagnostics lines, `hrc_dmr_stats_line` for the modem) and GET_VIEW sections 4
(`dmr_stats`) and 29 (`dmrs`). Each step about 20 s, polled every 0.5 s, the other radio keyed:

1. Home on a DMR channel 436.275 CC1 TS1: GET_VIEW 0 (`rssi_dbm`, `noise`; FD6818 0x67 / 0x65 converted) and GET_DIAG
   (modem lines: `tk` ticks, `ts` slot interrupts, `si`, `V` / `H` voice and headers, `crc`, `u` unusable, `rs`
   restarts, `cc` the last code). Expected: `tk` +33 a second, `V` climbing, `cc1`.
2. The same frequency in FM (an FM channel or the VFO in FM): GET_VIEW 0. `rssi_dbm` in FM against step 1 tests the
   `dmrs2` idea (the DMR register set reading flat or low) directly.
3. Tools > DMR search 436.000-436.500 running: GET_VIEW 29 (`dmrs.phase`, `dmrs.at`), GET_VIEW 0, GET_DIAG. On beta.7,
   if the scan is the cause: while `dmrs.phase` is the probe at 436275000, `tk` and `V` / `H` stand still, `cc` stays
   stale, and the phase goes back to the sweep after 0.6-1.1 s. On beta.8: `V` / `H` climb during the probe, `cc1`,
   the find in `dmrs.f0`.
4. Optional, beta.8: step 3 with the other radio on CC7.

### All digital search (`CONFIG_ALL_SEARCH`, ours; receive only)

Tools > All digital search (Turkish "Tüm dijital arama"; tool 39, after CW decoder; Tools > ISS (40) follows it, then Battery (41); no other tool's number moved):
finds P25, DMR, YSF and NXDN anywhere in a range. Same ranges, step and keys as P25 / DMR search (Left / Right, `*`
and digits open the range editor, OK start / stop, Up / Down pick a find, Back stops). On a hit it probes the modes
in the owner's priority order **P25 > DMR > YSF > NXDN**; the first mode confirmed wins.

It is the DMR search's engine with a second kind (`dmrsearch.c`: the sweep, the hit rule, skip list, revisits, found
list, call, hang and resume are the DMR search's, unchanged) and the DMR search's screen with a flag
(`ui_dmrsearch.c`). The two kinds share the engine's RAM: starting the other kind clears the found list, and a
snapshot or peek of the kind not running reads as stopped with nothing found (so the other screen keeps nothing
alive). Each mode is probed with the receiver this tree already has for it; there is no receiver that hears all four
at once:

| Stage | How |
|---|---|
| Sweep | on the FM path (as P25 search), read as the DMR search reads (three readings a step, so a direct mode DMR burst is caught; with `CONFIG_SEARCH_FAST` its quick first reading) |
| P25 (first) | the native C4FM receiver takes the frequency with NAC and talkgroup Any (the P25 search's take and give back in `native_lab.c`); confirmed by a valid P25 frame (any NAC) within 700 ms of the take |
| DMR | the board in DMR mode, the call stack hearing every color code, slot and talkgroup (the DMR search's `dmr_configure` while `dmrs_on`); confirmed by two bursts with a good check within 600 ms of the setup |
| YSF | the native receiver again, in YSF mode with DG-ID Any (`p25_lab_set_ysf`); confirmed by a frame whose FICH held within 700 ms of the take |
| NXDN | the FM path with the software 4FSK modem (`radio_nxdn_poll` on the probe's frequency, RAN Any); confirmed by frames with a good LICH within 900 ms |
| None | the frequency is skipped as a non-digital carrier (10 s, 30 s when found again soon after with the faster sweep), the sweep goes on |
| Found | as the DMR search: a voice call plays (any NAC / talkgroup / DG-ID / RAN), held while it lasts and 2 s after it; nothing to play within 1.5 s of the confirmation (an idle repeater, a control channel, data, encrypted): on |

A carrier that is none of the four costs the four windows plus the hand-offs, about 3 s, then it is skipped; one of
them is found within its own window after the earlier modes ran out (DMR after about 0.7 s, YSF about 1.4 s, NXDN
about 2.1 s). A frequency already in the found list is probed in its own mode first (the rest in order after it), so
revisits of a DMR, YSF or NXDN find don't wait for P25. A mixed mode frequency gets an entry for each mode.

Found list: 16 entries (8 up to v1.0.5), newest first, with the mode as a field:

| Mode | First line | Second line |
|---|---|---|
| P25 | `433.5000 P25 NAC $1C8/456 3m` | `TG 655 from 1234567` |
| DMR | `438.7125 DMR CC1 TS2 RPT 3m` | `TG 2620 from 2620123` / Encrypted |
| YSF | `439.1000 YSF DG 0 3m` | `from TA2DOU` (the header's source callsign, packed base 40 into the entry's two numbers: no extra RAM) |
| NXDN | `438.8000 NXDN RAN 5 3m` | `TG 101 from 1234` / Encrypted |

OK on a find stops the search and puts the VFO there in the find's mode (every mode in the VFO): DMR with its color code
and slot as the DMR search does; P25, YSF and NXDN with NAC / DG-ID / RAN Any (receive only by `vfox_fix`'s rule). No
band plan on an FM / DMR find's VFO (owner decision 2026-11-22; hole hunt B4 below is withdrawn). No find save on this screen (the find
save writes P25 and DMR channels only).

Receive only, as the DMR search: `radio_sm_tx_check` refuses everything while it runs and no APRS job starts; PTT is
consumed and stops it (during a native P25 / YSF probe `native_lab.c` hands the receiver back first); any other user
request ends it and tunes the channel again, including the DMR search's request (that one then starts with its own
list); it stops by itself 5 s after its screen was left. The FM path's listeners (FM caller ID, pager, dPMR, the
channel's own NXDN) keep off while it runs.

PC search log: a third debug link section `alls` (30), read like `p25s` / `dmrs` (read only, not counted as a look):

```
alls.on=0|1 alls.phase=N alls.mode=P25|DMR|YSF|NXDN alls.at=HZ alls.lo=HZ alls.hi=HZ alls.n=N alls.seq=N
alls.fI=HZ,MODE,CODE,TSMASK,SYNCMASK,GROUP,ENC,DST,SRC,CALLS,AGE_S,ID,CALL
```

(`seq` and `ID` since branch `slog2`: "Search log on the PC" below.)

CODE is the P25 NAC, DMR color code, YSF DG-ID or NXDN RAN (65535 = not known); TSMASK / SYNCMASK as `dmrs` (DMR only);
DST / SRC the talkgroup and source (YSF: 0); CALL the YSF callsign (the last field, empty otherwise). The PC programmers
(C# `SearchLogBook`, Rust `searchlog.rs`) poll all three sections and log a row per new call; the CSV gains a last
column `caller`. The `dmrs` section still prints CC 255 for a color code not named yet.

Cost (plus build): flash 840,664 -> 844,360 B (+3,696), static RAM 209,568 -> 209,592 B (+24; 1,864 B free,
the 1,500 B rule kept; radio task stack 728 B free) (two engine bytes, the native take's kind and caller sequence, the
YSF DG-ID, the screen's flag; the found entry stays 24 bytes: the NAC widened the code to 16 bits, the flags became
bits). Code: `integration/radiofoundry/spectrum/dmrsearch.*` (the kind, the order, the windows), `radio_alls.inc` (the
radio core's side, included into `radio_sm.c`), `ui_dmrsearch.c` (`ui_allsearch_screen`), `native_lab.c` (`all_heard`,
the PTT guard), `p25_lab.c` (`p25_lab_ysf_dgid`), `searchlog_view.c`; hooks in `tools/plus_alldigital.py`. Tests:
`tests/plus/test_allsearch.c` (engine: order and windows, every mode's find, call and hang, skip, the find's mode first,
mixed mode, hand-offs, kinds, callsigns; with and without the faster sweep) and `tests/plus/test_allsearch_sm.inc` (the
real state machine and native admission: FM sweep, native P25 probe found / played / hang / give back, DMR after P25 on
the board's DMR mode, PTT never keys, the other search's request, the idle stop). Radio test rows AD-1.. in
`docs/plus-radio-test.md`.

What only the radio can confirm: the sweep's readings on the FM path catch a DMR direct mode carrier as well as the DMR
search's readings in DMR mode; the FM / DMR board mode switch inside a probe (the DMR stack's start and its first
bursts within 600 ms); the native receiver's lock within 700 ms for P25 and YSF; the NXDN modem's acquisition within
900 ms (NXDN receive itself is still unverified on the radio, docs/nxdn.md).

### Found lists: 16 finds, scrolling (branch `searchlist`, after v1.0.5)

Owner report 2026-11-25: on P25 search, DMR search and All digital search the found list stopped at 8, and Down moved
the highlight past the screen's last row (the screens always drew from the newest find until the screen was full,
while Up / Down picked rows below that). Now:

- `P25S_FOUND_MAX` and `DMRS_FOUND_MAX` are 16 (newest first; a new key on top, the oldest drops at 17). The DMR
  engine's list is shared by DMR and All digital search as before. `p25s_start` keeps the list in place (it clears
  what lies before `found_n` and after `found[]`) instead of copying it on the radio task's stack.
- The screens (`ui_p25search.c`, `ui_dmrsearch.c`) keep `top`, the first find drawn (one byte each, reset when the
  screen opens). Each draw brings it to the picked find so that find is drawn whole, both lines (the P25 "ID" line
  when it has a source; the DMR / all digital talkgroup / source / encrypted line): a picked find above `top` becomes
  the first row, one below the screen's end moves `top` down until it fits. New finds arriving on top move the picked
  find down a row (it is followed by frequency + key as before) and `top` follows. Nothing picked: `top` 0, the list
  shows from the newest. A find at the bottom whose second line has no room is drawn with its first line only, as
  before; it is never the picked one.
- "^" (finds above the part shown) and / or "v" (finds below it) are drawn at the right end of the Pass line, which is
  fitted into the width left; the save line ("Saving 3 of 16") has the row to itself.
- The debug link sections (`searchlog_view.c`, `SEARCHLOG_ROWS` 8) still carry the newest 8 finds: GET_VIEW has 1002
  bytes of text, and 16 `alls` lines (up to about 90 bytes each) with the header and the counters' line would not
  fit (the counters' line would be the first to go). An entry that hears a call moves to the top, so the PC programmers
  (they read `f0`..`f7`) still see every change; `X.n` is the radio's count, up to 16.
- The find save (`#` saves all: `ui_findsave_start` with up to 16, `uint8_t` counts) writes up to 16 channels into the
  new zone; a full zone ends it with the count so far, as before.
- Revisits are unchanged (one found frequency in the range every 16 steps, round robin), so with more than 8 found
  frequencies in the range each is read again less often.
- Cost (plus public build): RAM 205,352 -> 205,856 B (+504: the P25 list +160, the DMR list +192, the screens' shared
  copy `ui_scratch` +144, `top` 2 B), flash 893,900 -> 894,552 B (+652).
- Tests: the engines keep 16 and drop the oldest (`tests/plus/test_p25search.c`, `test_dmrsearch.c`); the screens in
  upstream's simulator, English and Turkish (`tests/plus/test_ui_scan.c`, `sl_*` cases): Down through all 16 with the
  picked find drawn whole and the only one highlighted, Up back to none showing the newest, the marker, four new finds
  arriving while the 12th is picked, a short list unchanged, the layout check on every step. Host-tested only.

### Search log on the PC (`p25s` / `dmrs` / `alls`; branch `slog2`, beta.7 hole hunt A2, B5, B9-B12)

The PC programmers' Search log page (C# `SearchLogBook` / `DebugReaders.SearchLog`, Rust `searchlog.rs` /
`debug::searchlog_tool`) reads the three debug link sections every second (GET_VIEW 28 / 29 / 30, read only, not
counted as a look) and keeps ONE line per mode + frequency + code + group with a call counter, also all night.

Firmware side (`searchlog_view.c`): every section has `X.seq=N`, the engine's calls counted since power on (16 bits,
wraps; `dmrs` and `alls` show the same engine's); every entry line ends with the entry's serial `ID` (before the YSF
`CALL` on `alls`), given when the entry is made and kept while the radio fills in its NAC / color code / talkgroup:

```
p25s.fI=HZ,NAC,TG,SRC,CALLS,AGE_S,ID
dmrs.fI=HZ,CC,TSMASK,SYNCMASK,GROUP,ENC,DST,SRC,CALLS,AGE_S,ID
alls.fI=HZ,MODE,CODE,TSMASK,SYNCMASK,GROUP,ENC,DST,SRC,CALLS,AGE_S,ID,CALL
```

A call that the engine moves to its right talkgroup (late link control: `calls--` on the held entry, `calls++` on the
right one) bumps `seq` once; when the held entry's counter is already 0 (no decrement) the call is a new one and bumps
`seq`. Cost: the P25 serial fills the found entry's padding (16 bits); the DMR serial is a full byte (8 bits, mod 256)
in the byte the mode had, the mode moved into the flags byte as 2 bits (the entry stays 24 bytes, checked by a
`_Static_assert`); 7 bytes of statics. Plus build rebased on ddm25 3118a86: flash 867,816 B (96.30 %), static RAM
208,584 B (2,872 B free).

How the PC counts (the old count read a corrected counter as a restart: 5 then 4 showed 9; a half known entry left a
bogus "-" / "CC?" line and a second line; the P25 and all digital lists were merged by the highest counter): each
entry is followed by engine (P25, or the DMR engine shared with the all digital search) + ID + frequency + mode; the
change of its CALLS goes on its line (a moved call is one call: one line down by one, the other up). A serial wraps
and a hot entry can outlive its number's next use, so two live entries may share a serial: they differ in frequency or
mode, which is part of the key; the same engine + ID + mode + frequency twice in one poll counts the newest only. Its
calls move to another line only for a fill-in: the old key had an unknown field (group 0, colour code / NAC / DG-ID /
RAN not known) and its known fields agree; the half known line goes and its first-heard time is kept. Any other key
change on the same serial (TG 91 then TG 92), or its counter going down by more than the one moved call (5 then 1),
is a new entry: the old line keeps its calls and the new one counts all of its own. A counter exactly one down is the
moved call only when another entry of the engine rose in the same poll or the engine counted no new call (`seq`
unchanged: the other entry is read in the next poll); one down while `seq` moved and nothing rose is a new entry too
(branch `slog3`). A line exists only while it has calls: an entry seen without a call yet makes no line (table, CSV,
frequency count), and a line whose calls went back to 0 (its only call moved to another talkgroup) goes once no entry
with calls is on it; a later call brings it back with its first-heard time. A line's first-heard is the time of its
first call (not when its entry was first seen without one); "Clear the log" forgets it, so a line made again after
the clear is first heard at its next call. The radio's uptime going back (not
its 49.7 day wrap) or a `seq` going back is a restart: the entries start anew, nothing counted is lost or counted
twice. `seq` growing more than the entries' calls is calls on entries the PC never saw (more than the 8 sent changed between two
polls): shown as "N calls may be missed"; the balance never goes below 0 (so it never hides a later miss), a call the
entries showed before `seq` had it (counted between the radio printing the two) is owed for one poll only. Not seen as
missed: calls of a radio restart's first minutes made on entries gone before the PC's first poll after it (while it
waits for the radio, up to 60 s + 5 s), since `seq` starts again from 0 there. An entry not seen for 10 polls is
forgotten. "Clear the log" keeps the entries known: only calls heard after it count.

Since the beta.9 candidate (branch `fastsrch`, "Faster searches" below) the section of the engine that ran last ends
with a counters line `X.st=...`; the page shows it as a stats line and each CSV session file ends with a `stats` row
per engine. A firmware without it shows neither.

The CSV (decided 2026-11-22): one file per logging session, `logs\search-YYYYMMDD-HHMMSS.csv`, named after the moment
the log was first started; never overwritten (a program restart starts a new file; a name taken gets "-2", ...); a run
past midnight stays in its file; Stop and Start again in the same program run go on in the same file. Each session
file counts what the radio still lists at its first poll (the radio's own 8), so two session files may share those
calls. UTF-8 with a BOM, the cells separated by Windows' list separator (";" with Turkish regional settings, "," with
English; Rust: `GetLocaleInfoEx(LOCALE_SLIST)`, "," off Windows) and, with a separator other than ",", the decimal
separator of the regional settings in the MHz column (433,5000 in Turkish, so Excel reads a number; Rust
`LOCALE_SDECIMAL`), CRLF lines; a cell starting with `= + - @` (a YSF
callsign may start with "-") gets a leading `'`, a cell with the separator, a quote or a line break is quoted. While
Excel holds the file (the rename fails) the rows go to `search-...-open.csv` beside it with a message; once the file
is free it is written whole again and the side file goes.

All night: Windows is kept awake while the log runs (`SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)`, C#
on the UI thread, Rust on the log's worker thread; a no-op elsewhere; the screen may still go off). The reader runs
with `--reconnect`: a port that fails (cable pulled, PC slept, port gone) or a radio silent for 60 s (time, not polls)
closes the port and tries it again every 5 s ("WAITING:" lines, the page shows "waiting for the radio", the table
stays). A radio that answers 3 polls in a row without any `X.seq` line (Classic, a firmware before v1.0.0-beta.7, or
one built without the searches: empty sections, "bad argument", `X.built=0`) ends the run with exit 4 and the page
says "this radio's firmware has no search log (needs v1.0.0-beta.7)". A search that stopped on the radio (5 s after
its screen was left, or a restart) shows "stopped (hh:mm)". The Rust page holds the port like the C# `AnyBusy`: Health,
Live, the install wizard's radio steps, restore and the data pack write wait while the search log (or the live view)
runs, and Start log waits while one of them runs (`App.busy`, `Radio.busy`). The "CSV open in another program" message
is cleared only while it is still the message shown.

B5 (`native_lab.c` `all_heard`): a YSF probe's find now takes the worker's callsign only when its caller sequence moved
since the take (as P25's), so a callsign of an earlier call on another frequency no longer lands in the find or the CSV.
Test: `tests/plus/test_allsearch_ysf_radio.inc` (the all digital search with YSF built in, in the real radio state
machine; `tools/test_classic.py` `test_radio_allsearch_ysf`). Engine tests: the moved call counts once in `seq`, an
entry keeps its ID while its talkgroup is filled in (`tests/plus/test_p25search.c`, `test_dmrsearch.c`). PC tests:
C# `SearchLogTests` / `SearchLogReaderTests`, Rust `crates/ddm32-core/tests/searchlog.rs` (fakes only).

### Search reliability (`CONFIG_SEARCH_SURE`, branch `searchfix`; needs SEARCH_FAST)

The owner's beta.7 report: P25, DMR and all digital search "skip a lot and miss"; a DMR search over a typed range of
about 436.000-436.500 MHz did not catch the other radio sending DMR direct mode (436.275 or 433.200, CC1, TS1, TG 1,
both radios on LOW power in the same room), and the stepping was slow. Audited end to end (engines, radio core
hooks, native probe) and reproduced in a host model (`tests/plus/test_search_sure.c`, below). Nothing was measured on
the radio: the rows SX-1.. in `docs/plus-radio-test.md` say what to read there.

**Root causes, most likely first** (the model's figures before the fix in brackets):

| # | Cause | Effect |
|---|---|---|
| 1 | **A strong nearby carrier.** A radio a few metres away reads strong 12.5-50 kHz off its frequency too (adjacent channel spill, an overloaded front end: a plateau of equal readings). The sweep goes upwards, so it met the carrier's lower skirt first and probed every strong step one by one: 0.6 s each, not DMR (off frequency), skipped 10 s / 30 s. The 8-entry skip list overflowed on a plateau, so the same steps were probed again every pass, and the real channel was reached seconds later, often after the over had ended | owner's case (436.275 in 436.000-436.500): found in 60 s 169 of 200, median 21.5 s, 57 probes a minute; all digital search 84 of 200 |
| 2 | **The floor could lock up.** It started at -125 dBm and only quiet steps moved it. A receiver whose quiet reading sits at -115 dBm or above (the FD6818's formula has no board correction on the DM-32; other boards read 20-40 dB high) made every step a "hit" against -125: no step was ever quiet, so the floor never learned. Every step was probed and skipped: the sweep stood still ("slow"), the screen's hits climbed, the real signal was met only by chance | floor -112: P25 28 of 200, DMR 71, all digital 0; sweep 0 steps a second |
| 3 | **Signals off the 12.5 kHz grid.** A signal on a 6.25 kHz raster (x.xx625), or any channel when the typed range starts off the grid (436.010 + n x 12.5 kHz is 2.5 kHz off every channel), reads on two steps but decodes on neither: probed off frequency, skipped | half step: P25 0 of 200, DMR 0; owner's case typed from 436.010: 59 of 200 |
| 4 | **Probe windows short for late entry.** A direct mode voice call has a sync once per 360 ms superframe; one sync lost and the stack's start leave 600 ms short. The P25 search's native receiver had 700 ms, the zone scan gives the same receiver 1.2 s (its start is "under 700 ms", the tail is what was lost). A failed probe of a real channel skipped it 10 s, 30 s when it failed again within a minute | part of every row above |
| 5 | **An over ending during the probe** (or before the native receiver's start) left nothing heard: the real channel was skipped for 10-30 s, so the next over there was missed too | short overs |
| 6 | All digital: a hit is probed P25 first (0.7 s and the hand-offs), then DMR after the FM -> DMR switch: a short DMR over was often over before its DMR probe began | DMR direct 156 of 200, median 17 s |

Not a cause: the reading's lag after a retune. The radio task polls every 25 ms; a step is read at the poll after
the retune at the earliest and the FD6818's strength reading is a few ms behind (BK4819-class part); SEARCH_FAST's look
back already covers a slower one (the model's tau 15 ms rows). The 75 ms DMR step is the floor for direct mode with
25 ms polls (three readings so one lands in a 30 ms burst whatever its phase); a faster one would need the 10 ms tick
to read the level (upstream's radio task), left for later.

**What changed** (the engines `p25search.c` / `dmrsearch.c` with `searchsure.h`, both kinds of the DMR engine):

| | Now |
|---|---|
| Floor | learned from the first step (that step makes no hit), falls at once to a lower reading, follows quiet steps slowly, rises only 1/4 dB per strong step (a long transmission or a cluster of strong neighbours can't lift it). A run of 16 equal strong steps (200 kHz flat) is the band's level raised, not a carrier: the floor takes it |
| Run | a strong step is not probed at once: the sweep goes on while the next steps read as strong or stronger (within 4 dB of the run's strongest; a stronger step starts a new run) and then probes **the middle of the strongest run**: the peak of a strong carrier with its neighbours raised, the middle of an overload plateau, the half step between two equal steps (436.28125 at 12.5 kHz). The middle is read again (all three readings) before the probe; quiet there now (the over ended): on, nothing skipped |
| Skirt | after a probe, the steps up to 50 kHz above the run that read 10 dB under it are that carrier's: not probed (4 s, the same pass) |
| Grid | the steps are multiples of the step (436.010-436.500 at 12.5 kHz reads 436.0125 .. 436.2750 ..) |
| DMR probe | the radio core hands the engine the level on every probe poll (`dmrs_heard_t.rssi_dbm`). A carrier whose level rises and falls as a direct mode one does, or that brought a single burst, is held `DMRS_PROBE_LONG_MS` 1.1 s (two superframes and the start); a repeater or a steady carrier 0.6 s as before |
| P25 probe | 1.2 s (the zone scan's figure); the radio core reads the level while the native receiver probes (`p25s_level`) |
| Skips | only a carrier that stayed on air for the whole window with nothing of the mode heard is skipped: a carrier that went off the air (its level under the hit's half margin for 200 ms) is given back at once, never skipped, no other mode tried; one burst / frame heard: never skipped. A skip covers half a step either side (a run's middle may come out half a step off next pass) |
| All digital | a hit whose readings rose and fell (TDMA) is probed as DMR first (P25 can't be it); a steady one in the owner's order P25 > DMR > YSF > NXDN as before. P25 window 1.2 s |
| Screen | the sweep line shows the steps a second ("Sweep 436.2750  13/s"; left out when the line has no room); "Pass N  hits H  floor F" as before. Together the three figures tell the owner's report apart: hits climbing on a quiet band = the floor; steps a second far under 13 (DMR) / 40 (P25) = probes |

Unchanged: receive only (PTT stops the search, nothing keyed), the stop 5 s after the screen was left, the found list
key, the revisits, the PC search log sections (`p25s`, `dmrs`, `alls`), and the engines without the switch (the
model builds both).

**Host model** (`tests/plus/test_search_sure.c`, run by `tools/test_searchfix.py`; the same engines built with
SEARCH_SURE 0 and 1): the radio task's polls (25 ms +-1), the receiver (noise +-1 dB at -124 dBm or -112; selectivity
6.25 kHz 6 dB, 12.5 kHz 30 dB, 25 kHz 45 dB, 37.5 kHz 55 dB, 50 kHz 60 dB, further 80 dB; a reading ceiling of -45 dBm
for a radio in the room; a first-order lag tau 5 ms, 15 in one row), the DMR modem (within 1.5 kHz only; from 60 ms
after a retune, 150 ms after the all digital search's FM -> DMR switch; three headers then a sync every 360 ms, each
caught with probability 0.85; a repeater's every 60 ms), the native P25 receiver (start 250-1000 ms, a frame every 180
ms). The transmitter keys 5-20 s overs with 3-10 s pauses from a random moment (TDMA phase random); 200 transmitters a
row at a random step of +-1 MHz (433-435 MHz) unless the row says; found = in the found list within 60 s.

| Row | Found of 200 | Median s to find | 90 % within s | Probes a minute | Steps a second (no transmitter) |
|---|---|---|---|---|---|
| p25-overs | 184 -> **200** | 8.1 -> **3.7** | 28.0 -> 10.6 | 10.1 -> 12.9 | 40.0 -> 40.0 |
| p25-close | 89 -> **200** | 19.4 -> **4.7** | 99.0 -> 12.9 | 41.8 -> 13.1 | 40.0 -> 40.0 |
| p25-highfloor | 28 -> **200** | 41.8 -> **4.0** | 99.0 -> 10.7 | 67.6 -> 12.3 | 0.0 -> 40.0 |
| p25-half | 0 -> **200** | 99.0 -> **4.0** | 99.0 -> 11.2 | 6.8 -> 12.7 | 40.0 -> 40.0 |
| p25-busy | 145 -> **195** | 18.6 -> **11.7** | 99.0 -> 31.6 | 52.8 -> 29.4 | 6.3 -> 12.7 |
| dmr-owner-436275 | 169 -> **195** | 21.5 -> **2.5** | 99.0 -> 19.2 | 57.4 -> 17.5 | 13.3 -> 13.3 |
| dmr-owner-offgrid | 59 -> **196** | 21.9 -> **2.5** | 99.0 -> 13.8 | 57.8 -> 16.3 | 13.3 -> 13.3 |
| dmr-owner-433200 | 0 -> **0** | 99.0 -> **99.0** | 99.0 -> 99.0 | 57.7 -> 5.4 | 13.3 -> 13.3 |
| dmr-direct | 186 -> **187** | 9.8 -> **9.3** | 35.2 -> 29.9 | 5.8 -> 4.0 | 13.3 -> 13.3 |
| dmr-direct-lag15 | 184 -> **185** | 8.9 -> **9.1** | 31.1 -> 30.6 | 5.5 -> 3.8 | 13.3 -> 13.3 |
| dmr-close | 89 -> **175** | 19.7 -> **12.5** | 99.0 -> 99.0 | 48.8 -> 5.7 | 13.3 -> 13.3 |
| dmr-strong | 184 -> **189** | 12.4 -> **10.2** | 37.6 -> 24.3 | 12.5 -> 5.0 | 13.3 -> 13.3 |
| dmr-highfloor | 71 -> **190** | 35.8 -> **9.5** | 99.0 -> 31.4 | 91.1 -> 4.2 | 0.0 -> 13.3 |
| dmr-half | 0 -> **175** | 99.0 -> **11.8** | 99.0 -> 99.0 | 4.7 -> 4.0 | 13.3 -> 13.3 |
| dmr-busy | 167 -> **186** | 16.5 -> **13.9** | 99.0 -> 39.8 | 41.7 -> 21.5 | 6.8 -> 9.9 |
| dmr-repeater | 194 -> **194** | 9.4 -> **9.1** | 24.8 -> 24.0 | 6.9 -> 4.5 | 13.3 -> 13.3 |
| dmr-steady | 200 -> **200** | 7.5 -> **6.8** | 11.8 -> 10.8 | 14.8 -> 9.2 | 13.3 -> 13.4 |
| all-owner-436275 | 84 -> **197** | 29.8 -> **2.9** | 99.0 -> 26.4 | 14.1 -> 11.4 | 13.3 -> 13.3 |
| all-dmr-direct | 156 -> **191** | 17.0 -> **10.3** | 99.0 -> 31.8 | 4.6 -> 4.2 | 13.3 -> 13.4 |
| all-dmr-close | 22 -> **165** | 34.3 -> **14.9** | 99.0 -> 99.0 | 11.2 -> 4.6 | 13.3 -> 13.3 |
| all-p25 | 131 -> **183** | 17.9 -> **10.0** | 99.0 -> 29.1 | 4.2 -> 3.8 | 13.3 -> 13.3 |
| all-dmr-repeater | 156 -> **176** | 11.8 -> **10.9** | 99.0 -> 99.0 | 4.3 -> 3.5 | 13.3 -> 13.3 |
| all-highfloor | 0 -> **188** | 99.0 -> **9.3** | 99.0 -> 34.1 | 19.0 -> 3.7 | 0.0 -> 13.3 |
| all-busy | 75 -> **149** | 30.0 -> **26.8** | 99.0 -> 99.0 | 15.4 -> 11.2 | 2.3 -> 3.0 |

99 = not within 60 s for that share. Rows: `owner` the owner's case (DMR direct, -30..-15 dBm with the -45 dBm
ceiling, 436.000-436.500; `offgrid` typed from 436.010; `433200` outside the range: never found by either, the range
is applied as typed); `direct` DMR direct mode -110..-60 dBm; `close` -40..-20 dBm in the room; `strong` -70..-50 dBm;
`highfloor` a receiver reading -112 dBm quiet; `half` on a 6.25 kHz raster; `busy` six FM carriers in the range;
`repeater` a DMR repeater; `steady` a direct mode carrier keyed all the time. What still misses: short overs whose
rhythm matches the pass (one receiver: +-1 MHz is a 12 s pass for DMR; the owner's 500 kHz range is 3 s), and in
`close` the band desensed far and wide (80 dB down everywhere) while the over lasts. The model's checks: never fewer
finds than before (3 of 200 for the random overs), never a slower median or sweep, the owner's rows at least 190 of
200 within a 4 s median, the high floor and half step rows found. Unit test of the engines step by step:
`tests/plus/test_searchsure.c` (floor, run middle, half step, plateau, skirt, gone, long window, skips, grid, wide run,
steps a second, all digital DMR first). The real radio state machine's P25, DMR and all digital search suites run with
the switch (`test_radio_searchfix`).

What only the radio can settle (rows SX-*): the floor the FD6818 reads on a quiet band (SX-1), how far a radio in the
room raises the readings around it (SX-6: the run's middle assumes the strongest step is the channel), the DMR modem's
lock within 1.1 s (SX-3, SX-11), the native P25 receiver's within 1.2 s (SX-8).

Cost (`--plus --stack-check --verify-rebuild`: zero warnings, forced rebuild identical, every task fits, radio task
728 B free, the least free prvIdleTask 136 B): `ddm25` dbc0682 FLASH 846,028 B, RAM 209,688 B (1,768 free); this branch
FLASH 848,544 B (+2,516), RAM 209,792 B (+104: the two engines' run, skirt, floor flag and probe levels, the views'
step time; 1,664 free).

### Faster searches (`CONFIG_SEARCH_HYBRID`, branch `fastsrch`, beta.9 candidate; needs SEARCH_SURE)

The owner's request after beta.8 found the direct mode DMR radio on 436.275 (2026-11-23): all three searches should
find digital voice faster, SDR-style (look across the range, go to the strongest reading, try to decode there at once,
move on when it isn't digital). OpenDMR (va3bpf/OpenDMR) was named as fast; its licence forbids copying, so only ideas
were taken from the lab repo's review of it (docs/opendmr-review-2026-11-22.md there): the peak of several level
samples per step, read 10 ms after a retune. Two earlier search fixes were predicted by a host model and then disproved
by the radio, so this round **measures first**: every search now counts what it does and the PC shows it, and the old
algorithm stays selectable on the radio for a side-by-side test.

**What is measured and what is modelled.** Nothing in this section has been measured on the radio yet. The counters
below are built so that the owner's radio test *is* the measurement. Every timing claim marked "model" comes from the
host model (`tests/plus/test_search_sure.c`, the same engines compiled for the PC against a simulated band); the
constants marked "code reading" come from reading this tree or OpenDMR's.

**1. Counters (both algorithms).** One shared block (`spectrum/searchhy.*`, the engine that started last owns it; one
search runs at a time). The search log sections `p25s` / `dmrs` / `alls` (GET_VIEW 28/29/30) gain one last line for the
engine that ran last (left out when a section is full; older PC programs ignore it):

```
X.st=ALGO,UP_MS,PASSES,PASS_MS,PASS_STEPS,PROBES,FOUND,NOSYNC,PARTIAL,GONE,SKIPPED,EARLY,WATCH,PROBE_MS,SWEEP_MS,FIRST_MS,SEEN_MS,SYNC_LAST,SYNC_MAX
```

| Field | Meaning |
|---|---|
| ALGO | `fast` or `classic` (below) |
| UP_MS | ms since the search started (stopped: up to its last probe / sweep change) |
| PASSES, PASS_MS, PASS_STEPS | complete sweeps; the last one's duration (probes included) and steps |
| PROBES | probes started; outcomes: FOUND (mode confirmed), NOSYNC (nothing of the mode heard, skipped), PARTIAL (something heard, not enough), GONE (the carrier went off the air during the probe, or the search stopped during it); PROBES = FOUND + NOSYNC + PARTIAL + GONE once no probe runs |
| SKIPPED | run targets passed over because they were in the skip list |
| EARLY | always 0 in this build (an early DMR probe end was tried and dropped, below; the field stays so the line keeps its form) |
| WATCH | probes of watched carriers (fast, item 3) |
| PROBE_MS, SWEEP_MS | time spent probing and sweeping (a found call's play and hang count in neither) |
| FIRST_MS | from the start to the first find (0 = none) |
| SEEN_MS | the last find: from its carrier first read above the floor (any step within 25 kHz) to the find |
| SYNC_LAST, SYNC_MAX | a found probe's wait for the first frame / burst of its mode (DMR: from the mode's window start; P25: from the hit, the hand-over to the native receiver included), last and largest |

The PC programmers (C# and Rust Search log page) show it as one line ("Fast | pass 4.1 s (161 steps) | probes 12: found
3, no sync 7, partial 1, gone 1 | skipped 4, early 2, watch 3 | probing 38% | first find 6.2 s | seen->found 1.4 s |
sync 0.42 s (max 0.81 s)", Turkish "Hızlı | tur ... | deneme ..."), and every CSV session file ends with a `stats` row
per engine (`stats;DMR;algo=fast;up_ms=...;...`). SYNC_MAX is the number that can later set the probe windows from
data instead of guesses (OpenDMR review item C: "do not shorten the no-frame window until the lock time is measured").

**2. The algorithm switch.** On Tools > P25 search, DMR search and All digital search, **held 0** switches between
**fast** (the default) and **classic** (beta.8's behaviour, figure for figure: the model's classic rows equal the build
without the switch) with a toast ("Search: fast" / "Search: classic (beta.8)", Turkish "Arama: hızlı" / "Arama: klasik
(beta.8)"); a running search restarts with it, a search keeps the algorithm it started with. Kept in RAM while the radio
is on (not stored). A short 0 still opens the range editor typing a digit.

**P25 soft probe (`CONFIG_SEARCH_SOFTP25`, branch `swprobe`, host-tested only).** On Tools > P25 search, held 0 cycles
fast -> **fast + soft probe** -> classic (toast "Search: fast + soft probe", Turkish "Arama: hızlı + yazılım sonda"; off
at power on). With it, a hit is first read in software on the flat FM discriminator (the 8 kHz FM RX RAM ring NXDN
uses) for up to 450 ms: a P25 frame sync and a NID decoded with at most 6 bits corrected list the frequency and NAC at
once and the native receiver then takes it as before; nothing P25-like on a carrier 25 dB or more over the floor is
"not P25" without the native receiver's 1.2 s window; anything else goes to the native receiver as before. Off, nothing
changes. Design, budget, host results and risks: `docs/p25-soft-probe-design.md`; code `spectrum/p25soft.*`,
`radio_p25soft.*`, `tools/plus_softp25.py`; tests `tests/plus/test_p25soft.c`, `test_p25soft_radio.c`.

**3. What fast changes** (everything else is classic: the run following, the skirt, the channel grid, never 6.25 kHz
off for DMR, the found list, All digital's P25 > DMR > YSF > NXDN order and its TDMA rule, receive only, PTT stops the
search, the emergency ends it, no search over a watch, the search log counting):

| # | Change | Why / what bounds it |
|---|---|---|
| 1 | **DMR and All digital sweep: a quiet step in two polls (50 ms) instead of three (75 ms).** The radio task's 10 ms tick reads the level (`board.radio->status`, the same two FD6818 reads the poll does) while a fast search's step waits for it, from 10 ms after the retune; the step's level is the peak of those samples and the polls' readings. Once the samples span 30 ms, no two more than 12 ms apart (a late tick), and none comes near a hit (half its margin), the step is quiet. Anything else goes to classic's settled readings, so a strong step is judged exactly as before | A direct mode burst is on air 27.5-30 ms of every 60. Samples 10 ms apart over 30 ms meet a burst unless all fall in a gap longer than the span: up to 2.5 ms of 60, so about 4 % of the steps on a direct mode carrier read quiet once (the next pass reads them again). The 10 ms settle is OpenDMR's (code reading, same FD6818), not measured here: a slower reading makes quiet steps after a strong one look strong (classic's path: slower, not lost). P25 search keeps one poll (25 ms; its carrier is continuous) |
| 2 | **Candidate memory** (8 entries, 12 B each): every step read strong is noted (level, first and last seen, merged within 25 kHz); this gives SEEN_MS | RAM |
| 3 | **Watch**: a carrier left undecided is read again between sweep steps, strongest first, for 30 s (`SH_WATCH_MS`): its probe ended GONE or PARTIAL, its run's target read quiet before the probe (the over ended), or it was a weaker run that a stronger one took in, at least two steps below the stronger one's target and reading more than 40 dB under it (`SH_SKIRT_DB`: closer than that carrier's own skirt, about 45 dB down two steps off). A watched carrier is read halfway between two found list revisits, which keep classic's every 16 steps; with no find in the range it takes the found list's slot too | A wide range no longer waits a whole pass (10 MHz DMR: 40-60 s) for the next over of a carrier it already saw. The 40 dB rule keeps a strong carrier's own lower neighbours from being watched as phantoms (verifier); it also means a weak signal just below a strong FM carrier is watched only when it reads within 40 dB of it (in the model, -110..-100 dBm under a -60 dBm FM carrier: never) |
| 4 | **A steady carrier found not digital again on a later pass is skipped 2 minutes** (`SH_REJECT_MS`; classic 10 s, then 30 s). Steady: its level never went under the hit's half margin during either probe (P25 too, from the level the radio core reads while the native receiver probes), no TDMA hint, nothing of the mode heard. Anything else keeps classic's skips. A new start (held 0, a range change, leaving and coming back) clears every skip | Fewer probes of the same busy FM channels; the first rejection is still 10 s and the second must come from another pass, so one unlucky probe of a real channel doesn't hide it for minutes; a carrier whose level came and went (DMR TDMA, a strong transmitter's gaps) never gets more than classic's 30 s |

Dropped after the verifier's review (8ac009d): a DMR probe of a "steady" carrier ended at 400 ms. Steady meant no level
reading under floor + 5 dB; with a transmitter in the room a direct mode carrier's TDMA gaps need not read as the floor
(the model with the gap reading 40 dB under the burst: the owner's case in All digital search lost 8-16 of 200). The
probe windows are classic's again (DMR 0.6 s / 1.1 s, P25 1.2 s, YSF 0.7 s, NXDN 0.9 s); SYNC_MAX is what can shorten
them later, from data.

Not done, on purpose: probing weaker candidates later than stronger ones ("strongest first" for every hit). The sweep
already probes a run's peak as soon as the run ends (an outstanding step is never kept waiting for the pass to end),
and deferring a weaker hit only delays it: a carrier's level says nothing about whether it is digital. The strongest
first order is kept where it costs nothing: among the watched carriers.

**Host model, classic -> fast** (`tools/test_searchfix.py` `hybrid_model` runs `test_search_sure.c` built with the
switch, `classic` and `fast`; HOST-MODELLED, not measured; the model as in "Search reliability" above, plus the radio
task's 10 ms tick handing the DMR engine its samples). Run on four random sequences (the default and `SURE_SEED` 11, 22,
33), each without and with the verifier's leak (`SURE_LEAK=40`: a direct mode carrier's TDMA gap reads 40 dB under the
burst instead of the floor: a strong transmitter in the room, a level reading that averages). The checks, on every row
of all eight runs: fast finds no fewer than classic - 4 of 200, its median time to the first find over every trial (a
miss counted as 99 s) is no more than 1 s longer, its sweep no more than 0.5 steps a second slower, and over 120 s runs
it catches no fewer calls a minute (5 %, or 0.1 a minute); plus classic equal to the build without the switch, figure
for figure, the DMR quiet step 19+ steps a second, the owner's rows 190+ of 200 within 4 s. All pass. The default
sequence without the leak (the other seven runs differ by a few finds and tenths of a second; the full table is printed
by the test):

| Row | Found of 200 | Median s (every trial) | Steps a second | Calls a minute |
|---|---|---|---|---|
| dmr-owner-436275 (the owner's room radio, 436.000-436.500) | 197 -> 198 | 2.6 -> **1.3** | 13.3 -> **19.9** | 2.81 -> 2.95 |
| ... with the 40 dB gap leak | 200 -> 200 | 2.6 -> **1.3** | 13.3 -> 19.9 | 3.19 -> 3.12 |
| dmr-strong (one strong direct mode radio, -70..-50 dBm) | 189 -> 198 | 10.7 -> **7.4** | 13.3 -> 20.0 | 2.74 -> **3.36** |
| dmr-direct (-110..-60 dBm) | 188 -> 200 | 9.8 -> 6.9 | 13.3 -> 19.9 | |
| dmr-repeater | 194 -> 199 | 9.1 -> 6.6 | 13.3 -> 19.9 | |
| dmr-busy (six FM carriers in the range) | 184 -> 192 | 15.5 -> 11.6 | 9.9 -> 12.1 | 2.46 -> 3.01 |
| dmr-wide10 (430-440 MHz) | 126 -> 136 | 47.4 -> **33.2** | 13.3 -> 19.9 | 1.51 -> **2.15** |
| p25-overs | 200 -> 200 | 3.7 -> 3.9 | 40 -> 40 | 3.57 -> 3.56 |
| p25-rpt (a P25 repeater, always keyed) | 200 -> 200 | 3.0 -> 3.0 | 40 -> 40 | |
| p25-busy | 195 -> 195 | 12.4 -> 11.7 | 12.7 -> 12.7 | 2.97 -> 2.95 |
| p25-wide10 | 166 -> 172 | 17.8 -> 17.7 | 40 -> 40 | 3.26 -> 3.34 |
| all-owner-436275 | 197 -> 195 | 2.9 -> **1.6** | 13.3 -> 19.9 | |
| ... with the 40 dB gap leak | 195 -> 195 | 3.1 -> **1.5** | 13.3 -> 19.9 | |
| all-p25 | 182 -> 198 | 10.8 -> 7.0 | 13.3 -> 20.0 | |
| all-busy | 149 -> 159 | 32.2 -> 27.5 | 3.0 -> 4.2 | 1.42 -> 1.52 |
| all-wide10 | 97 -> 127 | 99 -> **33.8** | 13.3 -> 19.9 | 1.39 -> **2.16** |
| p25-fmnext / dmr-fmnext / all-p25-fmnext (a weak signal 25 kHz below a -60 dBm FM carrier) | 21 / 0 / 0 -> the same | - | faster sweep (DMR 12.5 -> 17.9) | about 0 in both |

Read with care: the fast DMR step rests on the 10 ms settle (OpenDMR's figure, not ours) and the model's first-order
reading lag. The model shows a hole in the **classic** (beta.8) engine that fast does not close: a weak P25 / DMR signal
just below a strong FM carrier is almost never found (21 and 0 of 200), because the run logic follows the levels up to
the FM carrier, probes and skips it, and forgets the weaker run. The first version of fast watched every such weaker run
and found them (181 / 170 of 200), but it also watched every strong carrier's own lower skirt (phantom probes: P25 1.2 s
each, slower sweeps on busy bands); with the 40 dB rule only signals that stand out from a skirt are watched, and in the
model's selectivity none of those weak ones does. A real fix needs the receiver's measured selectivity (how far down a
carrier reads one and two steps off), which the counters can't give; left open. Unit tests:
`tests/plus/test_searchhy.c` (fast against classic step by step: the 50 / 75 ms quiet step, a late tick handing the step
to classic, a direct mode carrier found at every TDMA phase, classic's probe windows, the 2 minute skip and its
exceptions, the watch after a gone probe on a 10 MHz range, a strong carrier's skirt not probed, strongest first and the
watch's expiry, the latch, every counter: a call's play time in neither total, a probe stopped midway counted gone) and
the searchfix engine tests again on classic in the hybrid build; the real radio state machine's P25, DMR and all
digital search suites run with the switch on fast (`test_radio_searchhy`; its fake receiver's level now follows the time
in 5 ms slices, so the tick's samples see TDMA). PC: C# `SearchLogTests`, Rust `searchlog.rs` and `radio_pages.rs`
tests (fakes only).

**Radio test (owner; receive only, our radio keys nothing; the other radio on the owner's authorised frequencies).**
PC: the Search log page running (it reads the counters once a second; the CSV keeps them). Same signal, old and new,
read the stats line:

1. The other radio DMR direct mode on 436.275, CC1, TS1, low power, overs of 5-10 s with 5 s pauses. Tools > DMR search
   436.000-436.500. Hold 0 until "Search: classic (beta.8)", start, wait for the find, note FIRST_MS ("first find")
   and SEEN_MS ("seen->found"), let it run 2 minutes, note the stats line. Hold 0 ("Search: fast"), the same again.
   Expect (model): fast's first find about half classic's, "pass" about 2/3 of classic's time for the same steps;
   "early" stays 0 in both.
2. The same with the other radio on P25 (NAC $659, TG 101, 433.500, P25 search +-1 MHz). Expect: about the same in
   both (P25's sweep didn't change); SYNC ("sync ... max ...") is the native receiver's lock time, worth writing down.
3. Nothing on air, DMR search 430-440 MHz, 1 minute each way: "pass" fast about 40 s against 60 s, probes 0 (hits 0 on
   the screen). If fast shows probes or hits on a quiet band that classic doesn't, the 10 ms settle is too short on this
   radio: report it.
4. Optional: the other radio FM on 436.300 and DMR on 436.275 at once (two radios), All digital search: fast finds the
   DMR; "no sync" grows by 2 (10 s apart, on two passes) and then stays for 2 minutes (the FM carrier skipped).

Rows FS-1.. in [plus-radio-test.md](plus-radio-test.md). Send back the stats lines (or the CSV files) of each pair.

Cost (`--plus --stack-check --verify-rebuild`, on `ddm25` 2859d25): zero warnings, forced rebuild identical, every
task's stack fits (radio task 676 B free); FLASH 876,652 -> 880,300 B (+3,648, 97.69 %), static RAM +200 B (2,272 ->
2,072 B free; the 1,500 B floor kept). The RAM: the candidate memory 96 B, the counters about 76 B, the engines' own
few bytes; `SH_CANDS` 6 instead of 8 would save 24 B.

### Faster channel scan (`CONFIG_SCAN_FAST`, branch `fastscan`, v1.0.1 candidate)

The owner's request after v1.0.0 (2026-11-23): the zone scan, the channel list scan and the VFO scan (the radio core's
scan, not the range searches) as fast as reasonably possible; OpenDMR's channel scan was named as very fast. Its
licence forbids copying, so only ideas from the lab repo's review of it were used (a reading every few ms from shortly
after the retune; a quiet stop as short as its readings allow), and two facts read in its code: on this radio's FD6818
it trusts the noise reading 20 ms after a channel change (it reads low, a carrier, a moment before that) and steps an
analog channel in 30 ms. Dual watch and the multi-watch ring keep their own timing (their rules are in "The
multi-watch ring" below); nothing here touches a search.

**Where the time went (v1.0.0, code reading; the radio core's scan is upstream's `core/radio/scan.c` + `radio_sm.c`).**
The scan runs on the radio task's 25 ms poll. Each stop: the retune (`tune()`: the FD6818's frequency, the mode switch
and the DMR stack's start or end when the mode changes), then `SCAN_SETTLE_MS` 50 ms in which the scan ignores the
readings, then listening until the scan dwell (Settings: scan dwell, 150 ms by default, at least 50) measured from the
retune; the step comes at the first poll after it. A quiet channel of any mode therefore costs 150 ms (the model: 152
ms with late polls), and that is all the time of a quiet zone: 16 channels 2.4 s a round, 32 4.9 s, 80 12.2 s. Of the
six readings a stop gets, the scan uses five (50-150 ms).

| Mode | Activity (what stops the stepping) | Wait on activity |
|---|---|---|
| FM | the squelch open with the RX tone (noise under the level's line) | a hold; a carrier without the tone: 350 ms for the tone when the channel needs one, else on at the dwell |
| DMR | a carrier by the noise reading or the strength (-100 dBm at squelch 5, 3 dB a level), held 150 ms (direct mode is on air 27.5 ms of 60) | probe 700 ms; with bursts of its colour code since the settle up to 1.5 s (a late entry); a call that plays holds; a call not for us holds nothing |
| P25 / YSF (zone scan) | the noise reading or the strength (DMR's line) | the second poll in a row holds; the native receiver takes the channel (no frame 1.2 s, then 2 s / 8 s cooldown; voice: 1.5 s after it) |
| NXDN / dPMR | the noise reading (the FM path) | as FM |
| any | | resume: carrier (default; 2 s scan delay after the signal), time (5 s hold), stop; priority stops and looks in the wait; nuisance delete; PTT goes back to the start channel |

**What fast changes.** Only a quiet stop's length. From 30 ms after the retune the radio task's 10 ms tick reads the
receiver (`board.radio->status`, the same two FD6818 reads as the poll) while a zone or VFO scan's stop listens. A
reading is quiet when the scan's own carrier rule would see nothing, with a margin: the noise reading at least 8 above
the squelch level's opening line (about 2 dB), and on a digital channel (DMR, P25, YSF, NXDN, dPMR) the strength at least 6 dB under
DMR's strength line, with no DMR call or burst since the retune. When the quiet readings span 20 ms (three readings,
30-50 ms after the retune; DMR 60 ms, a whole TDMA frame, seven readings 30-90 ms) with none more than 12 ms after the
one before (a late tick starts the span again), the scan steps at once through the same `scan_step` as at the dwell's
end, so the priority channel, nuisance delete, the zone and band order and the counts are all as before. The first
reading that is not clearly quiet hands the stop to the classic rules for good: its dwell, probe and hold exactly as in
v1.0.0. A squelch already open, AM or broadcast receive, the monitor, PTT, a hotspot, APRS on the receiver or battery
saving asleep: classic rules. After a retune made on the tick (a new stop, or the return from a priority look to the
wait it interrupted) the poll's squelch doesn't open until the retune is 25 ms old (a classic stop's first poll is that
old), so the noise reading's dip right after the retune never opens it; only the opening waits, the rest of the poll
(VOX, roaming, the floor tracking) runs as always. The monitor key on a DMR channel toggles DMR monitor and doesn't pause
the scan (upstream's rule, both algorithms); fast spends a larger share of its time on DMR stops, so that is met more
often.

| Quiet stop | v1.0.0 | fast (model, tick lateness included) |
|---|---|---|
| FM, P25 / YSF, NXDN, dPMR | 150 ms | about 52-56 ms (3 readings 30-50 ms) |
| DMR | 150 ms | about 100 ms (7 readings 30-90 ms) |
| 16 / 32 / 80 FM channels, a round | 2.4 / 4.9 / 12.2 s | 0.86 / 1.73 / 4.25 s (2.8x) |
| the same, every 4th DMR and every 8th P25 | 2.4 / 4.9 / 12.3 s | 1.04 / 2.09 / 5.17 s (2.3x) |

**Counters (both algorithms) and the switch.** The debug link's last section, `scanst` (GET_VIEW 31; read only;
`scanfast_view.c`), the running or last zone / VFO scan (dual watch not counted; counts modulo 65536):

```
scanst.built=1
scanst.on=0|1
scanst.st=ALGO,UP_MS,STOPS,PASSES,PASS_MS,PASS_STOPS,NOTICED,HELD,FAST_QUIET,FALLBACK,LATE
scanst.quiet=FM_N,FM_MS,DMR_N,DMR_MS,P25_N,P25_MS,OTHER_N,OTHER_MS
scanst.rate=CPS_X10
scanst.slow=MS,WHERE,CH,MODE,WHY,STEP_MS,CAUSE      (v1.0.2)
scanst.fb=CH,MODE,NOISE,LINE,RSSI,REASON            (v1.0.2)
scanst.cost=GAP_MAX,STEP_MAX,OTHER_ZONE,SWITCHES,BANDS,AM_STOPS (v1.0.2)
```

ALGO `fast` / `classic`; UP_MS since the scan (or the counters, after a switch) started; PASSES complete rounds (the
first wrap starts the count), PASS_MS / PASS_STOPS the last one's; NOTICED stops that probed or held, HELD those that
held; FAST_QUIET stops the fast rule ended; FALLBACK stops it handed to the classic rules; LATE spans started again after
a late tick; `quiet` the quiet stops by mode and their total time (P25 counts YSF, OTHER NXDN and dPMR: FM_MS / FM_N is
the FM quiet dwell); `rate` quiet channels a second times ten. Since v1.0.2 (section "A zone scans slowly" below):
`slow` the longest stop since the counters started (its ms tune to tune, the sweep position or VFO Hz, the channel
number, FM / DMR / P25 / OTHER, WHY bits 1 heard something, 2 held, 4 the fast rule handed it to classic, 8 in another
zone, a priority channel there, 16-112 the fall-back reason << 4, 128 a FM / DMR switch; STEP_MS the radio task's time
stepping to it; CAUSE held / heard / noise / am / open / strength / dmr / dmrcfg / step / quiet); `fb` the last stop the
fast rule handed to classic and the reading that did it (noise reading, the noise it had to reach, strength dBm; noise
0: the squelch was already open or AM; REASON noise / am / open / strength / dmr); `cost` the radio task's longest gap
between two 10 ms ticks while a stop listened, the longest step the tick made (reading the channel and retuning), both
ms, stops in another zone, FM / DMR switches, band jumps between consecutive stops (VHF / UHF / air band 108-137 MHz),
AM stops. Not shown by the PC programmers' pages: `pc/radiotools/plus_live.py
--port COMx --scan-stats` (read only, since v1.0.2; the lab repo's copy or any GET_VIEW 31 reader too). **Held 0 on Home while a zone or VFO scan runs** switches
fast (the default) / classic, toast "Scan: fast" / "Scan: classic (v1.0.0)" (Turkish "Tarama: hızlı" / "Tarama: klasik
(v1.0.0)"); kept in RAM while the radio is on; a running scan takes it at its next stop and the counters start again.
A short 0 still skips the channel the scan stopped on. No band rule anywhere.

**Host model, classic -> fast** (`tests/plus/test_fastscan_radio.inc`, run by `tools/test_fastscan.py` from
`make classic-test`; HOST-MODELLED, not measured). The real radio state machine and native P25 receiver on the fake
board, the radio task's tick and poll (one in ten 1-3 ms late), the receiver's level through a first-order lag tau (0,
5, 10, 20, 30 ms) that starts from the last frequency's reading, the noise reading from the level (4 a dB, the squelch
line about -108 dBm) with a 15 ms dip after each retune and (the verifier's variants) +-6 jitter on every reading, signals in overs (1.5-4 s on, 3-12 s off) on one channel of a mixed
zone; four random sequences per row (`FASTSCAN_SEEDS`). "Caught": the scan probed or held the channel while the over
was on the air. "False quiet": a stop the fast rule ended on the signal's channel with the signal on the air all along.
Rows at tau 0, with tau 20 / 30 where they differ (the full table is printed by the test):

| Row (signal) | n | s a round (holds included) | overs caught of all | median catch s | false quiet |
|---|---|---|---|---|---|
| FM -105 dBm (3 dB over the squelch line) | 16 / 32 / 80 | 3.8 -> 1.7 / 6.1 -> 3.2 / 13.2 -> 6.6 | 46 -> 46 of 46 / 26 -> 43 of 45 / 10 -> 27 of 48 | 0.72 -> 0.58 / 1.46 -> 1.15 / 1.45 -> 1.17 | 0 (also at tau 20 and 30) |
| ... noise jitter +-6 | 16 / 32 / 80 | 3.8 -> 1.9 / 6.2 -> 3.4 / 13.2 -> 6.6 | 42 -> 47 of 47 / 28 -> 48 of 49 / 10 -> 26 of 46 | | 0 up to tau 20; tau 30: 6 / 4 / 4 |
| FM -107 dBm (1 dB over) | 16 / 32 / 80 | 3.6 -> 1.7 / 6.3 -> 3.4 / 13.4 -> 6.6 | 40 -> 44 of 44 / 29 -> 44 of 44 / 13 -> 27 of 46 | | 0 up to tau 20; **tau 30: 81 / 40 / 15, caught 37 -> 18 of 44 (16 ch)** |
| ... noise jitter +-6 | 16 / 32 / 80 | 3.8 -> 1.9 / 5.9 -> 3.4 / 13.7 -> 6.6 | 44 -> 46 of 46 / 24 -> 48 of 48 / 13 -> 28 of 47 | | 0 up to tau 10; tau 20: 1 / 2 / 1 (caught still 44 -> 46 / 22 -> 46 / 13 -> 26) |
| FM around the squelch line (noise 44..67 at random) | 16 / 32 / 80 | 3.6 -> 1.7 / 5.7 -> 2.9 / 12.6 -> 6.2 | 40 -> 46 of 46 / 18 -> 35 of 45 / 5 -> 21 of 44 | | 2 / 0 / 0 |
| DMR direct mode, same room (-60 dBm, gaps at the floor) | 16 / 32 / 80 | 2.6 -> 1.3 / 5.1 -> 2.3 / 12.4 -> 5.5 | 46 -> 46 of 46 / 26 -> 42 of 44 / 8 -> 28 of 46 | 1.33 -> 0.54 / 1.50 -> 1.23 / 1.24 -> 1.78 | 0 (up to tau 30) |
| ... with the leak (gaps 40 dB under the burst) | 16 / 32 / 80 | 2.6 -> 1.2 / 5.1 -> 2.3 / 12.3 -> 5.5 | 44 -> 47 of 47 / 25 -> 44 of 44 / 7 -> 24 of 47 | | 0 (up to tau 30) |
| DMR -95 dBm | 16 / 32 / 80 | 2.6 -> 1.2 / 5.0 -> 2.3 / 12.3 -> 5.4 | 45 -> 47 of 47 / 25 -> 47 of 49 / 9 -> 20 of 46 | | 0 (up to tau 30) |
| ... noise jitter +-6 | 16 / 32 / 80 | 2.6 -> 1.3 / 5.1 -> 2.3 / 12.4 -> 5.4 | 47 -> 48 of 48 / 29 -> 41 of 44 / 12 -> 17 of 44 | | 0 up to tau 20; tau 30: 2 / 0 / 0 |
| P25 -95 dBm, the noise reading deaf to it | 16 / 32 / 80 | 2.7 -> 1.2 / 5.2 -> 2.4 / 12.4 -> 5.5 | 37 -> 38 of 48 / 23 -> 40 of 47 / 7 -> 19 of 47 | 1.16 -> 0.60 / 1.42 -> 1.49 / 1.86 -> 1.46 | 0 (up to tau 30) |

The checks, on every row: fast is faster; nothing held in a quiet zone; fast catches no fewer overs than classic
(summed over the seeds) and no stop is ended by the fast rule while the signal is on the air: up to a 20 ms lag for FM 3
dB over the line (with and without the jitter), FM 1 dB over without it, every DMR and P25 row; up to 10 ms for FM 1 dB
over with the jitter; at 30 ms for DMR (leak or not) and P25 without the jitter. Plus a priority look in the wait after
a call, ended quiet on the tick: no false hold in 12 waits (the verifier's case; the guard of 7db7c7b, which waited only
in the listen phase, gives 2 false holds and 2 late waits there). All pass.

**The limit, unmeasured.** The fast rule rests on the FD6818's noise reading showing a new carrier 30-50 ms after the
retune. If the reading lags it by about 30 ms, an FM signal only 1 dB over the squelch line is read quiet and passed
over (fast caught 18 of 44 overs in 16 channels where classic caught 37); with ±6 of jitter on the reading the same
starts at about 20 ms (1-2 false quiets, still more overs caught than classic). A weak DMR (-95 dBm) with jitter and a
30 ms lag: 2 false quiets in 16 channels. OpenDMR on the same chip trusts the reading at 20 ms and steps analog
channels in 30 ms (code reading), which suggests the lag is far shorter, but nothing here measured it. **If weak FM
stations are missed, hold 0 on Home while scanning: "Scan: classic (v1.0.0)" is v1.0.0's scan.** Radio row SF-4 is the
check. "Around the squelch line" has false quiets by nature (a reading that hovers over the line is quiet half the
time); classic misses those stops too, and fast still catches more overs because it comes back more than twice as
often.

**The other suites with fast on** (`tools/test_fastscan.py`): upstream's radio suite, the Classic / Plus P25 suites,
the multi-watch ring and the priority channel / temporary skip suite pass with the switch compiled in, on classic and on
fast (stops ended by the fast rule in the latter, with the 10 ms tick added between their polls); upstream's scan
suite (`radioFeaturesTest`: zone, VFO and mixed scans, PTT, tones, DMR calls in progress, a receiver deaf to DMR, dual
watch) passes on classic and, on fast, all but one check (two with 7db7c7b's 20 ms settle) that assume a 150 ms stop (on its 5-channel zone the faster scan
is already round again on the DMR channel, where the monitor key doesn't pause it in either algorithm, or still on it;
the four such checks are listed with the reason in the test, any other failure fails it). Engine unit test:
`tests/plus/test_fastscan.c`.

**Radio test (owner; receive only, our radio keys nothing; the other radio on the owner's authorised frequencies).**
Rows SF-1.. in [plus-radio-test.md](plus-radio-test.md): a quiet zone's round each way (the counters' PASS_MS), a weak
FM signal and the room's DMR radio found each way, P25.

Cost (`--plus --stack-check --verify-rebuild`): zero warnings, forced rebuild identical, every task's stack fits; FLASH 880,600 -> 882,432 B (+1,832, 97.93 %; on `ddm25` 97c6af7), static RAM +104 B (2,072 -> 1,968 B free; the 1,500 B floor kept): the counters 56 B, the stop's state and the pass and step bookkeeping about 48 B.

### A zone scans slowly (branch `zonescan`, v1.0.2 candidate)

**The owner's report (2026-11-24, v1.0.1):** on Home, a scan of a zone he made (normal channels) is very slow, in both
classic and fast; the same scan in "All channels" is fast.

**Status: the cause is NOT proven.** What follows is a mechanism found by code reading and shown on the host model; it
makes a scan slow in both algorithms, and the change below removes it. Whether it is what the owner saw, and why his
made zone and not All channels, is unknown until radio rows ZS-1 (on 1.0.1) and ZS-2 (on 1.0.2) are run and their
`scanst` lines read. Other causes the counters can tell apart: real carriers or a noise reading that never reads quiet
on some channels (`fb` REASON noise), AM channels (REASON am: the fast rule never calls AM quiet), band jumps between
consecutive stops (`cost` BANDS), slow steps into DMR (`slow` CAUSE dmrcfg).

**What the code says (reading, then the host model).**

- There is no zone-specific path in the scan. A stored zone, zone 0 "All channels" included, is read once when it is
  chosen (`codeplug_zone` into `sm->zone`, one 176-byte read); every stop then reads its channel with
  `codeplug_channel` the same way in any zone (`radio_sm.c` `scan_usable` / `scan_step`). Nothing caches "All channels"
  and nothing re-reads a made zone per stop. No setting differs per zone except DMR roaming (not run while scanning).
  The one zone-related extra is a priority channel set from another zone: one extra stop every 2 s (`scanst.cost`
  OTHER_ZONE counts them), measured below as no longer per stop.
- What does cost time on a stop is reading channels on the radio task. v1.0.1 read **three** channels a stop: upstream
  `scan.c` `scan_next_pos` read the scan's start channel at every stop (`origin_ok`, needed only for the priority
  revisits), `scan_usable` read the channel picked, and `scan_step` read that channel again to tune it. With any P25
  channel in the codeplug every channel read also walks the whole codeplug settings area on the data chip
  (`codeplug_tag_apply` -> `codeplug_kv_get` -> `codeplug_kv_next`: the chain checked with its CRC, then walked, 16
  and 4 bytes a transaction): 57 flash transactions for an FM channel with a 72-byte area on the simulated flash, more as
  the area grows, and several walks for a P25 channel (its tag, its parameters, the unit ID). A P25 channel as the
  scan's start channel was therefore paid at every stop.
- The step stamped the stop's tune with the time the poll (or tick) began, before those reads. The next poll is on the
  radio task's 25 ms grid, so a step that spent X ms reading met its first poll only 25 - X ms after the retune, inside
  the noise reading's dip (the FD6818 reads low, like a carrier, for about 20 ms after a frequency change): the squelch
  opened, the scan saw an open squelch after its settle and **held a quiet channel for the resume delay**. Fast had the
  same: its 30 ms settle counted from the step's start, so its first readings fell into the dip and the stop fell back
  to classic, and its own squelch guard (25 ms) was short by X too. That is "very slow in both algorithms".
- Which zone shows it depends on what its stops read: above all the channel the scan starts from (read at every stop;
  a P25 one costs several walks) and P25 or unusable entries the scan looks at. That a made zone is hit and All
  channels not is not proven by the code alone: the radio row ZS-1 below says it.

**Host model** (`tests/plus/test_zonescan_radio.inc`, `tools/test_fastscan.py zones`, in `make classic-test`): the
fast scan model (receiver readings, tick and poll with their lateness, 15 ms noise dip) on zone 0 "All channels" (16 FM
channels) and zone 1 "Mine" (12 of them in another order), the fixture's channel reads counted and charged a time on
the radio task. Before the change, at 3 ms a read (3 reads a stop): classic 290 ms a stop instead of 152 (quiet
channels held), the same in both zones. After:

| Channel read | classic, ms a stop (All / Mine) | fast, ms a stop (All / Mine) | reads a stop |
|---|---|---|---|
| 0 ms | 152.5 / 152.5 | 53.3 / 53.3 | 1 |
| 3 ms | 151.8 / 151.8 | 53.1 / 53.1 | 1 |
| 12 ms | 152.6 / 152.6 | 62.4 / 62.4 | 1 |

No hold and no fall-back in any row; a priority channel from All channels while Mine is scanned: 10 stops there in
20 s, Mine's own stops 52.6 ms as without it. The fast scan model's table above is unchanged (same figures with no
read time), every other suite passes.

**The change (both algorithms, no new limits).**

1. A stop reads one channel: `scan_next_pos` reads the start channel only when the priority revisits need it, and
   `scan_step` tunes the channel its look read (`scan_pick`, read straight into its own `channel_t`; no RAM).
2. When the retune is done is noted (`fsc_now`, `hal_millis` after the reads); the fast rule's first reading waits for
   25 ms after it as well as 30 ms after the step began (`FS_SETTLE_RETUNE_MS`; a quick step reads as in v1.0.1), and
   the squelch doesn't open in the first 20 ms after it on any other step (`FS_RETUNE_GUARD_MS`) or 25 ms on one the
   tick stepped to (as before, now from the retune). A stop's dwell, probe and hold are still timed from the step as in
   v1.0.1. The 20 ms guard is new behaviour, not only after slow reads: a classic step the poll made on time meets its
   first poll 22 ms or more later (never held back), but a step a request made between two polls (the scan's start, a
   nuisance skip, a priority stop the poll did not make) or a poll off its grid can meet one sooner, and that poll's
   squelch now waits for the next one. With a scan dwell under 75 ms (`FS_RETUNE_GUARD_DWELL_MS`; the setting goes down
   to 50) the held-back poll could be the last before the dwell's end and an FM channel without a tone, which opens the
   squelch at once, be stepped past on its first open: there the guard is off and the squelch is v1.0.1's exactly (host
   check: dwell 60 ms, classic, 16 of 16 overs caught). The tick's 25 ms guard is v1.0.1's, counted from the retune.
3. `scanst` says where the time goes (`slow`, `fb`, `cost`, above), and `pc/radiotools/plus_live.py --scan-stats`
   reads it (read only). Second round: `cost` counts band jumps between consecutive stops (VHF / UHF / air band) and
   AM stops; `slow` gives the longest stop's step time and a cause class (held, heard, the fall-back reason, dmrcfg,
   step, quiet); `fb` gives the fall-back's reason (noise, am, open, strength, dmr). Host checks: Mine with every
   other channel on 2 m counts a band change about every second stop, a one-band zone none; an FM carrier's stop is
   the longest with reason noise.

Cost (`--plus --stack-check --verify-rebuild`): zero warnings, forced rebuild identical, every task's stack fits; FLASH 883,076 -> 884,576 B (+1,500, 98.16 %; on `ddm25` ff007ef, VFO step key merged), static RAM +64 B (1,944 -> 1,880 B free; the 1,500 B floor kept; the second round's band, reason and step fields 8 B of it): the counters and the retune note.

### Scan held on the receiver's false carrier after a retune (branch `scanslow`, v1.0.3 candidate)

Owner's report on 1.0.2: "channel scan is extremely, extremely slow". Finding in
[scan-slow-2026-11-25.md](scan-slow-2026-11-25.md): no regression from 1.0.1 in the code (1.0.2 reads fewer channels a
stop; `ddm25` head adds nothing per quiet stop). On the host model the scan, 1.0.1 and 1.0.2 alike, holds every quiet
channel for the 2 s resume delay once the noise reading's false carrier after a retune lasts 25 ms or more (the model
assumed 15 ms; the radio's was never measured); with a longer dip after a VHF / UHF jump a made zone that mixes bands is
far slower than All channels, as in the 1.0.1 report. `FS_DIP_GUARD` (zone / VFO scans, both algorithms): the
squelch guard up to 50 ms (cut to the dwell less two polls), the fast rule tolerates not-quiet readings younger than
50 ms (then four quiet readings from 50 ms), and a hold on a squelch opened that early that heard no carrier moves on
without the resume delay. Model: dips of 25-45 ms 152 ms a stop classic, 53-94 ms fast (before 600-2000 ms); a 15 ms
dip unchanged. `scanst.cost` gains DIPS and DIP_HOLDS. Host-tested only; radio rows SS-1..SS-3 in
[plus-radio-test.md](plus-radio-test.md).

### Many P25 channels in one zone (1.2.4 candidate, `FS_P25_FLOORS_ALL`)

Owner's report on 1.2.2 / 1.2.3: "the channel scan in Tools is slow" (no more detail). Code reading found no scan
change since 1.0.4 (`git log v1.0.4..v1.2.3 -- integration/radiofoundry/scanfast tools/plus_fastscan.py`: only the
multi-watch ring's 32f354e) and nothing new on a quiet stop's path (1.1 / 1.2 added the map pack, auto scan, the
Channels list cache: none runs per stop; 1.2.1's settings-chain cache makes each channel read cheaper). What the code
does have is a size limit: the learned P25 levels of 1.0.3 / 1.0.4 (section "Scan held on the receiver's false
carrier" and docs/scan-slow-2026-11-25.md 5-6) were kept for **8** P25 channels, the oldest replaced. In a zone with
more P25 channels than that, visited in turn, each level is replaced before the scan comes back to its channel, so
every P25 stop is a take again (the native receiver's 1.2 s with no frame plus the 0.7 s settle after the give back:
about 1.9 s) at every pass, for good. The owner's codeplug holds 13 P25 channel tags (docs/scan-slow-2026-11-25.md 1);
whether the slow zone is such a zone is **not proven** (radio row SS-9 says).

Fix: one level for each zone position (`CODEPLUG_ZONE_MAX` 80 entries of 8 B, indexed by the position;
`radio_scanfast.inc`, `scanfast.h` `FS_P25_FLOORS_ALL`, 0 builds 1.2.3's table). The rules (one-take learning, 10 dB
mask, 120 s expiry and refresh, the drops) are unchanged; nothing is replaced any more. Host model
(`test_zonescan_p25_seed`, strength read 53 dB high, nothing on the air, 300-600 s), 1.2.3 -> fix:

| P25 channels in the zone | ms a stop from 30 s, fast / classic | slow stops after the first 60 s |
|---|---|---|
| 5 (fits the old table) | 53 / 152 -> the same | 0 -> 0 |
| 9, 13, 24 | 1,929 / 1,929 -> 53-56 / 152-161 | 124 in 240 s -> 0 |
| 48 | 1,926 -> 60 / 169 (first pass about 90 s) | 280 in 540 s -> 17 (the first pass's end) |

Every other row of the zone model prints the same with and without the change. Limit: a zone of more than about 60
P25 channels takes longer than the 120 s expiry for its first pass of takes, so its first levels expire before they
are used and that zone stays slow at every pass (not modelled; All channels holds up to 80; a longer expiry would fix it,
owner's choice). Cost: FLASH -60 B, static RAM +544 B (207,256 -> 207,800 B of 211,456; 3,656 B free, the 1,500 B floor
kept). Host-tested only.

### Channels list speed (branch `chlag`, after v1.2.0)

Owner's report on v1.2.0: Menu > Channels comes up late and the list lags while moving. Cause (upstream r13 code, no
Plus regression): every `codeplug_kv_get` (each channel load reads its tag; a P25 channel also its mode parameters and
the radio-wide P25 unit ID) ran `chain_check` (every settings page's CRC in 16-byte reads, two entry walks) and then
`raw_next` checked each page again; the list loads every channel on entry (`ui_filter_rebuild`) and 8 per move, and
each row also read the zone (`chlist_current`). Cost: channels x settings size.

`tools/plus_chlag.py` (every build): `codeplug_kv.c` remembers that the chain was found valid at a
`codeplug_kv_generation()` (32 bits: moved by every key write and sector commit, also a failed or cut one, by every
`codeplug_serial()` change, and whenever `storage_untouched` was cleared: `storage.c` clears it in `wr()`, `er()`, the
replace path and `storage_init`, so every journaled sector, record patch, replay and power-on counts). While unchanged a
lookup reads the root header (compared with the CRC of the header checked: a raw change of it is seen at once) and
walks the entries with page headers only; the debug link's `codeplug_kv_info` and every write path keep the full check.
Paths that write the data chip outside `storage.c` never reach the settings pages (0x70E000 and the banks at
0x7AF000-0x7CEFFF): the settings slots (`settings.c`, 0x711000), the fast CPS staging slots (`cps_fast.c`, staging is
kept off the open-firmware area by `storage_staging_size`), the data packs (`datapack.c`, 0xE70000-0xEFFFFF); TFTP is
not built for the DM-32; CPS / TFTP sector commits go through `codeplug_kv_commit`. A damaged area is refused by the
first lookup after any change, as before; what is not seen any more is a change of a page body by no write at all (bit
rot) until the next write, reload or power-on. `codeplug_p25_unit_id` keeps the radio-wide P25 ID per generation, and
the list reads its zone once per `count()` (each key, move and draw) instead of once per row.

Host fixture (`tests/plus/test_kv_cache.c`, data-chip reads; "before" with `-DKV_BASELINE` on v1.2.0's code):

| Channels / P25 tags | open the list | a move | first lookup after a change |
|---|---|---|---|
| 27 / 13 (the owner's 2026-11-21 codeplug) | 5,557 -> 613 | 1,304 -> 119 | 309 -> 71 |
| 60 / 30 | 24,707 -> 2,323 | 2,864 -> 187 | 682 -> 141 |

The test also changes or corrupts the area through each path (key write, sector commit, journaled sector write, record
patch, failed write, a write cut at every point then power-on, raw change then reload, raw change then power-on, root
header, a continuation page, the trust ending with the lookup) and compares every lookup with one that checks the chain
whole; mutations (no `storage_untouched` clears, no header CRC, the trust left on) each fail it. Host-tested only.

Cost (`--plus --public --stack-check --verify-rebuild`, on `ddm25` 1293c3f): zero warnings, forced rebuild identical,
every task's stack fits (ui 184 -> 164 B free); FLASH 861,704 -> 862,164 B (+460, 95.68 %), static RAM 207,104 ->
207,136 B (+32, 97.96 %, 4,320 B free): the cache's generation, checked generation and header CRC 12 B, its flags and
`storage_untouched` 2 B, the P25 ID cache 9 B, the list's current channel 2 B, alignment.

### Airband AM and broadcast FM

The DM-32 glue exists upstream but is unverified on the radio (hardware-dm32.md 8.7): AM is the
FD6818's AF type 7, broadcast FM is the RDA5807M on PTA25/26. While broadcast FM plays, a selected
P25 channel's receiver waits (the speaker is the broadcast's).

## More digital modes: feasibility (2026-11-16)

The native modem path that Classic uses for P25 hands the task 144-symbol (288-bit) raw 4FSK blocks every
30 ms from the HR_C7000 (`p25_phy_rx_record`, `native_test.h`): a 4800 symbol/s dibit stream whose sync and
framing are found in software. Any mode with 4800 symbol/s 4FSK can reuse it; deviation differs per mode, so
symbol margins (RX) and TX deviation need checking on the radio.

| Mode | Symbol rate | Voice codec | What it needs here | Verdict |
|---|---|---|---|---|
| YSF (C4FM) | 4800 | DN: AMBE+2 (the DMR vocoder); VW: IMBE full rate | sync/FICH/VCH framing; DN: re-FEC the 49-bit AMBE frames into DMR's 72-bit form for the stock codec; VW: our IMBE | RX feasible first |
| NXDN96 (12.5 kHz) | 4800 | AMBE+2 (EHR) | LICH/SACCH/FACCH framing, scrambler, AMBE re-FEC | RX feasible, but hardly used by amateurs |
| NXDN48 (6.25 kHz) | 2400 | AMBE+2 | what amateur NXDN uses. The C7000 4FSK stream can't run at 2400, but the GPL-3 project `donttellmeimcute/DM32-nxdn-p25` (an Open25 lab fork) keeps the radio in FM mode and runs a software 4FSK modem on the chip's 8 kHz FM RX/TX audio RAM (register recipe in `research/ref/DM32-nxdn-p25-ANALYSIS.md`); its NXDN48 RX works in the field (their issue #4), its TX does not interoperate yet | RX portable (~14 KB flash, ~2.7 KB RAM): next candidate |
| M17 | 4800 | Codec2 3200 | LSF/stream framing (open spec), Golay, convolutional + puncturing; Codec2 is floating point and the CK803S runs soft-float at 168 MHz: decoding 3200 bit/s is estimated at several times the whole CPU (two 512-point FFTs and the synthesis per 10 ms). Voice needs a fixed-point Codec2 (none exists; a large DSP port) | framing, callsign and text messages feasible; voice not without a fixed-point Codec2 |
| D-STAR | 4800 GMSK | AMBE (not AMBE+2) | GMSK demod, a codec the radio doesn't have | no |

RAM: each mode's frame buffers are small (hundreds of bytes); the large items are the voice FIFO (5.8 KB,
shared) and a second vocoder (Codec2). One mode runs at a time, so their state can share one region.

Testing needs a transmitter of that mode (a radio of that mode, an MMDVM hotspot or an SDR); host tests can
prove our encoder and decoder agree, not that they match other radios.

### YSF progress (2026-11-16)

Owner: no YSF/NXDN/M17 transmitter or hotspot for testing, start with YSF. Done, host only:

- `src/ysf/ysf.{c,h}`: sync framer (up to 3 bit errors), FICH decode/encode (K=5 rate 1/2 Viterbi, Golay
  (24,12), CRC-CCITT, 20 x 5 dibit interleave), V/D mode 2 ("DN") voice channel <-> the 49 AMBE+2 parameter
  bits (triplet voting, whitening, 26 x 4 bit interleave). Our code; layout constants from the
  GPL-2.0-or-later MMDVMHost (G4KLX) and MMDVM_CM YSF2DMR (EA7EE).
- `tools/test_ysf_ref.sh` (needs `../research/ref/MMDVMHost` and `MMDVM_CM` clones): our Golay encoder equals
  the reference table for all 4096 words; FICH encodes bit for bit like CYSFFICH both ways and corrects
  errors; the DN voice bits equal YSF2DMR's a/b/c words; and RadioFoundry's `ambeFecEncode` of them gives
  exactly YSF2DMR's 72-bit DMR AMBE frame. So DN audio can go straight into the DMR vocoder path. 0 failures.
- `tests/plus/test_ysf.c` (in `make test`): CRC check value, FICH with errors, triplet voting, the framer
  through noise, a 2-bit-off sync and back-to-back frames.

Wired into Plus (`CONFIG_YSF`, `tools/plus_features.py` `prepare_ysf`):

- Channel mode YSF beside P25: Mode cycles FM -> DMR -> P25 -> YSF -> FM in the channel editor; a YSF channel
  shows "DG-ID" (0 = any, 1..127) and is always RX only (no YSF TX yet). Record: CH_MODE 0xA6, DG-ID in the RX
  group byte. `codeplug_mode_p25()` is true for both ("a native-modem channel"), so scan, dual watch, P25 scan
  give-back, the PTT/TX checks and retune rules apply unchanged; `codeplug_mode_ysf()` tells them apart. Shown as
  "YSF" on Home, the channel list and the debug link.
- Receive: `native_lab.c` tells the worker which (`p25_lab_set_ysf`); `p25_lab.c` feeds the native modem's air
  bits to the YSF framer, decodes the FICH, and for communications frames of V/D mode 2 on the channel's DG-ID
  sends the five voice channels as DMR AMBE frames to `ambeVoiceSink()` (the DMR vocoder streams and switches the
  speaker); the terminator ends the call. Voice also marks the channel heard (P25 scan give-back timing).
- Test: `tests/plus/test_ysf_channel.c` (the real codeplug store: record, RX only, DG-ID limits, P25 unchanged).
  The worker path itself is not host-tested (no fixture for the native worker with the DMR vocoder yet).

Added 2026-11-16 (second pass, with two helper agents):

- Callsigns: the V/D mode 2 data channel (`ysf_vd2_data`: same 20 x 5 interleave and K=5 code as the FICH, CRC,
  whitening) gives FN 1 the source and FN 0 the destination; checked against MMDVMHost's
  `processVDMode2Data` decode. Home's bottom line shows "YSF TA1ABC > ALL" during a YSF call.
- P25 caller (`CONFIG_P25_CALLER`): Home's bottom line shows "P25 TG 655 ID 1234567" during a P25 call (from the
  call's link control; Classic showed nothing).
- VW (Voice FR, DT 3): `src/ysf/ysf_vw.{c,h}`. Each 144-bit section is a P25 channel-coded IMBE frame (same FEC,
  whitening and interleave as P25 LDU voice). FN 0 / FT 1 carries 2 voice sections (3 and 4), every other
  communications frame 5 (MMDVMHost's rule; not checked against a real VW capture). The worker decodes them like
  P25 receive (`p25_imbe_decode`, the same gating, `dm32_imbe_decode`) and plays them on the P25 PCM path.
  Cross-check `tools/test_ysf_vw_ref.sh`: interleave equal to MMDVMHost's and YSF2P25's tables, 14,859 clean and
  29,718 error-injected IMBE frames identical to MMDVMHost's processing: 0 failures (MMDVMHost's own
  `regenerateIMBE` has a write-back bug past 2 errors per word; ours corrects up to the code's limit).
- Robustness: a lost record (time gap) or an unusable record (layout 3) drops the YSF frame in hand and hunts for
  the next sync (`ysf_resync`), so no frame with a hole is played (found by the end-to-end test below).
- End-to-end worker test `tests/plus/test_ysf_worker.c` (`tools/test_ysf_worker.sh`): the real `receive_run()`
  with YSF frames cut into native records of all layouts, through `p25_phy_rx_air`, to the DMR sink.

Still to do for YSF: VW data channel and V/D mode 1, TX, and the radio check: symbol polarity and deviation of
the C7000 raw stream for YSF are unverified (needs a YSF transmitter).

## Plan

1. ~~P25 in scan and dual watch~~ (done, host-tested).
2. ~~APRS~~ (fits after trimming cable diagnostics); heap high-water mark on the radio.
3. ~~Airband AM / broadcast FM~~ (switched on; verify on the radio).
4. ~~Spectrum sweep / close call~~ (done, host-tested; screen look not checked yet).
5. ~~Fox hunt, CW beacon / SOS, lone worker, sun & moon, waypoints and Go-To~~ (done, host-tested).
6. More digital modes: YSF receive (DN) wired and cross-checked; then YSF callsign / VW / TX, NXDN96, M17.
7. Turkish UI (font tool in the lab repo: `tools/turkish_ui.py`).
8. Hardware test pass at the end, each feature checked on the radio (in progress since 2026-11-17).

Next stage (owner's requests from the radio test, 2026-11-17). Built in artifacts/plus-20261117c (7c90427b...),
host-tested, not yet on the radio:

- [built] Home bottom line with the NAC: "P25 TG 101 ID 77285 NAC 659", shorter alternates when it doesn't fit
  ("TG101 ID77285 NAC659", "TG101 ID77285"); p25_lab_p25_caller_line().
- [built] The receiver restarts after a saved channel edit (native_lab.c reselect, test_plus_edit_reselect).
- [built] Dual watch panes name a P25 caller ("TG 101 ID 77285 NAC 659" / "TG101 ID77285", "P25 call" before
  the link control) and a YSF caller ("YSF SRC > DST") instead of "FM signal" (ui_dual.c native_caller).
- [built] The A/B key (SK2 press) starts dual watch when it is off (CONFIG_PLUS_UI).
- [built] Tools > Air band: the VFO on the air band (118.000 MHz the first time, then the last air band frequency
  used), AM receive (CONFIG_PLUS_UI). Home already shows "AM" and "Air Band AM".
- [built, part 1] Faster P25 search: every 16 sweep steps one frequency of the found list in the range is read
  again (round robin), so a new call on a known channel is caught in under a second instead of a whole pass
  (test_p25search). Still to measure on the radio before changing: a pass's time, a coarse 25 kHz sweep with an
  exact-step probe, a shorter P25S_SETTLE_MS.
- [built 2026-11-19, host-tested, not yet on the radio] P25 in zone scan (R3, worked but missed: a 3-5 s call
  was caught only on the 5th zone cycle). Causes and changes in "P25 in a zone scan" above: the give back forgot
  the call's voice when the worker started over, so every call ended in the 8 s cooldown (also in dual watch and
  multi-watch); the scan still stopped, muted, on a channel in its cooldown; a take on a call's tail was treated
  as a foreign carrier; and a P25 stop was found by the FM noise reading only (now the strength too, as DMR
  stops). Host simulation, 8-channel zone: a conversation's 3 s overs caught 47 % before, 100 % after; with a
  noise reading deaf to C4FM 0 % before, 100 % after. Counters over the debug link (`0x21 [12]`). FLASH
  776,128 -> 776,852 B (+724), RAM 208,024 -> 208,072 B (+48: the counters 24 B, the take's voice / frame times
  and flags). Radio checks R3a-R3e; the 1.2 s probe time and the strength threshold are the two figures to
  confirm there.

Second round (owner: Turkish and every remaining OnurP25 catalogue item, 2026-11-17). Built in
artifacts/plus-20261117e (b4ab8353...), host-tested, not yet on the radio (checks N7-N12 in plus-radio-test.md):

- [built] Turkish UI (CONFIG_LANG_TR, default language): integration/radiofoundry/lang/tr.po, every string; owner
  rule: technical names stay English (RX, TX, VOX, Fox hunt, Dual watch, Talkgroup, Lone worker, Squelch...).
  Ğ ğ İ ı Ş ş composed into the fonts in their ISO-8859-9 slots (tools/turkish_ui.py), only in CONFIG_LANG_TR builds.
- [built] Tools > Last call (CONFIG_CALL_REPLAY): the last 8 s of the last P25 call (IMBE frames, 4.4 KB); the RTOS
  heap went from 40.5 to 36.5 KB (measured min free 8,144 B before). Since Unreleased (2026-12-06): the same 8 s hold
  up to 8 P25 calls, each playable from Tools > Last calls ("Several P25 calls replayed").
- [built] Tools > Map (CONFIG_MAP, docs/map.md): Natural Earth 5.1.1 (public domain), 81 il, 20 KB.
- [built] Map districts and repeaters (`CONFIG_MAP`, `prepare_map`, docs/map.md "Districts"; owner 2026-11-19;
  parallel job): the 973 districts (ilçe) as points with their names from GeoNames TR.zip of 2026-11-19
  (CC BY 4.0, "District data: GeoNames (CC BY 4.0)"; SHA-256 pinned, `tools/turkey_districts.py`: admin1 codes
  mapped to plates by name, official names and per-province counts enforced, 973 = the official total; no district
  boundaries: geoBoundaries TUR ADM2 is OSM / ODbL, GADM non-commercial). Zoom 0..6 (two closer levels), district
  dots from zoom 3, names from zoom 4, labels never overlap (a 16 x 24 cell grid on the stack, provinces first),
  "GeoNames" in the corner; under the map "34 İstanbul / Kadıköy" (nearest district centre). Repeaters from the
  existing `rpt_table` (no copy) as triangles; # picks the one nearest the map centre (# again: the next), its
  callsign, frequency and way from the centre under the map; OK opens its Tools > Repeaters details (Back returns
  to the map). Data 12,114 B (map data 32.3 KB of the generator's 60 KB cap). FLASH 755,052 -> 769,440 B
  (+14,388), RAM 208,024 -> 208,024 B; every task's deepest stack path unchanged. Host test test_map.c (counts,
  names, every centre in or within 12 km of its province, lookups, drawing, label grid). Radio checks MD1-MD8.
- [built] Our splash and Tools icons (CONFIG_PLUS_ART, docs/art.md), 3.1 KB.
- [built] NXDN48 receive channels (CONFIG_NXDN, docs/nxdn.md): no NXDN transmitter yet to prove it.
- [open] Not possible here: D-STAR (no codec), M17 voice (Codec2 too heavy), OTA updates (vendor servers), "10 W".

Third round (owner, 2026-11-17): 1 DMR scanner, 2 DMR any CC/TG/TS, 3 call history, 4 signal quality during a call,
5 encrypted call notice, 6 repeater list and nearest repeater (built: "Repeater list" below), 7 APRS position/message/SOS TX, 8 a PC application
(last). RAM came first:

- [built] RAM headroom (`prepare_ram_trim`, Plus only): three task stacks cut to the stack check's worst case plus
  margin (p25-lab 8,192 -> 5,632 B, dmr 2,048 -> 1,280 B, gps 1,536 -> 1,024 B; the radio's R12 high-water marks
  were well inside), the RTOS heap shrunk by the same 3,840 B (its measured free room unchanged), the debug link
  log ring 2,048 -> 1,024 B. Static RAM 207,864 -> 203,000 B (8.4 KB free). Not done (kept in reserve): sharing
  the AMBE codec state (13.3 KB) with the P25 voice decoder and FIFO (12.7 KB). They are never heard at the same
  time, but YSF uses both (DN via AMBE, VW via IMBE) and dual watch switches between them, so it needs an owner
  hand-over and a full radio retest; worth it only when the next large feature needs the room.
- [built] DMR any (`CONFIG_DMR_ANY`): channel editor Color code 0-15 then "Any", Timeslot 1 > 2 > "Any", RX Group
  List "Any (all groups)" (the last entry in the picker). Stored in the free high bits of a DMR record's color code
  byte (0x80 any CC, 0x40 any TS, 0x20 every talkgroup; the upstream CPS shows and writes only the low nibble, so a
  CPS edit of such a channel drops "any"). Any CC: the modem's CC filter off, Home shows "CC*" until a call names
  its CC. Any TS: no slot lock even through a repeater, the first slot heard holds the call, the other slot stays
  out until it ends, Home shows "TS*" then the call's slot. Both make the channel RX only (toast) and TX is refused
  (TXDENY_MODE). Every talkgroup is the upstream hear-all filter, so TX to the contact still works. Tests:
  tests/plus/test_dmr_any.c (record), test_dmr_any_call.c (upstream's call fixture).
- [built] Call history and encrypted notice (`CONFIG_CALL_LOG`): upstream's Recent list (DMR calls heard and made,
  12) holds 20 and takes P25, YSF and NXDN calls: "P25 77285 / TG 101 NAC 659 5m", "YSF DL1ABC", "NXDN 1234 / TG
  10". P25 calls come from p25_lab.c `call_track` (a new call after a 1.5 s gap or another TG/NAC; the source fills
  in at LDU1; encrypted when no clear-voice superframe, LDU2 ALGID 0x80, arrives in the first 0.5 s, and clear again
  if one does). An encrypted P25 call shows DMR's toast "Encrypted: not played" once and is marked "Encrypted" in
  the list. RAM only (lost at power off), ~0.4 KB. Non-DMR entries have no PTT/actions, and Last caller, call back
  and the talkgroup picker skip them (they would be wrong DMR targets). Test: test_ysf_worker.c test_call_log.
- [built] Signal quality during a call (`CONFIG_SIGNAL_QUALITY`, `prepare_signal_quality`; parallel job): a bit
  error rate estimate over about the last second (radio/sigq.c: four 250 ms slots of corrected / FEC-protected bits)
  from the corrections the voice FEC already counts. P25: the 9 IMBE frames of every voice superframe on the channel,
  admitted or not (137 protected bits each; a superframe that failed to decode counts 15 per frame, the most the
  FEC corrects); Home's caller line ends with it in every form ("P25 TG 101 ID 77285 NAC 659 BER 1.2%" |
  "TG101 ID77285 NAC659 BER1.2%" | "TG101 ID77285 BER1.2%"). DMR: the AMBE+2 frames the voice sink decodes (47
  protected bits; an uncorrectable frame counts 7), shown before the level on the call screen ("BER 1.2%  -87
  dBm"); upstream already showed the level and meter there. P25 level: while the native receiver owns the channel
  the radio task skipped its poll, so Home's dBm and meter kept the last FM reading; the native maintenance now reads
  the FD6818 RSSI as the poll does while a call is heard (never keyed). The estimate is honest only up to the FEC's
  limit (3 errors per Golay word): beyond about 10 % it reads low. Not in the call history yet. Test:
  tests/plus/test_sigq.c. RAM +152 B, flash +912 B.
- [built] DMR scanner (`CONFIG_DMR_SEARCH`, "DMR search" above; parallel job): Tools > DMR search sweeps a range
  with the board in DMR and the call stack hearing every color code, slot and talkgroup; a carrier with two good
  bursts in 600 ms is DMR and goes into the found list (frequency, CC, slots, RPT / DIR, last talkgroup and source);
  a voice call plays and the sweep resumes 2 s after it; OK on a find puts the VFO there in DMR (a repeater find:
  simplex on its output, with a toast to set the TX offset). Receive only. 584 B static RAM.
- [built] FM caller ID (`CONFIG_FM_ID`, `prepare_fm_id`; parallel job): MDC1200 (PTT ID op 0x01 and emergency op
  0x00, unit ID in hex as Motorola radios show it), FleetSync I (fleet-unit) and DTMF decoded from an FM channel's
  receive audio. Home's bottom line shows "MDC 1A2B" (+ "Emergency"), "FleetSync 107-1772" for 5 s, or "DTMF 1234#"
  while digits arrive and 4 s after the last; each ID (a DTMF string once it has ended) joins Recent with its own
  mode (0x80-0x83), no PTT or actions. Audio: the APRS receive ring (HR_C7000 8 kHz FM RX RAM, 2 KB from the heap),
  ours whenever an FM channel receives (not TX, AM, broadcast FM, spectrum, P25 search; 300 ms after the channel
  settles), squelch open or not, because an ID at key-up arrives while the squelch opens. On the APRS frequency APRS
  keeps the ring and hands its blocks over (`radio_fmid_yield` / `radio_fmid_audio` in aprs.c). **Side effect: while
  the ring runs, FM audio plays through the HR_C7000's FM playback (as on the APRS frequency), not the FD6818 direct
  path** (radio check F1), and the 2 KB ring is held while an FM channel listens (heap margin, R12c / F7). DSP
  (integer, `integration/radiofoundry/fmid/fmid.c`): band pass + x[n]x[n-4] discriminator + bit clock for the
  1200/1800 Hz FFSK both share; MDC sync, deinterleave, majority-logic FEC, CRC; FleetSync sync, CRC-15 + parity
  (checked on two published on-air blocks); Goertzel DTMF on 17 ms blocks. Under 1 % CPU, +392 B static RAM,
  +4.3 KB flash, UI stack unchanged. On / off: Settings > Talk & listen > FM caller ID ("FM caller ID on / off"
  below; Off keeps FM audio on the direct path). Host test: tests/plus/test_fmid.c. Radio rows F1-F7.
- [built] SFR role on the radio (`CONFIG_SFR_EDIT`, `prepare_sfr_edit`; parallel job): channel editor row "SFR"
  after Battery saver, DMR channels only, cycles Off > User > ERDM user > Repeater > Repeater (ERDM style). With a
  role set, "SFR inbound slot" (TS1 / TS2: the slot users talk on, the repeat goes out on the other) and, for the
  two ERDM roles, "SFR outbound CC" (Channel's = the channel's color code, or 0-15, like the Color code spinner).
  Framing and hang time are not offered: a new role gets the codeplug defaults (auto framing: TS sync for the
  standard roles, BS for ERDM; 1 s hang), and a CPS-set framing or hang stays as stored when only the role or slot
  changes. Encoding is upstream's sfrChannelEncode (the inverse of sfrChannelDecode) into channel_t.sfr_flag1 /
  sfr_a / sfr_b; the open-firmware encoder now writes them (0x26 bit 1, 0x25, 0x2A). A channel without a role
  clears a record that had one (Off: bit and both bytes 0) and leaves any other record's bytes alone, so a
  CPS-made record nobody touched round-trips byte for byte (the CPS view of the VFO record keeps its bytes too,
  `codeplug_openfw_sfr`). A role needs one frequency (RX = TX): on a two-frequency channel the row reads "Needs one
  frequency" and OK only toasts. A repeater role also needs TX: on an RX only channel the cycle skips both repeater
  roles (toast "Repeater needs TX: RX only is on"). Choosing a repeater role toasts "Repeater role: transmits by
  itself": the radio then repeats unattended (licence conditions; upstream marks standalone SFR experimental).
  Tools > Single-freq repeater without a role now points to the editor's SFR row. +8 B static RAM, +888 B flash, UI
  stack unchanged (368 B free). Host tests: tests/plus/test_sfr_edit.c (every role through encoder, flash, decoder,
  sfrChannelDecode and radio_sfr_channel; CPS byte patterns; Off; two frequencies), test_ui_sfr.c (the rows in the
  UI simulator). Radio rows SR1-SR6.
- [built] Satellites (`CONFIG_SATELLITES`, `prepare_satellites`; parallel job; the queued "Satellite mode" below
  without TLE entry on the radio; the ISS APRS digipeater is its own item below): Tools > Satellites lists every FM satellite's next pass
  over the GPS position, soonest first (rise in local time, highest elevation, minutes; "now" while under way), and
  for the one in focus the live azimuth, elevation, range, rise / set countdown and the Doppler corrected RX and TX
  (with the shift in kHz). OK on a pass under way or due within 10 minutes follows it in the VFO: RX on the
  downlink, TX on the uplink, FM wide, the uplink CTCSS (# switches SO-50's 74.4 Hz arming tone), both moved again
  whenever the correction rounds to another step (1 kHz VHF, 2.5 kHz UHF: about 7-9 retunes a pass), never while
  transmitting; it ends 30 s after the set, on OK again, or when the VFO is changed by hand (or a channel chosen),
  which the screen reports. Nothing keys the transmitter. (Round 3 changed the moves to a hysteresis, an uplink
  move alone to TX only and the end at the set to the nominal frequencies, and added the pass alarm: "Satellites:
  pass alarm and Doppler tracking" below.) Left / Right: the UTC offset (+03:00 at first, as Sun &
  Moon). Elements: `integration/radiofoundry/sat/tle.txt` (standard three-line sets, CelesTrak's amateur.txt can
  go in whole) and `sat_freq.txt` beside it (catalog number, name, downlink, uplink, CTCSS, arming tone; at most 8),
  compiled in by `tools/sat_tle.py` on every build (checksums verified), so a refresh is an edit and a build. The shipped sets
  are CelesTrak's (ISS, SO-50, AO-91, PO-101, epoch 17.11.2026, fetched 18.11.2026; the agent's made-up samples were
  replaced at the merge): refresh before each release; the
  screen shows the elements' age and turns it to the warning color after 14 days. SGP4 (radio/sgp4.c, near-earth
  branch, WGS-72, written from Hoots & Roehrich 1980 and Vallado et al. 2006) reproduces that paper's verification
  output for 00005, 06251 and 28057 to 5e-9 km; deep-space sets are refused. Look angles from the WGS-84 observer,
  TEME turned by GMST; the pass search steps by how fast the sub-satellite point can reach the visible circle, then
  bisects rise and set to 2 s and finds the top by ternary search (100 passes checked against a 1 s brute force:
  rise / set within 1 s, top within 0.5 degree; 65 propagations a pass on average). Runs in the radio task at its
  poll, only while the screen draws or a pass is followed: once a second the live look, in between two
  propagations of the search a poll (one on a P25 channel, at the native receiver's maintenance poll;
  radio/sat_svc.c). Cost of one propagation with look angles (soft float): about
  150 double multiplies, 110 adds, 21 divides and 35 libm calls (18 sin/cos, 6 sqrt, 6 fmod, 2 atan2, 2 acos, asin),
  estimated 1-2 ms on the CK803S (the screen shows the measured slowest, top right). Static RAM +320 B, flash
  +26 KB (mostly the double-precision libm). Stack: the radio task's satellite path is 1,888 B of its 3,072 (the
  deepest stays the native path, 2,044 B; free 832 B), the screen's draw about 1,100 B of the UI task's 2,016
  (deepest unchanged, 1,452 B). Host test: tests/plus/test_sat.c. Radio rows U1-U8.
- [built] Pager and ACARS receive (`CONFIG_MSG_RX`, `prepare_messages`; parallel job; needs FM_ID): Tools > Pager
  decodes POCSAG (ITU-R M.584: 512 / 1200 / 2400 bit/s found by themselves, BCH(31,21) correcting 2 bits + parity,
  numeric and alphanumeric, tone only) on the FM channel in use; Tools > ACARS (radios with AM receive) decodes the
  air band's 2400 bit/s MSK blocks (registration, flight ID, label, block, text; BCS = CRC-16 0x8408, odd parity).
  Each lists its last six messages, newest first, shortened ("1234567: text", "TC-JFV H1: text", age); OK shows one
  in full (Up/Down scroll). **Runs only while one of its screens is open** (a decoder needs the audio path changed:
  the pager the flat path, ACARS the receive ring in AM; and nobody reads a list nobody looks at): the screen tells
  the radio task each UI tick (`radio_msg_want`). Pager audio: FM caller ID's (its ring, or APRS's on the APRS
  frequency; `radio_msg_audio` in radio_fmid.c), with the flat receive path on while the screen listens
  (`board_nxdn_flat`: FD6818 HPF/LPF/de-emphasis and HR_C7000 FM band-pass off, back on when the screen or the
  channel is left), **so the speaker plays flat, brighter FM audio meanwhile**. ACARS audio: an air band channel
  (AM) takes the APRS receive ring itself (FM caller ID, APRS and NXDN never listen there): the FD6818's AF output
  (its AM demodulator) stays on the HR_C7000's input, which copies it to its 8 kHz RX RAM and plays an open squelch
  through its own FM playback, as on the APRS frequency. Whether the HR_C7000 passes AM audio to the RX RAM as it
  does FM is the one thing only the radio can tell (M4). DSP (integer, `integration/radiofoundry/msg/`): POCSAG with
  six slicers (three rates, each a level slicer for flat / de-emphasized audio and an edge slicer for high passed
  audio; codewords from both, the one with fewer errors taken), preamble-gated sync; ACARS with a 1800 Hz I/Q mixer,
  a three-sample differential detector and Gardner timing, sync looked for in all four bit/tone mappings (the
  mapping is not assumed). Host tests (tests/plus/test_pocsag.c, test_acars.c, own encoders): every rate flat and
  high passed, 512/1200 through de-emphasis, 8 dB SNR at 512/1200, clock offsets, clipping, FEC; ACARS four mappings,
  tilt, 15.6 dB, BCS / parity errors; no false message from 30 s noise, voice or random data. About 1 % CPU while a
  screen listens, nothing otherwise. +1,496 B static RAM (two lists of 6 x 80-character messages, the message page),
  decoder state (~220 B) and, for ACARS, the 2 KB ring from the heap while a screen listens; +7.3 KB flash; UI
  stack unchanged. RAM only: gone at power off. Radio rows M1-M7.
- [built] APRS messages and SOS (`CONFIG_APRS_MSG`, `prepare_aprs_msg`; parallel job; item 7 above, position TX was
  upstream's already: "Send position now", beacons): three new rows at the end of Tools > APRS. **Messages**: the
  APRS messages to us (the engine keeps the last 4, RAM only), newest first as "FROM: text" and age, unread ones in
  the warning color (the row says "2 new"); OK opens one (from, how long ago, the text; opening marks it read), #
  or its Reply opens the composer to the sender. **New message**: To (callsign-SSID) and Text typed with the
  radio's own text entry (the channel name editor's keypad letters, ABC/123/abc on #; its buffer grew from 16 to
  67 characters, a long text shows whole above the row), or Canned text: QSL, 73, OK, QRV?, On my way, Call me,
  Wait, Thanks (English: APRS text is ASCII, so not translated); Send hands them to the engine's
  `aprs_send_message` (msgno, ack, 3 tries at 30 / 60 / 120 s; `|`, `~`, `{` replaced, the addressee upper-cased).
  The line above the rows and toasts say how it went: "Sending to X, try n of 3", "Delivered to X" (acked),
  "Not delivered to X: no ack"; the engine's gates first (the same why-texts as Tools > APRS: callsign, amateur
  frequency). **Acks and messages are heard only while the channel is the APRS frequency with APRS receive on**
  (upstream's receive path; the composer says so while it waits). **SOS (emergency)**: a confirmation page ("Send
  an emergency position now and every 2 minutes until turned off?" OK = yes, Back = no); then the Mic-E position
  with message bits 000 = "Emergency" (APRS101 ch. 10: Kenwood / Yaesu radios alarm, aprs.fi shows Emergency),
  comment "SOS", our symbol, at once and every 120 s on the configured path through the engine's RF queue (CSMA,
  keying, RF power as for beacons), until the row is turned off (OK on it); the row reads "On, next m:ss" in the
  warning color, each one toasts "SOS position sent". RAM only: off after power-off. It needs the beacon's gates
  (callsign, an amateur APRS frequency, AFSK) and a position (GPS / computer / fixed), else the confirmation toasts
  why and nothing goes out; a gate lost while on makes it wait. RF only (not DMR, not APRS-IS). A Mic-E Emergency
  heard from another station toasts "EMERGENCY: <call>". Mic-E encoder (`integration/radiofoundry/aprsmsg/
  aprs_plus.c`): latitude digits, message bits, N/S, longitude offset and W/E in the destination (frames to it
  instead of APZRDF: `queue_frame_to` in aprs.c), longitude / speed / course + 28 with APRS101's +80 / +400 shifts
  for printable bytes, optional altitude "xxx}"; reproduces APRS101's own example byte for byte. Host test:
  tests/plus/test_aprs_msg.c (upstream's aprsRadioTest suite again with the feature in, then encoder round trips
  through the engine's parser in all quadrants and longitude bands, SOS gates / timing / off through the fake radio's
  decoded tones, composer, 3 tries, ack, inbox). +464 B static RAM (text entry +51, screens' buffers ~390, engine
  24), +5.0 KB flash, every task's stack unchanged (UI 368 B free). Radio rows AP1-AP10.
- [built] SSTV receive (`CONFIG_SSTV`, `prepare_sstv`; parallel job; needs MSG_RX): Tools > SSTV draws slow-scan TV
  pictures from the FM channel in use, mainly the ISS's (PD120 on 145.800 MHz FM) and the common ham modes: Robot 36
  and 72, PD50 / 90 / 120 / 180 / 240, Martin M1 / M2, Scottie S1 / S2 / DX (one decoder core, a table per mode
  family). The VIS code picks the mode; a picture tuned into late (VIS missed) starts on its line syncs (four sync
  pulses of a mode's length at its line time, nothing else of the sync tone between). The picture fills the
  display's width under the status strip (320 x 256 shown 240 x 192, PD120's 640 x 496 as 240 x 186), line by line
  as it arrives; the mode is in the title, below it "Line n/N" and the clock offset, then "Received" or "Signal
  lost" (ten syncs missed in a row) and "Waiting for the next picture". The picture stays until the next one starts
  or Back. **Runs only while the screen is open**, like the pager and through the same code (`radio_msg_want`
  RADIO_MSG_SSTV): an FM channel FM caller ID listens on, its audio (`radio_msg_audio`), the flat receive path on
  (`board_nxdn_flat`; the speaker plays flat audio meanwhile, as for the pager); a retune of up to 10 kHz (Satellites'
  Doppler steps on an ISS pass) keeps the picture going, a bigger one starts the decoder again. DSP (integer,
  `integration/radiofoundry/sstv/`): DC block, mix down by 1700 Hz (an 80-entry table), 15-tap 900 Hz low pass on
  I/Q, the phase step between samples (atan table) as the frequency; VIS from a smoothed frequency (leader, start
  bit edge, 10 bits averaged over their middle 20 ms, even parity); each line's sync found near where a least
  squares line through all syncs so far puts it (sync tone over the pulse, none after it), so a sender or receiver
  clock off by a few tenths of a percent gives a straight picture; every colour scan sampled straight to 240 (chroma
  120) pixels, each the mean frequency over its share; YCrCb to RGB (BT.601). The display has 16 palette entries for
  the whole screen: pixels are dithered (4 x 4 ordered) to 12 colours (R and B two levels, G three), the theme's
  black and white among them. The picture lives only in the frame buffer: the screen draws over its own last frame
  (strip, new rows, status, hint) and clears only when entered or when something else drew the display (another
  screen, the hotspot view: the picture so far is lost then); a banner is clipped below the picture. Host test
  (tests/plus/test_sstv.c, own encoder from the published timings): every mode with its VIS (mean error 0.5-3.5 of
  255), Robot 36 / PD120 / Martin M1 / Scottie S1 also with 12 dB SNR white noise (10-22), +-0.3 % sample clock
  (the fit reads +-3000 ppm, no slant), +-8 Hz, de-emphasis with a 300 Hz high pass, all together, and without the
  VIS (starts 4-8 lines in); no start from 30 s of noise or voice-like audio or a VIS with bad parity. CPU: about
  30 multiplies and a divide a sample (17.5 ns a sample on the host; estimated ~1 % of the CK803S), only while the
  screen listens. +248 B static RAM (the screen's row and text buffers, the info), the decoder (1,100 B) and a
  three-row ring from the heap while the screen listens (1,472 B); +7.6 KB flash; UI and radio task stacks' deepest
  paths unchanged. Radio rows SV1-SV7.
- [built] SSTV send (`CONFIG_SSTV_TX`, `tools/plus_sstvtx.py`; owner's request 2026-11-22): Tools > SSTV > **OK**
  opens "SSTV send": one built-in test picture, a clean card (320 x 240) in dark blue with the DDM32 Plus mark (the
  splash's, 2x), the wordmark split as the logo shows it ("DDM32" white, a small "+" at its top right and "Plus" under
  it in the accent orange: the splash art's own pixels, `art_data.c`), an accent rule, **the radio's callsign** large
  (the radio name's callsign as CW ID / APRS take it, `radio_cwid_callsign`; a 5 x 7 face up to 8x) and eight colour
  bars. The page shows it at half size, the mode with its length (Left / Right: **Robot 36** 37 s, the default;
  Martin M1 1:56; PD120 2:08), the TX frequency with the callsign. **OK sends**, nothing else does (never by itself).
  Checks on the page: a callsign as the radio name ("Set your callsign (the radio name) in qdmr."), an FM channel,
  simplex (RX = TX: no repeater), nothing scanning or watching, the time-out timer longer than the picture. No band
  plan (owner decision 2026-11-22: only DOTA refuses frequencies outside the amateur bands; until then the page and
  the radio core refused what `ui_xband_refusal` / `xband_check_hz` refuse). The radio core checks again (`radio_sstvtx.inc`: every
  check a PTT press gets, `radio_sm_tx_check`: TX inhibit, receive only, band, battery, busy channel lockout; FM,
  simplex, the callsign, the time-out; nothing else on the air: PTT, APRS, DOTA, cross-band, CW, hotspot,
  SFR; nothing moving the receiver: a scan or watch, a search, the spectrum, trunk following) and
  keys the channel's TX frequency with its bandwidth, CTCSS / DCS and power, as PTT would. While it sends: a progress
  bar and "Sending n/240", the TX LED and timer as for PTT; **Back stops it at once** (unkeyed, the page stays: "Sending
  stopped"), so do **PTT** (that press keys no voice), any request that moves the radio (a channel, zone or VFO change,
  a scan; the page's own keys do nothing meanwhile), leaving the page another way, the time-out timer (it still counts
  and cuts) and a critical battery. At the end: "Picture sent".
  Audio: the APRS / DOTA tone path (`hal_afsk.h` gains `tx_pcm`: `hrc_afsk.c` plays 8 kHz PCM through the HR_C7000's
  prompt FIFO into the FM modulator with the microphone muted, its timer 4 tops the FIFO up every 2 ms in 32-sample
  chunks; `tx_pcm` hands it a generator instead of the Bell 202 modulator, at the AFSK level 50: about 3 kHz peak
  deviation at 25 kHz). The generator (`integration/radiofoundry/sstv/sstv_tx.c`, from the published timings: JL
  Barber, Dayton 2000) makes each sample when the FIFO asks: a 32-bit phase accumulator and a quarter sine (a
  frequency change keeps the phase), time kept in nanoseconds inside the tone or pixel being sent (every mode's pixel
  is a whole number of ns: Robot 36 275 us, Martin M1 457.6 us, PD120 190 us), so nothing drifts: each element ends
  within one sample of its exact time, the whole within one sample of the nominal length; the card's pixel is worked
  out when the scan reaches it (no picture buffer). Sent: 250 ms of silence (the receiver's squelch), the VIS (1900 Hz
  300 ms, 1200 Hz 10 ms, 1900 Hz 300 ms, start bit, 7 bits LSB first and even parity at 1100 / 1300 Hz, stop bit, 30
  ms each), the lines (Robot 36: sync 1200 Hz 9 ms, porch 1500 Hz 3 ms, Y 88 ms, separator 4.5 ms at 1500 / 2300 Hz on
  even / odd lines, porch 1900 Hz 1.5 ms, R-Y / B-Y 44 ms; Martin M1: sync 4.862 ms, G B R 146.432 ms each with 0.572
  ms gaps; PD120: sync 20 ms, porch 2.08 ms, Y, R-Y, B-Y (two lines averaged), Y, 121.6 ms each), 300 ms of 1500 Hz.
  Video 1500 (black) .. 2300 Hz (white), YCrCb as BT.601 full range. Host tests (`tools/test_sstvtx.py`):
  tests/plus/test_sstvtx.c (the audio in 32-sample chunks decoded again by our SSTV receiver, sstv.c: the VIS gives
  the mode, every line arrives, mean error against the card 3-8 of 255, every callsign glyph cell and colour bar
  right, also through an FM receiver's de-emphasis; the length within a sample of the nominal, no phase jump, the
  VIS's tones and bit times), tests/plus/test_ui_sstvtx.c (the page in English and Turkish: modes, every refusal,
  sending, Back, sent, the radio core's refusals, leaving the page; layout; no PTT transmission),
  tests/plus/test_sstvtx_radio.inc (the real radio core: keyed on the channel, the very samples of the picture played
  whole, unkeyed once; each refusal keys nothing; Back, PTT, a channel step and the time-out stop it at once). +40 B
  static RAM (1,624 B free), 48 B of heap while sending, +6.3 KB flash; every task's deepest stack path unchanged (UI
  184 B, radio 728 B free; the generator runs on the tone path's interrupt, a few frames deep). Radio rows ST1-ST8.
- [built] DMR ID database (`CONFIG_ID_DB`, `prepare_id_db`; parallel job): a DMR caller no codeplug contact names
  shows as "CALLSIGN Name" ("TA1ABC Ahmet") instead of the bare ID, offline, from a table in **program flash**
  compiled into the image (nothing is written to the data flash or anywhere else). The radio task's `find_name`
  (radio_sm.c) names every caller the screens show, so the call screen's big line (the ID stays on the line below),
  the Home banner, Recent, Last caller / the CONTEXT hint and dual watch all get it. Order: the codeplug contact
  first (the owner's own name wins), then this database, then upstream's CPS-uploaded database in the data flash
  (left as it was; it fills IDs from elsewhere if one is ever uploaded). The talker alias is not a rival: the call
  screen shows it on its own line in quotes as before. Groups are never looked up. Settings > Advanced > About
  ends with "ID database: 8694, 2026-11-17, RadioID.net" (count, the download's date; "6, sample" for the sample).
  No on/off setting (it would need a settings field; a contact with the ID overrides a database name).
  **Data**: RadioID.net's DMR user database (https://radioid.net/static/user.csv, the public amateur registry:
  RADIO_ID, CALLSIGN, FIRST_NAME, LAST_NAME, CITY, STATE, COUNTRY). Attribution: "DMR ID data: RadioID.net"
  (generated file header, this entry). It holds registered amateurs' names: keep it in builds for the owner's own
  radio; check RadioID.net's terms before publishing a build that contains it. **Refresh** (like the TLEs): download
  user.csv into `research-data/user.csv` (git-ignored; or point `IDDB_CSV` at it), build; `tools/iddb.py` turns it
  into `build/iddb/iddb_data.c` at every prepare and prints "ID database: N IDs, ... bytes". Countries:
  `IDDB_COUNTRY=Turkey,Cyprus` for the build (default Turkey; "Turkey" matches RadioID's "Turkiye" / "Türkiye",
  case and accents ignored); by hand `python3 tools/iddb.py user.csv --country Turkey --prefix TA --stats`. Without
  the download the build uses `integration/radiofoundry/iddb/sample.csv` (six fictional IDs 9990001-9990006) and
  says "ID database: SAMPLE ..." in the build output: a release build needs the download. **Format**
  (`tools/iddb.py`, `iddb.h`): records sorted by ID in blocks of 64; an index of each block's first ID and offset
  (8 B a block) is binary searched, then the block walked (O(log n) + 64); a record is the LEB128 gap from the
  previous ID (1 B for Turkey's dense 2860001-2868888), the callsign base-37 in 4 B (A-Z 0-9, up to 6 characters;
  longer ones skipped and counted) and a 2-byte number into a table of distinct names. Name: the first word of the
  first name (else the last name), folded to ASCII (ç ğ ı İ ö ş ü to c g i I o s u: the large call-screen font sizes
  have no Latin-1 glyphs, turkish_ui.py), cut to 10 characters, an all-capitals or all-lower-case name in title
  case; the first row of a duplicate ID wins; IDs 1..0xFFFFFF. Size (RadioID.net 2026-11-17): Turkey 8,694 IDs,
  1,794 names, **78,076 B** (records 60,858, names 16,130, index 1,088); Turkey + Cyprus 8,796 IDs, 79,558 B; the
  generator refuses more than 120 KB (all of Germany alone is 150 KB). Build: FLASH 623,080 -> 701,828 B (+78,748;
  sample only +772), RAM 207,184 -> 207,232 B (+48: About's text buffer); the lookup uses no RAM besides its result,
  every task's deepest stack path unchanged (radio 828 B free, UI 368 B). Host test (tests/plus/test_iddb.c via
  tools/test_classic.py): the generator from a synthetic CSV (224 IDs in four blocks, gaps of 1-3 LEB128 bytes,
  IDs 1 and 0xFFFFFF, duplicates, Turkish / accented / long / empty names, callsigns with digits, country and
  prefix filters, broken rows), every ID back through the C lookup with its callsign and folded name, neighbours
  and dropped rows not found, the text cut at every length and to the radio's 16 characters; then the table the
  prepare made, walked record by record against the lookup. Radio rows ID1-ID4.
- [built] RAM reclaim (`prepare_ram_trim`, `prepare_startup_stack`; Plus only, 2026-11-18): static RAM 207,184 ->
  203,736 B (3,448 B back, 7.7 KB free), flash +892 B; the Classic image is byte for byte unchanged. Behaviour,
  audio paths and every other task stack unchanged.
  1. Start-up stack in the heap (2,044 B): crt0 to `vTaskStartScheduler` ran on a 2 KB `.stack` of its own after
     .bss, dead once the first task runs (main() never returns; interrupts switch to their own stack, portasm.S).
     Now the RTOS heap is the board's (`boards/dm32/board.c` `ucHeap`, section `.plus_heap` last in .bss,
     `configAPPLICATION_ALLOCATED_HEAP`) and `__stack_top` is 16 B under its end (`platform/hrc7000/common.ld`),
     below heap_4's end marker. heap_4 hands out its one free block from the low end and nothing is freed before
     the scheduler, so the boot's allocations (start-up, idle and timer task stacks, the timer queue: about 5 KB of
     32 KB) never reach main()'s 2 KB; after that the heap may use them. Guards: the start-up task checks first
     (`vPortGetHeapStats`: no free yet, least free >= 2,112 B) and stops with a crash record otherwise; the build
     audits the layout (`rfoundry_dm32.json` audits `plus_startup_stack_*`); host test `tests/plus/test_startup_heap.c`
     (in `make test`) runs the kernel's own heap_4.c: the boot's sequence passes with main()'s bytes untouched, and in
     3,000 random sequences (a third with frees) the check never passes once the heap wrote into them.
  2. Home's placeholder view until the radio core's first tick (`ui_app.c` `view_none`, 720 B, all zero, read only
     through `const radio_view_t *`) is `const`: flash.
  3. Host link task stack 2,924 -> 2,240 B (684 B; `PLUS_HOST_TASK_WORDS` 560): static deepest 1,428 B in this build
     (upstream's 731 words cover the web view and MMDVM hotspot chains, compiled out here), 616 B free above the
     port overhead and margin (gps keeps 472). The heap shrank by the same 684 B, so its free room is unchanged.
  Not done (looked at): sharing the AMBE codec state (13.3 KB) with the P25 voice decoder and FIFO (12.7 KB). YSF
  uses both in one session (DN through the AMBE codec in the audio task, VW through IMBE in the worker), the AMBE
  decode runs behind the worker in another task and its reset rewrites both state blocks, and a FIFO overwritten by
  codec state indexes its ring out of bounds; it needs a hand-over (`hrc_vocoder_park`, the codec's `ready` cleared,
  IMBE re-init, FIFO reset) and a full radio retest, so it stays the reserve for a feature that needs 10 KB. Smaller
  ones for later, each needing a call-graph review: about 20 static `zone_t` copies in the UI (180 B each) and four
  UI `radio_view_t` snapshots (720 B each) that could share one buffer. Risks: an upstream change that allocates or
  frees more before the scheduler would stop every boot at the start-up check (crash record names app.c; build
  without `-DPLUS_STARTUP_STACK_IN_HEAP` or with a larger heap); the host link stack has no radio high-water mark
  yet. Radio rows RR1-RR6.
- [built] FM caller ID on / off (`prepare_fm_id`; parallel job): Settings > Talk & listen > "FM caller ID", On by
  default (as built), Off. Off: `radio_fmid.c` never takes the APRS receive ring for itself, so FM audio stays on
  the FD6818's direct path (radio check F1's side effect gone) and no MDC / FleetSync / DTMF line is shown or logged.
  While Tools > Pager or SSTV (or a pager message) is open, the ring is taken for that screen anyway
  (`radio_msg_wants_fm`: they hear FM caller ID's audio): the pager / SSTV decoders get the audio, the ID decoders
  stay quiet, and Back gives the direct path back. A change takes effect at the next radio poll
  (`radio_fmid_enable`, from `ui_svc_apply` at start-up and on the change). Stored in a spare bit of an existing
  settings byte, `settings_t.cp_flags` bit 7 (`SETTINGS_CP_NO_FM_ID`, set = off): upstream uses only bit 0 there
  ("Use anyway", changed by app.c through a mask), so the record keeps upstream's size and layout, an older record
  and a factory reset (`settings_defaults`) read On, and Classic firmware ignores the bit; the CPS never reads the
  settings ring. (No earlier Plus feature stored a setting; this is the first, and the way for small ones.) With
  the ISS item below: static RAM +24 B, flash +1,048 B, UI and radio stacks unchanged (368 / 828 B free). Host
  tests: `tests/plus/test_fmid_gate.c` (the gate; a fake ring playing DTMF: on, off, off with the screen open, a
  channel that doesn't suit, on again) and `tests/plus/test_fmid_set.c` (the actual UI storage service and settings
  store on the simulated DM32 flash: On in a new radio, Off and On kept across power cycles, "Use anyway" not
  disturbed, factory defaults On). Radio rows SM1-SM3.
- [built] ISS APRS digipeater from Satellites (`prepare_iss_aprs`, `ui_sat.c`; parallel job; needs SATELLITES and
  APRS): on Tools > Satellites with the ISS in focus (or followed) and above the horizon, # sends one APRS position
  beacon through its digipeater: 145.825 MHz FM simplex plus the uplink Doppler of the moment (`sat_doppler_tx`,
  rounded to 1 kHz as the tracking does; at most about +-3.5 kHz), 1200 Bd AFSK, 25 kHz (wide) deviation, path
  "ARISS", our callsign and position (GPS, host or fixed; the same report as the beacons, comment included). Toast
  "Sent via ISS (ARISS)"; hint row "OK track  # APRS via ISS" (round 3; "OK alarm ..." with no pass to track). The engine (`aprs_iss_send`, patched into
  core/aprs/aprs.c) checks callsign, position, an amateur frequency the radio transmits on, AFSK, at least 30 s
  since the last accepted press, and one at a time; the radio task queues the frame at its next tick (`K_ISS`, built
  there as the beacons are, not on the UI stack) and the RF job sends it alone on its own frequency (CSMA there,
  then back to the channel), even while the APRS region frequency is blocked; the ordinary beacons keep their
  frequency and path. Only on the key press, never automatic (the engine's usual three tries after a busy channel
  apply, on the Doppler of the press). The ISS's digipeat comes back through the normal APRS receive only when the
  radio listens on 145.825 (APRS receives on the APRS frequency: region custom 145.825 and a channel there); nothing
  more is built for it. Host test `tests/plus/test_aprs_iss.c` (in `make test`): upstream's APRS radio suite again
  with it built in, then the frame keyed on 145.828 MHz (Doppler +3 kHz) with path ARISS, our callsign and the
  position, the radio back on its channel; no callsign / no position / not a ham band refused with nothing keyed;
  30 s between sends; one at a time; alone in its transmission, an ordinary beacon after it on 144.390 with its own
  path; it goes while the region frequency is blocked. Radio rows SM4-SM5.
- [built] Satellites: pass alarm and Doppler tracking (part of `CONFIG_SATELLITES`; `prepare_sat_alarm` hooks the
  alarm into `ui_app_tick`; round 3, parallel job "sat"):
  - **Pass alarm.** On Tools > Satellites, OK on a satellite with nothing to track (or 0 on any) opens the "Pass
    alarm" page: For (a satellite, or Any satellite), Before AOS (2, 5 or 10 min), Min. elevation (0, 10, 20, 30,
    45 degrees: the pass's top at least that); Up / Down a row, Left / Right (or the knob) its value, OK arms it or
    turns it off, Back the list; a change while armed arms it again. It sounds on any screen: N minutes before the
    rise two short 1 kHz beeps (`BEEP_TOT_WARN`) and a banner "ISS in 5 min, max 47°" with the backlight on (the
    info banner, 8 s, as the low battery warning: a 1.8 s toast is too easy to miss; over a banner that waits for
    the user, the zone offer, a toast instead); at the rise one short 1.4 kHz beep (`BEEP_SCAN_HOLD`) and "ISS AOS
    now, max 47°"; then it is off (one pass; arm again for the next). Armed late (inside the lead), the warning
    comes at once with the minutes left. RAM only: off after a power cycle. The page shows the pass found ("SO-50
    13:01 23°", "Tone at 12:56"), "Alarm: searching…", "Alarm: none in 36 h" (looked again 18 h later), or "Armed:
    waits for GPS"; the list's status line shows "Alarm 12:56: SO-50 23°" when nothing else is there.
    Cost (radio/sat_svc.c, radio task): the pass is found once, a propagation a radio poll (the screen's own search
    result is taken when it is the next pass from now: then at once); a pass under way or below the elevation is
    skipped by searching on from 5 s after its set; for Any, every satellite is searched and the soonest kept (a
    satellite stops once it can't beat it). Then only the clock (the GPS's UTC, once a second) and an integer
    comparison once a second until it is due: no SGP4 (the host test counts the live look: zero while waiting). A
    clock jump of over a minute or a move of over 0.2 degree looks for the pass again. Found in 58-77 polls for one
    satellite, 350-430 for Any (25 ms polls: 2-11 s) in the host test.
  - **Doppler tracking** (the existing OK on a pass under way or due within 10 min, now "OK track"): the status
    line "Tracking Doppler"; the live lines show the azimuth and elevation, the range and range rate ("2345 km
    -5.43 km/s", positive going away) and RX / TX with each shift in kHz (TX: the uplink tone after it; " kHz"
    dropped there when the line is full). Changes to the tracking: (1) **hysteresis**: the VFO moves once the
    correction is more than 5/8 of a step off (`sat_follow_hz`: 625 Hz VHF, 1,562 Hz UHF), to the nearest step, so
    a GPS clock correction of a second can't move it back and forth over a step's edge; the step stays a policy (1
    kHz VHF, 2.5 kHz UHF: FM is that tolerant, about 8-12 moves a pass), not the hardware's: the FD6818 synthesizer
    is set in 10 Hz units (registers 0x38 / 0x39); (2) an **uplink-only move** asks only `radio_req_vfo_tx` (the
    receiver is not retuned; `radio_req_vfo_set` moves a split's TX along, so RX is always followed by its TX); (3)
    **at LOS** (30 s after the set) the VFO goes **back to the nominal downlink and uplink** (437.800 / 145.990 for
    the ISS), ready for the next pass, if it is still where the tracking put it (status "Over: VFO on nominal");
    OK during the pass ends it with the VFO left on the corrected frequencies ("Tracking off: VFO stays"), a hand
    change ends it with the VFO the user's (as before). Never a request while PTT is held or the radio transmits
    (the restore at LOS waits for the end of the transmission too); the same VFO requests the Repeaters screen uses
    (`radio_req_vfo_set` / `radio_req_vfo_tx`, mode, bandwidth, tone); nothing keys the transmitter (the service
    links against no PTT call: the host test's fake radio has none).
  - Frequencies: from `sat_freq.txt` (no new table): ISS 437.800 down / 145.990 up 67.0 Hz (the cross-band FM
    repeater; 145.800 is the ISS's voice / SSTV downlink, not a repeater pair), SO-50 436.795 / 145.850 67.0 (74.4
    arming), AO-91 145.960 / 435.250 67.0, PO-101 145.900 / 437.500 141.3. The repository records no current
    status for any of them beyond "check against AMSAT's current status before release" (sat_freq.txt); AO-27 is
    not in the shipped elements and is not added.
  - Screen fit on the DM-32 (220 px between the insets, the big fonts): the passes' length column is left out
    where it doesn't fit, "no pass soon" in the small font, "AOS in" / "LOS in" for "rises in" / "sets in", the
    slowest propagation moved from the clock line (no room) to the alarm page ("SGP4 at most 1.5 ms").
  - Host tests (in `make test`): `tests/plus/test_sat_svc.c` (the service with a fake GPS and radio core: the
    alarm for one satellite at 2 / 5 / 10 min and with a 30 degree floor, and for any satellite at 0 and 40
    degrees, each pass against a one-second brute-force scan, the warning and the rise each within a second, armed
    late, armed during a pass, the screen's result taken, off, none that high, armed before the GPS time; the
    tracking of each shipped satellite over a real pass: the first request sequence, every move a whole number of
    steps, the VFO never more than the hold plus a second's drift off the true Doppler, no request at all through
    40 s of PTT at the top, back to nominal after the set (waiting for PTT), a hand change and OK leaving the VFO
    alone; `sat_follow_hz` steps and hysteresis); `tests/plus/test_sat_doppler.c` with `tests/plus/sat_doppler_ref.py`
    (an independent Python SGP4, checked against Vallado's verification output to 5e-9 km, and frames the other
    way round on the same tle.txt: 2,491 samples of the four satellites over two days from Ankara, the radio's
    Doppler at 145.8 MHz within 0.5 Hz of the reference (limit 100 Hz), elevation within 0.0001 degree);
    `tests/plus/test_ui_sat.c` (26 flows in the simulator at the DM-32's geometry: the list, the live lines,
    tracking and stopping, the alarm page and each row, arm, change, off, Back, 0, the banner and the tones on
    Home, the toast over a zone offer, no GPS time, and the layout check on the list and the page).
  - FLASH +4,032 B (777,924 -> 781,956), RAM +144 B (208,072 -> 208,216: the alarm's search state and pass 68 B,
    the view's alarm 12 B, the request and the event 14 B, the banner text 40 B, the page 5 B, alignment); stacks unchanged
    (radio 824 B free, UI 368 B free; from `sat_service` 1,788 B deep, `alarm_job` 1,676 B, `ui_sat_alarm` 300 B
    under `ui_app_tick`, the screen's draw 1,028 B). Radio rows PA1-PA7.
- [built] Satellites: ISS notifications and auto track (part of `CONFIG_SATELLITES`; `tools/plus_satauto.py`
  `prepare_sat_auto`, `integration/radiofoundry/sat/` sat_svc.c, ui_sat.c, radio_sathold.inc; owner's request "ISS
  automatic tracking, automatic frequency and an ISS notification pop-up"; branch issauto). Built on the pass alarm and
  the Doppler tracking above; one alarm at a time, as before.
  - **The pass alarm page** has two more rows: **Every pass** (Off / On; "Her geçiş") and **Auto track** (Off / On /
    APRS; "Oto. izleme"). Every pass is for the ISS or Any satellite (what the settings can keep): turning it On with
    another satellite in For picks the ISS, moving For to another satellite turns it Off. OK arms ("Armed for every
    pass") or turns it off as before; a change while armed arms it again. With Every pass the alarm is not off after
    the rise: the radio task looks for the next qualifying pass at once (the existing search: the pass under way is
    skipped) and announces every pass the same way (two beeps and "ISS in 5 min, max 47°" N minutes before, a beep and
    "ISS AOS now, max 47°" at the rise). The page's line reads "Kept across power cycles" instead of "Off after a power
    cycle"; with Auto track on, the line under it says what it listens to ("Tracks ISS 145.800, RX", "Tracks ISS
    145.825, RX", or "Tracks the downlink, RX" for another satellite or Any).
  - **Stored** (the settings store has room: spare bits, no new field, the record's size and layout upstream's):
    Every pass with its lead and lowest elevation in `settings_t.cp_flags` bits 1-6 (`SETTINGS_CP_SAT_NOTE`: bits 1-2
    for whom, 0 off, 1 ISS, 2 any; bits 3-6 an index of the 3 x 5 lead / elevation choices, 0 = 5 min, 0°; next to
    "Use anyway" bit 0, which app.c changes through a mask, and FM caller ID bit 7), Auto track in `settings_t.rs_flags`
    bits 6-7 (`SETTINGS_RS_SAT_AUTO`: 0 off, 1 the downlink, 2 the ISS's APRS); the radio core's own rs_flags write
    (`save_settings` in radio_sm.c) now keeps those two bits. An older record and a factory reset read 0 = off; Classic
    firmware ignores the bits (its own rs_flags write clears auto track). Through the UI storage service
    (`UI_SET_SAT_NOTE`, `UI_SET_SAT_AUTO`). At power on the first UI tick (`ui_sat_alarm`) arms the stored alarm again;
    it finds its pass once the GPS has the time and a position (needs the GPS on, as the alarm always did).
  - **Auto track** (needs an armed alarm, one pass or every pass: no silent mode; the notifications are the alarm's):
    at the rise, when the UI says the radio is free (each UI tick `sat_ui_idle`: Home or the Satellites screen open,
    radio idle, no scan or watch, no hotspot, nothing transmitting) and nothing is tracked, the radio task asks the
    radio core to hold the user's state (`radio_req_sat_hold`, new request `RREQ_SAT_HOLD`, taken before upstream's
    "anything the user does stops X" checks so it stops nothing). The radio core refuses unless it is free too (no
    PTT, monitor, call, scan or watch, DMR / P25 / All digital search, P25 or DMR trunk following, DOTA, cross-band,
    APRS sending, CW beacon, hotspot, air watch, a ring letter's C..F VFO in use); taken, it notes the position and
    the VFOs where a power off notes them (`persist`), then notes nothing more (`persist` returns at once) and refuses
    TX (`TXDENY_RX_ONLY`: auto track is receive only, whatever the screen). Only once the hold is taken (one to three
    seconds) does the VFO move: the existing tracking on the satellite's downlink alone, simplex, FM wide, no tones
    (ISS: 145.800 voice / SSTV, or 145.825 with APRS; another satellite its downlink), Doppler corrected in the same
    steps and hysteresis; the banner "ISS tracking, max 47°" (no second tone). It ends 30 s after the set, on any key
    (`ui_sat_auto_key`, first in `ui_app_key`: the key is used for that, toast "Auto track off: radio back"), on PTT
    (refused, the end once released), the screen's OK, a change of the VFO from elsewhere, or the elements failing; the
    hold's end puts the VFO in use and the position back as the radio's start takes them (`radio_sm_init`'s way: the
    channel, or the VFO with its frequencies, mode, width, tones, talk target). A power off during it comes back as
    before it (nothing was noted). Not started in a later second of the same pass (only at the rise); a refused hold
    moves nothing.
  - **No pop-up while transmitting**: `ui_sat_alarm` takes no event while the radio transmits (or PTT is refused); the
    banner and tone come after the release, the minutes left counted again then (the event keeps the rise).
  - Host tests (in `make test`): `tests/plus/test_sat_svc.c` adds every pass (three consecutive ISS passes at 10° or
    more, each warning and rise within a second of the one-second scan, armed again at once for the next), auto
    track from a channel on 145.800 and on 145.825 (the hold first, the set-up a second later: FM, wide, no tones,
    simplex; the VFO within the hold plus a second's drift of the true Doppler all pass, TX = RX; "tracking" after the
    rise's event; 30 s after the set the hold released and the channel back, the alarm armed for the next pass), a
    key ending it at once and PTT ending it on release (the split VFO / channel back, nothing more that pass), and no
    start off Home or busy, with PTT across the rise, with the radio core refusing (asked, let go, nothing moved) or a
    pass already tracked by hand; `tests/plus/test_sathold_radio.inc` (`test_radio_sathold`: upstream's and Classic's
    radio suites with it built in, then the hold from a channel and from a split VFO with a tone, nothing noted, TX
    refused and PTT denied, a reboot meanwhile, refused with PTT, monitor, a call or a scan, and the radio core's
    settings save keeping the auto track bits); `tests/plus/test_sat_set.c` (the two settings through the UI storage
    service and settings store across power cycles, next to "Use anyway", FM caller ID and the radio core's rs_flags
    bits, defaults off); `tests/plus/test_ui_sat.c` adds the page's rows, Every pass stored / changed / off, the ISS
    picked, auto track stored, the stored alarm armed at power on, idle only on Home, the banner held back during TX,
    the tracking banner, a key and PTT ending an auto track, and the layout check on the page with both rows on.
  - FLASH +2,624 B (848,544 -> 851,168), RAM +24 B (209,792 -> 209,816: the hold flag, the UI's idle word, the cancel,
    the auto state, the alarm's options request, the page's two values and the power-on flag, alignment; the alarm's
    options and the auto track's wait and top sit in what was padding); stacks unchanged (radio 728 B free, UI 184 B
    free, the deepest paths not these). Radio rows PA8-PA15.

- [built] Tools > ISS and the AOS pop-up (part of `CONFIG_SATELLITES`; `tools/plus_satauto.py` `prepare_iss_tool` and
  the pop-up hunk of `prepare_sat_auto`; `integration/radiofoundry/sat/` ui_sat.c `ui_iss_screen`, sat_svc.c
  `sat_auto_start` / `sat_auto_mode`; owner's request 2026-11-22; branch issmenu). Reuses the satellites' code: the
  pass search, the live look, the pass alarm page's rows and the auto track's hold and return; Tools > Satellites stays
  for all satellites.
  - **Tools > ISS** ("ISS" in both languages) is tool 40, after All digital search: only Battery (now 41, last by
    design) and the zone offer's 0 move one on, every other tool keeps its number. One page (240 x 320, small font
    where a line is long): "AOS in 1h05  47°" ("LOS in 5:12  47°" in the rx color under way), "AOS 14:27  LOS 14:38"
    (local time, the Satellites screen's offset; under way the live "Az 123°  El 23.4°" in its place since the ISS
    repeater choice, see below), the
    two downlinks "> 145.800 voice / SSTV" and "145.825 APRS" (the one in use marked), "RX 145.803 +2.6 kHz" (that one
    with the Doppler of now; the tuned frequency during a held track), a line, then the pass alarm page's rows from
    Before AOS on (Before AOS, Min. elevation, Every pass, Auto track) in the small font, and a status line
    ("Tracking, back at LOS", "Alarm AO-91 armed" for another satellite's alarm, "OK: track in the VFO", the ISS alarm
    "Alarm 14:27: ISS 47°", or "Track from AOS-10 min"). **The rows always edit the ISS's alarm** (For is the ISS):
    Every pass On arms the ISS's notifications at once (kept across power cycles as on the alarm page), Off disarms
    them (only the ISS's alarm); a change of the other rows while Every pass is on arms it again with the change; Auto
    track is the same stored setting. Another satellite's (or Any satellite's) alarm is shown on the status line and
    left alone by the other rows; Every pass On replaces it (one alarm at a time) with the toast "Every ISS pass: other
    alarm off" ("Her ISS geçişi: diğer alarm kapalı"). **OK**: within 10 min of AOS or during a pass, asks for the held
    track (below; "ISS tracking, max 47°" once the radio holds, else a refusal toast); any track running: stop it
    ("Auto track off: radio back" or "Tracking off: VFO stays"); otherwise the toast "Track from AOS-10 min". **#**:
    APRS via ISS as on the Satellites screen (the same gates). **1**: the other downlink (145.800 / 145.825), switched
    under a running held track too (the next second's tune). Hint "OK track  # APRS  1 freq" ("OK stop ..." while
    tracking). While a held track runs, keys on this page stay the page's (they do not end it as on other screens);
    PTT and monitor still do. The page counts as idle for the automatic auto track (as Home and Satellites).
  - **ISS FM repeater** (owner's request 2026-11-27, Unreleased; host-tested only): the page has a third choice
    "437.800 repeater" ("437.800 röle") under the two downlinks, and key 1 cycles 145.800 -> 145.825 -> 437.800 repeater
    -> 145.800 (`ui_sat.c` `iss_ch`, a uint8_t in place of the old bool). With the repeater chosen, OK starts the
    Satellites list's normal VFO track `sat_track(i)` (the same pass window, the same toast "VFO tracks the pass" / "VFO
    geçişi takip ediyor"): VFO RX 437.800 and TX 145.990 with the 67.0 Hz uplink CTCSS, both Doppler corrected by the
    service, FM wide; PTT transmits on the corrected uplink as from the Satellites list; the VFO stays where it is after
    the set (moved back to nominal) or after OK. Live, the page then shows "RX 437.8xx +n.n kHz" and "TX 145.98x -n.n kHz
    67.0" (the track's own frequencies while it runs, as on the Satellites screen). Key 1 while a track runs: a choice
    needing the other kind of track (the held, receive-only track for 145.800 / 145.825, the VFO track for the repeater)
    stops the running one with OK's toast ("Auto track off: radio back" / "Tracking off: VFO stays"); OK then starts the
    new one. 145.800 <-> 145.825 under a held track still switches it with `sat_auto_mode` (never called with the
    repeater). Key 1 stops only the ISS's track: another satellite's (an SO-50 VFO track from the Satellites list, a
    held track of another alarm target) is left alone (OK still stops any track). A held track still waiting for the
    radio core's hold is not in the view yet (`view.track` is set once held); it counts as the ISS's when the alarm's
    rise is the ISS (`v->alarm.sat`), the only waiting target the service exposes; one the page itself asked for is
    not counted while it waits (a second at most; OK stops it). OK also stops a held track still waiting. OK on the
    repeater during an emergency (`ui_svc_emergency_active`) is refused with "Can't track: radio busy" (the VFO track
    would leave the emergency's channel; the Satellites list is unchanged). **The choice follows the ISS track that
    runs** (`iss_sync`, on entry and each draw): an ISS VFO track (from the Satellites list) shows the repeater with
    its RX / TX; a held ISS track with the repeater chosen (the alarm's auto track) shows the downlink it tuned (from
    `v->rx_hz`: 145.825 or 145.800); on entry the held track's downlink is taken whatever was chosen. A stop the page
    asked for is not followed back until the view shows it. Home's hold-4 and the pop-up's OK set the choice to 145.800
    when they start the held track with the repeater chosen. **Home's hold-4 and the AOS pop-up's
    OK stay on the held track** (145.800 when the repeater is chosen): `sat_track` opens the VFO from a channel
    (`radio_req_vfo_set`), overwrites the VFO's frequency, mode and tones and leaves it there, and unlike the held track
    it has no radio-core busy check (scan, dual watch, hotspot, emergency); from a single key on Home, or an OK pressed
    out of habit at the pop-up, that is not clean. Talking through the ISS goes through Tools > ISS (or Satellites).
    The Auto track setting (Off / On / APRS) stays receive-only; no TX limit was added or changed; the held track's TX
    refusal is unchanged. **Display (rows freed)**: on 240 x 320 the page had no spare row: the third choice alone
    pushed the status line ("OK: track in the VFO", "Tracking ...", the alarm) below the screen (the simulator drops
    text drawn wholly off screen without a layout report; the tests now check the status line). So the line under the
    pass is now one line, not two: before the pass "AOS 14:27  LOS 14:38" (no Az / El: the ISS is below the horizon;
    the sky plot, key 2, shows where it rises), under way the live "Az 123°  El 23.4°" (the old "Above now, max 47°"
    repeated the first line's LOS and top; it stays only when there is no live look). With the repeater chosen and the
    ISS live the TX line is added, and then the two unchosen downlinks share one dim row ("145.800 / 145.825"), so
    the page keeps its old height in every case (layout checks pass: plain, repeater live, repeater tracked).
    **Cost** (Plus public build against 29965db, both built the same way): FLASH 862,168 -> 862,880 B (+712 B,
    95.76 %), RAM 207,136 B unchanged (the two new bytes, `iss_ch` in place of the bool and `iss_sync_hold`, fit in
    padding), UI task free stack 164 B unchanged (its deepest path is not through the ISS page).
  - **The held track** (`sat_auto_start(idx, mode)`, a UI request to the service): the auto track's machinery started
    by the user. The pass: the screens' search result when there is one, else the last alarm rise's pass (the service
    keeps the rise's satellite, top, AOS and LOS: what the pop-up offers from Home, where no screen searched); only a
    pass under way or due within 10 min. Then the radio core is asked to hold the user's state, and only once it does
    does anything move: the downlink alone (ISS 145.800, or 145.825), simplex, FM wide, no tones, Doppler corrected in
    the same steps; 30 s after the set (or a key off Tools > ISS, PTT, a hand change) the radio back exactly where it
    was (`radio_sathold.inc`'s end). **The UI says "tracking" only on the service's word**: the existing
    `SAT_ALARM_TRACK` event ("ISS tracking, max 47°" banner) once held; a refusal is a new event `SAT_ALARM_NOTRACK`
    with the reason, shown as a toast: "Can't track: no pass now" (no pass within 10 min, after LOS, or no GPS clock),
    "Can't track: a track runs" (a pass tracked by hand from Tools > Satellites goes on untouched), "Can't track: radio
    busy" (the radio core refused the hold within 3 s: scan, search, call, DOTA, cross-band, hotspot ...; nothing
    moved). `sat_auto_mode` switches a held ISS track's downlink while it runs. The Satellites screen's own OK track
    (437.800 / 145.990 split, TX allowed) is unchanged.
  - **TX during a held (or auto) track**: PTT is refused by the radio core (`TXDENY_RX_ONLY`, "RX only"), and PTT ends
    the track once released (the radio back as before). No APRS frame of the radio's own keys meanwhile: beacons
    (smart / timed), the SOS position, digipeats and message acks wait in the queue until the hold ends
    (`aprs_can_start` checks `sat_held`). The one exception is the frame the user asks for with **# APRS via ISS** on
    Tools > ISS or Satellites: `aprs_rf_next_iss` moves it to the head of the queue and it is sent alone on
    145.825 MHz + uplink Doppler (CSMA there first), then the radio returns to the tracked downlink; the service tells
    PTT apart from the radio's own transmissions (`sat_service`'s `SAT_TX_PTT` / `SAT_TX_OWN`), so that frame does not
    end the track. The ISS frame's own gates (callsign, position, 30 s apart) are as before.
  - **The AOS pop-up** (Home only): with the pass alarm armed (notifications on: one pass or Every pass), Auto track
    Off and Home open (no menu, editor or typed frequency), the rise's banner reads "ISS overhead, max 47°" ("ISS
    tepede, maks 47°") with "OK: track" ("OK: takip") under it, the rise's beep as before, up 30 s instead of 8 (60 s before branch satfix)
    (countdown), and Home's hint row reads "OK track  Back" ("OK takip  Geri") meanwhile. It takes two key presses
    only: OK asks for the held track on that satellite's downlink (the ISS: the one chosen on Tools > ISS, 145.800 at
    power on) and hides it, the service's word following as above; Back hides it. Every other key, a long press and
    the knob are Home's as always (the pop-up stays up). On any other screen the rise gives the plain 8 s "ISS AOS
    now, max 47°" banner with no key taken. Not while transmitting (as every satellite banner: it waits for the end
    of TX); over a zone offer it is the toast as before. With Auto track On or APRS the rise's banner is "ISS AOS now"
    as before and the auto track starts by itself.
  - **Fixed: the Satellites screen's hint without a GPS fix**: in the "Waiting for the GPS time / position" state the
    hint was "Back" alone, so its left part (where every other state names OK) was empty although OK opens the pass
    alarm page there (sat_key: nothing to track). It now reads "OK alarm  Back".
  - Host tests (in `make test`): `tests/plus/test_sat_svc.c` adds the held track (15 min early refused with
    SAT_NO_PASS; 5 min before the rise from a channel without the UI's idle word: the hold, 145.800 with Doppler,
    simplex, "tracking"; switched to 145.825 under way; the VFO within the hold plus a second's drift of the true
    Doppler; 30 s after the set the channel back), refused over a pass tracked by hand (that one goes on), and the
    pop-up's path from Home with no screen looked at (the alarm's own pass, two passes back to back, the radio's own
    frame for 3 s not ending the track, OK after LOS refused, the radio core busy refused with nothing moved);
    `tests/plus/test_aprs_iss.c` adds the hold on the real radio core and APRS engine (a beacon held back, the ISS
    frame past it on 145.825 + Doppler with the hold kept, the beacon after the hold); `tests/plus/test_ui_sat.c`
    (now built with Turkish) adds Tools > ISS in English and Turkish (the page, layout checks: plain, a held track,
    above now, no GPS time, Every pass on, another satellite's alarm; OK asks for the track with no toast and "ISS
    tracking" only on the service's word, refusals as toasts, 1 then OK on 145.825, too early, OK stops a held track
    with the keys not taken by the auto track, Every pass on / changed / off stored, AO-91's alarm shown and left alone
    and then replaced with the toast, auto track row, # below the horizon) and the pop-up (shown with its line, beep
    and Home's hint, OK on 145.800 or 145.825 with the service's word or refusal, Back hides it, another key, a long
    OK and the knob left to Home, the plain banner and no key taken off Home, up 60 s and gone after, held back during
    TX and actionable after, no pop-up with Auto track On), and the fixed hint.
  - FLASH +3,688 B (857,584 -> 861,272), RAM +16 B (209,856 -> 209,872: the alarm rise's pass and the held track's
    flag in the service, the downlink switch, the pop-up byte; the alarm text moved out of its function); stacks
    unchanged (radio 728 B free, UI 184 B free). Radio rows IS-1-IS-11 with IS-4b, IS-6b and IS-6c.

- [built] Sky plot (part of `CONFIG_SATELLITES`; `integration/radiofoundry/sat/` ui_sat.c, sat_svc.c, sat.h; owner's
  request 2026-11-22; branch skyplot; screenshot `images/ddm32/sky-plot.png`, a simulator render of a 63 degree ISS pass).
  Key `2` on Tools > ISS (the ISS) and on Tools > Satellites (the satellite in focus) opens a polar plot of that
  satellite's next pass, or the one under way, from your location; Back returns to the page. Key 2 was free on both pages
  (Satellites: 0 is the alarm page, # APRS via the ISS, OK, arrows and UTC; Tools > ISS: 1 the downlink, # APRS, OK, the
  alarm rows), so the same key does it on both. **beta.10 (owner's report on the radio: the "2 sky" hint was not
  visible):** the beta.9 hint rows alternated every 3 s by the satellite service's prediction clock (`v.now / 3`),
  and "2 sky" at the right of the "145.825 APRS" line was drawn by the pass block, which Tools > ISS skips while the
  GPS time is missing. Indoors there is no GPS time, so the clock stayed at 0, the hint never rotated and the label was
  not drawn at all: the key was undiscoverable exactly where it was tried first (the host tests had a running clock).
  Now nothing is clock-driven. Tools > ISS has a row "Show orbit" (Turkish "Yörüngeyi göster", value ">") under
  "Auto track", reached with the arrows like the rows above it; OK on it opens the plot exactly as key 2 does (key 2
  stays a shortcut), with or without GPS time (the plot then says "Waiting for the GPS time"). While that row is in
  focus the bottom hint reads "OK orbit  # APRS  1 freq" ("OK yörünge ..."); Left / Right on it do nothing. OK on it
  under a held auto track opens the plot and does not end the track (OK on the other rows still stops it); Back
  returns to the page. The row needed a pixel less per row on this page (rows are the small font + 3 px instead of + 4:
  the full page, the live lines and the status line above the hint, was exactly full and the new row would have put
  the status line under the hint). The Large text setting does not change these two pages (only Home and the dual
  screens use it), so there is no second layout. Tools > Satellites has no room for a row: its fixed hint now names
  key 2 in every state: "OK track  2 sky  <> UTC", "OK alarm  2 sky  <> UTC", "OK stop  2 sky  <> UTC" (Turkish "OK
  takip  2 gök  <> UTC"), with the ISS in focus "OK track  # APRS  2 sky" (was "... via ISS"), a track with an uplink
  tone "OK stop  # arm tone  2 sky", and without GPS time "OK alarm  2 sky  Back". The line is about 25 characters
  wide, so something had to go: "^v pick" left the hint (picking a satellite in a visible list needs no words), while
  "OK ..." stays because it is the only place that says what OK does there (the alarm page behind "OK alarm" is
  otherwise undiscoverable), and "<> UTC" stays on the rows that never had other room. The Satellites page's own "Needs
  a GPS fix or a typed position" line, wider than the screen without GPS time, now wraps (it was cut at the right edge).
  - **What is drawn** (nothing but lines, no map bitmap): a circle, the horizon (elevation 0 at the edge, the zenith in
    the centre, so the radius is proportional to 90 - elevation), rings at 30 and 60 degrees, a cross, N / E / S / W
    outside it (Turkish K / D / G / B), north up and east to the right: a map-style plot (a view down on the compass, like Gpredict),
    not the mirrored sky chart held overhead where east is on the left. The pass is a white line through its
    points, the rise a filled green square, the set an open red one, the satellite now a filled warning-color dot at the
    live azimuth and elevation (from the same once-a-second live look the page prints; not drawn below the horizon).
    Under it: "AOS hh:mm  LOS hh:mm" (local time, the page's offset), "Max 47°  AOS in m:ss" ("LOS in m:ss" and the rx
    color under way), "Az 123°  El 23.4°". Large text and Turkish: the small font is the only one used and the texts
    wrap at their spaces, so nothing is cut off (checked by the layout test in both sizes and both languages). With no
    plot to draw it says why instead: "Waiting for the GPS time", "Waiting for a GPS position" with "Needs a GPS fix or a
    typed position", "no pass soon", "Looking for the pass", "bad elements" (and an ellipsis while the points are worked
    out, a moment).
  - **Where the points come from.** No new orbit model: the pass (AOS, LOS, top elevation) is the one the lists and the
    alarm already use (`sat_pass_t`), and each point is `sat_eval` (SGP4 and the look angles, as the live line) at evenly
    spaced times from AOS to LOS: about 20 s apart, 64 points at most (a pass over 21 minutes spreads them evenly).
    The UI task cannot run SGP4 (its stack: 184 B free; one `cos` in the soft-float library is 900 B deep), so the radio
    task works them out, `sat_sky()` in sat_svc.c: the draw asks for the pass (as `sat_seen` keeps the service looking),
    the service does two points a radio poll (one while the native receiver owns the radio) between its other jobs and
    publishes them when all are there, so a redraw costs no SGP4 and a key press never waits. The points are kept in the
    service as 64 x 2 bytes (azimuth in 360/256 degrees, elevation in whole degrees), 128 B of RAM that the pass needs
    for as long as the page is open: computing them afresh at every redraw (a second) would be 30 to 60 propagations
    each time, and the arrays are small enough to keep. The plot is thus as accurate as the lists: the rise and set
    marks sit on the horizon circle and the highest point at the radius of the search's top elevation (checked to a few
    pixels against `sat_eval` in the UI test). A new ask for the same pass is answered at once; a different pass starts
    over (key, count and points are reset together in a critical section, so a quick A, B, A never shows one pass's
    points under another's key); closing the plot (`sat_sky_close`) withdraws the ask; a run that failed is tried again
    after 10 s.
  - **Location without a GPS fix** (switch: `#define SAT_TYPED_POS` in `integration/radiofoundry/sat/sat.h`, 1 = on; set it
    to 0 and the typed-position fallback is gone, as before beta.9). The satellite code used the GPS fix alone. It now
    takes the position the APRS settings hold (`aprs_position_now`: a typed position, Settings > Location; the same
    position-ambiguity blur as the beacons; the altitude taken as 0) ONLY while no GPS fix has been seen since power on.
    The first GPS fix replaces it once, however far away, and from then on the GPS position stays: a lost fix does not
    bring the typed position back (away from home it would be the wrong place for passes, alarms and auto track), so the
    two never alternate and nothing is searched again when the fix comes and goes. The source is named in the title of
    Tools > Satellites and Tools > ISS ("Pos: GPS" / "Pos: typed", Turkish "Konum: GPS" / "Konum: elle") and on the last
    row of the sky plot. The TIME still comes from the GPS: the radio has no clock of its own that firmware reads (as in
    the Clock tools), so with no GPS time since power on nothing can be predicted ("Waiting for the GPS time"). The owner
    has not confirmed this fallback yet. The Satellites page's hint line is now "Needs a GPS fix or a typed position".
  - **No interference.** Nothing on the plot tunes, tracks or transmits: OK does nothing there, the pass alarm, the AOS
    pop-up, Doppler tracking and auto track run as before. While a held (auto) track holds the radio the plot may be shown:
    on Tools > ISS the keys were already the page's; on Tools > Satellites the "any key ends the track" rule
    (`ui_sat_auto_key`) leaves key 2 and, while the plot is open, Back alone; any other key, on the plot too, ends the
    track as on the page. The plot keeps the service looking at the satellite shown (`sat_seen`), which it does anyway while a satellite page
    is open; closing it stops that after 4 s as before.
  - **Cost.** FLASH 872,980 -> 876,652 B (+3,672, 97.28 % of 901,120 B), RAM 209,184 B (2,272 B free, the floor 1,500; +200 B: the
    points 128 B, the ask and the state in the service 36 B, the page's state in the UI 20 B); stacks unchanged (radio 676 B
    free, UI 184 B free: the plot's own frame is under the Satellites screen's, and no SGP4 runs in the UI task).
    Build: zero warnings, forced rebuild identical.
  - **Host tests.** `tests/plus/test_sat_svc.c`: no position gives no points however long it is asked, the points of a pass
    (31 for 600 s, the 64 point cap) against `sat_eval` at the same moments (0.75 degree, 0.5 degree) from the GPS position,
    an empty span and a missing satellite failing, a repeated ask answered at once, and the typed position without a GPS
    fix used as the observer (the points from there, not from the GPS position). `tests/plus/test_ui_sat.c` (English,
    Turkish and both with Large text; the fake service answers with `sat_eval` from a fixed observer): the plot from Tools >
    ISS and Tools > Satellites (the focus, and another satellite one down), Back returning to the page or the list, 0 still
    the alarm page there, OK and 1 doing nothing on the plot, a held track left running (no cancel, no start, key 2 and
    Back not taken by the "any key" rule), the stopped cases (no GPS time, no position, no pass, looking, bad elements, the
    points not ready for two asks then there), layout checks on the plots and messages, and the pixels: the rise's filled
    square and the set's open one at the AOS and LOS azimuths on the horizon circle (within 3.5 px of a position worked
    out here), the highest point at the radius that top elevation means, the live dot at the live az / el (warning color)
    and moving when the look moves, none below the horizon. The hint edits are checked in both screens.
    Radio rows SK-1 to SK-6 (`docs/plus-radio-test.md`).

- [built] Satellite track safety fixes (branch `satfix`, pre-release hole hunt docs B1, B6, B8 and two idea items;
  `radio_sathold.inc`, `sat_svc.c`, `ui_sat.c`, `tools/plus_satauto.py`):
  - **B1, an emergency during a held / auto track**: the emergency key was taken by the track (its long press only
    ended the track) and the lone worker / SOS failed on the receive-only satellite VFO. Now `ui_sat_auto_key` never
    takes the emergency key, and the radio core's `emergency_tick` ends the hold first whenever a start is pending
    (`sat_held && dmr_emergency_start_pending()`: `sat_hold_end`, the same tick, before `dmr_emergency_tick` takes the
    start, as `mw_emergency` does for the watch): the user's channel / VFO back, then the emergency on it. A DMR
    channel with an ID transmits (hot mic), any other mode fails as on that channel, so SOS and the lone worker fall
    back. Never a transmission on the satellite frequency. The service notices the hold gone (`AUTO_ON` while
    `!radio_sat_held()`) at its next poll and ends the track without moving anything again.
  - **B6, a lost hold end**: `radio_req_sat_hold(false)` goes through the radio task's own 16-slot queue with a 20 ms
    wait; dropped, the radio stayed receive only and saved nothing until a power cycle. The radio core now has a
    watchdog (`sat_hold_watch`, every radio poll): held for 2 s with no auto or held track running (`sat_auto_on()`
    false; the service runs in the same task) ends the hold as a normal end does. This also covers a hold taken after
    its track gave up (the refusal path) and every key / PTT end whose request is lost; no retry loop is needed since
    the watchdog reads the owner's state directly. RAM: one word.
  - **B8, a Doppler step aborting the ISS APRS frame**: while an APRS frame waits for a clear channel (`aprs_phase`
    LISTEN) the radio state is not TX, so the tracking could post a VFO request, and any non-alert request aborts the
    frame (`aprs_rf_abort`); 145.825 is busy in a pass. The radio task now asks `radio_sat_txk()` for the service's
    word: PTT, or `SAT_TX_OWN` while transmitting **or while any APRS phase runs**, so the Doppler steps wait for the
    frame as they wait for any TX and catch up within a second after it.
  - **PTT during a held track** (idea item): already ends the track and gives the channel back on release (PTT is
    refused on the satellite frequency, the toast "Auto track off: radio back" on the press, the channel back on the
    release, the next PTT transmits there; radio row PA13). Left as is: making the first PTT itself transmit would mean
    keying on a channel retuned under the finger; the owner decides later.
  - **The AOS pop-up** (idea item): up 30 s instead of 60 s (`POP_MORE_MS` 22 s on top of the banner's 8 s), so an OK
    pressed out of habit long after the rise starts a track less often. A less common key (# or a long OK) is left to
    the owner.
  - Host tests: `tests/plus/test_sathold_radio.inc` (an emergency during a hold from a DMR channel: the channel back
    and the hot mic keyed there; from an FM channel: the channel back, the emergency failed, nothing keyed; the
    watchdog: held 1.5 s without its track still held, ended by 2.2 s, the channel back and TX allowed;
    `radio_sat_txk` for PTT, own TX and an APRS phase); `tests/plus/test_sat_svc.c` (a held ISS APRS track with the
    radio's own frame waiting 30 s mid pass: no VFO request, the Doppler caught up after; the hold ended by the radio
    core: the track ends at the next poll, nothing moved after); `tests/plus/test_ui_sat.c` (the emergency key's down,
    long and up not taken by an auto track; the pop-up up at 26 s and gone by 35 s after the rise).
  - **Verifier round** (FIX FIRST; no wrong-frequency TX found):
    - an auto / held track could take the radio during an emergency already running (ACTIVE: held, receive only):
      `sat_hold_free` now refuses while `dmr_emergency_in_progress()` or a start is pending, and the UI neither counts
      the radio idle for an auto track nor shows the AOS pop-up while `ui_svc_emergency_active()`;
    - an Emergency (or SOS) set as a side key's **hold** function (SK1: value 1 on the long press) was dropped by
      `ui_app_key`'s "hold functions on DMR only" rule (on FM the hold is the squelch break), and during a hold the
      radio sits on the FM satellite VFO. That rule now lets ACT_EMERGENCY / ACT_SOS through while `radio_sat_held()`
      (`plus_satauto.py`); outside a hold upstream's rule is unchanged on purpose. In practice the key's press already
      ends an auto track (monitor DOWN) before the long press fires, so this matters when the hold has not ended yet;
    - `ui_sat_auto_key` also passes ACT_SOS (the first SOS press was taken by the track);
    - the rise during the radio's own frame (`SAT_TX_OWN` for the whole APRS clear-channel wait, up to 10 s) skipped
      the auto track for the whole pass: `auto_begin` now notes it (`auto_retry`, the mode) and starts the track once
      the frame is over, if the radio is still idle and the pass not over; PTT across the rise still skips the pass;
    - `sat_hold_watch` waits while anything is on air or an APRS frame waits (`radio_sat_txk() != SAT_TX_NONE`);
    - the emergency / search order race and DMR trunk following: see the multi-watch fifth review's "order race"
      (and its second-verifier paragraph: the native probes and P25 trunk following);
    - second verifier: the retry after the radio's own frame reads Auto track / the alarm options again (turned off
      during the frame: no track), with a test.
    Host tests: the emergency keyed on the channel's own frequency and color code (never 145.802); a hold refused
    during an ACTIVE emergency; the watchdog waiting while PTT is held; the emergency and SOS keys' down / long / up
    not taken; SK1 hold Emergency during a hold reaches the emergency key (outside a hold on FM it does not); no pop-up
    and not idle during an emergency; the auto track after the radio's own frame across the rise.
  - FLASH +484 B on `ddm25` 3118a86 (867,536 -> 868,020), RAM +8 B (208,576 -> 208,584) after the first verifier
    round. Rebased on `ddm25` 6d4ae56 with the second round: FLASH 869,172 B (96.45 %), RAM 208,592 B (the base itself
    not measured on that commit); zero warnings, forced rebuild identical, stack check passed. Radio rows
    IS-12-IS-16; IS-8 / IS-9 now 30 s.

- [built] P25 Phase 1 trunk following (`CONFIG_P25_TRUNK`, `prepare_p25_trunk`; parallel job; receive only):
  Tools > P25 trunk (tool 24, before Battery) follows a trunked system from the **selected channel**: a P25 channel
  on the control channel's frequency with its NAC (or Any) and the talkgroup to follow (Any or Left / Right on the
  screen: every group). A Tools screen rather than a channel option: no codeplug or CPS change, and the screen is
  where the system and the grants are shown; like the P25 search it owns the receiver while open (leaving it stops
  after 5 s, Back at once) and any other request ends it. **How**: the native P25 receiver runs on the control
  channel with any talkgroup; the framer (src/p25/p25.c, only while asked) also takes TSDUs (DUID 7) and returns
  each 196-bit TSBK block, which the worker decodes (trunk/p25_tsbk.c: deinterleave, 1/2-rate trellis by Viterbi,
  CRC-16/GSM, last-block flag ends the TSDU) into an 8-entry queue. The radio task (native_lab.c `trunk_service`)
  hands them to the follower (trunk/p25trunk.c): IDEN_UP / IDEN_UP_VU / IDEN_UP_TDMA keep the channel plan (16
  identifiers: base, spacing, TDMA slots), NET_STS_BCST / RFSS_STS_BCST the WACN, system ID, RFSS and site,
  GRP_V_CH_GRANT / _UPDT / _UPDT_EXP the grants (standard MFID only; vendor and protected TSBKs ignored). A grant for
  a followed group on an FDMA channel this radio receives moves the receiver: the worker is stopped and the channel
  receive starts again by itself on the new frequency (`channel_rx_hz`); the call plays through the normal P25 voice
  path (Home caller line, call log, replay), and the receiver returns to the control channel on a terminator
  (TDU/TDULC), 1 s without a frame after voice, or 1.5 s with no frame at all after the retune (3 s if it never got
  there). Not followed (shown in the grant list): other groups ("-"), an encrypted grant (service option bit, "ENC";
  a call whose voice turns out encrypted plays muted with the existing encrypted notice), Phase 2 TDMA channels
  ("P2"), an identifier not yet heard ("?"), a frequency outside VHF/UHF ("band": 700/800 MHz systems can be watched,
  not followed). **No preemption**: the one receiver can't hear the control channel on a voice channel, so a grant
  for another group never interrupts a call; after a call its grant updates for the same group and channel are held
  off 2 s (10 s after a retune that found no call) so a call's late updates don't pull the receiver back. Control
  channel lost (no valid TSBK for 3 s): "Searching" on the same frequency (no hunting of other control channels).
  **Receive only**: nothing is ever sent (no registration, affiliation or ISP request); PTT is denied as on an RX-only
  channel (TX denied banner, nothing keyed) and the following goes on. Screen: CC frequency and the groups, state
  (Searching / Control locked / Voice f), WACN / SYS / NAC, Site rfss-site, TSBK/s and failed blocks, the call now or
  last (TG, source unit from the grant or the voice's link control, age), then the grants heard newest first (TG,
  frequency or channel, why not followed, age). The ID database is not used: P25 unit IDs are not DMR IDs. Retune:
  in the host model the receiver runs on the voice channel 3 radio task turns after the grant reaches the radio task;
  on the radio that is the worker letting go (<= 5 ms polls), the native session's stop and start (FM restore, then
  DMR mode and the PLL on the new frequency) and the first frame sync: about 0.2-0.4 s to audio is expected
  (unmeasured: radio row TK7). Build: RAM 203,784 -> 204,496 B (+712: the follower and the screen's copy 2 x 184 B,
  the plan 128 B, the TSBK queue 80 B), FLASH 702,740 -> 708,748 B (+6,008); radio task stack 828 B free (the
  follower runs off the deepest path, `noinline`), UI 368, p25-lab 912: unchanged. Classic (builds, no warnings):
  the framer, voice and worker changes are compiled out; only the Tools and screen lists gain the hidden entry.
  Host tests (tools/test_classic.py):
  tests/plus/test_p25trunk.c (the decoder against the test's own encoder written from the standard's state table,
  constellation and interleave order plus a second greedy decoder, CRC-16/GSM vectors, 1-4 errors corrected, noise
  never accepted; framer 1/3-block TSDUs, NAC filter, off for conventional receive; plan for 800 / 700 / UHF / VHF /
  TDMA; grants; the follower: grant > voice > terminator / fade / no call / no retune > back, hold-offs, late-entry
  source, lost > searching, every group, idle stop), tests/plus/test_trunk_worker.c (TSDUs through the real channel
  worker, PHY record mapping and framer: every TSBK out in order, a damaged block counted, voice and terminator
  counted; conventional receive frames none), tests/plus/test_trunk_sm.inc in test_radio (the real radio state
  machine and native admission: control channel taken, grant > voice channel > terminator > back, PTT denied, another
  request ends it, idle stop gives the P25 channel back, an FM channel can't start it). Unverified: no real control
  channel was heard (the trellis table and interleave are the standard's as decoders print them, cross-checked two
  ways, but not against a capture); GRP_V_CH_GRANT_UPDT_EXP's channel (T) as the voice frequency follows OP25.
  Radio rows TK1-TK8.

- [built] DMR Tier III trunk following (`CONFIG_DMR_TRUNK`, `prepare_dmr_trunk`; parallel job; receive only):
  Tools > DMR trunk (tool 25, right after P25 trunk) follows an ETSI TS 102 361-4 trunked site from the **selected
  channel**: a DMR channel on the site's control channel (TSCC) frequency with its color code (or Any); the groups
  followed are the channel's talkgroup (its contact) and its RX group list, or every group (RX group list Any, or
  Left / Right on the screen). Same model and UX as Tools > P25 trunk: it owns the receiver while open (leaving the
  screen stops it after 5 s, Back at once), any other request ends it, PTT is denied. **How CSBKs reach the CPU**: the
  HR_C7000 does the BPTC(196,96) decoding and the CRC check of data bursts itself and hands every CSBK / MBC header /
  MBC continuation to the driver as 12 octets with its CRC verdict (bad CSBKs and headers are dropped in the driver,
  `hrc7000_dmr.c`); the call stack (`dmr_call.c rx_burst`) passes them after its color code and slot filters. No
  software BPTC runs on the radio. While following, a new hook (`dmr_call_set_trunk_rx`) takes them before the data
  service: nothing is answered (no radio check / call alert ack) and they don't light the data RX indication. MBC
  continuation blocks carry no CRC the chip can check per block, so with `CONFIG_DMR_TRUNK` the driver passes them
  with the chip's flag (as it does data blocks) instead of dropping them. **Decoding** (`dmrtrunk/dmr_csbk.c`,
  the radio task): the CRC-CCITT is checked again in software (CSBK mask 0xA5A5, MBC header 0xAAAA; failures counted as
  "bad"), standard FID 0x00 only (vendor CSBKs and protected ones are ignored). C_ALOHA (25) locks the TSCC and gives
  the system identity code (model Tiny / Small / Large / Huge, net, site; shown +1 as the standard numbers them);
  C_BCAST (40) is counted (Ann_WD_TSCC, Vote_Now, Site params, Adjacent site parsed, not acted on) and a Chan_Freq
  announcement's MBC continuation (absolute channel parameters, CDEFTYPE 0: LPCN, TX / RX MHz + 125 Hz steps) fills
  the channel plan (16 LPCNs); TV_GRANT (49), BTV_GRANT (50) and PV_GRANT (48) give LPCN (12 bits) + slot, target,
  source and the emergency flag; a grant with LPCN 0xFFF sent as an MBC takes its channel from the continuation
  (absolute grant). The plan's "RX" frequency is the downlink (the standard names them for the MS); when the TSCC's
  own frequency shows up as a "TX" one, the plan is read the other way round. **Following** (`dmrtrunk/dmrtrunk.c`):
  a grant for a followed group whose frequency is known and in this radio's bands moves the receiver
  (`radio_sm.c dmrtk_tune`: `rx()` on the payload frequency, the stack reconfigured with the granted slot locked as on
  a repeater, the channel's color code, every group heard, the modem's slot timing restarted); the call plays through
  the normal DMR voice path (Home caller line with the ID database name, call log, replay). Back to the TSCC (both
  slots) on P_CLEAR on the payload channel, 1.5 s after the call's voice ended (terminator or fade; another over in
  that hang is heard), 1.5 s with no voice at all after the retune, or at once when the voice turns out encrypted
  without a key (existing privacy handling: muted; listed "ENC"). Its grants are held off 1 s after a call (10 s after
  a miss or an encrypted call) so the site's repeated grants don't pull the receiver back. Private calls (PV_GRANT)
  are followed with every group only. Not followed (listed with why): another group ("-"), a private call ("priv"),
  an LPCN whose frequency is unknown ("?", shown as "ch n": no Chan_Freq / absolute parameters heard, e.g. a system
  whose radios carry a fixed channel plan), outside the bands ("band"), heard during or just after a call ("busy").
  **No preemption** (one receiver). TSCC lost (no Tier III CSBK for 3 s): "Searching" on the same frequency.
  **Receive only**: `radio_sm_tx_check` answers TXDENY_RX_ONLY while following, so PTT, data, the emergency alarm and an
  SFR repeater role key nothing; no registration, random access or acknowledgement is ever sent. Screen: CC frequency
  and the groups, state (Searching / Control locked / Voice f TSn), the system (model, net, site or "System unknown"),
  CSBK/s, CRC failures and LPCNs known, the call now or last (TG or ID, source ID with its ID database name, ENC, age),
  then the grants (target, frequency or "ch n", /slot, EM, why, age). **Not in scope**: Motorola Capacity Plus /
  Connect Plus, Hytera XPT and other vendor trunking are not ETSI Tier III (vendor FIDs, other opcodes): such a
  control channel stays "Searching" and lists nothing. Retune: in the host model the receiver is on the payload
  channel 25 ms of radio task time after the grant burst reaches the stack (the stack's next 10 ms tick decodes it,
  the next 25 ms radio poll retunes); on the radio add the HR_C7000's burst report (<= 30 ms), the PLL and the modem's
  slot sync on the payload outbound (one or two bursts, 30-60 ms): about 0.1-0.15 s to the first payload burst when
  the voice header is heard; joining a call already running needs its embedded LC (late entry, 0.36-0.72 s).
  Unmeasured: radio row DT7. Build: RAM 204,520 -> 205,248 B (+728: the follower's view and the screen's copy 2 x
  212 B, the channel plan 192 B, MBC headers 22 B, timers), FLASH 710,224 -> 715,552 B (+5,328); stacks unchanged
  (radio 828 B free: the request and the retune are `noinline` helpers off radio_sm_request's frame; UI 368; dmr 800).
  Classic (builds, no warnings): compiled out, only the hidden Tools entry. Host tests (tools/test_classic.py):
  tests/plus/test_dmrtrunk.c (CRC-16/GSM catalogue vector and the CSBK / MBC masks; BPTC(196,96) from the test's own
  encoder written from the standard's matrix, equal to upstream's encoder for 200 random blocks, upstream's decoder
  correcting every single error; C_ALOHA system codes of all four models, C_BCAST types, grants, P_CLEAR, MBC
  channel parameters; the follower: lock, plan, grant > payload slot > voice > hang / P_CLEAR > back, hold-offs, no
  call, encrypted, absolute grant with and without its continuation, band, other / private / RX group list / every
  group, lost, plan orientation, idle stop), tests/plus/test_dmrtrunk_sm.inc in test_radio (the real radio state
  machine and call stack with the simulated modem: TSCC on both slots, CSBKs and an MBC through the stack to the
  follower, another group listed, the grant > 438.5125 MHz with slot 2 locked in 25 ms, the call played, PTT denied
  (TXDENY_RX_ONLY) with nothing keyed, terminator + hang and P_CLEAR > back, no transmission at all, another request
  ends it, every group, idle stop, an FM channel can't start it). Unverified: no real Tier III site was heard; the
  CSBK field layouts follow TS 102 361-4 as decoders (DSD-FME, SDRTrunk) print them, but the MBC continuation's
  layout (reserved octet 1, LPCN at bit 16) and RX-as-downlink are the least certain; whether the HR_C7000 reports MBC
  blocks with data type 4 / 5 as expected is unchecked. Radio rows DT1-DT8.

- [built] dPMR receive channels (`CONFIG_DPMR`, `prepare_dpmr`, docs/dpmr.md; parallel job; receive only): a
  channel mode "dPMR" (Mode cycles ... NXDN -> dPMR -> FM; record CH_MODE 0xA8) with a "CC" row: the colour /
  channel code 0-63 (TS 102 658 Table 6.1 numbering) or Any (the default; dPMR446 radios of TS 102 490 V1.2.1 take
  their code from the channel). **How**: dPMR's PHY is NXDN48's (2400 symbols/s 4FSK, +-1050 / +-350 Hz, RRC 0.2 x
  sin(x)/x), so the NXDN path is reused whole: FM mode, flat receive audio, NXDN's software demodulator, its 20 ms
  voice pacing into the stock AMBE+2 vocoder; src/dpmr is the frame layer, written from ETSI TS 102 490 / TS 102 658:
  FS1 / FS2 / FS3 sync in both polarities, the header (HI0 / HI1: header type, called and own 24-bit IDs, mode,
  format; CRC8, (12,8) Hamming, 12 x 10 interleave, x^9 + x^5 + 1 scrambler; the two copies combined word by word),
  the superframe's CCH (frame number, the IDs in quarters, mode, slow data; CRC7, 12 x 6 interleave) for late entry,
  the colour code in frames 2 / 4 and the header, the end frame. The four 72-bit voice blocks of a frame are DMR
  AMBE+2 air frames and go to `ambeVoiceSink()` as NXDN's do. Data calls and voice+data frames marked as data are
  reported, not played; no field marks encryption in dPMR, so nothing is shown as encrypted. Home: "dPMR" and the
  caller line "dPMR 1234567 > 7654321 CC 16" (IDs as TS 102 658 annex A dial strings, "CID n" for dPMR446 common IDs,
  "ALL"); call history "dPMR 1234567" / "> 7654321 CC 16 5m"; PTT denied (RX only); scan and dual watch as NXDN
  channels. **RAM**: the dPMR receiver shares NXDN's receiver object (a union in radio_nxdn.c; one listens at a time,
  the poll of the other mode stops it first; `_Static_assert` that it fits): +120 B static (Home's caller line 80, the
  caller and the call-history copy), FLASH 710,236 -> 716,344 B (+6,108); stacks unchanged (radio 828 B free, UI 368,
  audio 1608). Host tests: tests/plus/test_dpmr.c (NXDN's suite first, then the coding against an independent
  encoder and whole transmissions through the 4FSK modulator: noise, carrier / clock / deviation error, de-emphasis,
  inverted, late entry, foreign CC, data, back to back callers; noise, speech-like FM and NXDN48 audio give no call),
  test_dpmr_channel.c (the record), test_ui_dpmr.c (9 editor flows). Unverified: no dPMR signal heard yet; the
  scrambler's bit order and the voice block layout follow dsdcc's dPMR decoder (docs/dpmr.md "What the radio must
  confirm"). Radio rows DP1-DP6.
- [built] Repeater list and nearest repeater (`CONFIG_REPEATERS`, `prepare_repeaters`; owner's item 6 "Röle listesi
  ve en yakın röle"; parallel job, 2026-11-19): Tools > Repeaters (tool 26, after DMR trunk; Battery and the zone
  offer move one on) lists the built-in repeaters **nearest first** from the position APRS uses
  (`aprs_position_now`: GPS, else the computer's, else the fixed one; its ambiguity setting applies), each row the
  callsign, distance and compass direction ("12.3 km NE"), RX frequency, mode (DMR: CC and slots, FM: the tone) and
  city. Without a position: "No position: sorted by frequency" and the table's order. Up / Down / the knob pick
  (round from the end to the start), OK the details (RX / TX, offset or "Simplex", tone and bandwidth or CC / slot,
  city, Maidenhead locator, distance, bearing in degrees), OK again **tunes the VFO**, # opens the nearest one's
  details at once (the quick action; the screen also opens on the nearest), Back from the details to the list.
  **Since item 37 (below) the screen opens on a province list first**; the list described here is its "All" row
  ("Hepsi") and each province's list. Tuning uses the requests the VFO's own settings use, in order: `radio_req_vfo_set(RX)` (opens the VFO),
  `radio_req_mode`, then FM: bandwidth (25 kHz, 12.5 kHz when the list says so), the access tone as the TX CTCSS and
  no RX tone; DMR: colour code and slot (TS2 when only TS2 is linked, else TS1; the VFO's talk group stays), then
  `radio_req_vfo_tx(RX + offset)` (0 = simplex, so an old split never stays) and Home. Refused with a toast while
  transmitting, outside the radio's bands, for C4FM / D-STAR / P25 / NXDN / M17 entries ("Info only") or in a build
  without that VFO mode; a TX outside the bands tunes RX only, simplex, and says so. Nothing is written to any
  flash. **Order without RAM**: the table is sorted by RX frequency once (generator); the screen keeps only the
  picked and the top row's entries (5 B); the next / previous entry in the order is found by one pass over the
  table (`rpt_next`: integer squared equirectangular distance in 1e-5 degree, the longitude scaled by cos(latitude)
  in Q15, ties by table index: a total order, so walking forward and back visits each entry once); a page draw is
  rows x n key computations (8 x 100 here), the true distance and bearing (`aprs_distance_m` / `aprs_bearing_deg`)
  only for the rows drawn. A static `uint16_t` index array was not chosen: it would cost 2 B an entry (200 B now,
  1 KB for an owner list of 500) and need re-sorting as the position moves. **Data**: (1) RadioID.net's repeater list
  https://radioid.net/static/rptrs.json (downloaded 2026-11-18 into `research-data/rptrs.json`, git-ignored; served
  openly with no login, the same registry the ID database uses; RadioID.net shows no licence or terms page for the
  dumps, so as with user.csv: fine for the owner's own radio, check with RadioID.net before publishing a build that
  contains it; attribution "Repeater data: RadioID.net"): country Turkiye, status ACTIVE: 109 DMR rows, 100 kept, 9
  duplicates (same callsign and frequency), all placed. It has **no coordinates**: the city is looked up in the
  committed gazetteer `integration/radiofoundry/rpt/places.csv` (81 province centres, 48 towns / districts and nine
  old names and misspellings seen in the data; approximate town centres, a few km at worst, not repeater sites):
  a whole word of the city first (a town before its province: "Mersin Silifke" is Silifke), then a word starting
  with a name of 4+ letters ("Ordualtinordu" is Ordu); no match: kept without a position (listed last, no distance).
  (2) The owner's own list `research-data/repeaters.csv` (or `RPT_CSV`), for FM and other repeaters no open source
  lists: columns (header names, any order) `callsign` (required, up to 10), `city`, `lat` / `lon` (decimal degrees)
  or `locator` (4 / 6 character Maidenhead, its centre), `rx_mhz` (required: the repeater's output), `tx_mhz` or
  `offset_mhz` (neither: simplex), `ctcss` (Hz), `mode` (required: FM, NFM, DMR, C4FM / YSF / Fusion, D-STAR, P25,
  NXDN, M17), `cc` (DMR, default 1), `ts` (1, 2, 1+2), `bw` (25 or 12.5); `#` lines are comments; its rows win a
  duplicate. Both present: merged ("own+RadioID.net"). Neither: the committed fictional sample
  (`integration/radiofoundry/rpt/sample.csv`, eight TA0RPx entries, not real stations) and "Repeaters: SAMPLE ..."
  in the build output and "Sample list: not real repeaters" on the screen. **Owner's list since 2026-11-19 (owner:
  "analog röleleri de ekleyelim")**: TRAC's current repeater page trac.org.tr/tr/role-bilgileri and its per-repeater
  JSON (trac.org.tr/ajax/relay/N: coordinates, tone, CC) converted by `research-data/trac/to_csv.py` (git-ignored,
  with the raw files) into `research-data/repeaters.csv`: 174 entries, 3 under maintenance and 18 APRS digipeaters
  (144.800 simplex) left out, comma decimals and one "439275" fixed, 152 kept (151 FM with their CTCSS, 1 DMR; the
  site name is the "callsign", the branch the city; 57 without valid coordinates placed by the gazetteer). With
  RadioID.net: 252 repeaters (DMR 101, FM 151), 11,120 B. TRAC states no licence. **Owner decision 2026-11-26
  (docs/mappack-design.md H.5, option (b))**: public builds and the public map pack carry the TRAC-derived list
  with RadioID.net's, as the 1.0.x releases did (the map pack's repeater records and the program-flash refusal set
  of their frequencies); TRAC states no licence and the owner takes the responsibility for publishing it. (This
  replaces the earlier "the owner's own radio only, never in a published build".) **Sources checked, not used** (before that): TRAC's
  role (repeater) lists (trac.org.tr and branch pages, e.g. old qsl.net copies from 2003): web pages, no licence,
  not current; RepeaterBook: its API terms forbid bulk extraction, mirroring and redistribution without written
  permission; HearHam (hearham.com/api/repeaters/v1, has coordinates; in Turkey only ~65 DMR repeaters, the same ones):
  no licence or terms stated, so not used; OpenRepeater: no Turkish data found. **Refresh**: download rptrs.json
  into `research-data/` (or point `RPT_JSON` at it; `RPT_COUNTRY=Turkey,Cyprus` for more countries), edit
  `research-data/repeaters.csv`, build; `tools/rpt_list.py` makes `build/rpt/rpt_data.c` at every prepare and prints
  "Repeaters: N (DMR n, ...), n without a position, n skipped (reasons), bytes, date". By hand: `python3
  tools/rpt_list.py --radioid research-data/rptrs.json --csv my.csv --stats`. Rows refused and counted: callsign
  (empty, over 10, not A-Z 0-9 - /), frequency (not a number, not on 1.25 kHz, outside 1-1300 MHz), offset, tone
  (outside 67.0-254.1 Hz), mode, DMR (CC over 15, slot not 1 / 2 / 1+2), position (out of range, bad locator),
  bandwidth; RadioID rows not ACTIVE. **Format** (`rpt.h` `rpt_entry_t`, 44 B): latitude / longitude in 1e-5
  degree (int32, `RPT_NOPOS`), RX in Hz, TX - RX in 1.25 kHz (int16, ±40 MHz), CTCSS in 0.1 Hz, mode | narrow, DMR
  CC | slots << 4, callsign (10) and city (12, folded to ASCII like the ID database: ç ğ ı İ ö ş ü to c g i I o s
  u, capitals to title case), NUL terminated, the province's plate (one byte in the former tail padding, item 37
  below); sorted by RX, then callsign. Size: 100 repeaters **4,432 B**; the
  generator refuses more than 20 KB (`--max-bytes`; ~460 entries). Build: FLASH 721,812 -> 730,384 B (+8,572:
  table 4,432, math 1,088, screen and strings ~3.1 KB), RAM 207,416 -> 207,424 B (+8); every task's deepest stack
  path unchanged (UI 368 B free, radio 828). Host test (tests/plus/test_rpt.c via tools/test_classic.py): the
  generator from a synthetic CSV and RadioID JSON (positions from lat / lon, a locator, a town, a province, a word's
  start and none; Turkish folding; lower-case callsigns; offsets both ways and as TX; a tone with a comma; 12.5 kHz;
  DMR CC / slots; RadioID's country spellings, status and duplicates; eleven bad rows counted by reason; the byte
  limit), every field of the table back exactly; the order nearest first from Ankara against a double precision
  great circle, from Van and Bursa, the unplaced last, the walk forward and back and every rank; without a position
  the table's order; Istanbul -> Ankara 351 km and its bearing; locators (Ankara KM69kw, a CSV locator back as
  itself); the tune values (offset sign, tone, narrow, simplex, CC / TS, both or unknown slots -> TS1, C4FM
  refused); then the shipped table's invariants. Radio rows RP1-RP6.

- [built] Repeaters by province (`CONFIG_RPT_PROV`, `prepare_rpt_prov`, needs REPEATERS and MAP; owner's round 3
  item 37 "Röleler ekranı il il"; parallel job, 2026-11-19): Tools > Repeaters now opens on a first level, a list in
  the small font like Tools: **"Hepsi (252)"** ("All repeaters" in English: the whole list exactly as before,
  nearest first or by frequency), then **only the provinces that have repeaters, in plate order, with their count**
  ("01 Adana (13)", "06 Ankara (8)", "34 İstanbul (15)"), then **"Bilinmeyen (n)"** ("Unknown") only when some
  entries have no province. Up / Down / the knob pick (round), OK opens that province's list: the same rows, nearest
  first from the position APRS uses or by frequency without one, Up / Down round within the province, OK the details
  and OK again tunes the VFO, # that province's nearest; the title reads "Repeaters Adana". Back from the details
  returns to the province's list, Back there to the first level (the cursor still on that province), Back there
  leaves the screen. # on the first level opens the nearest repeater's details in Hepsi (Back: Hepsi's list, Back:
  the first level). Unchanged: Tools > Map's pick opens that entry's details straight away, Up / Down there walk the
  whole list, Back returns to the map; the auto repeater's offer tunes through the same `ui_rpt_tune`. Names: the
  map's own table (`turkey_map_data.h` by plate, ISO-8859-9 like the map's labels: "İstanbul", "Şanlıurfa" with the
  Turkish glyphs), the official names unshortened: the longest row, "03 Afyonkarahisar (123)", is 23 characters and
  the list's font has 24 on the 240 px screen (26 / 25 on the smaller classes), checked for all 81 names in the host
  test; a longer label would be shortened in the middle by the list itself. **Province of each repeater** (decided at
  build time by `tools/rpt_list.py`, a plate byte 1..81, 0 unknown, in `rpt_entry_t`'s former tail padding: the entry
  stays **44 B**, `_Static_assert`ed, no flash per entry): (1) the position inside a province outline, the map's
  even-odd test (`map_province_at`) on the same simplified outlines parsed from `turkey_map_data.c`, so the list
  agrees with where the map draws the triangle; outside every outline (a simplified coast, or a wrong position):
  (2) a district centre (`turkey_district_data.c`, 973 GeoNames points that carry their province) within 10 km,
  (3) the city text naming a province (a whole word; Afyon, Antep, İçel, Maraş, Urfa; or a word starting with a name
  of 4+ letters, "Ordualtinordu"), (4) a district centre within 30 km; without a position only (3); else unknown.
  The build line says "...; 60 provinces, unknown 0" and the generated table carries the distribution in a comment;
  `tools/rpt_list.py --provinces` prints it. **Owner's data (252 repeaters)**: 60 provinces, **unknown 0**; placed by
  outline 240, district 3 (Kadıköy, Alanya, Erdemli shores), city text 9 (positions out at sea: e.g. BAHCECIK "Kocaeli"
  at 40.68 N 25.94 E, BULANCAK "Giresun" 50 km off the coast); İzmir 19, İstanbul 15, Adana 13, Aydın 11, Bursa 10,
  Kocaeli 10, Ankara 8, Antalya 8. **12 entries where the position and the city text name different provinces**
  (TRAC's "city" is the club branch that runs the repeater, so several are real: SOKEGUMUSD and DILEKTEPE "Izmir" stand
  in Aydın, HAVARADARE "Canakkale" in Balıkesir; some look like wrong coordinates in TRAC's data: GOLKOYGOLC "Ordu" at
  37.66 N 40.42 E is in Diyarbakır (latitude and longitude swapped?), YILDIZTEPE "Malatya" at 31.36 E is in Konya,
  SANALTEPE "Nevsehir" in Adana, HARPUT "Elazig" in Tunceli; also YARASLIKAR "Konya" in Ankara, HASANDAGI "Elazig" in
  Tunceli, RESULOSMAN "Kilis" in Kahramanmaraş, GIJGIJTEPE "Tokat" in Sivas, KARAGOLTEP "Ordu" in Giresun): the
  position wins (the map draws them there too); fix their lat / lon in `research-data/repeaters.csv` and rebuild to
  move them. **RAM**: 16 B static (which of the 83 groups have entries, a bit each, filled by one pass when the screen
  opens; the first level's pick, top row and filter): the first level's row count and labels walk those bits, a row's
  count is one pass over the table when drawn (rows x n = 10 x 252 byte compares); a province's list filters the
  same walk (`rpt_next_in` / `rpt_rank_in`, one pass a step, as before). Strings: "All repeaters" -> "Hepsi" (its own
  msgid: "All" is already "Tümü" on another screen), "Unknown" -> "Bilinmeyen", "^v pick  OK list  # nearest";
  tr.po 100 %. Build: FLASH 820,956 -> 821,964 B (+1,008), RAM 209,744 -> 209,760 B (+16); UI stack 368 B free,
  radio 832 B, as before. Host tests (tools/test_rptprov.py from tools/test_classic.py): every province's own label
  point is placed in it by the outline test; Ankara, İstanbul (a text naming Ankara loses to the position), Adana,
  İzmir; Kadıköy and Alanya shores by district; out at sea by the text; old names, Turkish capitals, a word's start,
  "Vanadium" not Van, no position, Berlin and Lefkoşa unknown; a generated table's province bytes, counts and
  comment; the sample (one unknown); the research-data lists when present (the distribution and the 12 differing
  entries printed). tests/plus/test_rpt.c: the fixture's provinces (Ankara 6, Istanbul 34 from a locator, Şanlıurfa
  63, Ordu 52, Mersin 33, Bursa 16, Van 65 from the gazetteer, no position 0) and, for the fixture and the shipped
  table, every province's walk forward and back is the whole order filtered, ranks from 0, counts adding up.
  tests/plus/test_ui_rptprov.c (10 flows in the simulator): the first level (All 9, 01 Adana 2, 06 Ankara 5, 34, Unknown
  1; no empty province, no "(0)"), the order by opening each row and round both ways; every label's width; Adana's
  list holds only Adana's, nearest first, round within it, # Adana's nearest (and Ceyhan's from Ceyhan); by frequency
  without a position; tune from a province (the FM request sequence, the VFO's frequencies); the Unknown group; All
  as before (order, round, #); Back details -> list -> first level (cursor kept) -> Tools, and reopened from the top;
  # on the first level; the map's pick -> details -> Down (whole list) -> Back to the map -> details again -> tune.
  Radio rows RP7-RP11.

- [built] NAC in decimal too (`CONFIG_NAC_DEC`, `prepare_nac_decimal`; owner's finding 2026-11-19): the NAC is a
  12-bit value; this firmware always showed and took it in hex, while the owner's factory P25 radio takes it in
  decimal: "293" typed there is $125 on the air, which P25 search and Home showed as "125" (hex, no mark), and only
  NAC $125 here then talked to it. Now the channel editor's NAC row reads "$293 = 659"; while the NAC is edited, # once
  is Any (F7E) as before, # again types it in decimal ("[293] = $125", 0-4095, past 4095 starts over), # there goes
  back to hex digits. P25 search ("$125/293"), P25 trunk and Home's P25 caller line ("NAC $125/293", the tight form
  "$125") mark hex with "$" and add the decimal. No RAM; +~0.5 KB flash. UI flows in tests/plus/test_ui_any.c.
  Radio row NC1.
- [built] NAC in both forms everywhere (`CONFIG_NAC_DEC`; owner 2026-11-21): wherever the radio shows a P25 NAC it
  shows hex marked with "$" and the decimal, `$659/1625`, in the tight forms too (no screen shows one form alone any
  more, except the last-resort row below):
  - Home's P25 caller line: `P25 TG 101 ID 77285 NAC $293/659` | `TG101 ID77285 NAC$293/659` | `TG101 ID77285`
    (the tight form had the hex alone); dual watch and multi-watch panes: `TG 101 ID 77285 NAC $293/659` |
    `TG101 ID77285` (`integration/radiofoundry/p25_lab.c`).
  - Home's VFO row (`tools/plus_p25nac.py`): `VFO P25 NAC $456/1110 TG 99` | `P25 NAC ...` | `NAC$456/1110 TG99`,
    with a TX NAC of its own `NAC$293/659>$659/1625 TG99`; Any reads `NAC Any $F7E/3966` in the wide forms and
    `NACAny` in the tight one. Only when a TX NAC of its own does not fit even so (Large text) a fourth form keeps
    round 15's decimals, `NAC659>1625 TG99`. Its buffer 96 -> 144 B (+48 B static RAM; static RAM 209,656 B, 1,800 B free).
  - Recent (the call history), a P25 row: `TG 202 $293/659 1s` (the "$" marks the NAC; the word "NAC" gave its four
    bytes to the decimal so the row's 44-byte value still offers the NAC at both of its first levels; the room is
    counted from the age as written, not its longest).
  - Tools > Heard list: the row `TG101 $659/1625 x12 3m`, where that does not fit (the DM-32's rows) `TG101 x12 3m`
    as before (the alternates now wrap only the talkgroup and NAC, so the value's 44 bytes hold them; the third,
    `x12 3m` alone, is gone: an empty last alternate would leave the whole value out), the station's page `$659/1625  433.500000`, the VFO tune toast
    `VFO 433.500000 $659/1625 TG 101`.
  - Tools > All digital search, a P25 find: `433.5000 P25 NAC $1C8/456 3m`.
  - Tools > P25 trunk, the system line: `WACN BEE00 SYS 1C8 NAC $1C8/456` (the "$" was missing); where that is too
    wide the space after NAC goes first, then the WACN: `SYS 1C8 NAC$1C8/456` (the DM-32's width; before, the line
    ran off the screen there).
  - Unchanged, already both: P25 search's found list (`433.5000 $125/293 TG101 3m`), the channel editor's and VFO
    settings' RX / TX NAC rows (`659 ($293)`, typed `[293] ($125)`, hex digits `$2[9]3 (659)`, Any
    `Any 3966 ($F7E)`; the entry stays decimal first, # # hex), the toasts naming 3966 / 3967 ($F7E / $F7F).
  No screen besides these shows a NAC (Last calls, scan, multi-watch rows and diagnostics have none). +376 B flash,
  +48 B static RAM. Host tests: `tests/plus/test_p25x_worker.c` (the caller line's forms), `test_ui_p25x.c` (Recent),
  `test_ui_p25nac.c`, `test_ui_vfox.c` (Home's VFO row), `test_ui_toolbox.c` (Heard list, P25 trunk), with the
  layout checks in English and Turkish. Radio row NC2.
- [built] RAM for the hotspot (`prepare_audio_mux`, `PLUS_AUDIO_MUX_NO_HOST`; Plus only, 2026-11-19): upstream's
  hotspot as Classic measured it (+11.2 KB) overflowed the Plus image by 7,120 B. Two exact cuts, no sharing:
  1. The split duplex extension off (`CONFIG_HOTSPOT_SPLIT=n` in the Plus preset; its default follows HOTSPOT): the
     two-radios-as-one-duplex-repeater role (`hotspotSplit.c` 3,552 B, the BS outbound state in `dmr_glue.c` 664 B)
     is not a hotspot feature. The hotspot itself then costs 4,168 B (`.ram_lo` voice ring and modem event queue
     1,680, data bursts 1,728, uplink queue 352, MMDVM framer 272, the rest small).
  2. The shared PCM stream (`core/usbaudio/audio_mux.c`) is built here only for APRS's receive ring; its host audio
     side (the 2 KB receive ring to a host, the 2 KB transmit jitter buffer and the 320 B host microphone block,
     4,480 B with the stats) has one user, USRP over the network (`usrp_net.c`, `CONFIG_NET_USRP`), which needs the
     IP gateway this build leaves out. Nothing else calls `audio_mux_host_*()` / `audio_mux_fm_pull()`, so the
     host side's state never left "off" and its buffers were never read or written; now they are compiled out, the
     API stays (no samples, zero counts), the radio's side (the primary user's blocks, the speaker route, APRS's ring,
     start / stop) is the same code. A build with USRP refuses the macro (`#error`). Host test
     `tests/plus/test_audio_mux.c` (in `make test`) runs the same checks against the Plus file and upstream's: user
     blocks and speaker output, APRS's ring sample-exact, the stream kept and stopped, and only upstream passes host
     audio; the USRP refusal is checked too.
  Static RAM 207,424 -> 207,112 B with the hotspot in (4,344 B free, was 4,032 B); RTOS heap unchanged (34,900 B; the
  hotspot allocates nothing and adds no task: the host link task already runs). Flash 731,376 -> 747,568 B. Classic's
  image is byte for byte the same (checked against a build from the baseline sources).
  Not done, again (looked at for this): sharing the AMBE codec state (`dec_state` 6,144 + `enc_state` 7,168 B) with
  the P25 lab's `voice` (6,916) / `fifo` (5,788) / `rp_buf` (4,400). The users: the AMBE decoder runs in the audio
  task behind `ambeVoiceAudioBlock`'s queue (DMR, NXDN and dPMR through `ambeVoiceSink`, YSF DN), and a new call's
  `voc->reset()` there rewrites both blocks at a time the radio task does not choose; the encoder in the same task
  for DMR TX; `voice` (IMBE context, P25 RX and TX, YSF VW, the call replay's decoder) and `fifo` in the P25 worker
  and the audio task, `voice`'s caller fields read by the radio task (Home's caller line, P25 search, call log) in
  any mode; `rp_buf` kept across channel changes for Tools > Last call. YSF needs both codecs in one session. A safe
  overlay needs an owner switched only with both tasks quiesced (`hrc_vocoder_park` and its `busy` wait, the
  codec's `ready` cleared, `p25_lab_channel_stop` and the worker idle, IMBE re-init, FIFO reset, the caller fields
  moved out of `voice`), YSF left out of the sharing (so YSF needs its own 12.7 KB: no gain while YSF is built) and
  checks of the real AMBE codec after each hand-over, which only the radio can run (the codec is the owner's stock
  bytes, not in the host tests). With 4.3 KB free that risk buys nothing today: it stays the reserve for a feature
  that needs ~10 KB, and would come with YSF's own memory decided first. Radio row RS1 soaks the mode switches
  around the hotspot instead.
- [built] MMDVM hotspot (`CONFIG_HOTSPOT`, `prepare_hotspot`; 2026-11-19): upstream's hotspot (docs/user/14-hotspot.md)
  on the programming cable. The DM-32 has no USB: the host link is UART0 on the cable (CH340), 115200 8N1, and
  hotspot mode starts by itself when MMDVM frames arrive (Settings > Connections > Hotspot allowed, on by default).
  Tools > Hotspot shows On / Off and its page now says the cable ("Start MMDVMHost, Pi-Star or WPSD on a computer on
  the programming cable (115200 baud): hotspot mode starts by itself."; "on USB" on radios with USB). The radio is a
  simplex DMR modem: DMR only, timeslot 2 only, RX = TX frequency (or `Duplex=1` with equal frequencies for MMDVM
  SFR, built in with `CONFIG_SFR`); D-Star / YSF / P25 / NXDN / FM modes refused, POCSAG accepted and never sent.
  **Use**: MMDVMHost (`MMDVM.ini`: `[Modem] Protocol=uart`, `UARTPort=/dev/ttyUSB0` for the CH340 on Linux / a
  Raspberry Pi, `COMn` on Windows, `UARTSpeed=115200`; `[General] Duplex=0`; `[Info] RXFrequency=TXFrequency`;
  `[DMR] Enable=1`, `ColorCode=1`; `[DMR Network] Slot1=0 Slot2=1`; every other mode off), Pi-Star or WPSD with the
  cable's serial port as an MMDVM modem on that port at 115200 and the same settings. Other MMDVM-protocol hosts
  (BlueDV, DroidStar) are untried. The host port is exclusive: our cable tools (`tools/plus_txdiag.py`,
  `tools/p25_rxmode.py`, CPS) need MMDVMHost stopped; on the radio side the debug link still works between MMDVM
  frames. Leaving: OK or hold Back on the hotspot screen, Tools > Hotspot > Stop hotspot, or 20 s without a frame
  (a UART can't tell when the host closes the port). **Other modes**: entering hands the channel back like any
  request; on a P25 or YSF channel the native receiver stays off while hotspot mode runs and takes the channel
  again after it (`native_lab.c`: `channel_service` does not select with `sm->hotspot`, and in hotspot mode every
  request, PTT too, is the radio core's: nothing keys a P25 transmission; on a P25 channel PTT does nothing);
  NXDN / dPMR listen only in FM board mode and stop; P25 / DMR search and trunk following, spectrum, the CW beacon
  and APRS give way as upstream's requests do (`busy`). **Limits**: the transmitter keys for every network call on
  its own (unattended operation: the owner's licence conditions and the band plan's hotspot frequencies apply);
  power follows MMDVMHost's `RFLevel` over the radio's levels (100 % = the highest, ~5 W VHF / ~4 W UHF): use a
  low level (RFLevel 10-25), a proper antenna or a dummy load, and keep long network sessions short (no duty
  limit in the firmware; the handheld's PA heats in long calls).
  Stack: the host link task's MMDVM paths are 1,172 B deep at most (`mmdvm_poll` 1,060 B under the task's frame),
  under the CPS chain's 1,436 B: the 2,240 B stack stays (608 B free). Host tests: upstream's `mmdvmTest`,
  `hotspotSfrTest`, `hotspotDataTest`, `hotspotUplinkTest` on the transformed core and `radioCoreTest`'s hotspot
  session (in `tools/test_classic.py`), and `test_plus_hotspot_p25` (tests/classic/test_radio.inc: P25 channel ->
  hotspot -> PTT -> back, three rounds; fails without the native_lab.c guards). USB network: out of scope (no USB);
  PPP over the cable (upstream's stand-in for it on this platform) needs the IP gateway; measured on top of this
  build: with upstream's default services (TCP, HTTP, rigctld, APRS-IS, KISS, mDNS, TFTP, SNMP; USRP off, as it
  needs the host audio side cut above) +18,616 B static RAM (overflow by 14,272 B); the gateway and PPP alone, every
  service off, +5,040 B (overflow by 696 B). Neither fits without the codec-state sharing above. Radio rows HS1, RS1.
- [built] Multi-watch, 2 to 6 channels (`CONFIG_MULTI_WATCH`, `prepare_multi_watch`, integration/radiofoundry/mwatch;
  owner: "A ve B iki kanalı aynı anda dinleyebiliyor, bunu 3-4, hatta 5-6 yapabilir miyiz", chose "ayarlanabilir
  2-6"; 2026-11-19): **Settings > Talk & listen > Watch channels** 2..6 (2, the default, is upstream's dual watch
  exactly: its panes, keys, talk back and rules). With 3..6, dual watch (`* 7`, hold SK2, the A/B key) watches a
  ring of channels **A..F**: A the channel you are on, B..F the next channels of A's zone (then later zones), as B's
  default. **Radio core** (`radio_mwatch.inc`): dual watch's pair grown to `dual[0..n-1]`; the one receiver steps
  A > B > C ... with the scan's dwell per channel; a signal holds its channel, the wait after it (`Dual watch delay`)
  stays for the reply and looks at the other channels in turn (a signal found marks that row Busy), then the ring
  goes on from the next one; PTT transmits on the selected channel (tuned first) and the ring goes on after (a P25 letter, or the native receiver
  holding another letter, too since `mwfix`: section "Dual watch and multi-watch: the TX target");
  hotspot mode, a stop, a channel / zone / VFO change act as on dual watch. A P25 (or YSF) channel is listened on
  the FM path like the others while quiet; a signal there is handed to the native P25 receiver as in dual watch
  and zone scan (`native_lab.c` scan hold: the radio core waits while it has the channel) and holds the ring up to
  2.5 s without voice for us, then the wait. NXDN / dPMR channels as in dual watch. **UI** (`ui_mwatch.inc`): dual
  watch's two panes stay: pane A, and pane B holds the selected one of B..F, so every dual watch rule for the
  selected channel (Up / Down, the knob, quick settings, talk target, VFO key, Find, zone keys) acts on the selected
  letter; selecting a letter outside the panes swaps it in. **Home** (240x320): a row per channel, the letter in a
  box (filled with ▶ on the selected one, which has the PTT pill; red TX, green RX while a call comes in, outline
  green while Busy), number and name, mode and frequency or the caller (green) on the receiving row, "Heard 7s ago"
  at the right (amber on the newest call); under the rows "Receiving on C" with the meter, "TALKING on C", else
  "Ring 0.9 s" (and ", P25 +3.5 s" with a P25 channel in the ring). Large text: one line per channel. A toast "P25
  slows the ring" when the ring has a P25 channel. **Keys** (dual-watch.md's, extended): the A/B key (SK2 press)
  and # 1 select the next letter (A > B > ... > A); Left / Right the next / previous on maps that have them; #
  opens 1 Talk on <next>, 2 Change A, 3 Change B, 4 Caller, 5 Stop, then **6 Change C, 7 Change D, 8 Change E, 9
  Change F** (numbers 1-5 as dual watch's); a long OK on a Change row talks on that letter. The picker dims the
  channels other letters have, with their letter; every letter can be a VFO (A / B upstream's two; C..F one each of
  their own since "Every mode in the VFO" below; before that only A and the selected letter). Stop
  (Back twice, `* 7`, hold SK2, # 5): "Watch off: on C", the radio stays on the selected one. Talk back works with
  2 channels only (it is off in the ring). **Kept**: the count in `settings_t.dual_state` bits 2-4 (count - 2) and
  the selected letter's place in bits 5-7, next to dual watch's own bits (an older record and a factory reset read
  2); A and the selected (or B) channel as dual watch keeps them; C..F are found again as the next free channels of
  the zone after power off (no room in the record for four more channel numbers). **Ring period** (host model:
  the radio state machine with the native P25 receiver, tests/plus/test_mwatch_radio.inc; quiet channels, the
  default dwell 150 ms, one stop = the dwell rounded up to the 25 ms poll; Home's "Ring" is this estimate,
  `radio_mwatch.h`):

  | Channels | FM only | DMR only | FM + 1 P25 | A P25 signal without voice for us |
  |---|---|---|---|---|
  | 2 (dual watch) | 0.30 s | 0.30 s | 0.30 s | + 3.5-3.6 s |
  | 3 | 0.45 s | 0.45 s | 0.45 s | + 3.5-3.6 s |
  | 4 | 0.60 s | 0.60 s | 0.60 s | + 3.5-3.6 s |
  | 5 | 0.75 s | 0.75 s | 0.75 s | + 3.5-3.6 s |
  | 6 | 0.90 s | 0.90 s | 0.90 s | + 3.5-3.6 s |

  On the radio each FM <-> DMR switch and each HR_C7000 retune adds its own time (not modelled; MW2 measures it).
  **Limits**: one receiver: a call on one channel is missed while the receiver is on another (each channel is
  heard once a round; a call is caught within one round of starting, its first syllables can be lost); a call
  holds the ring, so other channels go unheard during it (the looks in the wait only mark them Busy); P25 slows the
  ring as above. **RAM**: +912 B static (208,024 of 211,456 B, 3,432 B free): per channel 72 B, no channel_t or
  view per channel (radio core 34 B for each of C..F: the reference 6 B and its changes for now 28 B, `dual_keep`;
  UI 38 B for each of A..F: the reference 6, the last call's time 4, Home's number, mode, frequency and name 28),
  so 6 channels cost 136 + 228 B; shared: the ring request and its copies 3 x 36 B, the codeplug
  read buffers (zone 180 B, channel 68 B: Home's rows are read once when the ring changes, not per frame) and the
  row text 2 x 48 B; FLASH 747,716 -> 754,952 B (+7,236). Stacks unchanged (UI 368 B free, radio 824: the ring's
  drawing is static, noinline, the banner and hint drawn from dual watch's own frame). Host tests:
  tests/plus/test_mwatch_radio.inc (upstream's radio suite and the Classic / Plus P25 suites again with it built in,
  then order, dwell, hold, wait and looks, Busy, PTT on the selected, refusals, the stop, a P25 channel, the period
  table), test_mwatch_set.c (the setting across power cycles, beside dual watch's bits), test_ui_mwatch.c
  (upstream's UI flows with it built in fail exactly where they fail without; 18 ring flows: 4 rows, select C, the
  A/B key round, # 1, # 6..9, long OK, D's channel from # 7, Up skips the others, a call on C, PTT on C, stop,
  power off, 6 channels, back to 2, the setting). Radio rows MW1-MW8.
- [built] Tone finder (`CONFIG_TONE_FIND`, `prepare_fm_decoders`, integration/radiofoundry/fmdec; owner's round-3
  item 1; parallel job fmdec): **Tools > Tone finder** names the sub-audible tone of the FM signal received on the
  channel or VFO in use: "CTCSS 88.5 Hz" or "DCS 023N" large, a bar for how firmly, the frequency and RSSI, "Searching..."
  / "No tone", the same DCS signal's other standard names ("= DCS 047I": every inverted standard code is a normal
  standard one turned, the well-known equivalent pairs), and once the signal is gone "Last: ..." (kept). **OK** opens
  Write tone for the tone heard (or the last one): RX and TX / RX only / TX only. On a channel the stored channel is
  read and written back with only its tones changed through the channel editor's own call (`ui_svc_write_channel`,
  the codeplug write path unchanged; "Saved channel 4"; temporary changes dropped as after an editor save); in the VFO
  it is the VFO's tone (`radio_req_tone`, kept as any VFO setting). DMR / digital / AM channels: "FM only".
  **Hardware first**: the FD6818 has a detector for the one tone or code it is set up for (0x51 / 0x07 / 0x08, the
  verdict in 0x0C: the radio's squelch); upstream exposes no tone scan, and stepping it through 50 tones and 208 codes
  would take a minute with the squelch closed, so the tone is found in **software** on FM caller ID's receive audio
  (the APRS receive ring, `radio_msg.c` RADIO_MSG_TONEF, as the pager and SSTV: its ring, or APRS's on the APRS
  frequency; FM caller ID turned off still gives it to the screen). The FD6818's normal FM path has a **300 Hz high
  pass** (0x2B = 0xC000) whose job is to remove the sub-audible tone, so the screen turns the **flat receive path**
  on while it is open (`board_nxdn_flat`: 0x2B = 0x0700 and the HR_C7000's FM band-pass off, back on after; the
  speaker plays flat, brighter audio meanwhile, as for the pager); the host test shows a 4-pole 300 Hz high pass
  leaves nothing to find. Experimental: the screen also shows what the FD6818's 0x68-0x6A read ("FD6818: CTCSS 88.5
  Hz" and the raw words), the registers the DM-1801 Pro's stock firmware reads and where the BK4819 (the FD6818's
  likely relative) puts its own CTCSS frequency measurement and received DCS word; read only, four times a second
  while the screen is open (`dm32_css.inc`, `TONEF_CHIP_READ`); if TF5 shows they work, a later build can use them.
  **DSP** (integer, `tonefind.c`): an 80-tap Blackman low pass (-6 dB at 350 Hz, -69 dB at 750 Hz) computed every
  8th sample to 1 kHz; CTCSS: Goertzel on the 50 standard tones over 0.5 s blocks, a tone named when it holds 15 %
  of the block's power (voice or noise alone: 5 % at most) and beats every other by 6 dB (neighbours 2.3-3 Hz apart
  are 13.5 dB down at 0.5 s), locked after two blocks in a row (1.0-1.5 s), released after two without; DCS: a bit
  clock on the 134.4 bit/s edges, each bit read by an edge slicer (coupling capacitors bend runs of equal bits) and
  by the sign of the bit's sum, each into its slot of the 23-bit period (a leaky sum: one or two wrong readings don't
  flip it), all 23 rotations of the slots' word tried normal and inverted against the Golay(23,12) words, the name
  kept: standard before non-standard, N before I, then the lowest code; locked after two periods (about 0.5 s); a
  DCS word in the last 2 s keeps CTCSS out (DCS spectral lines and its turn-off tail near 67 Hz). **The receive
  audio's sign** is not known on the DM-32: `TONEF_DCS_INVERT` (0) flips the DCS polarity if TF3 reads 023I for a
  D023N sender. Host tests: tests/plus/test_tonefind.c (every CTCSS tone with voice and noise at 0.35-0.75 kHz,
  +-0.3 %, levels x0.05 to x4 with clipping: 50/50 found in 1.0 s, worst 3.5 s with 0.8 kHz rms noise or 0.35 kHz;
  +-0.6 % never read as the neighbour; every DCS code N and I through 20 Hz and 5 Hz coupling, +-0.5 % bit rate, an
  inverted receive sign: 104/104 each, mean 0.45-0.6 s, worst 1.9 s; heavy noise found right or not at all; voice and
  noise alone 30 s: nothing; the DCS turn-off tail not read as CTCSS), test_fmdec_glue.c (through radio_msg.c and
  radio_fmid.c with a fake ring: flat path on and off, decoder freed, the last tone kept), test_ui_fmdec.c (the
  screens in the UI simulator: found / last / searching / DCS equivalents, the write into channel 4 read back, RX
  only, the VFO, DMR refused, listening only while on top). CPU about 0.2 M multiplies a second, only while the screen
  is open; RAM: about 0.7 KB of heap while it listens. Radio rows TF1-TF7.
- [built] DTMF / SelCall decoder (`CONFIG_SELCALL`, `prepare_fm_decoders`; owner's round-3 item 5; parallel job
  fmdec): **Tools > DTMF / SelCall** lists the last six sequences heard on the FM channel in use, newest first: "DTMF
  1234#  446.00625", "ZVEI 12345  438.500" (the frequency, cut first when the row is short) and how long ago; OK
  shows a row whole; **#** picks the tone set looked for: Auto (all), ZVEI1, ZVEI2, CCIR, EIA (DTMF always). The list
  is RAM only and stays after the screen closes (until power off); the same sequence again within 3 s refreshes its
  row. Runs only while the screen is open (RADIO_MSG_SELCALL, FM caller ID's audio, **not** the flat path: the tones
  are in the voice band, the speaker sounds as usual). No Home toast while the screen is closed (FM caller ID already
  shows DTMF there; SelCall in the background would keep the decoder and the ring running all the time). **DTMF**:
  FM caller ID's own decoder (fmid.c: Goertzel on 17 ms blocks, twist 8 dB, a digit after two blocks) as a second
  instance, fed sample by sample so that a digit's block is still at hand: the pair must hold 60 % of it (talk-off: a
  vowel with harmonics on a DTMF pair holds less); a string ends 1.5 s after its last digit. **SelCall** (integer,
  `selcall.c`): zero crossings with hysteresis, interpolated to 1/256 sample, in 5 ms frames; a frame is one tone
  when its periods spread under 1/8; frames within 3 % make a tone (one frame off and back is still it), its
  frequency the mean over all its periods. A sequence (4-12 tones, ended by 150 ms without one) is read by each set:
  every tone within 2 % of the set's, the inner tones 0.8-1.3 of its length (EIA 0.6-1.6), the smallest error wins
  and letters cost extra. The sets share tones within a few Hz (ZVEI 3 1270 / CCIR 3 1275 Hz, CCIR 5 = EIA 6 =
  1446 Hz): their lengths (70 / 100 / 33 ms) tell them apart. ZVEI1 and ZVEI2 differ only in A-F (970 Hz is ZVEI1's
  C and ZVEI2's repeat, 2600 Hz the other way round), so a call of digits is "ZVEI"; a repeated digit or a set's own
  letter names it. The repeat tone ('E') is read as the digit before. A tone lost to noise (a gap over 20 ms, or a
  tone too short to count right before or after) refuses the call rather than show it a digit short; a whistle 5 %
  or more off every set's tones right before or after a call is left out. Tone tables as Wikipedia's "Selective
  calling" and multimon-ng list them. Host tests: tests/plus/test_selcall.c (each set 96 calls: fixed, random with
  20 dB noise and +-8 % lengths, 12-21 dB SNR with +-0.8 % frequency and levels, a 600 ms first tone, six tones with
  letters, the set picked: 96/96 decoded in every set, never wrong, 0.16-0.18 s after the last tone; checked over 40
  seeds: no wrong or short decode; a picked set never hears another's calls (0/60); a whistle and a tone around the
  call 28/30, a tone lost in the middle 30/30 refused; DTMF 56/56 strings with +4 / -6 dB twist, 45-120 ms tones,
  40-300 ms gaps, +-1.5 %, noise, de-emphasis; 70 s of voice-like audio with whistles and of noise: nothing; over 80
  seeds one talk-off digit came out of FM caller ID's decoder and was refused here), test_fmdec_glue.c (with FM caller
  ID off the ring is still taken, no flat path, a ZVEI call and a DTMF string listed with the frequency, a repeat
  merged, CCIR picked hears no ZVEI, the list kept after Back), test_ui_fmdec.c. CPU about 1 % while the screen is
  open; RAM: about 0.75 KB of heap while it listens. Radio rows SC1-SC6.
  Both items: static RAM 208,072 -> 208,496 B (+424: the SelCall list 168 B, the tone finder's result, the screens'
  buffers and the channel copy for the write), FLASH 777,924 -> 787,448 B (+9,524); UI and radio task stacks
  unchanged (368 / 824 B free).
- [built] Every mode in the VFO (`CONFIG_VFO_MODES`, `tools/plus_vfox.py`, `integration/radiofoundry/vfox`; owner's
  items 21, 21b and 22 of round 3, 2026-11-19; host-tested, not yet on the radio). The VFO, with no channel saved,
  is FM, DMR, P25, YSF, NXDN, dPMR or **AM on any frequency**, each with the parameters a channel of that mode has:
  P25 NAC (hex, `#` decimal, `#` Any F7E), talkgroup (Any = 0) and unit ID; YSF DG-ID (0 any, 1-127); NXDN RAN (0 any,
  1-63); dPMR CC (Any or 0-63); DMR color code 0-15 or Any, timeslot 1 / 2 / Any, RX group list None or "Any (all
  groups)" (the VFO has no group lists; its talk target stays upstream's). **UI**: Quick settings' Mode tile (4) in
  the VFO cycles FM > DMR > P25 > YSF > NXDN > dPMR > AM > FM, only the modes the build (and the board's AM receiver)
  has, toast "VFO: P25" (FM > DMR is upstream's toggle as before; in the air band and the broadcast band upstream's
  rule and toast stay). `#` in Quick settings (or `#` on the VFO row of Zones while in the VFO) opens **VFO settings**:
  the channel editor itself (`ui_menus.c` rows, editors, checks: no second editor) on a copy of the VFO in use, showing
  only Mode, RX, TX and that mode's rows, plus "Save as new channel" (the channel editor's New from current on the VFO
  as it is: P25 / YSF / NXDN / dPMR / DMR Any carried into a channel record in the Plus formats; AM off the air band
  becomes FM with a toast). Each change goes to the radio at once (`ui_svc_vfo_apply` > `radio_req_vfo_apply`, a
  `channel_t` handed over under the view lock like the multi-watch ring; RREQ_VFO_APPLY), so nothing waits for a save
  (hold OK says so). Example: 145.575 typed on Home, `* 4 4` (P25), `#`, Talkgroup 99, NAC 4 5 6 (or `#` 1 1 1 0).
  Home's VFO row shows the parameters: "VFO P25 NAC $456 TG 99" > "P25 NAC $456 TG 99" > "NAC456 TG99", "NAC Any",
  "VFO YSF DG-ID 12", "VFO NXDN RAN 5", "VFO dPMR CC 7", "VFO AM" (the chip "AM" off the air band). **Radio core**
  (`radio_vfox.inc`): RREQ_MODE in the VFO also takes P25 / YSF / NXDN / dPMR / AM (`vfox_set_mode`: P25 starts with
  NAC Any, talkgroup Any and the radio's DMR ID as its unit ID; the others Any), and leaving them for FM / DMR clears
  their fields, so the other jobs' VFO requests (Repeaters, Satellites, DMR search, the tone finder:
  `radio_req_vfo_set` / `_tx` / `_mode` / `_bandwidth` / `_tone`) work unchanged on a VFO in any mode; Copy to VFO
  takes a P25 / YSF channel too, with its parameters, and a DMR channel's Any. The native receiver takes a P25 or YSF
  VFO like a channel of that mode (`native_lab.c`: the `!view.vfo` exclusion removed; the cooldown key of a VFO is
  its own, not the zone position it left); NXDN / dPMR listen on the FM path as channels do; AM is FM through the
  board's AM demodulator (`channel_t.am`, in the struct's tail padding: no RAM; `radio_am_channel`), AM squelch and
  TXDENY_AM as in the air band. The board's `rx_am` has no frequency limit besides the bands; whether the FD6818's AM
  demodulator works on UHF / 2 m is for the radio (VX9). **TX gates** (`vfox_fix`, then `radio_sm_tx_check`
  unchanged): P25 only with a NAC (not Any; since `CONFIG_P25_TXNAC` the TX NAC, else the RX NAC), a talkgroup and a
  unit ID (`codeplug_p25_valid`), on the radio's TX range (since 2026-11-30; Classic: only 144-148 /
  420-450 MHz); YSF, NXDN, dPMR and AM receive only; DMR CC / TS Any refused (TXDENY_MODE) as on a channel.
  **Multi-watch / dual watch**: a VFO slot in a native mode is tuned, held and handed to the native receiver exactly
  like a channel slot (the P25 hold, the give back). Every letter A..F may be a VFO: A / B use upstream's two VFOs
  (saved as before), C..F one more each (VFOs 2..5, RAM only: `vfox_slot_t`, 32 B, in `radio_sm_t`; while one is in
  use VFO A / B waits in a park slot, so upstream's `vfo_idx`, its swap and its persistence only ever see 0 / 1). The
  VFO key on the selected letter, and the VFO row of # 6..9's picker for a letter outside the panes, make a letter its
  own VFO; the picker's channel rows make it a channel again. PTT and every VFO request act on the selected letter
  (tuned first, as before). After power off C..F's VFOs are gone: the ring comes back with B in pane 1 if a C..F VFO
  was there (`pane_code`, `mw_save`), and the radio powers up on VFO A / B. **Item 22**: Settings > Keys already lets
  SK1 / SK2 press and hold take "Dual watch" (`KEYFN_DUAL_WATCH`, upstream), which with Watch channels 3..6 turns the
  ring on and off; in multi-watch builds it is named "Dual/multi-watch". No new setting: SK2 hold stays its default.
  **Settings record** (no new field; `settings_t` stays 392 B, upstream's layout; `vfox_store` / `vfox_load` after
  upstream's own persist / restore, VFO A = idx 0, B = idx 1):

  | Byte (VFO A / B) | Field | Upstream | With a VFO in P25 / YSF / NXDN / dPMR | AM | DMR |
  |---|---|---|---|---|---|
  | 20 bits 0-3 / 256 | `vfo_mode` low nibble / `vfo2_mode` | mode 0 FM, 1 DMR | 2 P25, 3 YSF, 4 NXDN, 5 dPMR | 6 | 1 |
  | 28-29 / 252-253 | `vfo_rx_tone` / `vfo2_rx_tone` | RX tone value | talkgroup / DG-ID / RAN / dPMR CC (16 bits) | tone | tone |
  | 30-31 / 254-255 | `vfo_tx_tone` / `vfo2_tx_tone` | TX tone value | unit ID bits 0-15 | tone | tone |
  | 25 / 261 | `vfo_rx_tone_type` / `vfo2_rx_tone_type` | 0-3 | 0x80 \| unit ID bits 16-22 | type | type |
  | 26 / 262 | `vfo_tx_tone_type` / `vfo2_tx_tone_type` | 0-3 | 0x80 \| NAC bits 0-6 | type | type |
  | 23 bits 0-3 / 259 bits 0-3 | `vfo_cc` / `vfo2_cc` color code | 0-15 | NAC bits 7-10 | CC | CC |
  | 24 bits 0-1 / 260 bits 0-1 | `vfo_ts` / `vfo2_ts` slot | 1 / 2 | bit 0 unit ID bit 23, bit 1 NAC bit 11 | slot | slot |
  | 40-43 bits 11-13 / 251 bits 0-2 | `unused_dmr_id` / `vfo2_talk` bits 24-26 | ignored / 0 | 0 | flags | bit 0 CC Any, 1 TS Any, 2 every group (VFO A: bits 11-13 of the Plus word, tag 0x50 in byte 43, shared with the priority channel in bits 0-10 and 16-22) |

  Why these: a native mode has no use for the FM tones or the DMR color code / slot, so its 52 bits (NAC 12,
  talkgroup 16, unit ID 24) go there; the FM tones of a VFO saved in a native mode are therefore not kept over a power
  cycle (they are in RAM while it runs), its DMR talk target is. Upstream firmware (Classic, or an older Plus) reading
  such a record: an unknown mode reads as FM, both tone type bytes are invalid (bit 7) so no tone, color code and slot
  stay in range. `unused_dmr_id` is read by nothing upstream; an older record may hold an own DMR ID there (under
  2^24), so ours carry the Plus tag 0x50 in the top byte (the same word as the priority channel) and anything else is left alone. `vfo2_talk` bits 24-30 are ignored by
  upstream (it takes bits 0-23 and 31) and were always written 0. Appending fields was not chosen: settings_t has
  about six copies in static RAM and several on task stacks (the CPS chain and the UI's storage job among them), and
  parallel jobs appending would shift each other's offsets. An older record loads unchanged and saves back byte for
  byte (test). C..F's VFOs: no safe settings room for four more VFOs (32 B each), so RAM only, as the owner allowed.
  Cost: FLASH 777,924 -> 782,092 B (+4,168), static RAM 208,072 -> 208,512 B (+440: C..F's slots and the park 5 x 32,
  their published copy for the UI 4 x 32, the VFO settings' hand-over 68, Home's text 72, toast 12), every task's
  deepest stack path unchanged (UI 368 B free, radio 824). Host tests: `tests/plus/test_vfox_set.c` (layout offsets,
  each mode on VFO A and B across power cycles with edge values, an older record unchanged and re-saved byte for byte,
  what upstream reads back, the compact slots), `tests/plus/test_vfox_radio.inc` (the real radio state machine and
  native admission after upstream's radio suite, the Classic / Plus P25 suites and the multi-watch ring run again with
  it built in: P25 VFO 145.575 NAC $456 TG 99 taken by the native receiver, the TX gates, YSF, NXDN, dPMR, AM on UHF, DMR
  Any, each mode kept across a restart and an older record, Copy to VFO of a P25 channel, a P25 VFO in dual watch, C..F
  as P25 / YSF / NXDN / dPMR VFOs in a six-letter ring with the P25 hold on C, A / B's saved VFOs untouched),
  `tests/plus/test_ui_vfox.c` (42 flows in the upstream simulator: the Mode tile's cycle with and without an AM
  receiver, VFO settings rows, TG 99, NAC 456 hex and decimal, Any, unit ID, Home's line, YSF / NXDN / dPMR / DMR Any,
  Save as new channel, the Zones row, C..F's VFOs by the VFO key and the picker, D / E / F in YSF / NXDN / dPMR, the
  Dual/multi-watch key). Not done: a VFO band scan in a native mode stops on carriers muted (the native receiver takes
  only a zone scan's or a watch's hold); P25 trunk following still needs a saved channel. Radio rows VX1-VX12.
- [built] P25 emergency and unit-to-unit calls (`CONFIG_P25_EXTRAS`, `prepare_p25_extras`; round 3 item 4; parallel
  job): the link control's emergency bit and unit-to-unit voice are decoded and shown. **Before**: `decode_lc`
  (src/p25/p25.c) took only LCF 0x00 with MFID 0/1; an LDU1 carrying LCF 0x03 ("Unit to Unit Voice Channel User")
  came back with `metadata_valid` 0, `voice.c` dropped the call's identity and permission, so **every voice frame of a
  private call was muted**, Home kept the last group caller (or nothing), and the call history got no entry. The
  emergency bit (service options bit 7) was decoded into `service_options` but never looked at. Formats (TIA-102.AABF,
  as MMDVMHost's `P25Data.cpp` codes them): LCF 0x00 octet 2 service options, 4-5 talkgroup, 6-8 source; LCF 0x03
  octet 2 service options, 3-5 the called unit, 6-8 the source. **Now**:
  - Emergency (either format): Home's caller line leads with "EMERGENCY" (Turkish "ACİL DURUM") instead of "P25"
    ("EMERGENCY TG 101 ID 77285 NAC $659/1625" | "EMERGENCY TG101 ID77285 ..."), and while the call comes in the
    activity line's second row says EMERGENCY in the warning colour (instead of "Receiving"; the word too, P5). Dual
    watch panes and multi-watch rows use the same line (their 48-byte buffer keeps the forms that fit:
    "EMERGENCY TG101 ID77285"). The call history marks the entry (warning colour, "EMERGENCY"; a call's emergency
    sticks once any LDU1 of it had the bit). No full-screen alarm (DMR's emergency screen is DMR's).
  - Unit to unit: "P25 Private 77285 > 1234 NAC $659/1625" | "Private 77285>1234 ..." for the talkgroup part; the call
    history logs it to its unit ("Private > 1234", narrow rows "> 1234"); a call to another unit is a new call.
  - **Which unit-to-unit calls play** (decision): on a channel with no talkgroup filter (talkgroup Any, P25 search, a
    trunk receive) every one, as Any hears every talkgroup; on a talkgroup channel only one for the channel's own
    P25 Radio ID (`p25_id`, the worker's `own_unit`); a channel without an ID plays none. The others show (Home,
    history) and stay muted, as calls on another talkgroup always did. A real radio plays private calls to itself
    whatever group it is on, and a scanner hears everything: this is both.
  - **Found on the way, fixed**: an LDU1 whose link control is another format that passed its FEC (a vendor's talker
    alias blocks, LCF 0x15 / 0x17 with MFID 0x90, a source ID extension, ...) also dropped the call's permission,
    muting that whole superframe (0.36 s every time it came). Now such an LC (`lc_other`, P bit clear) says nothing
    of the call and the LCs around it hold; damage (FEC failure) and a protected LC (P bit) mute as before. A new
    call still starts with an HDU, a TDU, another NAC or 0.5 s without records, which reset the permission.
  - **Talker alias: not built.** The pinned OP25 (`research/protocol/op25`, 3f44d43) decodes Motorola talker alias
    only from Phase 2 TDMA MAC messages (opcodes 0x91 header / 0x95 blocks, MFID 0x90, `tk_p25.py` 1289-1307); its
    FDMA link control path (`decode_fdma_lcw`) has no LCF 0x15 / 0x17 case ("unhandled"), so where the sequence
    number, block number and alias length sit in a Phase 1 LDU1 word is not shown anywhere in the tree (the TDMA
    header is "converted to FDMA format" as 17 octets, not a 9-octet LC). Its `mot_talker_alias` class stops at
    bytes: `decode_mot_alias` prints the encoded and decoded octets and never makes text (the character encoding is
    not established), the CRC check's span is ad hoc, and there are no test vectors or captures. No Harris alias
    anywhere in the tree; MMDVMHost and DM32-nxdn-p25 have none. Needed before building it: a reference for the FDMA
    LC layout of the header and blocks, the character set, and recorded calls with known aliases to test against.
    What the radio does with alias LCs now: plays through them (above), shows nothing for them.
  RAM +24 B (the receive's called unit and own unit ID 8 B, the caller's unit and kind 5 B, the call history's unit
  4 B, alignment; the entry's emergency flag sits in a spare byte of `ui_recent_t`), FLASH +1,376 B with the CH_MODE 2
  reading below (777,924 -> 779,300). Every task's deepest stack path unchanged (UI 368 B free, radio 824, P25
  worker 912). Without the switch the decode is the old one (checked). Host tests (`tools/test_classic.py`
  `p25_extras_tests`): `tests/plus/test_p25x.c` (built with the switch and without): LDU1s from the real encoder with
  their LC rewritten by `tests/plus/p25_lc_build.h`, written from MMDVMHost's formulation (Hamming (10,6,3)
  equations, the bit spans and status symbols; it reproduces the encoder's frames bit for bit for 300 group LCs),
  the emergency bit, unit to unit (target, source, service options), a bit error in all 24 Hamming words and 6 RS
  symbol errors, vendor / protected / damaged LCs told apart; `test_p25x_worker.c`: calls through the real channel
  worker (frames, PHY records, FEC, IMBE): what plays on a talkgroup channel, without an ID, on an Any channel, the
  Home and pane lines exactly (the longest IDs whole), the call history fields, a talker alias LC in a call no
  longer muting, a protected LC still muting; `test_ui_p25x.c`: the history rows in the real UI on the DM-32's
  narrow screen and a full 240x320 one. Standalone, not in `make test` (needs the reference tree, as
  `test_ysf_ref.sh`): `tools/test_p25lc_ref.sh` builds MMDVMHost's own `CP25Data` LDU1 coder and checks 500 calls
  both ways (our frames decoded by it, its LDU1 link control decoded by us: LCF, emergency, destination, source;
  passed 500/500 each way, 2026-11-19). Radio rows PX1-PX7.
- [built] P25 channels of CH_MODE 2 (`CONFIG_P25_MODE2`, `prepare_p25_mode2`; round 3 item 18; read compatibility).
  **Since the Classic r13 base** (see "On the Classic r13 base"): the switch also reads Classic r4-r7's 0xA5 records;
  a saved channel is written in Classic r13's RFKV form, not 0xA5; a TX NAC unlike RX is the channel's TX NAC; "hear
  every talkgroup" is the Normal squelch. The text below is the r7-base design:
  the owner's channels 18-21 ("159.64375", "159.8825", "159.88125", "159.4975") are records with mode byte 2, which
  Plus (and Classic) hid. **Where they came from**: not Classic r7. Every Classic release in the upstream history of
  `firmware/` (r4 `fdced2e` ... r7 `1942068`, `tools/classic_channels.py`) writes and reads P25 channels only as mode
  0xA5 (NAC in CH_CC's low nibble and CH_RX_GROUP, talkgroup in the contact word, ID in CH_DMR_ID) and rejects any
  other mode; `RADIO_MODE_P25 = 2` there is the in-memory `channel_t.mode`, never a record byte. The record matches,
  byte for byte, the format of the DM32-nxdn-p25 multi-mode derivative (`research/ref/DM32-nxdn-p25`, patches 0001
  `codeplug.c` `encode_digital` and 0004 web codeplug editor `records.js`; its docs "open-firmware-cps.md 7.3.3.1"):
  mode 2 = P25, the tone words = RX NAC / TX NAC (here 0x0293 both), the contact word = talkgroup (1 or 612), CH_DMR_ID
  with LFLAG1 bit 7 = unit ID (1), CH_FLAG2 bit 6 = hear every talkgroup (clear), CH_CC written 0. Its web CPS /
  flasher (dm32-web-cps-flasher) talks the same CPS protocol Classic answers, so it could write them while Classic
  ran. The leftover CH_RX_GROUP 0x93 fits a Classic 0xA5 record (NAC $293: CH_CC 0xD2, CH_RX_GROUP 0x93, talkgroup 1,
  ID 1, Classic's new-channel defaults) that the derivative's editor read as FM (an unknown mode reads as FM there),
  kept the RX group byte and saved as P25 with its default NAC $293 and CH_CC 0. Not proven which tool, but the
  format is certain. **The NAC field is hex**: in that format the tone word is the NAC as a 12-bit binary number,
  and its editor, CSV and on-radio entry all take three hex digits ("293" = $293, Pi-Star's default); Classic's
  editor too ("$293"). $293 is 659 in decimal. The owner's factory radio takes the NAC in decimal: "293" typed there
  is $125 on the air (NAC in decimal too, above). So "293" on the two radios were two different NACs: to talk to the
  factory radio's "293" this radio needs $125 ("125" in hex, or "293" with Plus's decimal entry: # # 2 9 3); for this
  radio's $293 the factory radio would need "659". **Mapping** (codeplug.c
  `p25_mode2`, after the common fields): P25; NAC = the RX tone word (over $FFF or $F7F: Any, as the derivative reads
  it); TX tone word $F7E and up: its default $293; talkgroup = contact word, 0 with "hear every talkgroup" (Any);
  unit ID from CH_DMR_ID when LFLAG1 bit 7 (over 9,999,999: none); tones, colour code, slot, SFR bytes cleared;
  12.5 kHz. Plus had one NAC for RX and TX, so a record it can't send as written read as **RX only**: TX NAC unlike
  RX, hear every talkgroup, no talkgroup, or no unit ID (the derivative then sends the radio's DMR ID; Plus wants it
  set). Since `CONFIG_P25_TXNAC` (separate RX / TX NAC, below) a TX NAC unlike RX is kept as the channel's TX NAC
  and no longer makes it RX only (RX Any with the derivative's default TX $293 transmits with $293, as the
  derivative does); the other three cases stay RX only. The owner's four: P25, NAC $293, TG 1 / 612 / 612 / 1, ID 1, TX allowed by the record (until 2026-11-30 PTT was refused at
  159 MHz by the P25 TX bands; since "P25 TX on the whole TX range" it transmits there with NAC $293). **Nothing is written**: reading changes
  no byte; the data chip is not touched by any tool. Saving such a channel on the radio (channel editor Save, or
  saving temporary changes) writes it as a Plus P25 record (0xA5, NAC in CH_CC / CH_RX_GROUP, tone words 0xFFFF):
  that is `codeplug_openfw_encode`'s only P25 format, and an edit is the user's choice; the derivative's TX NAC (when
  it differed) was not kept (with `CONFIG_P25_TXNAC` it is: in the 0xA5 record's TX tone word). The derivative's NXDN (3) and P25 trunking (4) records stay hidden. PC app
  (`pcapp/dm32plus_app/codeplug.py`, outside this tree): a ready diff with tests is in the job's scratch folder
  (`p25x/pcapp-codeplug.diff`): mode 2 shown as P25 with the same mapping and "(CH_MODE 2 biçimi)" next to the NAC.
  Host tests (`tests/plus/test_p25_mode2.c`, built with the switch and without; `tools/test_classic.py` compares
  the two): the owner's two records' bytes decode to P25 / NAC $293 / TG 1 and 612 / ID 1 / TX allowed; 12 NAC cases
  of the derivative's special values; hear every talkgroup, no ID, an ID over 7 digits, no talkgroup, the record's own
  RX only / 25 kHz / skip / power; the record in a codeplug read after a reboot with no write, then saved the editor's
  way as 0xA5 and read back the same; without the switch both records are not channels; FM, DMR, 0xA5-0xA8 and other
  modes: 3,724 records (the encoder's of every kind under 11 mode bytes, and random ones) decode identically in both
  builds. Radio rows CM1-CM3.
- [built] Separate RX NAC and TX NAC (`CONFIG_P25_TXNAC`, `tools/plus_p25nac.py`; owner's item 38, 2026-11-19;
  host-tested, not yet on the radio). **Since the Classic r13 base** the TX NAC, its storage (the RFKV P25 block), its
  editor row and its TX rule are upstream's (PR #14); `CONFIG_P25_TXNAC` keeps the VFO's TX NAC, Home's ">TX NAC"
  and the decimal / `#` entry on top (see "On the Classic r13 base", host tests `tools/test_p25nac.py`). The 0xA5
  tone-word format below was never written on the owner's radio (it ran bb8d8e20, before item 38) and is no longer
  read or written. The r7-base design: A P25 channel had one NAC for both directions, and NAC Any forbade TX. Now it
  has an **RX NAC** (the receiver's filter, Any allowed) and a **TX NAC** ("Same as RX" by default; never Any). Uses:
  (a) a repeater whose input and output NACs differ; (b) RX Any + a fixed TX NAC: hear everything, transmit with the
  right NAC.
  - **Record** (0xA5, `codeplug.c`): the RX NAC stays where the NAC was (CH_CC low nibble, CH_RX_GROUP; CH_CC high
    nibble 0xD). The TX NAC goes into the **TX tone word** (0x22-0x23), which a P25 record has no use for, as
    `0x5000 | NAC`. Any other value there means "same as RX": 0xFFFF (what Plus has always written), 0, or a CTCSS /
    DCS word left over from the FM channel it was. A tagged $F7E / $F7F also reads as "same". So every existing record
    reads exactly as before and saves back byte for byte (test below). Why this word and this tag: bit 15 clear and
    bit 14 set is "no tone" in every tone decoder that may meet the record. In `codeplug.c tone()` (Plus, Classic r7,
    the DM32-nxdn-p25 derivative) such a word is neither DCS (bit 15) nor CTCSS (bit 14 must be clear); the same in the
    upstream web CPS's `getTone` (`site/static/js/codeplug/fields.js`). In RAM the TX NAC is
    `channel_t.p25_txnac` (0 = same, else 0x1000 | NAC). It sits in the struct's tail padding, so `channel_t`
    stays 68 bytes (asserted by the test). `codeplug_p25_tx_nac()` gives the effective one.
  - **What other software makes of such a record**:
    - **Classic r7, or a Plus without the switch**: a channel with RX $293 / TX $659 reads as NAC $293 with no tone.
      It would transmit with $293, and its save writes 0xFFFF, so the TX NAC goes back to "same".
    - **RX Any + TX NAC** (TX allowed) is not a channel there: it fails Classic's P25 rule (Any only RX only), like
      any record Classic can't use. Nothing is misread as a tone.
    - **The upstream web CPS** reads every 0xA5 record as FM (it doesn't know P25), so it shows no tone.
    - **The PC app**: a ready diff with tests is in the job's scratch folder (`p25nac/pcapp-codeplug.diff`). It adds a
      "TX NAC" column ("RX ile aynı" or "$659 = 1625") and the summary "NAC $293 = 659 > TX $659 = 1625 · TG 101".
      The CH_MODE 2 rows show the TX NAC there instead of making the channel RX only.
  - **TX rule** (`codeplug_p25_valid`): a P25 channel transmits when the effective TX NAC is not Any ($F7E / $F7F),
    and it has a talkgroup and a unit ID; otherwise only RX only is valid. So RX Any + TX $659 transmits with $659,
    and RX Any with "same" still only listens. Every other gate is
    unchanged (since 2026-11-30 P25 has no band rule of its own: the radio's TX range) (`radio_sm_tx_check`).
  - **Transmitter**: `native_lab.c` arms the channel worker with `p25_lab_set_channel(RX NAC, ...)`, then
    `p25_lab_set_tx_nac(effective TX NAC)`. The receive (`p25_lab_channel_rx`) filters on the RX NAC (Any = every
    NAC). The live transmission (`p25_lab.c live_run`) builds its `p25_call` with the TX NAC, so the NID of the HDU,
    every LDU and the terminator carry it. `p25_lab_set_channel` resets the TX NAC to the RX one, so the other
    callers transmit as before: P25 search (RX only), trunk following (its control channel's NAC), the bench
    commands. A saved TX NAC edit on the channel in use restarts the receiver (`selected_rx` notes the TX NAC too),
    so the next PTT sends the new one. YSF TX is not affected (the TX NAC is P25's only).
  - **Channel editor**: the NAC row is now "RX NAC", unchanged ("$293 = 659"; # Any, # # decimal). Below it is a
    new "TX NAC" row, P25 only (hidden on YSF / NXDN / dPMR). It shows "Same as RX" ("RX ile aynı") or "$659 = 1625".
    OK opens it on its value or on "[Same as RX]". Hex digits and the knob work as on the RX NAC; # = Same as RX;
    # # = decimal entry, as on the RX NAC (from "[Same as RX]" one # is decimal, as the RX NAC from Any). $F7E / $F7F typed (3966 / 3967) mean Same as RX. The rules:
    - RX NAC Any, no TX NAC: the channel becomes RX only ("Any NAC: RX only", as before).
    - RX NAC Any while a TX NAC is set: the channel keeps TX.
    - A TX NAC set on an RX-only channel with RX Any, a talkgroup and an ID: TX is on again (toast "TX with the TX NAC" /
      "TX, TX NAC ile").
    - TX NAC back to Same as RX with RX Any: RX only again.

    A mode change clears the TX NAC. **Home**: the VFO row shows the TX NAC only when it differs, in each of its
    forms: "VFO P25 NAC $293>$659 TG 101" > "P25 NAC $293>$659 TG 101" > "NAC293>659 TG101". On the DM-32's width,
    next to the step, the tight form is the one drawn ("NACAny>659 TG99" with RX Any). Its buffer grew from 72 to
    96 B. A channel's Home line has no NAC (the caller line shows the NAC heard, as before).
  - **VFO**: VFO settings show the TX NAC row (the channel editor's rows). The VFO's TX rule follows the effective
    TX NAC (`vfox_fix`), Copy to VFO carries it, and a mode change clears it. It is **RAM only**: `settings_t` has no
    13 free bits for VFO A in a native mode (its 52 bits went to the NAC, talkgroup and unit ID; the talk target, the
    priority channel and the DMR flags use the rest of the spare words). So after power off, VFO A / B come back with
    "Same as RX" (with RX Any: RX only until a TX NAC is set again). The C..F VFOs and the park slot keep it in
    `vfox_slot_t` (bits 0-7 in the spare byte, bits 8-12 above the bandwidth in its byte). That slot stays 32 B.
  - **CH_MODE 2** records (`p25_mode2`): a TX NAC unlike the RX NAC is kept, not read as RX only (above).
  - **Cost**: FLASH 820,956 -> 822,028 B (+1,072), static RAM 209,744 -> 209,776 B (+32: Home's VFO row buffer
    +24, the worker's TX NAC 2, alignment; `selected_rx` and `channel_t` keep their sizes). Every task's deepest stack
    path is unchanged (UI 368 B free, radio 832, P25 worker 908).

  Host tests (`tools/test_p25nac.py`, from `tools/test_classic.py`):
  - `tests/plus/test_p25nac.c`, built with the switch and without. 5,878 records (the encoder's FM / DMR / P25 /
    YSF records with 18 tone words under 10 mode bytes, and random ones) decode and save back the same in both
    builds, except the tagged P25 ones and CH_MODE 2. The explicit cases: an existing record re-saved byte for byte;
    RX $293 / TX $659 (record bytes, back, then "same" again); TX $000 / $FFF / $F80 / $293 / $125; RX Any + TX $659
    with and without a talkgroup / ID; tagged $F7E / $F7F read as "same"; a leftover CTCSS word kept; YSF never has
    one; flash across a reboot; codeplug_set_channel refuses RX Any + same and takes RX Any + TX. Without the
    switch: what Classic reads.
  - `test_p25_mode2.c` again with the switch: 12 NAC cases with the TX NAC, saved as 0xA5 with it.
  - `tests/plus/test_p25nac_worker.c`: the actual channel worker transmits (fake modem and microphone). Our framer
    receives every frame: HDU, LDU1 / LDU2 and the terminator all carry the TX NAC, and the LDU1 link control carries
    the talkgroup and the ID. Cases: RX $293 / TX $659, RX Any / TX $659, the same NAC, no TX NAC call (search /
    trunk), TX $000. The receive filter stays the RX NAC.
  - `tests/plus/test_p25nac_radio.inc`: the real radio core after the Classic suite, with the VFO modes built in. The
    receiver gets the RX NAC and the worker the TX NAC; PTT arms for RX $293 / TX $659 and for RX Any / TX $659. Any +
    same is refused (TXDENY_MODE, or RX_ONLY), and so are no talkgroup / no ID. A saved TX NAC edit restarts the
    receiver with the new TX NAC. The VFO: vfox_fix's rule, never Any, the C..F slots round trip, Copy to VFO, YSF
    clears it.
  - `tests/plus/test_ui_p25nac.c`: 33 flows in the upstream simulator. Channel editor: the rows, TX NAC hex /
    digits / decimal (from Same as RX the first # is decimal, as on the RX NAC at Any; from a value # # ) / back to
    Same / 3966, saved and reopened, RX NAC hex / decimal / Any; RX Any then TX NAC (TX on), saved, back to Same (RX
    only); TX NAC then RX Any (keeps TX); TG Any stays RX only; YSF hides the row. VFO settings: the row, the TX
    rule, Home "NACAny>659 TG99" / "NAC293>659 TG99" / no ">" when the same, the unit ID row below, Save as new
    channel with it, YSF clears it; C's own VFO in multi-watch.
  - The radio suite above also runs the Classic, multi-watch and VFO radio suites again with the switch built in.

  Radio rows NX1-NX8.
- [built, switch off by default] YSF transmit, Voice FR / VW (`CONFIG_YSF_TX`, `prepare_ysf_tx`, docs/ysf-nxdn-tx.md;
  round 3 item 19; parallel job "ysftx"). Feasibility first: YSF VW feasible (the native modem's 4800 sym/s stream is
  payload-agnostic, YSF uses P25's dibit map, VW voice is P25's IMBE codeword; the deviation is the DMR calibration,
  ~±1.94 kHz, between YSF normal ±2.7 and half ±1.35 kHz: the open radio question); YSF DN feasible on paper but not
  built (the stock AMBE+2 encoder inside a native TX session never ran, DN receive audio is unheard yet, a DN/VW
  channel setting would be needed); NXDN48 not feasible on the native modem (fixed 4800 sym/s, symbol doubling keeps
  DMR's deviation, ~1.85x NXDN48's) and the FM TX RAM route is unproven; NXDN96 possible in principle, not built.
  Built: a YSF channel whose record is not RX only transmits VW (header with CSD1 = "**********" + our callsign, the
  FN 0 / FT 1 sub-header with CSD3 and 2 IMBE frames, 5 IMBE frames a frame after it, terminator; DG-ID from the
  channel; Dev bit 0) through P25's live path (`ysf_live_run`: the same mic FIFO, encoder, blocks, preamble, sealing
  block, time-out, lease and drain); the callsign is the radio name's (as the CW beacon's), else PTT is refused
  ("Radio name must be a callsign", TXDENY_NO_CALL); all of P25's gates apply plus the 144-148 / 420-450 MHz rule P25 itself dropped on 2026-11-30 (inhibit, RX only, battery, busy lockout); without the switch a YSF channel is refused (TXDENY_MODE) and the worker refuses a YSF
  transmission. Also: YSF receive names the caller from a header (VW calls showed none). Switch off in the Plus
  preset until the owner approves on-air tests; `--feature YSF_TX=y` builds it: FLASH 788,512 -> 791,112 B (+2,600),
  RAM 208,472 -> 208,480 B (+8, the callsign); the default build (switch off) 788,784 B (+272: the header callsign on
  receive), RAM unchanged. Stacks: UI 368 B and radio 824 B free as before, p25-lab 912 -> 908 B. Host tests: test_ysf_tx.c (framing through our own receiver),
  test_ysf_tx_worker.c (the real worker with a fake modem and mic, encoder up to 18 ms a frame: the queue never
  under 4 blocks; built with and without the switch), test_ysftx_radio.inc (the radio core's gates, both builds),
  test_ysf_channel.c (both builds); tools/test_ysf_tx_ref.sh: 1,098 frames bit for bit as MMDVMHost encodes / reads
  them. Radio rows YT1-YT6.
- [built] APRS stations on the map (`CONFIG_MAP`, `prepare_mapnav`, docs/map.md "APRS stations, auto repeater,
  track"; owner's round 3 item 7; parallel job): Tools > Map draws upstream's own heard list (the APRS engine keeps 12
  stations with position, symbol and comment: **no copy, no ring**) as dots with the callsign from zoom 3 (the label
  grid: provinces, then stations, then districts). **0** picks the station nearest the map's centre, 0 again the next
  (walked by distance, round to the nearest; the pick is a callsign hash, so the list reordering as stations are heard
  does not move it); under the map "TA1ABC-9 2.8 km NE 3m ago"; **OK** the details "/> 376 m Hello mobile" (symbol,
  altitude, comment); **OK again** the APRS message composer to it (`CONFIG_APRS_MSG`, To filled in, Back returns to
  the map); **#** switches to the repeater pick, 0 back. The engine's station entry now keeps the altitude its parser
  already decodes (an int16 in the struct's tail padding: `sizeof` stays 64). Host tests test_mapnav.c (order, walk,
  wrap, a station gone, the comment), test_aprs_map.c (upstream's APRS radio suite again with it, the altitude through
  the engine's receive path, the pick over the engine's own list), test_ui_mapnav.c (map flows). Radio rows MN1-MN4.
- [built] Auto repeater (`CONFIG_AUTO_RPT`, `prepare_mapnav`; owner's round 3 item 8; parallel job): Tools > Auto
  repeater (tool 27, after Repeaters; Battery and the zone offer move one on), On / Off, RAM only (Off at power on).
  With a GPS fix, at most every 30 s, the nearest FM repeater (DMR on a DMR channel) of the built-in table with RX and
  TX in the radio's bands; the first is offered at once, another only when it is **20 % and more than 2 km nearer**
  than the one offered before (or the channel's mode changed); never twice the same one in a row, none for the one
  the radio is on. The offer is a banner over any screen for 8 s (a new banner kind): "Nearer: SIVRITEPE 145.700
  12.3 km NE" / "# tunes the VFO"; **#** tunes it through Tools > Repeaters' own tune (`ui_rpt_tune`: the same
  requests and checks) and goes Home; Back hides it; it waits while another banner is up or while transmitting. It
  never tunes without the key and never transmits. Host tests: test_mapnav.c (hysteresis over a synthetic table:
  first offer, pacing, no repeat, 20 % without 2 km and 2 km without 20 %, no flip-flop back, mode change, already
  tuned, no fix, no bands, off, ms wrap; mutation-checked), test_ui_mapnav.c (the row, on / off, the exact tune
  request sequence for DMR and FM, Back, no spam over 5 minutes, moving, waiting for a banner and for TX). Radio rows
  MN5-MN9.
- [built] Track on the map (`CONFIG_MAP_TRACK`, `prepare_mapnav`; owner's round 3 item 9; parallel job): with a GPS
  fix the last 48 positions (a point every 30 s once 50 m moved, as int16 offsets of 0.001 degree like the map data;
  the first point since a clear kept exactly) drawn as a dotted line in the TX colour. **9** "Back to start": the
  first point saved once as the waypoint START and Tools > Go-To opened on it; **7 held** clears the track (7 alone
  says so). RAM only. Host tests: test_mapnav.c (30 s / 50 m / cell rules, jitter on a cell edge, the wrap and its
  order, the start kept, out of range; drawn through the map renderer into a framebuffer: inside the view, clipped,
  dotted), test_ui_mapnav.c (points while moving, START once, Go-To, 7 / 7 held). Radio rows MN10-MN12.
  **All three**: FLASH 777,924 -> 783,100 B (+5,176), static RAM 208,072 -> 208,304 B (+232 of the 600 B budget:
  track ring 192 + 24, auto repeater 14, map pick 2); every task's deepest stack path unchanged (UI 368 B free, radio
  824). New files: integration/radiofoundry/map/mapnav.{c,h}, ui_mapnav.c; small additions to ui_map.c, rpt.c
  (`rpt_nearest_if`), ui_rpt.c (`ui_rpt_tune`), ui_aprsmsg.c (`ui_aprsmsg_compose_to`), nav.c (`nav_rename`),
  ui_goto.c (opened on a target).

- [built] Priority channel and temporary skip (`CONFIG_SCAN_PRIO`, `prepare_scanx`, integration/radiofoundry/scanx; owner's
  round 3 items 2 and 3; parallel job). **Upstream had both halves already, so they are completed, not duplicated**:
  its priority (`scan_cfg_t.priority`, only the debug link's `set.scan_priority` turns it on, no UI) revisits the zone
  scan's *start channel* after every 2 others; its nuisance delete (`scan_t.skip`, a bitmap of the zone's 80
  positions, or 8 VFO frequencies; cleared when the scan ends, RAM only) is # 1 while scanning. **Priority channel**:
  - Setting: Settings > Talk & listen > **Priority channel** (the last row): Off or the channel's number; OK takes the
    channel on view, OK again Off. Also # **5 Set as priority** while scanning (Priority off when on it) and the zone
    editor's channel actions (Zones > zone > # on a channel > **7 Set as priority**, 6 without zone sharing).
    **Stored** in `settings_t.unused_dmr_id`, an old own-ID override upstream ignores ("kept for the layout"): the
    record's layout and size stay upstream's. Format (`radio/scanprio.h`): channel number bits 0-10, the zone it was
    set from bits 16-22 (a hint), the tag 0x50 in bits 24-31; an old ID there (at most 24 bits, radioCoreTest writes
    1234567) or anything else reads as Off. With a channel set, upstream's start-channel revisits are off.
  - Zone scan: the priority channel is the next stop once it hasn't been on the receiver for **2 s**
    (`SCANPRIO_EVERY_MS`), then every 2 s: one stop with the scan's own dwell, probe, hold and wait, so a signal there
    holds it exactly as a scan stop. It may be in another zone (the stop reads that zone, as dual watch does for a
    channel of another zone; the next stop reads the scanned zone again; it is looked for in the scanned zone first,
    then in the zone it was set from). One of the scanned zone keeps its own turn (never fewer stops), and gets no
    extra stop when the sweep reaches it within 3 stops anyway.
  - **Look-back policy (decided)**: during a call (HOLD, also a probe) never; between overs (the resume wait after a
    signal) one look of one dwell when it and a dwell back fit in what is left of the wait (dual watch's rule for its
    own looks): a signal there holds the priority channel (the wait's channel is left), nothing: back to the wait,
    which ends when it would have (not lengthened). No look with the monitor key down, while transmitting (the radio
    core doesn't run the scan then), or while the native P25 receiver holds a channel (the radio core waits). PTT
    during a look talks on the wait's channel (the scan was still on its wait). Common radios' "look-back during a
    call" (a short audio gap every N s) is not done: it would cut the call heard.
  - Dual watch / multi-watch: the same every 2 s and between overs. A priority channel outside the ring is an extra
    stop (the ring's letter stays where it was and the ring goes on from the next; the ring's own wait looks are off
    while the receiver is on it); a priority letter of the ring takes over the wait on another letter at a look (a
    plain ring look only marks Busy). PTT always talks on the selected letter (dual watch's rule). Limits: the panes /
    rows don't name a call on a priority channel outside the ring (its audio plays; the strip says DUAL P); Home's
    "Ring 0.9 s" leaves the priority stops out; a radio with a second receiver (none in Plus) watches without priority.
  - P25 (and YSF) priority channel: the same take / give back as zone scan (`native_lab.c`, "P25 in a zone scan"), the
    second strong poll holds, the native receiver takes it in the hold. Host model (the zone scan model of
    test_zscan.inc, 60 single 2 s calls, receiver noise follows the carrier): zone of 16 (2.4 s round) caught 70 %
    with the P25 channel as priority (70 % without: the round is barely longer than 2 s; 67-70 % between runs); zone of 32 (4.8 s round)
    58 % against 32 %.
  - Marks: Home's channel number "12P" on the priority channel; the strip's word "SCAN P" / "DUAL P" while one is set.
  **Temporary skip**: **0** on Home while a zone or VFO scan has stopped (hold, probe, the wait) skips that channel
  (frequency) until the scan stops: toast "Skipped until the scan stops" (0 while it still steps: "Nothing to skip
  yet", nothing skipped; 0 is free there: Find has no channel 0 and no frequency starts with 0; without a scan 0 is
  Find's as before). Home's hint while scanning: "0 skip  # more  Back stop". # 1 still skips too. **# 4 Clear skips**
  (with the count) undoes every skip of this scan (`RSCAN_UNSKIP`), the priority channel's included. Skipping the
  priority channel ends its priority stops for this scan. Gone when the scan stops and at power off (RAM only). The
  P25 scan is the zone scan, so the same: a skip while the native receiver holds the P25 channel hands it back and
  the scan leaves it. Dual watch keeps upstream's rule (no skip: both channels were picked).
  RAM +88 B static (of the 150 B budget; the objects: radio core state 28 B and its copy of the setting 4, UI copy 4, toast 40, strip
  word 16, 92 B, some of it in alignment gaps), FLASH 788,512 -> 791,480 B (+2,968). Every task's deepest stack path unchanged (UI 368 B free, radio 832).
  Host tests: `tests/plus/test_scanx_radio.inc` (built as `test_radio_scanx` by `tools/test_classic.py`: upstream's
  radio suite, the Classic / Plus P25 suites, the zone scan model and multi-watch's run again first with it built in
  and no priority set; then the setting's word and the settings record across a boot, intervals in a zone scan of
  another zone's channel (2250 ms) and of the zone's own, Off adds nothing, a hit while stepping, between overs: no
  look in a call, the look's time and the wait not lengthened, a look that finds a signal, a reply after a look, PTT
  during a look; multi-watch: a channel outside the ring every 2250 ms with the ring in order, a hit there, a ring
  letter taking over the wait (Off: Busy only), no retune while transmitting; skip and Clear skips, skips gone at a
  scan stop, the priority channel's own skip; the P25 rates above, a skip while the native receiver holds the channel)
  and `tests/plus/test_ui_scanx.c` (upstream's UI flows first, failing exactly as without; then 18 flows: 0 at a stop,
  in the wait, while stepping, without a scan, the hint, # lists 5, # 1, # 4, # 5 and the marks, Priority off, the
  setting on / off, the zone editor, a power cycle, DUAL P). Radio rows PS1-PS9.

Round 3 "misc" job (owner's items 10, 11, 14, 15, 17b; 2026-11-19; parallel job, `tools/plus_misc.py` via
`prepare_misc`). All five together: FLASH 788,512 -> 803,940 B (+15,428: airfields 8.0 KB with their 4.2 KB table,
marine 2.6 KB, battery 2.5 KB, QSO log 1.2 KB, the Turkish strings and the hooks), static RAM 208,472 -> 208,784 B
(+312 of the 600 B budget: QSO marks and frequencies 104, battery history 112, the screens' state and toast texts 96);
every task's deepest stack path unchanged (UI 368 B free, radio 824, host link 608). Host tests: `tools/test_misc.py`
(run at the end of `tools/test_classic.py`).

- [built] Airfields (`CONFIG_AIRFIELDS`; needs AM_RX, APRS, VFO): Tools > Airfields (tool 28, after Auto repeater;
  Turkish "Havalimanları") lists the Turkish airfields **nearest first** from the position APRS uses
  (`aprs_position_now`: GPS, else the computer's, else the fixed one, as Tools > Repeaters), each "LTAC Esenboğa" and
  "26.0 km NE  TWR 118.100" (the tower, else the first frequency); without a position "No position: by code" and the
  table's order. Up / Down / the knob pick (round), OK the details: kind, distance and bearing in degrees, every
  frequency ("ATIS 123.600", "GND 121.900", "TWR 118.100", "APP 119.100"; ATIS, DEL, GND, RMP, TWR, APP, DEP, then
  others), an "8.33" mark on 8.33 kHz channel names, "AM, RX only", "Not for navigation"; OK on a frequency **tunes
  the VFO the way Tools > Air band does** (`radio_req_vfo(true)`, `radio_req_vfo_set`), toast "LTAC TWR 118.100: AM, RX
  only", Home: AM because the frequency is in the air band (`radio_am.h`), and receive only because the radio core
  refuses TX there whatever the VFO says (`radio_sm_tx_check`: TXDENY_AM); refused while transmitting. # opens the
  nearest one's details. **Data**: OurAirports (https://ourairports.com/data/, the daily dumps at
  https://davidmegginson.github.io/ourairports-data/ `airports.csv` and `airport-frequencies.csv`, downloaded
  2026-11-19 into `research-data/ourairports/`, git-ignored, SHA-256 pinned in `tools/airfields.py`). **Licence**: the
  ourairports-data repository is under the Unlicense (a public domain dedication; GitHub's licence field, checked
  2026-11-19); ourairports.com/data calls the data public domain with no guarantee of accuracy (that page itself could
  not be fetched on 2026-11-19: its TLS certificate had expired). Attribution kept anyway: "Airfield data: OurAirports
  (public domain)" (table header). Selection: `iso_country` TR, large and medium airports always (13 without a
  frequency in the data are listed with "No frequencies in the data"), small ones only with a usable frequency;
  heliports, closed fields, balloon / seaplane bases never. Frequencies: 118.000-136.990 MHz as channel names on the 25
  kHz grid or 8.33 kHz names (x.005, x.010, x.015, x.030, ...); an 8.33 kHz name tunes its grid point (121.580 ->
  121.575 MHz, x.010 -> +8.333 kHz, x.015 -> +16.667 kHz, rounded as `radio_am_step` does, so Up / Down on the 8.33
  step stays on the grid); refused and counted: 28 outside the band (military UHF, "25.125", a PMR 433 entry), off the
  grid, 1 duplicate; types normalised from their last word ("Gokcen TWR" -> TWR, "Clearance" -> DEL, "APP/DEP" -> APP).
  Result: 79 airfields, 188 frequencies, **4,228 B** (generator cap 12 KB). Committed table
  `integration/radiofoundry/air/airfield_data.{c,h}` (names ISO-8859-9 like the district table); `python3 -I
  tools/airfields.py --check` proves it is the pinned download's, `--list` prints it for review. Refresh: download the
  two files, update the pins and the date in `tools/airfields.py`, run it, review `--list`. Order without RAM: walked
  like Tools > Repeaters' (`air_next`), the key the squared equirectangular distance at the pair's middle latitude
  (integer, a 5 degree cosine table, no float): within 0.3 % of the great circle from five places across the country.
  Host tests: `tests/plus/test_airfield.c` (the shipped table's invariants and grid points; the order from Kızılay,
  Esenboğa, Taksim, Antalya and Van against a double precision great circle; walk forward and back, ranks; no
  position), the generator on a synthetic pair in `tools/test_misc.py` (selection, every refusal reason, types, names,
  pins refused, `--check`, the byte cap), UI flows in `tests/plus/test_ui_misc.c` (list, details, the exact requests
  `vfo:1 vfo_set:118675000`, an 8.33 kHz name -> 121575000, #, no position, no frequencies, refused while
  transmitting). Radio rows AF1-AF5.
- [built] Marine VHF (`CONFIG_MARINE`; needs VFO): Tools > Marine VHF (tool 29; "Deniz VHF") lists the international
  maritime mobile channels in channel order (01-28, 60-88, 87B, 88B), each with its ship / coast frequency ("157.100 /
  161.700" duplex, "156.800" one frequency, "156.300 / -" ships only) and its use ("Distress, calling" for 16 and "DSC
  data, no voice" for 70 in the warning colour, "Public corr., port", "Port ops, intership", "Intership only",
  "Intership, SAR" (06), "Bridge to bridge" (13), "On board, 1 W" (15, 17), "Navigation, 1 W" (75, 76), "AIS data, no
  voice"). Opens on 16; Up / Down / the knob (Left / Right ten on, on radios that have them), # back to 16. OK **listens**: the VFO on the coast
  station frequency (the ship one for the intership-only channels), FM, 25 kHz, no tones, simplex, through the requests
  Tools > Repeaters' tune uses (`radio_req_vfo_set`, `_mode`, `_bandwidth`, `_tone` RX and TX none, `_vfo_tx(0)`),
  toast "Ch 16 156.800: RX only", Home. 70 and AIS are never tuned ("Ch 70 is DSC data: not tuned for voice").
  **Table**: `integration/radiofoundry/marine/marine.c`, written from ITU Radio Regulations Appendix 18 (Rev. WRC-19;
  the table ITU-R M.1084 Annex 4 refers to): 57 channels plus AIS 1 / 2 (161.975 / 162.025 MHz, called 87B / 88B); a
  duplex channel's coast station sends 4.6 MHz above its ship station; 87 and 88 single frequency since WRC-12. Not
  listed: the four digit channels (1019, 2019 ...: one side of a duplex channel alone, in some countries "19A" /
  "19B"; their frequencies are the two shown), 2006 and national 12.5 kHz interleaved channels. **TX impossible**: the
  radio core refuses TX with the RX only refusal (`radio_sm_tx_check` -> TXDENY_RX_ONLY, the banner a channel's RX
  only flag gives) **while the VFO's RX or TX frequency is within 1.25 kHz of any ship or coast frequency of the
  table** (`marine_hz`). The rule is the frequency's, not a flag: the VFO has no stored RX only flag (its frequencies
  are kept in the settings, its RX only state is not), so a flag would be lost at power off; this way a VFO tuned here
  stays receive only after a TX split, a mode change, a power cycle, or when the frequency is typed by hand. A codeplug
  channel on such a frequency is the codeplug's business (not refused); 12.5 kHz beside a channel (156.8125) is not a
  table frequency. Placed after the air band check and after TX inhibit (TX inhibit is still reported first). Host
  tests: `tests/plus/test_marine.c` (Appendix 18's structure: 33 duplex 4.6 MHz apart, 22 one frequency, 4 ship only,
  every channel number's frequency, 16 / 70 / 06 / 13 / 22 / 28 / 60 / 87 / AIS, what listening tunes, `marine_hz`'s
  window), `tests/plus/test_marine_sm.inc` (the real radio state machine after upstream's whole radioCoreTest suite
  built with the rule: the screen's requests, every listenable channel and every table frequency refused with nothing
  keyed on a board that transmits 136-174 MHz, a split onto and away from a marine frequency, 156.8125 and 145.500
  keying, a codeplug channel on 156.800 keying, TX inhibit first, after a reboot still refused), UI flows (16, a
  duplex channel, 70 and AIS refused, the request sequence). Radio rows MV1-MV4.
- [built] QSO log (`CONFIG_QSO_LOG`; needs CALL_LOG, DMR): **\*** on a Recent row marks it as a QSO (a star before
  the row) or takes the mark away (toasts "Marked as QSO" / "QSO mark removed"); on Recent * no longer opens the quick
  settings (it still does everywhere else); hint "PTT talk  * QSO  # more". **Automatic mark**: a heard call is marked
  when we transmitted on the same frequency (the channel's RX frequency) within 60 s before or after it: any
  transmission the radio view shows as TX (FM and DMR; a P25 one as far as the native path shows it there: radio row
  QL2), and a DMR call we made (its own Recent entry); a mark the user set
  or removed is never changed again by the rule. Each entry also keeps the frequency it was heard (or made) on. The
  marks live beside Recent (`integration/radiofoundry/qso/qso_log.c`: three 32-bit masks, 20 frequencies;
  `ui_recent_t` unchanged) and move with recent_add's moves (the same station again moves up with its mark; a new one
  starts unmarked; the oldest drops out). **RAM only** (as Recent, gone at power off): no safe storage area was looked
  for or invented. **Debug link (read only)**: `0x21 [14]` returns the history. Every change to Recent in the UI task
  happens between `qso_log_begin` / `qso_log_end` (one sequence word; also the * key and the UI's reset), the host
  link task copies only while none is under way and tries again a tick later (4 tries, then "unavailable"). Reply
  (little endian; the status byte first as every 0x21 reply: 0x00 OK, else DL_ST_UNAVAILABLE and nothing more):

  | Offset | Bytes | Field |
  |---|---|---|
  | 0 | 1 | status (0 = OK) |
  | 1 | 1 | version (1) |
  | 2 | 1 | n, entries that follow (0..20), newest first |
  | 3 | 4 | the radio's uptime now, ms (wall time = the PC's time now - age) |
  | 7 | 4 | the automatic mark's window, s (60) |
  | 11 + 36 k | 4 | entry k: age, ms (uptime now - the call's last time) |
  | +4 | 1 | mode: 0 DMR, 2 P25, 3 YSF, 4 NXDN, 5 dPMR; FM caller ID 0x80 MDC1200, 0x81 MDC1200 emergency, 0x82 FleetSync, 0x83 DTMF |
  | +5 | 1 | flags: 0x01 a call we made (DMR), 0x02 to a talkgroup, 0x04 QSO, 0x08 the mark (or its absence) is the user's, 0x10 encrypted, 0x20 P25 emergency, 0x40 a DMR private call to us |
  | +6 | 2 | P25 NAC (12 bits), NXDN RAN, dPMR colour code; 0 otherwise |
  | +8 | 4 | source: DMR / P25 / NXDN / dPMR ID (a call we made: our ID), MDC / FleetSync unit; YSF 0 |
  | +12 | 4 | destination: talkgroup or called ID (FleetSync fleet) |
  | +16 | 4 | frequency, Hz (the channel's RX frequency when the entry was made; 0 not known) |
  | +20 | 16 | name: the caller's name or callsign as the radio shows it (codeplug contact, ID database "TA1ABC Ahmet", YSF callsign, DTMF digits), NUL padded, not terminated when 16 long; ASCII / ISO-8859-9 |

  At most 11 + 20 x 36 = 731 bytes. Host tests: `tests/plus/test_qso.c` (the moves with ui_app.c's recent_add and the
  hooks, the mark following its entry, a dropped one not passing its mark on, the automatic mark before / after / not
  on another frequency / not past 60 s / a DMR call we made / the user's choice kept, the export byte for byte, a full
  list in one reply, refused while a change is under way, too small a buffer), the UI flow (* on Recent, the export
  after it, * elsewhere still the quick settings). The PC app's export is another job's. Radio rows QL1-QL4.
- [built, **removed from the Plus build in the next version**: `CONFIG_BATT_GRAPH=n` in `build_radiofoundry.py`, to free program flash (measured: battgraph.o 1,154 B + ui_battgraph.o 1,296 B flash, 112 B RAM, see the build for the exact change); the owner never used it; the source and hooks stay, `y` brings it back. Tools > Battery stays and opens upstream's battery page (`SCR_INFO`, `INFO_BATTERY`); the status bar battery icon and percentage are untouched; no tool numbers move] Battery graph and time left (`CONFIG_BATT_GRAPH`): Tools > Battery (tool 41 since Tools > ISS; it was 30 when added and stays the last tool, "Pil") on a radio with a
  battery opens a page with the charge level and voltage ("84%  7.90 V"), "Time left: 4 h 20 min" or "Time left: --"
  with why ("Collecting: needs 30 min", "Charging", "Not steady"), and the last 3.2 hours as a line graph (scaled to its
  own range, 0.2 V at least; labels top and bottom; "-3.2 h" ... "now"); a radio that measures its supply keeps
  upstream's Supply page. **History**: one sample every 2 minutes, the mean of the voltage readings in those 2 minutes
  (one a second at most, `radio_view_t.battery_mv`, which the radio core reads once a second and not right after TX),
  one byte each in 10 mV steps above 6.00 V (6.01-8.55 V), 96 samples in a ring (3.2 h), taken in the UI task's tick
  whatever screen is open. **Estimate** (integer and Q8 fixed point, only when the page draws): a least squares line
  through the newest samples back to 60 minutes or back to a rise of 30 mV or more between two samples (a charger:
  only the discharge after it counts), at least 30 minutes of them; the line's level now down to the empty level (the
  DM-32's 0 %, 6.40 V) at its slope. "--" while that is not known: under 30 minutes since the start or the last rise,
  rising now or a line that does not fall, or readings more than 30 mV RMS around the line (a load that keeps
  changing). Linear: the Li-ion knee near empty makes the last part go faster than shown. RAM only (the history starts
  again at power on). Host tests: `tests/plus/test_battgraph.c` (the 2 minute means, one reading a second, a gap, the
  byte limits, the ring; straight discharges of 100 / 300 / 200 mV an hour with and without noise against the exact
  time, a slow one, already empty, charging, a charge in the middle, a changing load, a sawtooth over the RMS limit),
  the UI flow (collecting, the graph, "4 h" on a falling voltage, "Charging" when it rises). Radio rows BG1-BG3.
- [built] PC live panel, firmware side (`CONFIG_PC_LIVE`): two read-only additions for the PC app's live panel.
  (1) **Debug link `0x21 [13]`**: the spectrum sweep while Tools > Spectrum runs one, else status DL_ST_UNAVAILABLE
  only. It never starts a sweep or retunes: `spectrum_export` (spectrum.c) copies the engine's state under its
  sequence word straight into the reply, **without counting as a read** (`spectrum_snapshot` does `reads++`, which keeps
  the sweep alive; a PC asking must not keep one alive that the screen left: the sweep still stops 3 s after its
  screen was left) and without a copy of the view on the host task's stack; tried again a tick later while the radio
  task was writing (4 tries). Reply (little endian):

  | Offset | Bytes | Field |
  |---|---|---|
  | 0 | 1 | status (0 = OK) |
  | 1 | 1 | version (1) |
  | 2 | 1 | on (1) |
  | 3 | 1 | points (32, or 64 from a 1 MHz span) |
  | 4 | 1 | hit: the close call's point, 0xFF none |
  | 5 | 4 | center_hz |
  | 9 | 4 | step_hz (point i is at center + (i - points / 2) x step) |
  | 13 | 4 | sweeps completed since the start |
  | 17 | 2 | floor_dbm (int16, the median of the last full sweep) |
  | 19 | 2 | hit_dbm (int16, 0 without a hit) |
  | 21 + 2 i | 2 | dbm[i] (int16; 0 = not read yet in the first sweep; "unknown" readings are stored as -140) |

  At most 21 + 128 = 149 bytes. (2) **GET_VIEW** core section: a new key `plus_mode=am|dpmr|nxdn|ysf|p25|dmr|fm`, the
  mode really received: `am` whenever the radio receives in AM (the air band, `radio_view_t.am`), else the channel's
  (or VFO's) mode as `mode=` names it. A new key does not change the view's version (`debuglink_view.c`: "keys are
  stable (DL_VIEW_VERSION is bumped when one changes meaning or goes away); new keys may appear anywhere in a section"),
  so `view=` stays as it was. Host test: `tests/plus/test_spectrum_export.c` (the bytes of a sweep with a hit, no hit,
  nothing yet, too small a buffer; a PC asking every 100 ms does not stop the idle stop after 3 s, the screen's
  snapshots do; stopped stays stopped). Radio rows PL1-PL2.
- [built] CW decoder and CW practice (`CONFIG_CW_RX`, `prepare_cw_rx`; owner's round 3 item 6; parallel job; needs
  MSG_RX; receive and local sound only). **Tools > CW decoder** (tool 38; All digital search and ISS came after it later) decodes Morse sent as a
  keyed **audio tone** (MCW: a CW ID, a beacon, a practice net) on the FM or AM channel in use. **Limit**: FM and AM
  have no BFO, so a plain CW carrier (A1A, as on HF) gives no tone to decode (on FM it only quiets the noise); the tone
  must lie within 400-1000 Hz. The screen: "18 WPM  712 Hz" and a mark lamp, a status line ("Listening: MCW tone
  400-1000 Hz", "Decoding", "CW: tune an FM or AM channel", "Waiting for receive audio"), then the text as lines that
  scroll up, newest at the bottom (the last 160 characters, RAM only; characters are numbered from power-on so a line
  keeps its characters as the ring moves: a word may break at a line's end). OK clears, # opens CW practice, Back
  leaves. **Runs only while the screen is on top**, through the pager's code (`radio_msg_want` RADIO_MSG_CW = 6;
  fmdec's tone finder / SelCall are 4 / 5): on an FM channel FM caller ID's audio (`radio_msg_audio`; the normal
  receive path, not the flat one: MCW is a voice band tone, so the speaker sounds as usual), on an AM channel the
  receive ring itself as ACARS does (`acars_service`; FM <-> AM on the same frequency restarts it on the other path);
  FM caller ID Off in Settings still lends its ring (`radio_msg_wants_fm`). DSP (integer, `integration/radiofoundry/cw/
  cwdec.c`, a 16 ms block of 128 samples at a time): 25 Goertzel bins 400-1000 Hz, 25 Hz apart (Q12 coefficients, the
  block shifted to +-1023 so nothing overflows); a block is a tone when its peak stands 12 times over the mean of the
  bins 100 Hz and more away, and counts only beside another tone block on the same bin (a tone holds still, a voice's
  harmonics don't): the gate then stays open 3 s; the tone from the averaged power shape by a parabola (to 1-2 Hz,
  drift followed block by block; a lone block elsewhere never moves it). The block mixed down by the tone (64-entry
  sine), I/Q through two one-pole low passes (2 ms each from 15 WPM up, 4 ms below, 8 ms below 8 WPM), the magnitude
  once a millisecond, keyed one block late so the gate and tone are known first. Adaptive threshold: mark level
  (fast up, follows marks down, sinks towards the space level over 6 dots so a mark after a fade still keys), space
  level (spaces only, never the start of a mark); key down above half way, up below 3/8, never within 3x / 2x the
  space level (where the noise's envelope rarely reaches); a change must hold a quarter dot (3-15 ms). Timing 5-40
  WPM: the last 8 marks split by 2-means into dots and dashes (else the running averages), the averages kept 2-4.5
  apart; the unit is half the dash-dot difference, so a keyer's weight cancels and is added back to each space;
  character end at 2 units, word space at 5 units or between the two kinds of long gap when the recent ones show both
  (Farnsworth spacing: 1.5 x their mean when all are 4.5-6.5 units). A transmission's start (and after the gate
  closes or a pause of more than 14 units) is **learned**: marks and spaces kept (40) until the marks split and three
  character gaps have come, then decoded with that speed, so the first characters (a short CW ID) come out right; the
  first ones appear together. ITU-R M.1677-1 letters, figures and punctuation; prosigns <AR> <KN> <SK> <AS> <KA> <VE>
  <BK> <CL> <SOS> <HH> (7+ dots), BT as "="; unknown "*". CPU about 1 % of the core while the screen listens.
  **CW practice** (# on the decoder): Koch method (G4FON / LCWO order, 41 characters, KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?
  47C1D60X): Groups (five) or Characters (one at a time), from the first n (2-41; the newest drawn a third of the time
  and more), Speed 5-40 WPM, Tone 400-1000 Hz in 50 Hz steps (Up / Down pick, Left / Right change; RAM only). OK plays;
  the answer is typed with the radio's keypad letters as its text entry has them (a **simplified own entry**, not the
  APRS composer's screen: 2 ABC ... 9 WXYZ cycling within 1 s then the digit, a held key its digit, 1 . , ? / = 1,
  0 0; Right ends a letter, Left / Back delete); OK checks: characters right = sent less the edit distance (wrong,
  missed, extra), "Right: KMURE" / "Sent: KMURE" (Characters mode adds its dots and dashes), "Score 12/15  80 %";
  Characters mode plays the next a second after the check; OK held plays it again (* stays the radio's quick
  settings), # zeroes the score. **Sound path, local only**: the radio has no local-only sidetone (the CW ID / beacon
  keyer's tone is the FM modulator's `tx_tone`, sounding only while transmitting), so the practice is "listen, then
  answer" with **the beep generator the key beeps use**, made sample exact: `beep.c` gained BEEP_MORSE, whose segments
  come from a text set with `beep_set_morse` (each element faded 2 ms as any beep), at the key beep level (50 when key
  beeps are off). The page hands the text to the radio task (`radio/cw_train.h`, a sequence lock); the radio task's
  poll plays it with `beep_play` and nothing else: no `tx()`, no PTT, no `tx_tone()`; while the radio transmits (or is
  a hotspot) the request is refused ("Not while transmitting"); key beeps are left out while it plays (they would cut
  it). Cost: FLASH 821,508 -> 831,520 B (+10,012), static RAM 209,744 -> 210,096 B (+352 of the 400 B budget: text ring
  160 + info and counters ~30, practice page ~95, the hand-over ~24, beep Morse ~35); the decoder (cwdec_t, ~640 B)
  from the RTOS heap while its screen is open; every task's deepest stack path unchanged (UI 368 B free, radio 832,
  audio 1,616). Host tests: tests/plus/test_cwdec.c (own keyer and table: random text 5 / 12 / 20 / 30 WPM, and 8, 35,
  each with 15 % element jitter at 6 dB SNR, heavy (+0.3) and light (-0.25) weight, fading -14 dB at 18 dB (trough +4
  dB), -6 dB flutter, tone drift 0.6-2.5 Hz/s, tones 400-1000 Hz, Farnsworth gaps, everything at once: CER 0-0.6 %
  over three texts each, limit 2 %; CER by SNR at 20 WPM: 0 % to +4 dB, 2 % at +1 dB, 56 % at -2 dB; prosigns in a QSO;
  speed changes 15->30, 30->12 (1 s pause), 25->8, 8->25 (gate closed); a lone CW ID; no text from 60 s of noise or a
  held tone; the radio glue), tests/plus/test_cw_train.c (Koch draw, score, timing, hand-over; BEEP_MORSE's PCM: every
  mark and gap within 2 samples of its units at 5-40 WPM, decoded back, mixed into voice, cut to 12, replaced),
  tests/plus/test_cw_radio.inc (upstream's radio suite again with it built in, then the practice through the real
  radio core and beep stream: decoded and timed to the sample, 24 groups at 5-40 WPM and 400-1000 Hz, **no TX request
  of any kind**: no tx(), no FM TX tone or keying, no DTMF, no PTT, never RS_TX; refused while transmitting; key beeps
  left out; level 0), tests/plus/test_ui_cw.c (Tools entry, the screens, the decoder wanted only while on top, every
  key, scrolling, refusal, layout; sim TX count 0). Radio rows CW1-CW10.

Queued by the owner (2026-11-18), with the feasibility notes from the discussion:

- [built, radio check DT1-DT8: "DMR Tier III trunk following" above] DMR Tier I / II / III. Tier I (446 MHz
  direct) and Tier II (repeaters, two slots) are upstream's DMR and work now. Tier III: receive-only trunk following
  (decode the control channel's CSBK grants, follow the voice channel, return) is the part a radio can do;
  transmitting on a trunked system needs registration and is out. Mainly useful where such a system may lawfully be
  heard.
- [built, radio check TK1-TK8: "P25 Phase 1 trunk following" above] P25 Phase 1 trunk following: the native P25
  receiver already decodes the 4800 Bd C4FM; add TSBK decoding
  on the control channel (IDEN_UP for the channel plan, group voice grants), follow a grant to its voice channel,
  return at the end. Receive only. Phase 2 (TDMA, H-DQPSK 6000 sym/s) is not possible on this hardware.
- [built except TLE loading on the radio: "Satellites" and "ISS APRS digipeater" above] Satellite mode: pass prediction from TLEs (SGP4, fixed point or soft float, offline) with the GPS position,
  next passes for ISS / FM birds, live Doppler correction of RX/TX during a pass, the ISS APRS digipeater 145.825.
  TLE entry: typed, or loaded over the cable (no network on the radio).
- [built, radio check SV1-SV7: "SSTV receive" above] SSTV receive (Robot 36 / PD120 from the ISS, FM audio at
  8 kHz): image drawn into the 4-bit palette framebuffer (grey levels or a coarse palette); RAM for one line at a
  time. Done as Tools > SSTV (`CONFIG_SSTV`, third round above): 12 modes, VIS or line sync start, slant fitted,
  12 dithered colours, the lines in progress only.
- [built, radio check M4-M6] ACARS on the air band (131.550 etc., AM audio, 2400 bit/s MSK on 1200/2400 Hz):
  message list. Done as Tools > ACARS (`CONFIG_MSG_RX`, third round above). AM audio reaches the CPU through the
  same HR_C7000 RX RAM path as FM when the receive ring runs (the FD6818's AF output feeds the HR_C7000 whatever
  its type); unverified on the radio, as are the BCS variant and the bit/tone mapping (the decoder tries all four).
- [built, radio check M1-M3] POCSAG (512/1200/2400 Bd FSK on FM audio): pager message list. Done as Tools > Pager
  (`CONFIG_MSG_RX`); it hears FM caller ID's audio but needs its own DSP (NRZ, not FFSK), with the flat receive
  path while its screen is open.
- [built, radio test open] SFR on the radio: the channel editor's SFR rows (`CONFIG_SFR_EDIT`, third round above)
  set a one-frequency DMR channel's role (User, ERDM user, Repeater, Repeater ERDM style), its inbound slot and the
  ERDM outbound color code; the Codeplug Editor is no longer needed. Upstream marks standalone SFR experimental
  (host and SDR bench tested, not reliable end to end). The repeater roles transmit by themselves (unattended
  repeater: licence conditions apply); the user roles are ordinary talking. Radio rows SR1-SR6.
- [built, radio rows BR1-BR3] Name and public build (`tools/plus_brand.py`, `prepare_brand`; owner's request
  2026-11-19): "Name and public build" below.

Round 13 "ideas 1" (owner's items 23, 28, 30 and 33; parallel job, 2026-11-20; `tools/plus_fieldx.py`, our code in
integration/radiofoundry/fieldx/ installed into core/ui/). Host-tested, not yet on the radio (rows I23-*, I28-*,
I30-*, I33-* in plus-radio-test.md):

- [built] Search finds saved as channels (`CONFIG_FIND_SAVE`, item 23; needs ZONE_EDIT and P25_SEARCH or DMR_SEARCH).
  On Tools > P25 search and Tools > DMR search **#** saves every find into a new zone **"Bulunanlar N"** (N one more
  than the highest such zone; the name is not translated, it is codeplug data); **Save this one**: P25 search, Up /
  Down pick a find (the DMR screen's pick, new on P25) and OK; DMR search, OK held on a picked find (OK alone still
  tunes the VFO). It goes into the newest "Bulunanlar" zone, or a new one when there is none or it is full. **The
  writes are the zone editor's own**: `ui_svc_zone_edit` with ZONE_OP_NEW for the zone, then one ZONE_OP_ADD_NEW a
  find, the channel editor's "Copy here" path (a free channel number written and put at the zone's end in one storage
  job, checked before anything is written; the foreign codeplug question applies as to any edit). One step a UI tick
  (`ui_findsave.c`), the next only once the zone editor's queue is empty and the step is seen in the codeplug (the
  zone found again by its name: an index can move). A find already in that zone (same mode, RX frequency and NAC /
  colour code) is skipped; the zone's capacity (`codeplug_zone_capacity`), a codeplug with no free channel, no room
  for another zone and a refused write end the save with the count so far. Toasts: "Bulunanlar 2: 5 saved, 1 there",
  "Saved to / Already in Bulunanlar 2", "Zone full: 3 saved", "Codeplug full: 3 saved", "Stopped: 3 saved" (after the
  refusal's own toast), "No room for another zone", "Nothing found to save"; "Saving 3 of 8" on the search screen
  meanwhile, whose list stays as it was until the save has ended. Channels (`findsave.h`): named "P25 433.500" /
  "DMR 438.7125" (a fourth decimal only when needed), simplex on the frequency found, 12.5 kHz, the radio's power.
  **P25**: the NAC found (TX NAC Same as RX), Normal squelch (every talkgroup on that NAC: "TG Any"), the talkgroup
  heard kept as the TX talkgroup. **Rule for TX**: RX only unless a talkgroup was heard (the system's own, from a voice
  call's link control), our own P25 unit ID is known (the radio's default, `codeplug_p25_unit_id(0)`; the editor's
  Radio ID "Default"), the frequency is in 144-148 / 420-450 MHz (the channel editor's outside-band rule for saved channels, not a P25 TX rule) and in the radio's
  TX bands; never with NAC $F7E / $F7F. That is `codeplug_p25_valid`'s own rule (TX needs a talkgroup and an ID) made
  safe: a found system is not ours, and the source ID heard is the other radio's, never used as ours. **DMR**: the
  colour code found (Any when none was named), the one slot seen (Any when both or none), RX group list Any, no TX
  contact, always RX only (the search never learns a talkgroup we may use; pick a contact in the editor to talk).
  RAM: 54 B (the save's state 14, its toast 36, P25 search's pick 4); the zone and channel copies live on the UI
  stack only inside noinline readers, never with a zone_op_t (the UI task's deepest path is still upstream's).
  Not changed: the P25 search's find rows were already wider than the DM-32's 220 px safe area with the NAC in
  decimal ("433.5000 $1C8/456 TG655 1s ago": the end is cut on the screen); left for the screen's owner.
- [built] Find my friend (`CONFIG_NAV_FOLLOW`, item 28; needs NAV and APRS). **5** on Tools > Map's APRS station pick
  (0) or **OK** on Tools > APRS > Stations heard opens Go-To following that station: "Follow TA1ABC-9", the rose,
  distance and bearing, and "Heard 3m ago"; once a second the station is looked up in upstream's heard list (no copy)
  and a newer position taken, so the arrow moves live. Not heard for **10 minutes or more**: "STALE: heard 12m ago" in
  the warning colour, the last position kept (also when the station drops out of the 12-entry list); "No position
  from it yet" for one heard without a position. **Back** (toast "Following ended", Go-To closes), **Up / Down /
  the knob** (another target: the list again) or **OK** (a new waypoint) end it; Tools > Go-To opened any other way
  is not following. The age is the station's (any packet heard); a status packet without a position moves it but not
  the position. RAM: 28 B (one callsign, position and time, 24; the poll time, 4). `follow.c` (pure), `ui_goto.c`.
- [built] Locator calculator (`CONFIG_LOCATOR`, item 30; needs NAV and APRS_MSG, whose text entry it uses). **#** on
  Go-To opens the page; # there types a 4 or 6 character Maidenhead locator with the radio's text entry (titled
  "Locator"; keypad letters, a held digit is the digit; any case, written back as "KM69kw"); the page shows the
  centre's latitude / longitude ("39.9375 N  32.8750 E"), the distance and bearing from where we are
  (`aprs_position_now`: the GPS fix, else the computer's, else the fixed position, as Tools > Repeaters) and our own
  locator; **OK** saves the centre as a waypoint named after the locator (Go-To's list, RAM only); a bad one is
  refused ("Not a locator: like KM69 or KM69kw"). The existing locator code only goes from a position to a locator
  (Tools > Repeaters' `rpt_locator`, Tools > Position's grid page); the way back, locator to centre, is new
  (`locator.c`, integer 1e-7 degree) and encodes exactly as those do. RAM: 7 B (the text typed).
- [built] One-key SOS (`CONFIG_SOS_KEY`, item 33; needs KEY_ASSIGN). Settings > Keys offers **"SOS"** for a side
  key's press and long press (`KEYFN_SOS`, appended as value 17: stored values never move; input action `ACT_SOS`);
  **not assigned by default**. Tools > **SOS key** picks the actions: APRS SOS, DMR emergency, CW SOS (once), each
  On / Off, **RAM only, all off after power on** (no settings bit: the VFO / priority words are taken). The key opens
  a confirmation page listing the actions chosen ("Send SOS now?", "It TRANSMITS"); **OK** or **a long press of the
  same key** starts them (set on the press with the long press left at Default, the long press sends SOS too),
  **Back** cancels; with nothing chosen it says so and sends nothing. Like the emergency key it works with the keys
  locked (the page's OK is then locked; the key held confirms). The actions are the existing calls with all their
  gates, as the lone worker's: the CW beacon's "SOS SOS SOS DE <call>" once (`radio_req_cw_beacon`), `aprs_sos_set`
  (Tools > APRS > SOS: the Mic-E emergency position now and every 2 minutes), `ui_svc_emergency` (the emergency
  key's). **Order**: the CW beacon is cut by any other radio request and keys the channel out of DMR, so it goes
  first; the APRS SOS is turned on once the CW is on air (the engine waits for the channel), the DMR emergency once the
  CW message has ended; without CW both start at once. The page and toasts say what was sent or why not ("CW SOS
  sent", "CW SOS not sent: can't transmit here", "DMR emergency sent", "Not sent: needs a DMR channel", "SOS not
  sent: no position", "SOS not sent: APRS not ready"; each SOS position's own toast is the APRS page's). The key
  again while one runs offers **"Stop SOS?"** (OK or the key held): the CW cut, the emergency canceled, the APRS SOS
  off; what went out stays sent; an emergency or APRS SOS that was on before (the user's own, the lone worker's) is
  left alone. RAM: 17 B (`sos.c` 15, the page 2).
- Tests: tests/plus/test_findsave.c (names, the P25 / DMR rules, the TX rule's every condition, duplicates, zone
  names; with and without DMR_ANY), test_follow.c (update, other stations, kept position, the 10 minute edge, the
  millisecond wrap), test_locator.c (published centres JN58td, FN31pr, IO91wm, KM69kw, 4 characters, the corners,
  refusals; the encoder against a double precision reference over the world and back into the subsquare; nav_way's
  distance / bearing between centres within 0.5 % / 1 degree of a double great circle), test_sos.c (recording fakes:
  **nothing asked to transmit before sos_start, nor with every action off**; the order, once each, refusals and their
  events, Stop, the user's own left alone; with and without the CW beacon), test_sos_key.c (`keyassign.c`: appended
  value, both slots, the long press, a build without it reads Default), test_ui_fieldx.c (19 flows through the real
  UI in upstream's simulator with the real zone_edit.c: zones and channels as written, duplicates, zone full,
  codeplug full, no room for a zone; follow from the heard list and the map, live, stale, gone, the endings; the
  locator page, typing, centre, distance, waypoint, refusal; Tools > SOS key, nothing chosen, Back, OK, the key held,
  locked keys, Stop, a refusal), run by tools/test_fieldx.py from tools/test_classic.py.
- Cost (all four): FLASH 841,040 -> 852,472 B (+11,432, strings and Turkish included), static RAM 210,584 ->
  210,688 B (+104 of the 120 B budget: item 23 54, item 28 28, item 30 7, item 33 17, less alignment), every task's
  deepest stack path unchanged (UI 268 B free, radio 760, p25-lab 328).

Round 13 "ideas 2" (a static RAM reclaim, then owner's items 24, 26, 27, 29 and 34; parallel job, 2026-11-20;
`tools/plus_toolbox.py`, our code in integration/radiofoundry/common/ and integration/radiofoundry/toolbox/ installed
into core/ui/). Host-tested, not yet on the radio (rows RR13-*, I24-*, I26-*, I27-*, I29-*, I34-* in
plus-radio-test.md):

- [built] RAM reclaim, round 13. **One buffer for the six tool screens' copies** (`core/ui/ui_scratch.c`, a union of
  `spectrum_view_t` 280 B, `dmrs_view_t` 228, `p25s_view_t` 204, `dmrtk_view_t` 212, `p25tk_view_t` 184 and the
  pager / ACARS message page 184): each of Tools > Spectrum, DMR search, P25 search, DMR trunk, P25 trunk and the
  message page refills it at the start of its own draw and in its key handler (a fresh snapshot; the spectrum's OK
  now tunes to the hit of a fresh copy instead of the last draw's), and only the screen on top draws or gets keys.
  What must outlive a draw stays in each screen's own statics (span, range, the find picked, the page's scroll). The
  one reader outside its screen is the find save (`ui_findsave.c`, item 23), which reads the P25 / DMR search list
  frozen as the save began: `ui_scratch_take` / `ui_scratch_mine` name who filled the buffer last, the search screen
  keeps its frozen list only while it still owns it, and when another screen has taken it the save stops at the next
  find ("Stopped: n saved"; before the first step: "Stopped", no zone made); every channel already written is whole.
  **Debug log ring 1,024 -> 512 B** (`PLUS_DLOG_RING_BYTES`; about half a dozen lines between two reads of the debug
  link, `tools/plus_live.py` polls far more often). Heap and task stacks unchanged. Measured: static RAM 210,688 ->
  209,168 B (-1,520: the six copies' 1,292 B -> the union's 280 and its owner byte, about -1,010; the ring -512), **2,288 B free**; FLASH
  +168 B; every task's deepest stack path unchanged.
- [built] Heard list (`CONFIG_HEARD`, item 24; needs CALL_LOG). Tools > **Heard list** ("Duyulanlar"): every station
  heard on P25, DMR, YSF, NXDN and dPMR, one row each, newest first: "P25 77285" and "TG101 $659/1625 x12 3m" (the
  talkgroup or the unit called, the NAC / colour code / RAN, the calls, how long ago; the NAC, then the talkgroup
  left out where the row is too narrow). Entries merge by (mode, source, destination); a private call and another
  mode are other entries. Fed where Recent is fed (ui_app.c `recent_add`: every new call; while a DMR or P25 call goes
  on, `ui_heard_recent(.., false)`: its last-heard time, and another call only after 5 s of quiet), with the
  frequency and DMR's colour code / slot of the view it was heard on; calls we made and FM caller ID's kinds are not
  kept. 16 entries of 16 B (`heard.h`): 24-bit source and destination (a YSF callsign packed into those 48 bits as 8
  characters of 6 bits), an 8-bit saturating count, the frequency, 20-bit last-heard seconds (an entry older than
  about 6 days is dropped before that clock wraps) and the 12-bit NAC; the brief's 12 B had no room for both the
  talkgroup and the frequency Tune VFO needs. **OK** opens one: mode, destination and source, NAC / colour code and
  slot / RAN, frequency, calls, last heard; on a P25 or DMR one **OK tunes the VFO** (`CONFIG_VFO_MODES`: the VFO
  settings' own path, `radio_req_vfo(true)` then `ui_svc_vfo_apply`: the frequency, the mode, P25 NAC and talkgroup
  (Selective, the VFO's own rule; TX only as `vfox_fix` allows), DMR colour code and slot; a DMR talkgroup then becomes
  the talk target as the actions' Talk does, "Talking to TG 2620"). RAM only, empty after power on. RAM: 280 B (the
  list 260 with its count, the open row 16, the tick's view pointer 4).
- [built] Spectrum waterfall (`CONFIG_SPECTRUM_WF`, item 26; needs SPECTRUM). Tools > Spectrum shows the last 40
  finished sweeps under the bars (the bars take the upper 45 %), newest on top, each point's level above the sweep's
  floor in 3 dB steps (16 levels, 4 bits) drawn in the screen's own colours (background, line, idle, dim, RX, warning,
  TX; the 16-colour frame buffer has no room for a palette of its own); a new center or span starts the rows over.
  **\*** turns it off and on (a toast says so; RAM only, on at power on; `*` no longer opens quick settings on this
  screen, as on Recent). **Its 1,280 B buffer comes from the RTOS heap** while the screen is on top with the
  waterfall on: taken on entry (or with *), given back on Back, on OK (tune) and at the first UI tick with another
  screen on top (`ui_spectrum_wf_tick`), taken again when the screen is back on top (the rows start over). When the
  heap has no room the bars are drawn alone with "No room" (tried again at the next entry or *). Not the frame buffer:
  the screen is cleared at every redraw and toasts / banners are drawn over it, so the history cannot live there.
  **Heap**: the radio read `tasks.heap_min_free` 1,640 B with FM caller ID's 2 KB ring running (RR1, 2026-11-18),
  and the heap was enlarged by 2,048 B after that, so about 3.6 KB should stay free with the ring; the waterfall takes
  1,288 B with heap_4's header. During a sweep FM caller ID gives its ring back (radio_sm.c: `fmid && !spectrum_on()`,
  `radio_fmid_poll(false)` -> `ring_stop` -> `hrc_fm_rx_stop` frees it), unless APRS receive owns it (an FM channel
  on the APRS frequency: `aprs_poll`'s `fm_rx` is not gated by the sweep), so the worst case keeps the ring and
  still leaves about 2.3 KB. The pager / SSTV / CW decoders' heap blocks belong to their own screens and are not
  taken while the spectrum is on top. A host model of the whole RTOS heap would only repeat estimates; the radio row
  I26-3 reads `heap_min_free` with the waterfall open. RAM: 14 B (the ring's state and pointer, the switch, the
  no-room flag).
- [built] Coverage map (`CONFIG_MAP_COVERAGE`, item 27; needs MAP_TRACK). While the track records (a point every
  30 s once 50 m from the last), each point also keeps one byte, the signal of the channel or VFO in use when it was
  taken (`radio_view_t.rssi_dbm` + 141, clamped to -140 .. -1 dBm; 0 when the receiver gave no reading), in
  `ui_mapnav_cov[48]` beside the ring (the same slot: the track's head and n, `track_slot`). On Tools > Map **\***
  turns Coverage on / off (RAM only): every track point a dot in its signal's colour, on the S-meter scale of VHF /
  UHF (S9 = -93 dBm, 6 dB a unit): **green S7 and up (-105 dBm), yellow S5-S6 (-117 dBm and up), red weaker**, grey
  no reading; the legend "S7+ S5 <S5" in those colours under the map beside the scale. RAM: 49 B.
- [built] GPS dashboard (`CONFIG_GPS_DASH`, item 29; needs GPS). Tools > **GPS**: the speed large (km/h), the heading
  as one of 16 compass points and degrees (only from 3 km/h), the altitude, the trip distance and the top speed since
  the reset, the fix (2D / 3D) and the satellites used. **OK held** resets the trip and the top speed. The trip counts
  whatever screen is open (the GPS read once a second, `ui_gpsdash_tick`): a fix 25 m or more from the last counted
  point adds the straight way there (integer equirectangular distance), so standing still adds nothing; a step
  faster than 400 km/h is a jump (not counted, counting goes on from there); a GPS speed above 300 km/h is not the
  top speed. RAM only. RAM: 24 B (the trip meter 20, the poll time 4).
- [built, **removed from the Plus build in the next version**: `CONFIG_CLOCK_TOOLS=n` in `build_radiofoundry.py`, to free program flash (the 1.0.4 image was 1,964 B under the limit; measured: 2,716 B flash, 96 B RAM); the owner never used it; the source and hooks stay, `y` brings it back. Tools numbers do not shift (T_CLOCK keeps its index); a stored hold code for Clock fails `tool_shown` in `hold_load` and acts as None, its Settings > Keys row shows "None" and the picker steps over the Clock code] Clock tools (`CONFIG_CLOCK_TOOLS`, item 34). Tools > **Clock** ("Saat"), four rows (Up / Down): **Stopwatch**
  (OK start / stop, # a lap while it runs: the newest three laps with their own times; # while stopped: reset);
  **Countdown** (Left / Right or the knob set it while stopped, a minute a step, 10 s under a minute, held five steps,
  up to 99 min; OK start / stop); **Alarm** at a time of day, local (Left / Right a minute, held 10; OK on / off;
  one shot: off once it has rung); **UTC offset** (half an hour a step, +03:00 at first). The title shows the local
  time. **Time of day**: the board's RTC has no driver in upstream, so the clock is the GPS's UTC time (taken once a
  second while there is a fix; the receiver keeps the last fix's time after it is lost, so no time is taken then) run
  on by the millisecond clock; without a GPS time since power on the screen says "No clock: needs GPS" and the alarm
  cannot ring. The alarm rings when its minute begins (a clock moved on by up to 10 minutes at once still rings; a
  bigger jump does not, rather than ringing for a time that never was; the minute it was set in does not ring until
  the next day). **The countdown's end and the alarm sound and show a banner on any screen**, through the satellite
  pass alarm's own path in `ui_app_tick` (an info banner, or a toast over a banner that waits for the user; the
  backlight on): "Countdown done" with the TX time-out warning tone, "Alarm 07:30" with the scan hold tone. RAM only,
  all off at power on. RAM: 90 B (the state 56, its text 24, focus and times).
- Tests: tests/plus/test_toolbox.c (the heard list's merge, order, counting, the gap rule, saturation, the oldest
  dropped, expiry across the 20-bit clock, YSF callsigns; the waterfall's levels, colour slots, row ring and wrap, a
  new point count, no buffer; coverage's byte and its S-meter thresholds; the trip meter's still / moving / jump /
  outage / spike cases, the compass; the stopwatch and laps, the countdown's end once, the alarm's minute with the
  offset, jumps, the next day, no clock), test_ui_toolbox.c (10 flows through the real UI in upstream's simulator,
  tests/plus/ui_sim_toolbox.c: the six screens one on top of another and back, each from its own copy and none of
  another's text, the spectrum's OK after them; a find save stopped by another screen before and during it; the heard
  list from DMR calls and P25 / YSF entries, Tune VFO for DMR and P25, none for YSF; the waterfall's heap block
  counted through entry, *, another screen, Back and OK, its rows drawn, the allocation refused; coverage from moving
  GPS fixes with three signal levels, the legend; the GPS dashboard; the clock's stopwatch, the countdown's banner on
  Home, the alarm's on another screen from a running GPS time), run by tools/test_toolbox.py from
  tools/test_classic.py.
- Cost (step 2, all five): FLASH 852,640 -> 862,860 B (+10,220, strings and Turkish included), static RAM 209,168 ->
  209,672 B (+504 of the 600 B budget), **1,784 B free**; every task's deepest stack path unchanged (UI 268 B free,
  radio 760, p25-lab 328). The whole job: FLASH 852,472 -> 862,860 B, RAM 210,688 -> 209,672 B (768 -> 1,784 B free).

## DOTA Transfer (`CONFIG_DOTA`, ours; branch `dota`)

Radio-to-radio transfer of channels, zones, contacts and RX group lists over FM (AFSK 1200, CTCSS) or DMR (data
service). Design, owner's decisions and test plan: [dota.md](dota.md). Code in `integration/radiofoundry/dota/`,
hooks in `tools/plus_dota.py`, host tests in `tools/test_dota.py` (run from `tools/test_classic.py`).

Budget, measured after each phase 2 step (`--plus --stack-check --verify-rebuild`: zero warnings, forced rebuild
identical, every task inside its stack). Limits for the job: FLASH headroom >= 12 KB (<= 888,832 B of 901,120),
static RAM free >= 1,500 B (<= 209,956 B); from the rebase onto `ddm25` 3032f91 (CONFIG_HOME_FREQ, +344 B) on, the
owner relaxed the flash rule to >= 11,500 B free (<= 889,620 B).

| Step | What | FLASH B | RAM B | RAM free | Stacks: UI / radio free |
|---|---|---:|---:|---:|---|
| base | ddm25 at 1c391c7 | 864,036 | 209,672 | 1,784 | 268 / 760 |
| 0 | `audio_mux.c`'s APRS ring compiled out (`PLUS_AUDIO_MUX_NO_APRS`; the DM-32 reads APRS audio from its own AFSK receive path) | 863,704 (-332) | 207,616 (-2,056) | 3,840 | 268 / 760 |
| 1 | `CONFIG_DOTA`, the protocol (`dota_proto.c`: frames, manifest, both ends' ARQ). Built, not linked until the radio core calls it (object: 4,487 B text) | 863,704 (0) | 207,616 (0) | 3,840 | 268 / 760 |
| 2 | The records, format version 1 (`dota_rec.c`). Not linked yet (object: 2,560 B text) | 863,704 (0) | 207,616 (0) | 3,840 | 268 / 760 |
| 3 | The import (`dota_import.c`, `codeplug_dota.inc`: staging without in-use bits, one commit, undo); `codeplug_set_channel` gains a staging twin. Import not linked yet (object: 2,404 B text) | 863,760 (+56) | 207,616 (0) | 3,840 | 268 / 760 |
| 4-5 | The session (`dota.c`: preparation, windows, answers, FM over AX.25 and the AFSK path with `tx_more`, DMR over chained UDP, sounds), the radio core's side (`radio_dota.inc`: the session channel, PTT refused, requests held, keying), hooks in `aprs.c`, `dmrDataService.c`, `hrc_afsk.c`, `radio_dm32.c`, `beep.c`. `dota_buf` 1,740 B | 878,356 (+14,596) | 209,632 (+2,016) | 1,824 | 268 / 760 |
| 6 | Tools > DOTA Transfer and its picker (`ui_dota.c`: the form, questions, run page and PTT prompt as `ui_draw_list` pages), 43 Turkish entries, the PTT prompt's path. First measured at 892,012 B (over the limit); trimmed to fit: shorter texts and reused catalog strings, table-driven results, the power as a class, list pages instead of hand drawing. Flash headroom left: 12,580 B (292 B above the job's limit) | 888,540 (+10,184) | 209,648 (+16) | 1,808 | 216 / 760 |
| 7 | Docs: `dota.md` sections 13.1 (sound paths), 17 (the owner's answers), 19 (as built); radio rows D-* in `plus-radio-test.md` | 888,540 (0) | 209,648 (0) | 1,808 | 216 / 760 |
| 7b | Review: the stack check names the storage job and the session's transport calls (`plus_dota.STACK_EDGES`; the job's chain 1,988 B on the start task, 376 B free beyond the margin); singular / plural result texts with the counts where the language puts them; `radio_dota.inc` includes `hal_time.h`; host tests `test_dota_fm.c` (AFSK through audio, CTCSS, noise) and `test_dota_radio.inc` (the radio core) | 888,652 (+112) | 209,648 (0) | 1,808 | 196 / 760 |
| rebase | onto `ddm25` 3032f91 (beta.2 prep, README, CONFIG_HOME_FREQ: base now 864,380 B / 209,672 B, UI stack 268 free); DOTA's share unchanged (+24,616 B flash, -16 B RAM). DOTA's screens are lists and use none of Home's layout fields (`freq_y`). Free flash: 12,124 B | 888,996 | 209,656 | 1,800 | 196 / 760 |
| ux | Pairing without typing (owner): the frequency source row (Default 433.450 / Current channel / Last used / Manual), the tone from a short list, DMR CC 1 / TS 1 fixed and hidden. Public build (the owner's radio now): 810,388 B (+164), RAM 209,616 B (1,840 free); owner build below | 889,160 (+164) | 209,664 | 1,792 | 200 / 760 |

## Name and public build

The product's name on the radio is **DDM32 Plus**. The internal names stay (`CONFIG_*`, `--plus`, `prepare_*`, file
names, `dm32-plus-…` version string, `docs/plus*.md`).

| Where | What |
|---|---|
| Splash (`CONFIG_PLUS_ART`) | wordmark "DDM32 Plus" (`art/wordmark.txt`, 79x12, 158 px wide at 2x); under board and version, on the bottom line, **TA2DOU** in the tiny font, centred, in the mark's teal (mono: fg) |
| Settings > About | first line "DDM32 Plus · d0ukan · TA2DOU", then "Based on Open25-DM32 Classic" in place of Classic r13's "Firmware: Open25-DM32 Classic" and its issue tracker lines (a Plus image is not Classic; its bugs are not upstream's); "DDM32 Plus: GPL-3.0-or-later" right above upstream's "License: MIT, (c) 2026 Open25-DM32 contributors"; upstream's other lines unchanged ("Based on RadioFoundry", its MIT line, its authors and third-party list); with the repeater list, "Repeater data: RadioID.net, TRAC" ("sample" without a download) at the end |

Names and callsign live in `art.h` (`ART_PRODUCT`, `ART_AUTHOR`, `ART_CALLSIGN`) and are not translated; "Repeater
data: " is (Turkish "Röle verisi: "). Cost on the r13 base: +276 B flash, 0 B RAM (About's buffer is Classic r13's
688 B with the ID database; its text with every line, a 5-digit ID count and a 12-character release name: English
518 B, Turkish 540 B, the terminator included; on the r7 base it was +352 B flash, +16 B RAM). `tests/plus/test_art.c`
draws the whole boot screen (`splash_plus.c` on stand-ins,
`tests/plus/art_host_ui.h`) on 240x320, 160x128 and mono: callsign on the bottom line, centred within 1 px, inside
the panel, nothing else on its line, the footer and the art above it.

**Public build**: `python3 tools/build_radiofoundry.py --plus --public --stack-check --verify-rebuild` →
`build/dm32-p25-plus-public/` (logs `*-plus-public.log`; the owner's `dm32-p25-plus/` is never touched). The same
firmware with `CONFIG_ID_DB=n`: nothing generated from `research-data/user.csv` (RadioID.net users) is compiled, and
About has no "ID database" line. The repeater list ships (RadioID.net repeaters + the owner's TRAC list; since
1.1 in the public map pack `ddm32-ref-<version>.dpk` and, frequencies only, in the program-flash refusal set; TRAC
states no licence, the owner publishes it on his own responsibility: owner decision 2026-11-26, docs/mappack-design.md
H.5 option (b)). Guards:
`--public` needs `--plus` and refuses `--feature ID_DB=…`; `plus_brand.public_command` refuses a make command whose
last `CONFIG_ID_DB` is not `n`; after the link `plus_brand.public_audit` refuses an ELF holding any `iddb_*` symbol
(manifest: `public_enabled`, `audits.public_id_db_absent`). `make test` runs `tools/plus_brand.py --self-test`:
the refusals on made-up inputs, and the tree's public ELF when there is one. 2026-11-19: owner build 833,956 B flash,
210,152 B RAM; public 755,184 B flash, 210,104 B RAM (the 78 KB table and its About line gone). 2026-11-20 on the
r13 base: owner build 841,040 B flash, 210,584 B RAM (872 B free), bin sha256 `9d1daa59…58ce`; public 762,264 B
flash, 210,536 B RAM, bin sha256 `ff6b2606…68cd`; both zero warnings, forced rebuild identical, stack check ok.

**Codec and private data** (checked 2026-11-19 on both r7-based images, read only; the r13 numbers below): the build never opens
`research/originals` (only `--with-local-stock` would, and Plus never uses it; manifest `codec_slot`: "reserved; no
stock AMBE merged") nor `backups/`. The linker's FLASH region ends at `__codec_slot` (0x030E8000), the image ends at
0x030D79A4 (public 0x030C45F0), and `tools/install_plus.py` writes only sectors below 0xE8000; the codec in the slot is
the radio's own, put there by the Firmware Utility. Byte search: every 32-byte window of the stock codec code (047
and 049, 83,456 B) at every 4 bytes: none in either image; of its tables (12,152 B): 57 windows, all one 256-byte
stretch that equals our IMBE codec's `cos_table` (open-source `imbe_vocoder` `math_sub.cc`, a Q15 cosine table both
carry); every 32-byte window of the backup's data chip (calibration, codeplug): none. On the r13 base (2026-11-20, map
and size only, the byte search not repeated): `__codec_slot` still 0x030E8000, the image ends at 0x030D9550 (public
0x030C6198), `__codec_*` symbols as `tools/install_plus.py` expects.

## Round 14 APRS job (branch `r14-aprs`, ROADMAP rows 47 and 49)

Owner items of 2026-11-20 (feasibility and costs in `docs/r14.md` on branch `r14`), one commit each, on top of item
48 (`r14-48`, cherry-picked). Patches in `tools/plus_aprs.py` (called last from `plus_features.prepare`), host tests
in `tools/test_aprsx.py` (run by `tools/test_classic.py`), Turkish in `tr.po`'s last block.

**Item 47, Mic-E beacons (`CONFIG_APRS_MICE`, needs `APRS_MSG`).** Settings gets an **APRS** group (the owner chose
Settings over Tools > APRS; it is the 11th group, after Advanced and without a digit, so upstream's flows that open
the others by their digits stay as they are): "Beacon format" Standard / Mic-E and, only while Mic-E is chosen,
"Mic-E message" Off duty / En route / In service / Returning / Committed / Special / Priority (M0-M6; Turkish Görev
dışı, Yolda, Hizmette, Dönüyor, Görevde, Özel, Öncelikli). Turning Mic-E on starts at En route (the owner's default)
or the message chosen before. Emergency is not offered: it stays the SOS's (`aprs_sos_set`). The engine
(`build_beacon` in `aprs.c`) builds the beacon with the existing encoder `aprs_mice_build` (the SOS's) from the same
position, speed, course, altitude, symbol and codeplug comment, and queues it to the Mic-E destination
(`queue_frame_to`); every beacon that goes through `build_beacon` follows the setting: "Send position now", the
interval, SmartBeaconing, after PTT, boot, distance and the ISS digipeater shot. The APRS-IS copy (`own_to_is`) gets
the same destination ("CALL>TY0S5P,TCPIP*:`..."). Messages, acks, status and DMR positions are unchanged. Stored in
three spare bits the older firmware masks off (`settings_aprs_mice`: `aprs_flags2` bits 6-7, `aprs_misc` bit 7; 0 =
standard, 1..7 = M0..M6), taken and saved with the other APRS settings (`aprs_set_cfg`, which turns anything past M6
into the standard format). The Settings rows read and write through two light engine calls (`aprs_mice`,
`aprs_set_mice`: no copy of the configuration on the UI task's stack; going through `ui_svc_aprs_set_cfg` first cost
156 B of the UI stack's 196 B in the stack check). Position ambiguity does not apply to Mic-E beacons. Cost (public
build, on item 48): +824 B flash, +16 B static RAM (the beacon's destination, the configuration byte); stacks
unchanged (UI 196 B free).

Tests: `tests/plus/test_aprs_mice.c` runs upstream's `aprsRadioTest` with it built in (all pass: the standard format
stays the default), then 1,610 encoder round trips through the engine's own parser (every message M0-M6 over latitudes
and longitudes in all four quadrants and every band of the Mic-E longitude code, the poles and 179 59.99, speeds
0-799 kn with the shifted codes and >799, courses 1-360 and unknown, altitudes, comments: destination and information
field decode back), the beacons on the air through the fake radio decoded back (manual for each message, automatic
every 60 s, SmartBeaconing from moving host NMEA with speed and course, the APRS-IS line), and the setting stored and
read back with the neighbouring APRS bits intact. UI: Settings > APRS in English and Turkish with the layout check.

**Item 49, the APRS station page (`CONFIG_APRS_STATION`, needs `APRS_RX`, `MAP` and `NAV_FOLLOW`).** Tools > APRS >
Stations heard: OK opens the station's page (`integration/radiofoundry/aprsx/ui_aprsx.c`, `SCR_APRS_STATION`; the
list's hint "OK details  Back"; before, OK started Go-To, which is now one key on the page). Lines, cut to the
240 px screen: the callsign (medium font); the symbol by name and its two characters with the distance and direction
from our GPS position ("Car /> 2.8 km NE"; "No GPS fix" / "No position heard" otherwise); the position in degrees
and the Maidenhead locator (`loc_encode`, CONFIG_LOCATOR); altitude, speed in km/h and heading as a compass point when
the station sent them; its comment without the "/A=" altitude (`mapnav_comment`); "Heard: 3m ago" and "Direct
(or Via digi), 5 packets"; under a line, the message we sent it last ("> QSL (delivered)": the composer's addressee
and text, the engine's sending / delivered / not delivered) and its messages in our inbox ("< text", unread ones in
the warning colour, newest first, as many as fit; another station's are not shown), or "No messages with it".
Symbol names (Turkish in `tr.po`): APRS101 appendix 2's common primary-table symbols (police, digipeater, gateway,
aircraft, house, motorcycle, car, balloon, camper, bus, helicopter, boat, person, weather, ambulance, bicycle, fire
truck, hospital, jeep, truck, laptop, repeater, van); on the alternate table or with an overlay only digipeater,
gateway, house, car and weather keep their name; others show the two characters only. Keys: OK Go-To follows the
station (`ui_follow_start`, as the list's OK did; Back returns to the page); 0 opens Tools > Map centred on it at zoom
6 or closer with it picked and its details under the map (`ui_map_show_station` in `ui_map.c`; Back steps out of the
details, the pick, then the map); # the composer to it (CONFIG_APRS_MSG); Up / Down the station before / after it in
the list (round). The page names its station by the callsign's hash (2 B) and looks it up in the engine's list at each
draw (no copy kept); one that drops out of the list shows "Not heard any more" and its keys do nothing. Drawn again
once a second (`ui_aprsx_tick` in `ui_app.c`) so the age moves on. Its working copies (the station, one inbox
message, two 48-character lines) live in the tool screens' shared buffer (`ui_scratch.h`, `UI_SCRATCH_APRSX`; it is
larger already), so the page costs 7 B of static RAM (the hash, the tick, the map's centring flag) and nothing of
the UI stack beyond what the stack check already counted. Cost (public build, on item 47): +3,124 B flash (the page,
its texts and the 23 symbol names in two languages, the map's centring; above the 1.5-2.5 KB estimate), +8 B static
RAM; stacks unchanged (UI 196 B free). The map also keeps other labels off the picked station's name now (the layout
check found a district name under it at zoom 6). Not done from the design: the
"how often" figure (the list keeps only the packet count) and the station's own Mic-E status (not kept in the list).

**The empty SOS page (after item 48).** With no action chosen, the SOS key's page read "No SOS actions chosen" in the
medium font (252 px, wider than the 240 px screen; Turkish 240 px) over "Tools > SOS key picks them", stale since the
actions moved to Settings > Keys > SOS key. Now "No SOS actions" / "SOS eylemi yok" over "Pick: Settings > Keys" /
"Seç: Ayarlar > Tuşlar", and the toast on OK "No SOS actions: Settings > Keys"; `test_ui_aprsx` (English and Turkish)
and the round 13 flow check its layout.

**Found, not fixed (upstream).** A host test that feeds the same `$GPRMC...\r\n` sentence through
`aprs_host_feed` (the KISS / NMEA host port) every few seconds sees the host position go stale after a few
sentences: later lines are no longer taken as NMEA. Likely the `\n` after the `\r` that ended a sentence goes to the
KISS decoder, which then holds a byte, and a `$` is only taken as NMEA while that decoder is empty
(`aprs_host.c`, `aprs_host_feed`); not confirmed. A host program that sends CR LF NMEA through the KISS
port (APRS position from the PC) may be hit. `tests/plus/test_aprs_mice.c` feeds `aprs_nmea` directly instead.

## Round 14: air band and spectrum (branch `r14-air`)

ROADMAP rows 44 and 45, the owner's decisions in `docs/r14.md` (branch `r14`). Hooks in `tools/plus_air.py`, host
tests in `tools/test_air.py` (run from `tools/test_classic.py`). Budget per commit, both profiles
(`--stack-check --verify-rebuild`: zero warnings, forced rebuild identical, every task inside its stack):

| Step | What | Public FLASH B | Public RAM B (free) | Owner FLASH B | Owner RAM B (free) | Stacks: UI / radio free |
|---|---|---:|---:|---:|---:|---|
| base | `ddm25` 22b4049 | 810,224 | 209,608 (1,848) | 888,996 | 209,656 (1,800) | 196 / 760 |
| 44a | the airfield table (67 rows out: -484 B of table), "+N", the short "No frequencies" | 809,912 (-312) | 209,608 (1,848) | 888,684 (-312) | 209,656 (1,800) | 196 / 760 |
| 44b | air watch: the UI (`ui_airwatch.inc`, `mw_keep` 54 B), the radio core's two requests and flag, # on the airfield page, 3 Turkish entries | 811,712 (+1,800) | 209,664 (1,792) | 890,484 (+1,800) | 209,712 (1,744) | 196 / 760 |
| 45 | 3D waterfall (`wf3d.c`, the third view on *), 1 Turkish entry; multi-watch rows in the air band say "AM" | 812,500 (+788) | 209,664 (1,792) | 891,272 (+788) | 209,712 (1,744) | 196 / 760 |
| rebase | onto `ddm25` 42a0ff4 (dota-ux, r14-aprs: base 814,356 / 209,640 B public, 893,132 / 209,688 B owner, UI 200 B free); this branch's share | 816,636 (+2,280) | 209,696 (1,760) | 895,408 (+2,276) | 209,744 (1,712) | 200 / 760 |

The three items together: FLASH +2,276 B, static RAM +56 B, no stack path deeper (UI 196 B, radio 760 B free beyond the margin). Public build: 88,620 B flash free, 1,792 B RAM free (rule >= 1,500 B: kept). **Owner build: 9,848 B flash free, under the owner's >= 11,500 B rule** (the base had 624 B above it; docs/r14.md: every item but 48 needs the reclaim of owner question Q1 there), 1,744 B RAM free.
After the rebase onto 42a0ff4: public 84,484 B flash and **1,760 B RAM free**; owner 5,712 B flash free (the owner runs the public build; the ID database moves to a data-chip pack), 1,712 B RAM free.

### 44a. The airfield table (owner: "D", 2026-11-20)

- **Only removed, nothing added**: the entries of the pinned OurAirports data that are not in that aerodrome's own
  official publication (its AD 2.18 table), compared by the owner's research outside this repository. The
  publication is copyrighted: no frequency was added, changed or given another service from it. `tools/airfields.py`
  `EXCLUDE`: 61 entries (code, channel name, reason), applied by code and channel name whatever the type (LTAJ's
  "TWR/APP 120.100" goes as both rows). 58 are "not in the aerodrome's official publication" (among them 119.100 at
  LTAD Etimesgut and LTAE Akıncı: Esenboğa approach's); TR-0018 Bolu's 122.100 and 123.300 are unofficial (no published
  aerodrome); TR-0040 Manavgat's 128.025 is Antalya approach's. The list must match the pinned data: an exclusion that
  matches nothing fails the run (a refresh reviews it), as `--check` does for the table. Result: **74 airfields, 122
  frequencies, 3,744 B** (was 79 / 188 / 4,228; 67 rows removed, the duplicate counted before was one of them). Five
  small airfields are no longer listed: the selection keeps a small field only with a frequency (LTBK Gaziemir, LTBP
  Yalova, LTBV Bodrum-İmsık, TR-0018 Bolu, TR-0040 Manavgat); 18 large / medium ones now say "No frequencies in the
  data" (13 before).
- **Every frequency of an airfield**: `FREQ_MAX` 10 -> 64 (`air_field_t.count` is a `uint8_t`; the generator refuses
  more than 255; the 12 KB byte cap stays). Today's most is LTAI Antalya with 7. The details page scrolls (its rows
  follow the picked one) and Up / Down wrap; the list line is unchanged in height.
- **"+N" on the list line** when the service shown (the tower, else the first frequency) has more frequencies:
  "TWR 125.000 +1" at LTAI, none at LTAB's one tower. No new text.
- **Fixed on the way**: an airfield's page without frequencies drew "No frequencies in the data" wider than the
  panel (the layout check found it once TR-0004, without frequencies, became the last airfield by code); it now
  has the shorter alternate "No frequencies" ("Frekans yok"); the toast keeps the long text. One Turkish entry.
- Tests: `tools/test_air.py` (the list well formed: 61 entries, codes as the table has them, channel names of the band,
  once each, a reason each; applied to a synthetic pair: removed whatever the type, counted, a small field left without
  a frequency dropped, an unmatched one reported, bad entries refused; none of them in the committed table);
  `tests/plus/test_airfield.c` (the shipped table: 74 / 122); `tests/plus/test_ui_misc.c` (its airfield flows on the
  new table: LTAB GND 120.200 tuned, LTFJ's DEL first, TR-0004 last by code, Antalya "TWR 125.000 +1", LTAB without
  "+"); `tests/plus/test_ui_air.c` (English and Turkish: "+1", Antalya's seven frequencies scrolled to the last and
  tuned, Etimesgut without 119.100, Kastamonu without frequencies, layout). Radio rows AW1-AW2.

### 44b. Air watch (`CONFIG_AIR_WATCH`; needs MULTI_WATCH, VFO_MODES, AIRFIELDS)

- **Use**: Tools > Airfields, OK on an airfield, **#** ("OK listen  # watch all"; Turkish "OK dinle  # tümünü izle"):
  **all** its frequencies go on the multi-watch ring, letters A..F, **each letter its own VFO** (VFOs 0..5): the
  services in the airfield's list order, then **the ATIS last**, a channel name used by two services once (LTAH's TWR /
  APP 122.100 is one). Toast "LTAI: Air watch on", Home shows the ring's rows ("VFO 121.9000" ...). **More than six**
  (Antalya: ATIS, GND, TWR x2, APP x3 = seven): the first six of that order (so the ATIS is the one left over) and the
  toast says so: "LTAI: 6/7 frequencies watched" (Turkish "LTAI: 6/7 frekans izleniyor"). **The ATIS letter** (marked
  for the radio core: RREQ_AIR_VFO's arg | `RADIO_AIR_ATIS`) holds the ring **5 s at most** (`AIR_ATIS_HOLD_MS`, from
  the first poll of the hold, through the wait and its looks), then the ring goes on and every ATIS letter is
  **passed over for 60 s** (`AIR_ATIS_COOL_MS`: nothing heard there, the ring's 50 ms quiet stop): an ATIS recording
  never stops, so held like any signal it would keep the one receiver there for good. Any other letter is held as
  always (a long tower exchange is heard to its end). The VFOs are FM
  VFOs in the air band, so each letter is **received in AM** (`radio_am_channel`), its squelch on the signal strength
  (`radio_am_noise`), and **never transmits** (TXDENY_AM). The ring is multi-watch's own: the one receiver hops
  (150 ms a quiet letter: 0.9 s round six), a signal holds it on its letter, the Dual watch delay's wait looks at the
  others and the ring goes on. Two frequencies make dual watch's pair of two VFOs (LTAB: GND 120.200, TWR 132.000);
  one is tuned as OK does. Refused while transmitting ("Can't tune while transmitting"), without AM receive, outside
  the radio's bands; an airfield without frequencies says so. Only from the airfield's page: the typed list in Tools >
  Air band (docs/r14.md 44a, owner question 3) is not built.
- **Leaving** is how any watch stops: Back twice, # 5 Stop, * 7, the watch key. Toast "Air watch off" and **everything
  as before**: the radio core brings VFOs A / B and the position back from the settings as its start does
  (`radio_sm_init`'s way), then the user's watch is asked for again as it was kept (off; or dual watch / the ring with
  its letters, selected letter and pane 1's letter). Keys used during it (Up / Down on a letter, Change C, the VFO key)
  change the air ring only and go with it. **Nothing of it is saved**: the UI's `state_save` / `mw_save` and the radio
  core's `persist` return while it runs, so a power off during it comes back exactly as before it. Not kept: the
  contents of C..F's own VFOs (RAM only; emptied as a power off empties them), so a user ring with a C..F VFO letter
  gets that letter back as a fresh VFO. A Watch channels change made during it applies after it.
- **How**: the UI (`integration/radiofoundry/air/ui_airwatch.inc`, included in `ui_dual.c` after `ui_mwatch.inc`)
  keeps the user's watch (`mw_keep`, 54 B; the airfield page's two toast buffers became one), asks the radio core for each letter's VFO (`ui_svc_air_vfo` ->
  `radio_req_air_vfo`, RREQ_AIR_VFO: arg the VFO, arg2 Hz; the queue keeps their order before the ring's RREQ_MWATCH),
  then starts the ring through multi-watch's own `apply`; `ui_dual_tick` finds the watch off and ends it
  (`ui_svc_air_end` -> RREQ_AIR_END). The radio core (`radio_airwatch.inc`): the first RREQ_AIR_VFO stops a scan or the
  user's watch (back on its selected channel), notes the position and VFOs A / B (`persist`) and sets `sm.air`; each
  VFO becomes a fresh VFO at the frequency (the one in use, the other of A / B, a parked one, or a C..F slot); RREQ_AIR_END
  stops the ring, reloads VFOs A / B from the settings (`restore_vfo` + `vfox_load`), empties C..F, and selects the
  saved position (`select_position`, then the VFO or the channel tuned). Requests while transmitting or in hotspot mode
  are refused, as RREQ_MWATCH is. The ATIS limit (`air_atis_poll`, called by `scan_service` before the scan engine):
  `sm.air_atis` (a bit per VFO, set by RREQ_AIR_VFO, cleared at the end), `sm.air_held_ms` (the hold's start on an
  ATIS letter; any other stop or a new one starts it over) and `sm.air_cool_ms` (passed over until): 12 B with the
  padding. The mark follows the letter's VFO for the watch.
- **Bug fixed after beta.6** (owner: Esenboğa shows four frequencies, # watched only three, A..C): no ring limit, the
  ATIS left out on purpose (a documented deviation from "all", made before the 5 s limit existed). Fixed as above: Esenboğa's four on
  A..D (GND, TWR, APP, the ATIS on D). Cost: FLASH +440 B (841,104), RAM +16 B (209,584 of 211,456: 1,872 free).
- **Bug fixed after the beta.7 candidate** (owner: Esenboğa's four on A..D, but "received in FM, not AM"). The radio
  core was already right: every letter is tuned through `tune()`, which puts an FM VFO in the air band on the board's
  AM demodulator (`rx_am`) with the AM squelch; the host test now models the DM-32's demodulator (rx() plays FM,
  rx_am() AM, refused outside FM mode) and checks it on **every** stop, while a letter holds a call, around a refused
  PTT and back in FM after the end. What said FM: (1) **Home's status bar** in any dual watch / ring read the selected
  pane's mode as `DMR ? "DMR" : "FM"` (upstream `ui_screens.c`), so the air watch showed "FM DUAL" over its AM rows;
  (2) a **VFO pane** of dual watch's pair read "VFO FM" (an airfield with two frequencies). Both now follow the radio
  core's rule (`dual_pane_am`: an FM pane in the air band on a radio that receives AM says AM; `tools/plus_air.py`).
  (3) A real FM stop: with a **priority channel** set (Settings, CONFIG_SCAN_PRIO) the ring added a stop on it every
  2 s and held it on a signal, so the user's FM channel was heard in the middle of the air watch. The air watch's ring
  never takes priority stops or looks now (`scx_kind_ok` while `sm.air`, `radio_scanprio.inc`); the user's watch and
  scans keep them. Cost: FLASH +116 B (844,892), RAM +0 B (209,608 of 211,456: 1,848 free).
- Tests: `tests/plus/test_airwatch_radio.inc` (run by `tools/test_air.py` after upstream's radio suite, the Classic /
  Plus P25 suites, the multi-watch ring and every mode in the VFO again with it built in): four air frequencies on the
  letters' VFOs and the ring over them, each tuned on its own frequency in AM through the board's AM receiver, TX
  refused; a signal on one letter holds the ring there (2 s) and the ring moves on after; nothing noted while it runs;
  the end back on the channel and VFO A as before, C..F empty; a power off during it back as before; the user's ring
  stopped on its selected channel and noted there; an ATIS letter (Esenboğa's four, the ATIS on D on the air for
  good: held 5 s, then passed over 20 s with A..C visited and D's stops quiet ones, a tower call on A held its whole
  8 s, D held again after the 60 s; the end forgets the mark); refusals (TX, off the band, a seventh VFO, an end
  without it).
  `tests/plus/test_ui_air.c` (English and Turkish, the radio core's side faked in `ui_sim_air.c` on the simulator's
  VFOs): Antalya's seven: the first six on A..F (each VFO's frequency, the receiver on A, E on its own), the toast
  "LTAI: 6/7 frequencies watched", no ATIS among them; Esenboğa's four on A..D, the ATIS on D marked, Home's four
  rows (owner's beta.6 case); Back twice: the
  radio back on its channel, the watch off, the settings untouched throughout; the user's ring of four with C
  selected kept and back with # 5 Stop; two frequencies the pair; one tuned; a channel name on two services once;
  refusals; a power off during it doesn't bring it back; layout of the airfield page and Home. `test_ui_airprov.c`
  (Antalya from its province: 6/7) and `test_ui_datapack.c` (the pack's five for LTAB, its ATIS on E). Radio rows
  AW3-AW9.

### 45. 3D waterfall (`CONFIG_SPECTRUM_WF3D`; needs SPECTRUM_WF)

- **Use**: Tools > Spectrum, **\*** cycles **waterfall > 3D > bars alone > waterfall** (owner: a third view, the flat
  waterfall stays; RAM only, the waterfall at power on, the view chosen kept for the next entry). Toasts "3D
  waterfall" ("3B şelale"), "Waterfall off", "Waterfall on"; without heap room "Waterfall: no room" as before. The 3D
  view takes 13 / 20 of the area under the header (the flat one 11 / 20) and the bars stay above it.
- **Picture** (`integration/radiofoundry/toolbox/wf3d.{c,h}`, installed as `core/ui/wf3d.*`): the waterfall's newest
  24 rows as a ridge plot, the newest in front at the bottom and full width (its points exactly under the bars),
  each older row further back: scaled by 16 / (16 + depth) towards the centre and raised towards a vanishing line
  above the box, placed so the last row's highest peak just reaches the top. A point's level (wf_level: 3 dB a step
  above the sweep's floor) lifts its row by up to 9 / 20 of the box at the front. Back to front (painter's order):
  each row first clears the area under its ridge down to its own base, which hides the rows behind there, then draws
  the ridge, each segment in the colour slot of its higher level (the waterfall's eight slots; slot 0, the background,
  is drawn in slot 1's colour so a quiet row still shows as a line). It "flows" one row a sweep, as the waterfall does.
- **RAM 0**: it draws from the waterfall's own heap rows (`wf_t.buf`, 1,280 B, only while the screen is open), keeps
  nothing (every point worked out as it is drawn), and its locals are a few integers; the colour table (16 B) is on the
  stack of `wf3d_view` only while it draws. CPU: about two 1-pixel `gfx_vline` calls a column a row (24 x ~190
  columns), once a redraw.
- Tests: `tests/plus/test_wf3d.c` (into a test frame buffer, ASan / UBSan): nothing without a buffer or rows; nothing
  outside the box; a quiet front row is the bottom line in slot 1's colour from the first point to the last, at the
  bars' x; a level-15 peak lifts it by the amplitude in the TX slot's colour, a level-8 one by 8 / 15 in slot 4's; the
  area under a peak cleared; 24 rows each a line, higher and narrower going back (the last under 3 / 5 of the
  width); a wall in front hides row 1's line and not the last row's above it; 40 rows kept draw exactly as their
  newest 24; every row a wall: the last row's peaks on the box's top row (within 2 px), none above; a narrow (1 px
  bars) and a too-short box. `tests/plus/test_ui_wf3d.c` (English and Turkish, `ui_sim_toolbox.c`): * from the
  waterfall to 3D keeps the same heap block (no second allocation), draws the strong point's ridge in the TX colour
  low in the box (the newest in front; the waterfall's newest is on top), new sweeps drawn; * to the bars gives the block back and draws no rows; * to
  the waterfall takes it again; Back gives it back and 3D comes back on the next entry; without heap: "No room" and
  the toasts; layout of each view. The existing waterfall flows (`test_ui_toolbox.c`) run as before in their own build
  without the switch. Radio rows WF3-1 - WF3-3.
- **Also in this commit (item 44b's Home)**: a multi-watch row of an FM channel or VFO in the air band now says "AM"
  ("AM 124.425") where it said "FM": it is received in AM (`ui_mwatch_draw.inc`; the air watch's rows are all such).

## User data packs (`CONFIG_DATAPACK`, ours; branch `datapack`, round 14)

Data the user builds from sources they download themselves (RadioID.net's user list; the aerodromes' own
publications), kept on the data chip in **0xE70000-0xEFFFFF**, the one region AGENTS.md rule 2 opens to the firmware
(owner, 2026-11-20; checked erased in the owner's backups). Design: `docs/r14.md` section 7. Code:
`integration/radiofoundry/datapack/`, hooks in `tools/plus_datapack.py`, host tests in `tools/test_datapack.py`.

- Store (`core/storage/datapack.c`): per type two slots (RadioID 2 x 256 KB at 0xE70000 / 0xEB0000, air band 2 x 16 KB
  at 0xEF0000 / 0xEF4000); a slot is a 64-byte header (`DPK1`, type, format, sequence, length, payload CRC-32, date,
  name, builder tag, header CRC-32) and the payload. Written into the slot not in force: its sectors erased, the
  payload programmed (any order), read back against its CRC, the header programmed last. The higher valid sequence is
  in force; checked at boot (`dpk_scan` after `storage_init`). Every erase / program goes through `dpk_erase` /
  `dpk_program`, which refuse anything outside the region. RAM: 2 x 40 B (what is kept of the pack in force).

| Step | What | Public FLASH B | Public RAM B (free) | Owner FLASH B |
|---|---|---:|---:|---:|
| base | `ddm25` da7577c | 810,388 | 209,616 (1,840) | 889,160 |
| 1 | the store, boot scan | 810,928 (+540) | 209,696 (1,760) | 889,700 |
| 2-3 | RadioID from the pack (a caller's name: the codeplug contact, then the pack, then the built-in table, then the CPS-uploaded database; binary search on the chip, no RAM copy); Settings > About: "RadioID pack: RadioID TR, 2026-11-17, 98 KB" / "none" / "damaged, not used", the same for the air band pack; the airfield screens ask `air_count` / `air_freq` (`core/ui/air_pack.c`): a pack that names an airfield replaces its frequency list, the table answers for the others | 812,204 (+1,276) | 209,824 (1,632) | 890,964 |

- RadioID pack payload (format 1): an 8-byte header (count, record size, text characters) and records sorted by ID:
  3 bytes LE, then 16 characters 6 bits each ("TA1ABC Ahmet"), 15 bytes a record (Turkey's ~8,700 IDs: ~130 KB).
- Air band pack payload (format 1): a 4-byte header (count), per airfield its code (8 bytes), its frequency count and
  the frequencies as `air_freq_t` (channel 2 bytes, type 1). Airfields the table lacks are not added (format 1:
  frequencies only).
| 4 | Loading from the PC: the CPS session's close (`C` 5) checks the slots again; the builder `tools/datapack.py` (RadioID pack from the user's radioid.net `user.csv`, air band pack from the aerodromes' AD 2.18 pages the user downloads, `info`) | 812,208 (+4) | 209,824 (1,632) | 890,968 |
| rebase | onto `main` 42a0ff4 (r14-aprs merged): base public 814,356 B, RAM 209,640 B (1,816 free) | | | |
| 5a | **The built-in ID database leaves program flash in every profile** (owner, 2026-11-21: the RadioID pack replaces it; `CONFIG_ID_DB=n` in `build_radiofoundry.py`, `tools/iddb.py` stays as the pack builder's source). RAM: the kept pack state cut to 8 bytes a type (the rest of the header is read from the chip when About draws), and **Settings > About's text is built in the heap while the page draws** instead of a 752-byte static buffer ("No room" if the heap has none) | 816,232 (+1,876 over main) | 209,040 (**2,416**: +600 over main) | 816,232: the same image |
| rebase | onto `main` 16a9f46 (r14-air merged: base public 816,636 B, RAM 209,696 B, 1,760 free). The airfield screens take both sides: r14-air's "+N", every frequency (up to 64) and the air watch (#) all ask `air_count` / `air_freq`, so an air band pack's list is what the line, the details, OK and the watch use (the ATIS left out of the watch as before); "+N" keeps the shown service's type, not the pack's one copy `air_freq` hands back. `air_pack.c` also stops at an airfield whose list would run past the payload (a pack that checks but is malformed is never read beyond its end) | 818,500 (+1,864 over main) | 209,096 (**2,360**: +600 over main) | 818,500: the same image |
| UI | simulator flows with packs in force (`tests/plus/test_ui_datapack.c`, English and Turkish, layout-checked): About with a RadioID pack ("RadioID pack: RadioID TR, 2026-11-20, 1 KB", "Air band pack: none") and with a damaged air band pack ("damaged, not used", the table again); Tools > Airfields with an air band pack naming LTAB ("TWR 132.000 +1", its five frequencies, OK on one only the pack has); the air watch on the pack's frequencies (four letters, its ATIS left out) | 818,500 (tests only) | 209,096 (2,360) | |
| 5b | **DOTA content type "data pack"** (`docs/dota.md` section 20): Tools > DOTA Transfer sends the RadioID or the air band pack in force to another radio; the receiver is asked "Data pack: RadioID TR, 2026-11-17, 98 KB. Accept?" (the sender's HELLOs give ~20 s), writes the slot not in force in storage jobs (`dpk_begin` / `dpk_put` / `dpk_commit`) and switches only when it is whole and checked; any failure leaves the old pack. HELLO carries the 64-byte header after the 21-byte manifest (older builds drop it: "No answer"); 120-byte chunks as channels records; the receiver keeps a 32-frame window instead of a bitmap (up to 2,240 frames). `dpk_describe` (About's text for any header); the slot scan takes its result in one go (another task never sees a half scan). Fixed on the way: a DMR receiver's refusal went to ID 0 | 820,796 (+2,296) | 209,072 (**2,384**: -24) | 820,796: the same image |

**Profiles after 5a.** `--plus` and `--plus --public` build the same image (the same bytes; only the output directory,
the manifest's "kind" text and the public build's audit that no ID database code is in the ELF differ). The public
profile still has to differ only by that audit and by refusing `--feature ID_DB=y`; a `--plus` developer build can
still turn the old table on with `--feature ID_DB=y` (not for release).

**Loading a pack from the PC (for the Windows programmer).** Through the firmware's own open-firmware CPS protocol
(`docs/spec/open-firmware-cps.md` 2), never our flash tools: flash area 1 takes physical addresses and the pack
region lies inside the window the CPS may write (0x720000-0xEFFFFF), so the CPS's journaled sector writes (prepare
sector, write, commit; power-cut safe) carry it.

1. Start the CPS session as for a codeplug write (`C` 0 ...).
2. Read both slots' first 64 bytes of the pack's type (area 1: RadioID 0xE70000 / 0xEB0000, air band 0xEF0000 /
   0xEF4000) and pick the slot **not** in force: `datapack.inactive_slot`; the new sequence is `datapack.next_seq`.
3. Build the slot image (`datapack.header(type, payload, date, name, seq)` + payload; `datapack.py` writes `.dpk`
   images with sequence 0: set it from step 2 and recompute the header CRC with `header()`).
4. Write it sector by sector in `datapack.cps_plan(slot, image)` order: the payload's sectors first, **the header's
   sector last** (its rewrite is the commit; until then the slot does not count, and the pack in force stays).
5. Close the session (`C` 5): the radio checks the slots and the new pack is in force (Settings > About shows it).

The data never comes from us: the user downloads RadioID.net's user list and the State's AIP pages (in Turkey the
DHMI eAIP, AD 2.18) themselves, and the programmer builds the pack on their PC. Nothing derived from them is ever in
this repository, a release or the firmware.

**Loading from another radio (DOTA, step 5b; `docs/dota.md` section 20).** Both radios: Tools > DOTA Transfer, the same
method and frequency (the defaults pair without typing). The sender: Role Send, What "RadioID pack" or "Air band
pack" (the row under it names the pack in force, greyed "none" without one), the receiver's code, Send. The receiver:
Role Receive, Ready as for channels (the import rows do not matter for a pack; "New zone" still wants a name, so pick
"Current zone"), then answer "Data pack: <name>, <date>, <size>. Accept?" with OK within about 20 s. Deviation from
`docs/r14.md` 7.6: the receiver has no "What: Data pack" of its own; it is asked about whatever pack a sender offers,
and a sender of channels is received as before. Nothing reaches the codeplug; the new pack replaces the one of its
type only when every byte arrived and checked, and About shows it at once.

### The map pack and layout 2 (firmware 1.1, branch `mappack`; design `docs/mappack-design.md` rev. 4)

The Turkey map (81 provinces, 85 rings, 8,715 steps, names), the 973 districts, the repeater list and the 74 airfields
with their 122 frequencies left program flash for a **third pack type, the map pack** (`DPK_REF` = 3, format 1) on the
data chip. Fonts, the Turkish text table and the marine table (it feeds the radio core's TX refusal, H.1) stay in
flash. Code: `integration/radiofoundry/datapack/ref_pack.{c,h}` (validation, the UI task's readers), the users in
`map/`, `rpt/`, `air/`, `xband/ui_xband.c`, `dota/`; builder `tools/refpack.py`; host tests `tests/plus/test_refpack.c`
(T4-T10), `test_datapack.c` (T1, T2), `test_rpt.c` (T15), `tools/test_datapack.py` (T3, T5d), `pc/tests` (T16).

- **Layout 2** (datapack.c `slots[]`): RadioID A 0xE70000 and B 0xEB0000, now **192 KB** each (payload up to
  196,544 B; the same starts as 1.0.x, so a 1.0.x pack of up to 192 KB, the owner's 98 KB one, stays in force without
  a reload, and a downgrade to 1.0.x keeps it); map pack A **0xEA0000** and B **0xEE0000**, 64 KB each (what were the
  tails of 1.0.x's 256 KB slots); air band unchanged at 0xEF0000 / 0xEF4000; 0xEF8000-0xEFFFFF (32 KB) free. The
  firmware never writes the region by itself (not at boot, not on update); writes stay the CPS session's journaled
  sectors and a DOTA receive after the user's Yes. A 1.0.x RadioID pack over 196,544 B reads **DPK_BIG** ("RadioID
  pack: too big for this firmware, rebuild it"; not used, nothing written). A slot whose first 4 bytes are not `DPK1`
  is **NONE** (nothing committed: the header is written last), BAD stays for a `DPK1` header or payload that does not
  check, so an upgraded radio's old payload bytes in a map slot never show "damaged".
- **Format 1**: a 16-byte directory head (`REF1`, directory version 1, the section count, the map coordinate id =
  CRC-32 of the 7 compiled coordinate constants and the charset text) and up to 16 entries (id, record size, offset,
  count); sections 1-15 (map meta, provinces, rings, steps, province names, district positions / first / name first /
  names, repeater info / records / key, airfields / frequencies / key), each 4-byte aligned, records in the exact C
  struct layouts. The header's `flags` carry a version hint (directory version | coordinate id's low byte << 8);
  **0 = no hint** (older writers), then the directory decides. Unknown section ids are ignored.
- **Validation** (`ref_validate`, all arithmetic in u32): placement, overlap and groups (a feature's sections all or
  none), the map's counts, rings and provinces' rings consecutive and disjoint (each step walked once by a draw,
  whatever a crafted pack holds), district index and name walk, NUL-ended blobs, repeater and airfield keys
  equal to their records, air lists inside the frequencies and at most 64. A version item (another directory version,
  a known section with another record size, another coordinate id, a non-zero hint that disagrees) makes the slot
  **DPK_OTHER** ("Map pack: for another version, load the one for this firmware"), anything else BAD; all or nothing per
  slot. It runs in `slot_check` (boot, CPS close, DOTA commit: only a validated slot is ever in force) and in
  `dpk_commit` **before the header is programmed** (a DOTA transfer that checks by CRC but not by structure never
  commits: "Bad pack"). Raw reads of the slot being checked only, its own 64-byte buffer after `payload_crc`'s.
- **Readers** (UI task only): a directory copy owned by the UI task, reloaded from its own slot when the pack in force
  changed (slot or sequence) at the next `ref_has` / `ref_count`, never mid-use; a 128-byte stream window (steps,
  names, key passes) and a 48-byte record window; strings of copied records always terminated (S3). Without a pack:
  "No map data. Load the map pack (PC programmer)." in the map area (GPS position, track, stations and waypoints still
  draw; the line under the map gives the position), "No repeater data: load the map pack" (Repeaters, the map's #, the
  auto repeater's toggle stays off), "No airfield data: load the map pack" (Airfields, air watch). Locator, trip meter
  and the GPS dashboard never read the moved tables.
- **The map's cheap frames** (S4): the map layer is read from the chip only when its key changes (view, theme, our
  pixel, picks, station and waypoint marks in view, track, coverage, the pack's generation) or when the last frame on
  the screen was not the map's own (`ui_app_draws`) or a banner or toast is or was up; a radio view or battery change
  repaints only the top strip and the lines under the map (no `gfx_clear`, nothing read).
- **TX refusals with or without a pack** (C.7): cross-band and DOTA refuse a listed repeater's output or input from
  a frequency set in program flash (`build/rpt/rpt_freqs.c`, generated by `tools/rpt_list.py` at every prepare: the
  frequencies only, 1.25 kHz steps above 135.99375 / 399.99375 MHz, searched in Hz with the old +-6,250 Hz test),
  **or** the map pack's repeaters when it has them (a user's own pack only ever adds refusals). The build checks the
  set against the old loop over its rows on 1.39 million frequencies (T15) and refuses a set that differs.
- **Repeater sources** (owner decision 2026-11-26, H.5 option (b)): the public map pack's records and the flash set
  both carry RadioID.net and the owner's TRAC list (`$RPT_PACK_SOURCES` / `$RPT_FREQ_SOURCES`, default `own,radioid`),
  recorded in the build manifest (`ref_pack.repeater_sources`); `--plus` and `--public` stay one image.
- **Build and release**: `build_radiofoundry.py --plus` writes `build/dm32-p25-plus*/ddm32-ref.dpk` (sequence 0, name
  "DDM32 TR <version>", tag "build <version>", flags = the hint) from the committed map / district / airfield tables
  and `build/rpt/rpt_data.c`, requires it to rebuild byte-identical with `--verify-rebuild`, and records its SHA-256,
  size and sources in `rfoundry_dm32.json`; `plus_brand.table_audit` refuses an ELF still linking a moved table.
  `pc/release/make_release.py` publishes it as `ddm32-ref-<version>.dpk`, a `ref_pack` object inside the firmware's
  manifest entry (the firmware zip keeps its three files) after its gate: a whole pack the firmware takes, the one the
  build made, repeater sources in the cleared lists ("sample" never). `--verify` walks the nested object. A build
  with the map pack layout (its manifest's `ref_pack`, or `audits.map_pack_tables_absent`) is never released without
  its pack: a missing `ddm32-ref.dpk` or `--no-ref-pack` is refused unless `--allow-no-ref-pack` (a loud warning).
  The manifest checker refuses a `ref_pack.version` other than its firmware entry's.
- **PC writes** (programmer 3.2, Rust; `tools/datapack.py` as the model): the map pack goes through the same CPS path
  into the slot the firmware does not use (a rejected or empty one, else the older valid one; never the slot the
  running firmware uses), sequence above every slot with a checking header, `flags` carried from the `.dpk`
  (`datapack.reseq`), header sector last; 13 sectors.

| Step | What | Public FLASH B | Public RAM B (free) |
|---|---|---:|---:|
| base | v1.0.6 (`ddm25` 580a16d) | 896,068 | 206,208 (5,248) |
| mappack | the map pack: tables out (47,163 B gross), readers, validation, refusal set (70 frequencies), cheap frames, DOTA type 3, About | 854,948 (**-41,120**; design estimate ~42 KB) | 206,752 (4,704: **+544**; design estimate ~405 B) |

Stack (`--stack-check`): every task fits with the same deepest paths as v1.0.6 (start-up 312 B free, UI 184 B, host
564 B, radio 316 B): `ref_validate` (its 64-byte buffer after `payload_crc`'s, never both live) under the boot scan, the
DOTA storage job and the CPS close is not the deepest path of any of them. The release map pack: 50,724 B, SHA-256
1ba0534e…477f4 for this tree's repeater list ("own+RadioID.net", 252 repeaters).

## Last calls (`CONFIG_LAST_CALLS`, ours; branch `r14-xband`, ROADMAP item 43)

Tools > Last call is now a list of the **last 8 calls** heard, newest first, from every mode (DMR, P25, YSF, NXDN,
dPMR, and the FM caller IDs MDC1200 / FleetSync / DTMF) and from every watched channel: one row a call, "B DMR Joe"
(the multi-watch letter A-F, or dual watch's A / B; the mode; the caller's name, else its ID or callsign) and
"TG2862 2m" (the talkgroup, or the unit a private call went to; how long ago; the talkgroup gives way where the row is
short). Encrypted calls say so. Owner's decisions (docs/r14.md on `r14`, 2026-11-20): 8 calls; **no stored audio for
the new modes**; the P25 replay stays as it was for the latest P25 call: OK on the newest P25 call (shown "> TG101")
plays it again on the P25 channel in use, OK again stops it, the same toasts as before; OK on any other row says "No
audio kept for this call". (Since Unreleased, 2026-12-06: every P25 call still held plays, see "Several P25 calls
replayed" below.) Design and code:

- `integration/radiofoundry/lastcall/lastcall.{c,h}` (portable, installed as `core/ui/`): 8 entries of 16 bytes
  (source and destination 24 bits each, or a YSF callsign / DTMF string's first 8 characters at 6 bits each; the
  letter; private / encrypted / text flags; the UI clock's ms; NAC / RAN / colour code | slot; the mode). One entry a
  call: a call going on updates its entry (P25's source arrives with its first LDU1), the same station heard again
  after 5 s of quiet is a call of its own, a new call naming the same known source within those 5 s is the same call
  (a caller reported twice), one whose source is still unknown never is (a P25 reply on the same talkgroup).
- `ui_lastcall.c`: fed at exactly the heard list's hooks in `ui_app.c` (recent_add for a new call, the DMR and P25
  "call goes on" spots, the tick's view), so every mode Recent already logs arrives through one path; the caller's
  name is looked up in Recent when the row is drawn (no copy). The letter comes from `ui_dual_letter_here()` (added to
  `ui_dual.c`): the ring's `mw_tuned()` or dual watch's `tuned_pane()` on the view of that tick (the ring's own
  `mw_rx` follows a tick later, after Recent is fed).
- Reuse, not duplication: the heard list keeps a station once with its count; Recent keeps 20 stations with their
  names; this list keeps the last calls in order and points back to Recent for the names. The r14 study's shared
  multi-mode audio ring is not built (no audio for the new modes).

Cost (public build, `--plus --public --stack-check --verify-rebuild`): FLASH 810,224 -> 812,416 B (+2,192), static
RAM 209,608 -> 209,744 B (+136; **1,712 B free**); stacks unchanged (UI 196 B, radio 760 B free beyond the margin).
Owner build (`--plus`): 888,996 -> 891,192 B (+2,196; **9,928 B free: below the 11,500 B owner rule**, as docs/r14.md
foresaw for every r14 item without a reclaim), RAM 209,792 B (1,664 free). Both zero warnings, forced rebuild
identical.

Tests: `tests/plus/test_lastcall.c` (the list's rules: calls and continuations, the gap, the P25 source rule, stations
told apart by letter / mode / private / destination, the oldest dropped, texts with `*` and `#`, the 16-byte entry)
and `tests/plus/test_ui_lastcall.c` (12 flows, English and Turkish, through the real UI in upstream's simulator: a DMR
call through Recent's own feed, MDC / FleetSync / DTMF through `radio_fmid_logged`, P25 / YSF / NXDN / dPMR as
`call_log_update` hands them over, the oldest dropped; letters A-F on a six-channel ring and A / B in dual watch;
Tools > Last call; the P25 row's replay refused off a P25 channel, stopped while playing, not offered for an older or
encrypted P25 call; empty list; RAM only; the layout on every page), run by `tools/test_xband.py` from
`tools/test_classic.py`. Radio rows: `docs/plus-radio-test.md` "Round 14 xband".

### Several P25 calls replayed (Unreleased, owner's choice 2026-12-06)

OK now plays **any P25 row whose audio is still held**, not only the newest; those rows are marked "> " (the mark
the newest had). OK again stops. P25 only: the other modes keep no audio (unchanged).

- Same memory: `rp_buf` (400 IMBE frames of 11 B, 8 s, 4.4 KB). `replay_tap` no longer empties it for a new call;
  it writes round the ring continuously, and `integration/radiofoundry/lastcall/replay_calls.h` (portable, ours,
  installed as `core/p25/replay_calls.h` by `prepare_call_replay`) keeps a table of up to **8 calls**: for each, the
  absolute number of its first frame (a call runs to the next call's first frame; the number is also the call's id),
  the time of its last frame, the source (24 bits), the call log's number of the call (`p25_lab_call`'s n, low 8
  bits), and the talkgroup or, for a unit-to-unit call, the unit called with a private flag (16 B a call; with the
  frame counter and the ring head 136 B). A list row carries the same number (`lastcall_t.call`, the former spare
  byte, from Recent's `call`). The NAC is no longer kept with the
  recording (nothing read it).
- A new call starts where the call log starts one (`call_track`, run from the tap first so a late entry's first
  frames count too: a 1.5 s gap, another talkgroup, NAC or unit called), which is where Recent and the list start a
  row; and otherwise on another talkgroup / unit called or source, or after more than 1.5 s without a frame
  (`REPLAY_GAP_MS`, the rule before).
- **Eviction and the partial-tail rule:** the ring overwrites the oldest frames first. A call partly overwritten
  keeps and plays its remaining tail (its last frames), which is also the old behaviour for a newest call longer than
  8 s (its last 8 s). A call with no frame left is dropped, and so is the oldest of more than 8. A long call can push
  all others out.
- Rows to calls (`ui_lastcall_playable(row, &id)`): **by call number, not by time**. A P25 row plays the held call
  with its own call number (the newest such, should the receiver have split it further), its talkgroup (a private
  row: the unit called) and source (an unknown source matches any) only checking it. 8 bits are enough: at most 8
  calls are held and 8 rows kept, and every call the log counts makes or refreshes a row. A row whose call is not
  held does not play. Encrypted rows never play (their frames are never recorded). A row's time no longer matters,
  so a fading tail (muted frames, erasures that keep the call log's call going but are not recorded) keeps its audio.
  When the list merges two transmissions into one row (a late entry re-keying with its source known within 5 s: "a
  caller reported twice"), the row carries the newer number and plays the newer call; the older held call has no
  row and does not play.
- `p25_lab_replay_call(which, &id, &dst, &src, &call_no)` and `p25_lab_replay_play(id)` are new: OK passes the call's id,
  so a call starting between the row's lookup and the play does not change which one plays (one gone meanwhile does
  not play). `p25_lab_replay_info()` (now without arguments: the newest call's frames) and `p25_lab_replay(1)` stay
  "the newest" for the old Tools > Last call entry (builds without `CONFIG_LAST_CALLS`).
- The old entry's newest call is the same as before except: with the call log it also ends on a NAC change or a new
  unit called (as the call log's call does), and a unit-to-unit call is keyed by the unit called (before: the
  talkgroup field).
- Known limits: a live call's frames are not recorded until `replay_service` notices it and ends the replay (the
  first frame or so), so a call that cut a replay plays back from slightly after its start. Watching channels: the
  same station heard on two watched channels within the call log's 1.5 s gives two rows (the letter differs) for one
  call number; both rows then play that one held call.
- Unchanged rules: a P25 channel in use; a live call ends the replay at once; nothing is recorded while a replay
  plays, so the call playing is never overwritten; the cross-band lend clears the frames and the table; RAM only,
  receive only.
- Cost (public build, `--plus --public --stack-check --verify-rebuild`): FLASH 862,832 -> 863,356 B (+524),
  static RAM 207,136 -> 207,256 B (+120; 4,200 B free); zero warnings, forced rebuild identical, stack check passed.
- Tests: `tests/plus/test_lastcall.c` (a merged entry keeps the newest number), `tests/plus/test_replay_calls.c`
  (several calls in order, the gap, the call log's new call and its number across the 8-bit wrap, a private call
  apart from a talkgroup of the same number, the oldest's tail then its drop, a long call alone with its last 400
  frames, the ninth call, find by first frame, the clear, the frame counter's wrap), `tests/plus/test_ui_lastcall.c`
  (16 flows: OK on an older held row plays that call and OK stops it, the newest plays, every held row marked, an
  overwritten call and the DMR row say "No audio kept for this call", a held call of another number or talkgroup
  refused, the same station twice each with its own call, a fading tail of 3 s still playing, a 3 s re-key giving two
  rows that each play their own call, a late-entry re-key merged into one row that plays the newer call while the
  station's older rows play their own, call numbers across the 8-bit wrap, a private row mapped by the unit called
  and never to a talkgroup of that number, an encrypted row with a matching held call never plays; English and
  Turkish) and
  `tests/plus/test_xband_worker.c` (the lend clears the held calls). Radio rows: `docs/plus-radio-test.md` LR-1 ...
  LR-8.

## Cross-band store and forward (`CONFIG_XBAND`, ours; branch `r14-xband`, ROADMAP item 46)

**Real-time cross-band is impossible on this radio** (docs/r14.md 46: one FD6818 transceiver with one synthesizer,
both LNAs off while it transmits). Tools > Cross-band is therefore a store-and-forward relay between two frequencies
A and B: an over heard on one is recorded whole, then transmitted on the other (A to B and B to A); while nothing is
heard the receiver goes between A and B, a second on each (held while bursts are heard). Since 2026-11-24 **each side
has its own mode** (section "A mode per side" below: DMR -> DMR, NXDN -> DMR, DMR / NXDN -> FM, P25 -> P25; and since
2026-11-25 FM -> DMR, with CTCSS / DCS sub-tones on the FM side); the table is the DMR relay as first built.

| Mode | Can | Cannot |
|---|---|---|
| DMR | relay whole overs between two simplex frequencies in the amateur bands, the same colour code and slot on both: the over's AMBE+2 air frames are kept as heard (9 bytes a 20 ms frame) and sent again through the call stack's voice source, so the voice is bit for bit what was heard (no decode / encode); sent as a new call from our own DMR ID to the talkgroup (or unit) it was heard for; up to **37.98 s an over** (the memory: 1,899 frames); longer overs are cut with the alert tone and "!" on Home (the 3-minute rule is in the engine too, but the memory always cuts first) | keep the caller's own ID (we transmit, so the call is ours), relay encrypted calls (no clear voice), hear the other side while it sends, catch the start of an over that begins while it listens on the other frequency (up to about a second can be lost: the dwell, then DMR late entry), different colour codes or slots on A and B (one pair of settings) |
| FM | DMR / NXDN over decoded into FM (send), and FM -> DMR (2026-11-25): the FM receive audio encoded into DMR; CTCSS / DCS sub-tones both ways (RX gate, TX tone) | FM -> FM / P25 / NXDN (only FM -> DMR encodes FM audio; study step 4). FM -> DMR is **radio-unverified** (stock codec, FM receive audio level) |
| P25 | P25 -> P25 (2026-11-24): the IMBE parameters as heard | P25 <-> DMR / FM (transcoding, over the CPU budget; study step 6) |

Owner's rules (2026-11-20) and how they are kept:

- **Attended only**: the question "Attended only: stay at the radio while it relays. Start?" before every start.
- **The screen is locked; only the stop key works**: while a session runs every key but Back is refused with "Cross-band
  on: Back stops" (`ui_xband_lock`, first in `ui_app_key`: the emergency / SOS key too); Back stops it at once (off the
  air at once, `dmr_end`). The radio core drops every request but beeps, settings, the volume and power off; PTT gets
  the deny tone and never keys. DOTA cannot take the radio meanwhile (`radio_dota.inc`), nor APRS beacons, nor a
  codeplug reload.
- **A clear CROSS mark**: "CROSS" in the status strip of every screen (warn colour), and Home's bottom line says what the
  relay does ("Listen A", "Record A 0:12", "Send B 0:12", "CW ID", "!" when cut) whatever Settings says of hints.
- **Refused frequencies** (`xband_check_hz`, IARU Region 1 band plan): outside 144-146 / 430-440 MHz; PMR446
  446.000-446.200 MHz (its own refusal: no repeaters there, the radio is not type-approved); the repeater segments
  (2 m inputs 145.000-145.1875 and outputs 145.600-145.7875, 70 cm inputs 431.050-431.825 and outputs 438.650-439.425,
  each with half a 12.5 kHz channel around it); the satellite segments (145.800-146.000, 435-438 MHz); APRS 144.800;
  A = B; any input or output of the repeater list (Tools > Repeaters' table); a channel whose RX and TX differ when
  picked from a zone; frequencies the radio cannot transmit on.
- **A typed frequency** is MHz, its first three digits the MHz (2026-11-25): 4335, 43350 and 433500 are 433.500, 433 is
  433.000, 4335125 is 433.5125; fewer than three digits are refused with "Type the MHz:
  433500" ("MHz yazın: 433500") and the frequency stays. Before, only six or seven digits counted and any other entry was
  dropped silently, so A or B went back to an older frequency (maybe a refused one, e.g. a satellite frequency typed
  earlier) while the user believed the typed one was set: the owner's 1.0.2 report "Satellite segment" on 432.275 /
  433.500 (that pair itself passes every rule; `tests/plus/test_ui_xband.c` `owner_pair`, typed and picked, EN + TR).
- **CW ID every 10 minutes**: the callsign (the radio name, `radio_cwid_callsign`: refused to start without one) in
  Morse on each frequency transmitted on since the last ID: after the first over, then again once 10 minutes have passed
  and there was traffic (as the SFR repeater's ID); the CW beacon's keyer (FM carrier, the settings' speed and tone).
- **At most 3 minutes an over**: cut at 9,000 frames or at the memory's end, whichever comes first (here the memory).

Design: `integration/radiofoundry/xband/` - `xband.c` (portable: the rules, the state machine LISTEN / RECORD / SEND /
ID, the frame store over up to three memory pieces), `radio_xband.inc` (the radio core: the session channel, the
voice sink and source wrapped for the session, keying through `ptt_down` so every gate of a user's transmission holds
- TX inhibit, the battery, the band, the radio's time-out - the CW ID through `cw_begin`, the request filter, the
restore), `ui_xband.c` (the form, the picker, the question, the lock, Home's line). The memory: the P25 worker's `voice`
(6,916 B), `fifo` (5,788 B) and the call replay's `rp_buf` (4,400 B), lent while the worker is idle (`p25_lab_lend`;
the session's DMR channel stops a P25 receive first, 2 s at most, else it ends "no memory") and given back zeroed
before the user's channel returns (`p25_lab_give_back`); while lent, every worker start refuses. The cost of that: no
P25 / YSF receive during a session (it is DMR anyway) and the call replay's last P25 call is gone after one.
Deviations from docs/r14.md: no separate duty limit (the owner's rules name the 3-minute over; the radio's own time-out
applies to each transmission too); no ID at the very end (the stop must be immediate); the ID on each frequency
actually used rather than always both.

Cost (public build, `--plus --public --stack-check --verify-rebuild`, on top of last calls): FLASH 812,416 ->
820,032 B (+7,616, strings and Turkish included), static RAM 209,744 -> 209,904 B (+160; **1,552 B free**: the
picker's zone and channel share the tool screens' buffer, the session's memory is the P25 worker's, the engine's own
state is packed); every task's deepest stack path unchanged (UI 196 B, radio 760 B, start 348 B free beyond the margin;
the stack check follows the wrapped voice sink and source and the engine's io through `plus_xband.STACK_EDGES`).
Owner build (`--plus`): FLASH 891,192 -> 898,804 B (+7,612; **2,316 B free: below the 11,500 B owner rule**, as
docs/r14.md foresaw without a reclaim), RAM 209,792 -> 209,952 B (1,504 B free). Both zero warnings, forced rebuild
identical. Round 14 xband in all (items 43 and 46): public +9,808 B flash / +296 B RAM, owner +9,808 B / +296 B.

Rebased onto `ddm25` da7577c (DOTA pairing without typing: base public 810,388 B / 209,616 B, owner 889,160 B /
209,664 B); `radio_dota.inc`'s take is unchanged there, so the guard that keeps DOTA off a cross-band session stands
as it was. 8 B more of static RAM taken back for the owner build (the radio core's time is `hal_millis()`, the session
counters 8-bit). Now: public FLASH 820,184 B, RAM 209,904 B (**1,552 B free**); owner FLASH 898,960 B (2,160 B free;
the owner build's flash is not a blocker any more: the owner's radio runs the public build and the ID database moves
to a data pack), RAM 209,952 B (1,504 B free). Round 14 xband over the new base: public +9,796 B flash / +288 B RAM,
owner +9,800 B / +288 B. Both zero warnings, forced rebuild identical, stacks unchanged.

Rebased again onto `ddm25` 42a0ff4 (round 14 APRS job: items 48, 47, 49; the shared tool-screen buffer now also holds
the APRS station page's copy, the cross-band picker's zone and channel beside it). Public build: the base with last
calls and cross-band compiled out (`--feature LAST_CALLS=n --feature XBAND=n`) 814,976 B / 209,640 B; with them
**824,132 B flash, 209,928 B static RAM: 1,528 B free** (round 14 xband +9,156 B / +288 B); zero warnings, forced
rebuild identical, stacks unchanged (UI 200 B, radio 760 B free). **The owner build (`--plus`, with the ID database) no
longer links: FLASH overflows by 1,784 B** with the APRS job and this one together; it waits for the ID database's
move to a data pack (coordinator, 2026-11-20).

Rebased onto `ddm25` 8242a43 (round 14 air items and the user data packs: the built-in ID database gone, so `--plus`
and `--plus --public` build the same image; About's text buffer on the heap; DOTA can send a data pack). The data
pack sessions are DOTA sessions taken through the same `dota_take`, so `radio_dota.inc`'s guard (no DOTA while a
cross-band session runs) covers them, and Tools > Cross-band refuses to start while any DOTA session runs
(`dota_on()`). The last calls' hook into `ui_dual.c` now anchors right after multi-watch's part (air watch's follows
it). Both builds: **830,568 B flash, 209,368 B static RAM: 2,088 B free** (the base with both compiled out 821,412 B / 209,072 B: round 14 xband +9,156 B / +296 B);
zero warnings, forced rebuild identical, stacks unchanged (UI 184 B, radio 760 B, start 348 B free: as the base).

### A mode per side (2026-11-24, branch `xbmulti`; docs/xband-multiproto-study.md steps 2 and 3)

The form has **A mode** and **B mode** rows (DMR, FM, P25, NXDN; a channel picked brings its mode, a YSF or dPMR channel
is refused). An over goes from one side to the other only where the pair is built (`xband_pair_ok`); a pair built one
way listens on its source side only (no dwell to the other side), and comes back there after each over and CW ID.

| Pair | How | Over length | Proven |
|---|---|---|---|
| DMR -> DMR | as above: AMBE+2 air frames as heard (9 B) | 37.98 s | host; XB-1..8 not yet on the radio |
| NXDN -> DMR | the NXDN receiver's voice fields (each a DMR air frame, docs/nxdn.md) recorded as they play (`radio_nxdn.c` hands them to the engine), sent through the call stack as a DMR over from our ID to the NXDN destination number (group or unit as heard) | 37.98 s | host (engine); the NXDN receiver itself never heard a real NXDN source |
| DMR -> FM, NXDN -> FM | the frames kept as heard; while the over is sent they go to the DMR voice bridge's sink one per 20 ms (as an NXDN call's do), so the stock AMBE+2 codec decodes them in the audio task on its own stack (not the radio task: the codec needs about 4 KB of stack); the decoded blocks are taken from the bridge's mixer hook (`ambeVoiceSetMixer`) into 8 blocks (160 ms) of the lent memory and played into the FM modulator through the SSTV / APRS tone path (`hal_afsk_t.tx_pcm`, level 50 as SSTV); the carrier through `ptt_down`, with the FM side's **TX sub-tone** (CTCSS / DCS) on it when one is set (`ch->tx_tone`, the same the board's `tx()` puts on a normal FM channel's carrier; the DCS turn-off tail is `ptt_release`'s) | 32.3 s (1,615 frames: the 2,560 B of decoded blocks come out of the memory) | host with a fake codec and tone path; the stock decoder in FM board mode and the level on the air: radio only |
| FM -> DMR | the FM receive audio captured and encoded as the over is heard (owner 2026-11-25; **HARDWARE-UNVERIFIED**): the DM-32's modem does not route FM receive audio onto the 8 kHz PCM stream (`hal_audio.h`), so the radio task reads the de-emphasised FM receive audio through `board.afsk` (the APRS / NXDN receive path, 8 kHz) into a ring in the lent memory, and the audio task's stock AMBE+2 encoder takes it as its microphone (`ambeVoiceSetMicSource`, a guarded hook in `ambeVoice.c`), FEC-encoding each 20 ms block into a 9-byte air frame; the radio task drains those frames into the engine as a DMR over sent through the call stack to the **DMR side's TX talkgroup** (FM carries no talkgroup, so the FM side is heard only when the DMR side has one set, `xband_listens`; with "As heard" the pair stays one-way DMR -> FM and nothing listens on FM). The squelch opening is the "heard" signal; an **RX sub-tone** on the FM side relays only a carrier carrying it (the radio's own `tone_ok`, none set: carrier squelch) | 37.98 s | host: the engine relay (`test_xband.c`), and the capture / encode / relay plumbing and tone gating with a fake encoder and a faked `board.afsk` receive path (`test_xband_radio.inc`); the FM receive audio level, the de-emphasis and the encoder on the air: **radio only, never run** |
| P25 -> P25 | the native receiver owns the session's P25 channel (any NAC, any talkgroup, our DMR ID as the unit ID); the worker plays nothing and hands every IMBE frame it would play (admitted clear voice, decoded) to a 16-frame ring at the start of its lent FIFO; the over is sent by the native transmitter's own PTT path (`native_lab_request`, radio_sm_tx_check, battery, time-out) with the ring in place of the microphone (`p25_voice_tx_imbe`: the encoder skipped), the heard NAC, the talkgroup heard and our ID; PTT is let go when the worker says sent | 18.2 s (909 frames of 11 B: the FIFO past the ring and the call replay's frames; the worker's voice context stays its own) | host: the real worker sends the ring bit for bit and hears it back (`test_xband_worker.c`), the real native receiver / transmitter with a fake worker (`test_xband_radio.inc`); on the air: radio only |

Refused (`XB_R_MODE`, "Mode pair not supported"): FM -> FM / P25 / NXDN (only FM -> DMR encodes FM receive audio),
anything -> NXDN (no NXDN transmitter), P25 <-> DMR / FM / NXDN (transcoding), NXDN -> NXDN; YSF is no mode here. FM is
heard where the other side is DMR **and that DMR side has a TX talkgroup** (then FM <-> DMR both ways; without one a
DMR / FM pair is one-way DMR -> FM, as before 2026-11-25). Every refusal before it stays as it was (amateur bands,
PMR446, repeater segments and the list, satellite segments, APRS, A = B, a repeater channel, the callsign, the DMR ID,
a band the radio cannot transmit on, a DOTA session), and so do the question, the lock, CROSS and the CW ID. **No new
TX or band limit was added**; the FM TX sub-tone keys through the same `ptt_down` / `board.radio->tx()` path a normal
FM channel does, and the FM receive side only receives (it never keys).

**FM sub-tones (owner, 2026-11-25).** An FM side of the form has an **RX Tone** row and a **TX Tone** row
(`CONFIG_SUBTONE`; None, then the CTCSS / DCS picker, as a channel's tones). A picked FM channel brings its own tones.
RX Tone gates an FM -> DMR receive side (only a carrier with the tone is relayed; none: carrier squelch). TX Tone goes
on a DMR / NXDN -> FM carrier. Both are the radio's own sub-tone path (`ch->rx_tone` / `ch->tx_tone`), not the voice
TX path and not the `tx_pcm` audio: the TX sub-tone is generated by the board's `tx()` beside the `tx_pcm` carrier, so
it needed no new transmit code. Stored on the side as (type, value) so the engine stays free of `hal_radio.h`.

**FM side not heard (owner, 2026-11-26).** A DMR / FM pair whose DMR side's TX talkgroup is "As heard" is a valid
one-way DMR -> FM session and still starts, but Start shows the toast **"FM->DMR off: set a DMR TX TG"** ("FM->DMR
kapalı: DMR TX TG girin") in place of "Cross-band on: Back stops" (Home's bottom line still says Back stops it), so
the user knows the FM side is not relayed. Nothing is refused for it.

**FM details (2026-11-26, after review).** A DMR -> FM over's tone path stays routed until the carrier is off: while it
is routed the DM-32 keeps the microphone muted (`afsk_tx_route` -> `hrc7000_codec_mute`), and with a **DCS TX tone**
`ptt_release` holds the carrier `RADIO_SUBTONE_TAIL_MS` (300 ms) for the turn-off code, so no room audio can reach the
modulator in that tail (before, the route was let go first and the codec unmuted for the tail). A stop during the tail
cancels it cleanly (the board's tail off, the carrier off, then the route). The board's FM receive ring has one owner
(`hrc_fm_rx_start`), so FM caller ID, the pager and APRS receive stay off it while a session runs (they would otherwise
hold it and the first FM overs of an FM -> DMR side would be lost). The session channel is `no_eco`: battery saving
never sleeps the receiver on an FM receive side. **Known limit (not fixed):** with **squelch 0** and no RX Tone an FM
receive side is always open, so the session records noise until the store (about 38 s) or the 3-minute cut and stays
on the FM side, never listening on the other side; nothing is sent until the "carrier" ends, and Back stops it. Ending
the over at the cut instead would make such a side transmit ~38 s of noise on DMR over and over, unattended, so it was
left as it is: keep the squelch above 0 or set an RX Tone for an FM -> DMR side (radio row XB-16).

How the radio core keeps the guards: DMR and FM overs key through `ptt_down` (TX inhibit, the battery, the band, the
radio's time-out); a P25 over through the native transmitter's PTT path, the same one a user's P25 PTT takes. While a
session runs, `native_lab_request` passes no PTT to the native transmitter except the session's own (`xband_native_key`):
a user's PTT on the session's P25 channel gets the deny tone like any other. The radio task does not run the radio
core's poll while the native receiver owns the radio, so the session is polled from `radio_sm_native_maintenance`
then. Before the CW ID on a P25 side and at the session's end the channel becomes an FM placeholder, so the native
receiver lets go first (`xband_in_t.id_wait` holds the engine meanwhile; an ID that never got keyed beeps and does not
count); the memory is given back and the user's channel tuned only after it let go (5 s at most).

Cost (`--plus`, over `ddm25` b2ece2e with rxnac, about 890,276 B / 204,968 B): **FLASH 893,908 B (about +3,630; 7,212
B left of 901,120), static RAM 205,016 B (+48; 6,440 B free)**; zero warnings, forced rebuild identical, every task
fits (the radio task's deepest path now runs through the P25 keying into `native_lab_request`: 324 B free).

Host tests: `tests/plus/test_xband.c` (every pair accepted or refused, the sides heard, PMR446 / repeater refusals with
mixed modes, NXDN -> DMR and NXDN -> FM one way both directions, FM heard only with a DMR TX talkgroup (then both
ways), an FM over relayed as DMR to the DMR side's TX talkgroup, P25 frames of 11 B intact and their capacity, an ID that was
never keyed), `tests/plus/test_xband_radio.inc` (DMR -> FM through the real radio core and voice bridge with a fake
tone path: the FM carrier on B, every frame to the bridge, the blocks played out, the ID, a tone path that refuses;
**DMR -> FM with a TX CTCSS** on the carrier (`ch->tx_tone`); **FM -> DMR** through the real radio core with the
faked `board.afsk` receive path and a fake encoder: an FM over captured, encoded and relayed on B to the DMR TX
talkgroup, and **RX tone gating** (a carrier without the RX tone is not relayed, one with it is; the user's own
channel tones back after), the encoder handed the FM ring's samples (never the microphone) and the microphone again on
a later DMR PTT after a stop or a critical battery mid-capture, the tone path's route (the microphone muted) held
through a **DCS turn-off tail** and a stop in the tail cut cleanly, battery saving never sleeping the FM side; P25 -> P25 through the real native
receiver and transmitter: the channel taken, PTT refused with the deny tone and never handed on, 300 frames recorded
and handed back in order with the heard NAC, talkgroup and our ID, the ID after the native receiver let go, the stop),
`tests/plus/test_xband_worker.c` (the real P25 worker: the lend, no microphone, 120 frames from the ring out bit for
bit in LDUs, the same blocks heard back into the ring, nothing played, the lent memory untouched, the give back),
`tests/plus/test_ui_xband.c` (the mode rows, an FM side's RX / TX Tone rows and the CTCSS picker, every pair refused
with its toast, DMR -> FM still refused on a repeater segment and PMR446). Radio rows: XB-9..XB-15. **Nothing of
this has been on the air; the FM -> DMR encoder and audio level are radio-unverified.**

Tests: `tests/plus/test_xband.c` (the rules at every segment's edge; an over recorded and sent in order; B to A, a
private call; the dwell, held by bursts; a key-up and an encrypted call not relayed; a recording whose end never comes;
the cut at the memory and at 3 minutes, one beep; a refused transmission; one cut short on the air; the CW ID's first
time, the 10 minutes, a refused ID; the stop on the air, the battery, no memory), `tests/plus/test_xband_radio.inc`
(the real radio core and DMR call stack on the simulated modem, after upstream's and Classic's radio suites: the
session channel, PTT refused, requests dropped, a call heard on A sent on B with every voice burst as heard, the
header to the talkgroup from our ID, the terminator, the CW ID in FM on B and DMR back, the dwell, the stop restoring
the FM channel and the memory, a refused transmission, a P25 worker that keeps its memory), `tests/plus/test_ui_xband.c`
(10 flows, English and Turkish: the form, every refusal, the picker, the question, Home while it relays, the lock, the
stop, an end by itself; the layout). Radio rows: `docs/plus-radio-test.md` "Round 14 xband", XB-*.

### Segments free: the # key (2026-11-25, branch `xbfree`)

Owner decision (2026-11-25, in chat): on the Tools > Cross-band form **#** switches "segments free" on and off. While
it is on, the band plan's **segment** refusals are lifted: the satellite segments (145.800-146.000, 435-438 MHz), the
repeater input / output segments, the repeater list's frequencies, APRS 144.800. **Always kept**: outside 144-146 /
430-440 MHz, PMR446, A = B, a repeater channel (RX and TX differ) from the picker, the callsign, the DMR ID, a pair of
modes not built, a band the radio cannot transmit on, a DOTA session, the attended-only question, the lock, CROSS, the
CW ID and every TX time-out.

- **RAM only, off at every power-on**, never written to the settings (`segs_free` in `xband.c`); it stays as set while
  the radio runs (leaving and opening the screen again keeps it).
- **Shown**: the hint names the key and its state, "# segs: off" / "# segs: on" (Turkish "# bölüm: kapalı" /
  "# bölüm: açık"), as text alternates whose shortest form ("OK  <>  # bölüm: kapalı", 23 characters) fits 220 px
  even with the 9 px large-text font, so the # group is never dropped; while on, the line "Segments free" ("Bölümler
  serbest") stands under the title, on the question page too.
- **Not during a session**: `xband_set_segs_free` refuses while `xband_on()` (from the start request until the end);
  the lock catches # on Home anyway ("Cross-band on: Back stops"), and # on the form during a session would toast
  "Cross-band on: stop it first". So every check of a session (the start's `xband_check`, `xband_begin`'s check again)
  reads the value it started with; nothing caches a result.
- **DOTA is not affected**: `xband_check_hz` (DOTA's band plan, `radio_dota.inc`, `ui_dota.c`) and `ui_xband_refusal`
  always check with the segments; only `xband_check` and the form's repeater-list check read the flag
  (`xband_check_hz_free`).
- Host tests: `tests/plus/test_xband.c` `test_segs_free` (off at power-on; 10 segment frequencies refused off and
  accepted on, the band plan unchanged for both; PMR446, 150.000, 440.500, 143.990, 162.550, A = B, the callsign and a
  mode pair refused either way; a 435.500 session starts only while on; the setter refused between the start and the
  radio core's take and while it runs), `tests/plus/test_ui_xband.c` `segs_free` (EN + TR: the hint and the marker,
  the layout; 435.500, 436.275-like satellite, 145.800, 144.800, 145.600, 439.000, the list's 432.000 / 430.400 reach
  the question while DOTA's refusal still refuses them; 446.100, 150.000, 440.500, A = B, no callsign, the picker's
  repeater channel still refused; # again: refused again; # during a session changes nothing). Radio row XB-14.
- Cost: FLASH 894,664 B (about +500 B; 6,456 B left of 901,120).

### A side's filters and TX values (2026-11-25, branch `xbfree`)

Owner request (2026-11-25, through the coordinator): per side, what is recorded there and what is sent there. Each side
of the request (`xband_side_t`, `xband_req()->side[0/1]`) has RX filters and TX values; RAM only like the rest of the
request (frequencies and modes are not saved either). The old single colour code / slot pair (`cc`, `ts`, used for
both sides and both directions) is gone.

| Side mode | Rows (under B mode, A's first, then B's) | Default | Where it acts |
|---|---|---|---|
| DMR | RX CC: 0-15 or Any | Any | the session channel's colour code (`CODEPLUG_CC_ANY`: the call stack hears every colour code, `CONFIG_DMR_ANY`) |
| | RX TS: 1, 2 or Any | Any | the channel's slot (`CODEPLUG_TS_ANY`: either, the first heard holds the call) |
| | RX TG: a number or Any (0) | Any | the engine: `xband_rx_begin` records an over only to that talkgroup (or unit) |
| | TX CC 0-15, TX TS 1-2 | 1, 1 | `xb_key_dmr` sets them on the channel before `ptt_down` (so `radio_sm_tx_check` never sees Any) |
| | TX TG: a number or As heard (0) | As heard | the engine passes it to `io->key` as a group call; As heard: the talkgroup (or unit) heard, group or private as heard |
| P25 | RX NAC: 000-F7D or Any (F7E) | Any | the channel's NAC for the native receiver, and the radio core drops ring frames of another NAC (`xband_nac_ok`) |
| | TX NAC 000-F7D | 293 | `xb_key_p25`: the over goes out with it (before: the NAC heard) |
| | TX TG 1-65535 or As heard | As heard | the engine, as for DMR |

NXDN sides have no rows (heard only, its RAN is any); FM sides have an RX Tone and a TX Tone row (the FM -> DMR
section below). Editing: Left / Right (and the
knob) step and wrap (Any after 15 / 2 / F7D); digits type a number (talkgroup 8 digits, colour code 2, NAC 3 digits
read as hex: 0-9 typed, A-F reached with Left / Right); a value out of range is refused with "Out of range" ("Aralık
dışı") and the old one stays. A mode change that leaves a P25 side with a DMR-sized TX TG puts it back to As heard. A
channel picked from a zone brings its TX values: DMR its colour code, slot and its group talk contact
(`codeplug_channel_talk_contact`); P25 its TX NAC (`codeplug_p25_tx_nac`); the RX filters stay as they are.
Labels are the usual abbreviations ("A RX CC", "B TX NAC"), values "Any" / "As heard" ("Tümü" / "Duyulan").
Every TX guard stays: the band plan, the question, the lock, the CW ID, `ptt_down` / the native PTT path (TX inhibit,
battery, band, time-out), `xb_key_p25`'s NAC and talkgroup range checks.

Host tests: `tests/plus/test_xband.c` `test_sides` (the defaults; RX TG 2862: an over to 91 not recorded, one to 2862
recorded and sent; TX TG 101: a private call heard goes out to TG 101 as a group call; RX NAC 659 passes 659 only, Any
passes all; a P25 side ignores an RX TG field), `tests/plus/test_xband_radio.inc` `test_xband_sides` (the real radio
core and call stack: A on CC 2, the modem's colour code 2; a call on CC 1 not recorded; one on CC 2 sent on B on CC 3,
slot 2, the header to TG 101 from our ID; B heard on its RX colour code after) and `test_xband_p25_sides` (the real
native receiver: A's channel NAC 659, 90 frames of NAC 293 taken and dropped, 90 of NAC 659 recorded and sent with B's
TX NAC to TG 101), `test_xband_p25` now sends with B's TX NAC 1C8, `tests/plus/test_ui_xband.c` (the rows for DMR, P25,
NXDN sides, Left / Right and typed values, out of range refused, EN + TR, the layout). Radio row XB-15.
Cost: FLASH 895,924 B (+1,260 over the # step; **5,196 B left** of 901,120), static RAM 205,072 B (+48); zero warnings,
forced rebuild identical. **Host-tested only; nothing of it has been on the air.**

### FM -> DMR and FM sub-tones (2026-11-25, branch `xbandfm`)

Owner request (2026-11-25, approved through the coordinator): (1) **FM -> DMR** cross-band - FM on the receive side,
DMR on the transmit side, the FM receive audio encoded and sent as DMR; (2) **FM CTCSS / DCS** on the FM side - a RX
sub-tone that gates an FM -> DMR receive side, and a TX sub-tone put on a DMR / NXDN -> FM carrier. Both are in the
pair table and the "FM sub-tones" note above.

- **FM -> DMR** (HARDWARE-UNVERIFIED). Only the *engine* half is host-testable with the real codec absent: FM joins
  the receive sources (`xband_pair_ok` FM -> DMR; `xband_listens` hears the FM side only when the DMR
  side has a TX talkgroup, since FM carries none and an over with nowhere to go would only beep), stored and relayed exactly as a DMR or
  NXDN source (9-byte AMBE+2 frames). The *radio* half (`radio_xband.inc`) is new and radio-only: on the DM-32 the
  modem does not put FM receive audio on the 8 kHz PCM stream (`hal_audio.h`; the board has no `audio_tap`), so the
  audio-task encoder would otherwise see the microphone. The radio task reads the FM receive audio through
  `board.afsk` (the proven APRS / NXDN path, 8 kHz, de-emphasised) into a ring in the lent memory; the audio task's
  stock encoder takes it as its microphone through a guarded hook (`ambeVoiceSetMicSource` in `ambeVoice.c`, NULL for
  normal DMR TX) and FEC-encodes each block; the radio task drains the frames (`ambeVoiceSource`) into the engine. The
  FM receive audio level into the encoder and the de-emphasis are **unverified on the owner's unit** (study step 4
  wanted a read-only measurement first); nothing of it has run on the radio.
- **FM sub-tones** reuse the radio's own path, so **no new transmit code and no new TX guard**: the TX sub-tone is set
  on `ch->tx_tone` and generated by `board.radio->tx()` beside the `tx_pcm` carrier audio (the DCS tail is
  `ptt_release`'s); the RX gate is `ch->rx_tone` and the radio's `tone_ok`. Stored on the side as (type, value)
  (`xband_side_t`), `CONFIG_SUBTONE`-guarded in the form only.

Cost (`--plus --public`, over `ddm25` 022da23, baseline FLASH 893,900 / RAM 205,352): **FLASH 895,104 B (+1,204;
6,016 B left of 901,120), static RAM 205,704 B (+352; 5,752 B free)**; zero warnings, forced rebuild identical, stacks
unchanged (the FM capture adds `ambeVoiceAudioBlock -> tx_block -> xb_fm_mic` and the radio task's
`xb_fm_rx_poll -> ambeVoiceSource` to `plus_xband.STACK_EDGES`).
After the review fixes and the "FM->DMR off" toast (2026-11-26, rebased on `ddm25` d4c053a): **FLASH 896,068 B (+312
over 7b03e6f's 895,756; 5,052 B left), static RAM 206,208 B (+0)**; zero warnings, forced rebuild identical, the radio
task 316 B free (`xb_fm_fill` out of line keeps its 128-byte buffer off the deepest path).

Host tests: `tests/plus/test_xband.c` `test_fm_to_dmr` (with a DMR TX talkgroup FM <-> DMR both ways and an FM over
with no talkgroup heard relayed to it; without one the FM side is never tuned) and `test_rules` (the listens table with
and without the TG), `tests/plus/test_xband_radio.inc`
`test_xband_fm_tx_tone` (DMR -> FM, the TX CTCSS 88.5 on `ch->tx_tone`), `test_xband_fm_to_dmr` (the real radio core
with a faked `board.afsk` receive path and a fake encoder: the receive audio captured, encoded and relayed on B to
TG 101) and `test_xband_fm_rx_tone` (a carrier without the set RX tone not relayed), `tests/plus/test_ui_xband.c`
`fm_tones` (an FM side's RX Tone / TX Tone rows, stepping the CTCSS picker, EN + TR). Radio rows: `docs/plus-radio-test.md`
XB-16..XB-18. **Nothing of this has been on the air; the FM -> DMR encoder path is radio-unverified.**

## DMR receive audio diagnostics (`CONFIG_DMR_AUDIO_DIAG`, ours; branch `fix-dmr-audio`)

Owner's report on v1.0.0-beta.3 (public build): received DMR audio sounds crackly / scratchy and artificial; our
transmit is heard clean. Whether beta.2 or earlier builds did the same is not known.

**What changed since beta.2, against the receive audio path.** None of it runs in that path during a call:

| Change | Why it is not the cause |
|---|---|
| DOTA step 0, `PLUS_AUDIO_MUX_NO_APRS` | the ring was written only when `aprs_on`, set only through `rx_by_stream()`, which needs `board.audio_tap`; the DM-32 has none, so the ring was dead code before (`core/aprs/aprs.c` `rx_by_stream`) |
| DOTA amplifier (`AMP_DOTA`, `speaker_click`, `afsk_monitor`) | only with `afsk_tx` (a DOTA FM transmission) or a click asked by a session (`radio_dm32.c` patch in `tools/plus_dota.py`) |
| DOTA radio core, data service hook, beeps | `dota_request` / `dota_rf_poll` return at once without a session; the UDP hook only for DOTA's port |
| Home frequency (`CONFIG_HOME_FREQ`) | one text row drawn by the UI task (priority 1, below the audio and DMR tasks at 5) |
| Data packs (main after beta.3) | ID lookups run in the radio task (priority 4) on the data chip's own SPI bus with a mutex: no interrupt lock, nothing the audio task waits for |
| Last calls, cross-band (main after beta.3) | last calls are fed in the UI task, RAM only; cross-band wraps the voice sink only while a session runs (`radio_xband.inc` `xb_take` / `xb_give`) |

**The path itself** (unchanged since Classic r12): `dmr_call` (DMR task, priority 5) -> `ambeVoice.c` `sink_frame`
(FEC, a queue of 8 frames, playback after 3) -> the audio task (priority 5, woken by the microphone interrupt every
20 ms) runs `rx_block` -> the stock AMBE+2 decoder from the codec slot -> one 160-sample block into the speaker queue
(4 slots) -> a 2 ms timer pushes 32-sample chunks into the HR_C7000 prompt FIFO while AUDIO_CONTROL b31 says there is
room (`build_radiofoundry.py` r12 patch on `audio_pcm.c`).

**Ranked candidates.**

1. **No margin when the speaker starts** (most likely; a design weakness, host-tested). The speaker route turns on
   inside the first voice block's callback and empties the queue; the next block is pushed into an empty FIFO at once,
   so it and the queue hold exactly one block. Any later block that comes out of the decoder later than the first one
   leaves the FIFO empty: a click / crackle, until enough late blocks have built a margin. A block's latency varies
   with the decoder and with the DMR task (same priority, time sliced) handling a burst every 60 ms.
   `tests/plus/test_dmraudio_pcm.c` reproduces it on the real driver: first block 2 ms, later ones 2 / 7 ms -> the
   FIFO runs dry for 4 ms (mode 0); with one block of prefill, never. The FIFO has no empty flag and may replay stale
   chunks when it runs dry (`modem-hrc7000.md` 8.4: "Flushing stale audio: fill with 0x7F bytes"): that would sound
   rough rather than silent.
2. **Feeding by the b31 flag instead of a clock.** P25 on this FIFO sounded "choppy, accelerated" with this feeding
   and "works perfectly" paced at one chunk per 4 ms (lab `PROGRESS.md` 2026-11-06, `results/playback-pacing.json`:
   legacy 546 full refusals and 86 pushes within 500 us; paced none). DMR still uses the b31 feeding (lab
   `docs/receive-audio.md`: "Normal non-P25 audio retains legacy FIFO service"). That P25 test changed two things at
   once, so it does not prove which one helped.
3. **Frames lost or concealed** (`un`, `cc`, `ls`, `bd` counters): an underrun of the AMBE queue repeats the last frame
   (robotic); `bd` / `be` high means a weak or distorted signal, not our audio path.
4. **Decoder arguments.** `vocoder.c` calls the stock decoder with flags 0 and `r3 = D[0x1166]`; the vendor wrapper
   passes "a flags word" not documented (`codec-dm32.md`: "Audio quality against the vendor firmware has not been
   compared"). Only a comparison with another radio on the same transmission can point here; nothing is changed from
   a guess (clean room: no stock disassembly).
5. **Clipping**: `pk` near 32767 on normal speech would mean the decoded level clips at the DAC (codec DAC gain 0 dB).

**What is built.** `tools/plus_dmraudio.py` (one line in `plus_features.prepare`, one switch), the driver part in
`integration/radiofoundry/dmraudio/pcm_diag.inc` (included by `audio_pcm.c` after `pcm_playback.inc`):

- Tools > Diagnostics, page one, five lines first (debug text, not translated; at most 26 characters, counters stop
  at a cap):

  | Line | Fields |
  |---|---|
  | `dv m1 in150 pl147` | FIFO feed mode; AMBE frames from the air; frames played |
  | `dv cc2 un1 q4 pk12000` | blocks concealed; AMBE queue underruns; the queue's most; the call's peak sample |
  | `dv bd3 ls4 be56` | frames FEC could not fix; frames lost; bit errors fixed |
  | `sp gp7/4.0 fu300 dr1` | times the FIFO ran dry / the longest (ms), by an 8 kHz play model; FIFO full refusals; blocks dropped (each call's first block is dropped by the route change, as before) |
  | `au bl2.0-8.0 sl1 ov2` | block latency min-max (microphone block complete -> speaker block queued, voice blocks only, ms); blocks 15 ms late or more; microphone blocks the audio task missed |

- On that page with a channel shown: **0** steps the feed mode m0 -> m1 -> m2 -> m3 -> m0, **9** zeroes the counters
  (the voice queue's, the FIFO's, the DMR glue's). m0 = as shipped; m1 = prefill (after the queue empties, the FIFO
  waits for 2 queued blocks or 25 ms); m2 = P25's pacing for every stream; m3 = both. RAM only: power-on is m0.
- Costs (public build on 743c1b7): FLASH 830,592 -> 831,984 B (+1,392), static RAM 209,368 -> 209,432 B (+64; 2,024 B
  free). m1 adds 20 ms of delay at the start of each over and may cut up to 20 ms more of its tail (the route turns
  off when the AMBE queue ends, which empties the speaker queue, as before).

Tests: `tests/plus/test_dmraudio_pcm.c` (the real generated driver and audio task against a prompt FIFO model: m0 runs
dry after a fast first block, m1 and m3 do not, the counters match the model, a one-block stream still plays, the
mode applied while running, the reset), `tests/plus/test_ui_dmraudio.c` (the real formatter and digit handler cut out
of the generated `diag_dm32.c`; 4 flows, English and Turkish, layout). Radio rows: `docs/plus-radio-test.md` "DMR
receive audio", DA-*. Next: the default becomes the mode the rows show clean (one line), or the counters point at 3-5.
**Round 2 (branch `fix-dmr-audio-2`, after DA-1..3 on v1.0.0-beta.4).** The owner's counters, each a ~30 s run after
9 (`in` 177-219 frames: about 4 s of voice actually received):

| Mode | rx | in / pl | cc / un | bd / ls / be | pk | sp gp | fu | dr | au bl / sl / ov |
|---|---|---|---|---|---|---|---|---|---|
| m0 | -103 dBm | 219 / 215 | 19 / 3 | 4 / 15 / 490 | 1118 | 0 | 1676 | 999 | 0.2-4.6 / 0 / 0 |
| m1 | -99 | 177 / 177 | 3 / 3 | 0 / 3 / 331 | 1014 | 0 | 1808 | 905 | same |
| m2 | -100 | 177 / 177 | 3 / 3 | 0 / 3 / 306 | 1064 | 2 / 2.0 ms | 0 | 577 | same |
| m3 | -98 | 177 / 177 | 3 / 3 | 0 / 3 / 313 | 836 | 2 / 2.1 ms | 0 | 440 | same |

Heard: m0 and m3 cleaner than m1 and m2, none clean. What this says:

- **Candidate 1 (the FIFO running dry) is not supported**: `gp0` in m0 and m1; the block latency (0.2-4.6 ms) is well
  inside its 20 ms; no microphone block lost. The FIFO is deeper than the model's two chunks, or the first block is not
  the fastest; either way it does not run dry on this radio.
- **`dr` was not a loss**: on a DMR channel the PCM stream keeps running between calls with the speaker route off; the
  FIFO feed returns at once, the 4-slot queue fills, and every later block (50 a second) went to `play_diag[8]`
  ("queue full"). `dr` now counts only blocks lost to a full queue while the speaker plays (`spk_routed`). **`fu`** is
  normal for the b31 feed: each 2 ms tick pushes until the FIFO refuses once, so a refusal per tick while voice is
  queued; the paced modes never fill it (`fu0`).
- **The signal**: about 2 bit errors fixed per frame (`be` 306-490 over 177-219 frames) at -98..-103 dBm. The FEC fixes
  errors only in the protected parts (C0 Golay 24,12 and C1 Golay 23,12: 47 of the 72 channel bits); 2.3 corrected
  errors in 47 bits is a raw bit error rate near 5 %, so the 25 unprotected bits (C2, C3) carry about one error a frame
  that nothing fixes: that alone sounds warbly / robotic on AMBE+2. A DMR receiver is usually near 5 % BER only around
  -115..-120 dBm, so at -100 dBm either the signal is weaker than the reading says or the receiver is off frequency /
  distorted. **This is now the first candidate.** `cc19` / `ls15` in the weakest run (m0, -103 dBm) fit it.
- **The level**: `pk` 836-1118 of 32,767 on speech, about -30 dBFS. Nothing in our path scales the decoded samples:
  `vocoder.c` `decode_run` copies the codec's output (flags 0, `r3 = D[0x1166]`, the stock wrapper's values,
  `codec-dm32.md` "Calling convention"); the decoder is set up with `D[0x116A] = 128`, `D[0x116C] = -20` exactly as the
  stock init routine does (`codec-dm32.md` C, steps 1 and 4: their meaning is not documented; the encoder gets the same
  pair); `ambeVoice.c` and `audio_pcm.c` move the samples unchanged; the codec DAC is at 0 dB (`GCR_DACL` 0x80,
  `hrc7000_power_on_init`; the DM-32 never changes it, its volume knob is analog after the amplifier). FM never passes
  the DAC (the FD6818's audio goes straight to the amplifier, `hardware-dm32.md` 9), so there is no digital FM level to
  compare. Beeps go the same digital way at `level x 160` (`beep.c`, default level 50: 8,000 peak, about -12 dBFS),
  so decoded speech sits about 18 dB under the beeps. Whether stock plays it louder (a gain after its decoder, or other
  `dec_set` values later) cannot be seen without reading stock code (clean room). How loud the far end's speech is also
  matters: a quiet transmitter decodes quietly.

**Added in round 2:**

- Key **8** on the page: a digital gain on the decoded voice, x1 -> x2 -> x4 -> x8 -> x1, saturating at the 16-bit limits
  (`ambeVoice.c` `rx_gain`, in the audio callback after `rx_block`, before the beeps are mixed in: the beeps keep their
  level; it also applies to NXDN / dPMR / YSF voice on the same sink). RAM only, x1 at power-on up to beta.5 (x2 since
  beta.6, below); 9 keeps it. x1 leaves
  every sample as it was.
- A sixth line `dv cl<clipped> po<peak out>`: samples the gain saturated (until 9) and the latest call's peak after the
  gain. The first line shows the gain: `dv m0 x1 in.. pl..`.
- `dr` counts only real losses (above).

Costs (public build on bb6f554, the owner profile the same): FLASH 837,952 -> 838,352 B (+400), static RAM 209,544 ->
209,560 B (+16; 1,896 B free). Tests: `tests/plus/test_dmraudio_gain.c` (the generated `ambeVoice.c` with the
real FEC: x1 unchanged, x2 / x4 exact, x8 saturating with every clipped sample counted, the call's peak after the gain,
the beeps mixed after it, the reset keeping the gain); `test_dmraudio_pcm.c` gains the idle-stream case (drops not
counted) and the held-FIFO case (counted); `test_ui_dmraudio.c` 5 flows (key 8 added), English and Turkish. Radio rows
DA-7..DA-11.

**Result (owner's radio, v1.0.0-beta.5, 2026-11-21).** `m0 x4` sounded bad, `m3 x2` and `m3 x4` clean; the owner
chose x2 (x4 would leave FM, which has no digital gain, much quieter than the digital modes). So the feeding was the cause (candidates 1 and 2 together: prefill and the P25 pacing for every stream)
and the decoded voice was also too quiet. Since v1.0.0-beta.6 both are the power-on default: `dv m3 x2`
(`pd_mode` in `pcm_diag.inc`, `rx_gain_shift` in `tools/plus_dmraudio.py`). The keys still step them for comparison
(RAM only, back to m3 x2 at power-on). The gain also applies to NXDN / dPMR / YSF voice on the same sink, and P25's
decoded voice gets the same x2, fixed (`src/p25/voice.c`, before the sink, plus builds only). FM cannot: its audio goes
from the FD6818 straight to the amplifier and never passes the DAC (above); its level is the volume knob.

## Round 15: channels, zones and DMR rows (branch `r15-channels`, `CONFIG_CHAN_EXTRAS`)

The owner's reports after v1.0.0-beta.3 (`tools/plus_chux.py`, tests `tools/test_chux.py`). One switch for the job; it
needs `ZONE_EDIT` and `CHANNEL_EDIT`.

### 1. Zone size ("I can add a 27th channel, but on Home I can only go up to 26")

The limits are the codeplug's: **80 channels a zone** (`codeplug_zone_capacity()`; 16 in a codeplug that still has
the old 16-channel zone records), **68 zones**, **1024 channels**. Nothing between the codeplug and Home stops below
them, measured on host: the real codeplug, its RFKV records and `zone_edit.c` over a simulated flash grow a zone of FM,
DMR and P25 channels one at a time from 26 to 80, every one read back, after a power cycle too, the 81st refused
(`tests/plus/test_zone_cap.c`; also all 68 zones x 80 checked once); the real radio state machine steps Home through 26,
then 27 added underneath (as a zone edit's write arrives), then 80 positions both ways, and keeps position 80 over a
reboot (`tests/plus/test_zone_radio.inc`). No host path gives 26, so the radio's case is one of: a channel the radio
cannot read (Home's `find_channel` skips it silently, and the zone list hid it: its row vanished), or Up / Down set to
the zone or the talk target (Settings > Keys), or dual / multi-watch skipping the positions the other watched channels
hold. What changed:

- the zone list's **Add channel** row shows `26/80` (dimmed at the capacity, and OK there refuses at once), the channel
  editor's Zones list `26/80` beside each zone the channel is not in, Zones > Create New Zone `5/68`;
- a full zone refuses with **"Zone full: max 80 channels"** (Add channel, Copy here, the channel editor's Zones; the
  last one's toast was not translated);
- a zone position whose channel cannot be read now **shows** in the zone list as `27 ? Ch 123`, "Can't be read"
  (warning colour) instead of vanishing, so the user sees why Home skips it and can remove it (# menu).

Radio test row Z-1 (`docs/plus-radio-test.md`) narrows the owner's case down.

#### Zone size: the real cause (branch `zone27`, after beta.7)

**Correction:** the analysis above was about the wrong thing. The limits are right and Home steps a stored zone to its
end, but the owner's zone did not hold 27 channels: it held 26, and the 27th channel was in **no zone**. Evidence: the
owner's two newest data-flash backups (2026-11-21, the Rust and the C# app's, read locally with
`pc/ddm32_app/codeplug.py`; nothing copied): 27 used channels (FM, DMR, P25, some receive only, every record valid);
zone layout byte 0 (80-channel records); two stored zones: zone 0 **"All channels"** with entries 1-26 then a 0
terminator, zone 1 "Bulunanlar 1" (a Find & save zone) with none; channel 27 ("Simplex 145.500", P25 receive only) in
neither. Nothing in the zone or channel records is odd (no duplicate, no index out of range, no empty or unreadable
channel), so Home's 1..26 was exactly the zone's list.

How a channel ends up outside every zone: without stored zones the radio shows the virtual "All channels" zone, every
used channel (`codeplug.c all_channels`). The first zone the radio makes (Zones > Create New Zone, Copy, or Find &
save's "Bulunanlar N") first stores that virtual zone as zone 0 (`zone_edit.c make_room`) so the user keeps what they
saw: a **copy of the channels of that moment** (here 1-26). From then on a channel made outside a zone (Menu > Channels
> New from current, the VFO's Save as new channel, the editor's Save as new channel) was written alone
(`ui_svc_write_channel`): still named in the channel list, in no zone, so "All channels" on Home stopped at 26 while
the channel list counted 27. Only Copy here and Find & save put the new channel in a zone. Dual / multi-watch step a
letter's zone list the same way, so they stopped at 26 too.

The rule since the fix (`tools/plus_chux.py prepare_new_joins`, `integration/radiofoundry/codeplug/zone_join.inc`,
`CONFIG_CHAN_EXTRAS`): a channel made on the radio (Menu > Channels > New from current, the VFO's Save as new channel,
the editor's Save as new channel, Copy here) is written and put into zones in **one storage job** (`ZONE_OP_ADD_JOIN`;
the zone work runs in the storage job on its `work` zone, nothing new on the UI task's stack):

- **"All channels"**, at its end, always. It is zone 0 while it has the name `make_room` stored it with ("All
  channels"; "Tüm kanallar" typed on the radio counts too). **Renamed**, it is an ordinary zone: new channels then go
  only into the zone they were made for. While the zones are still the virtual one, nothing is written to zones (the
  virtual zone shows every channel).
- **and the zone it was made for**: Copy here's zone at its position; otherwise the zone Home is on, at its end; in
  dual / multi-watch the selected letter's zone (`ui_view()` is the selected letter's view). Not when Home (the letter)
  is on the VFO, and not a Find & save zone ("Bulunanlar N": it holds the finds only). Home on All channels: once;
  Copy here inside All channels: at Copy here's position.
- **never silently in no zone**: a toast after "Saved as channel N" says what happened when a zone did not take it:
  "All channels full, in no zone: ch N" (TR "Tüm kanallar dolu, bölgesiz: kanal N"), "In no zone: channel N" (no All
  channels zone and no zone to take it; TR "Bölgesiz: kanal N"), "All channels full, not in it: ch N" (Home's zone took
  it; TR "Tüm kanallar dolu, dışında: kanal N"), "Zone full, only in All channels: N" (TR "Bölge dolu, yalnız Tüm
  kanallarda: N"). Full is 80, or 16 on a codeplug with the old 16-channel zone records.
  The note travels from the storage job to the UI as one 32-bit word (a sequence, the kind, the number), so the UI
  never pairs one note's kind with another's number; a second save finished before the UI reads the first note
  replaces it (only the later toast shows).
- **a zone write that fails** while the channel is in no zone deletes the channel again, and the toast says "Couldn't
  write the codeplug: not saved"; when All channels took it and only Home's zone write failed, the channel stays and
  the toast says "Zone full, only in All channels".
- **Repair, user-triggered only** (no boot-time writes): Zones > a zone > Zone options > **"Add unzoned channels"**
  (TR "Bölgesiz kanalları ekle") appends every used channel that is in no zone, in number order, while the zone has
  room, in one write (one per 256 channel numbers that have such channels), and says "Added to the zone: N" (TR
  "Bölgeye eklendi: N"), "Zone full, added: N" (some left) or "Every channel is in a zone" (TR "Her kanal bir
  bölgede"). This is how the owner's channel 27 gets into All channels.

Cost (zone27 over ddm25 ab6afc3, measured): FLASH 867,088 B (96.22 %, +1,536 B), RAM 208,576 B (+8 B: the note word
and the UI's last sequence; 2,880 B free), no new zone buffer. Tests: `tests/plus/test_zone_cap.c` `test_new_joins`, `test_legacy16` and `test_copy_into_all` on the real codeplug and
`zone_edit.c` with the owner's zone shape (26 mixed channels, a find zone made, "All channels" stored with 26, the old
write leaves the 27th out; Home on the find zone, on another zone, on All channels, the VFO, Copy here's position, a
taken number, Home's zone full, All channels full with and without another zone, the repair with the count, All
channels renamed, the rollback on a failing zone write, the 16-channel layout), `tests/plus/test_ui_chux.c`
`case_new_joins`, `case_all_channels`, `case_all_full`, `case_unzoned` (the real screens, English and Turkish: Home
steps onto the new channel; another zone, a Find & save zone, the VFO, dual watch with B selected on another zone, All
channels renamed; All channels full said; the Zone options row). Radio test rows Z-1b..Z-1d.

#### Find & save and DOTA into All channels (v1.0.1 candidate, branch `allch2`)

Owner, v1.0.0: Home (Up / Down, the knob) reached 26 channels, Channels listed 33. Home on "All channels" steps zone 0's
stored list (a copy made when the radio stored its first zone); every channel made after that must be put in it by the
write that makes it. Audit of every path that creates a channel on the radio:

| Path | Joins All channels? |
|---|---|
| Channel editor: New from current, Save as new channel, the VFO's copy, Copy here | yes (`ZONE_OP_ADD_JOIN`, beta.7) |
| Tools > Repeaters `*` | yes (`ZONE_OP_ADD_JOIN`, beta.8) |
| Find & save (`#` on the search lists, hold OK on a find) | **no until v1.0.1**: `ZONE_OP_ADD_NEW` into "Bulunanlar N" only; now `ZONE_OP_ADD_JOIN` at the find zone's end |
| DOTA import (one channel, selected channels, new zone, DOTA Clone) | **no until v1.0.1**: only the target / new zone; now `zone_edit_join_all` after the commit (one write, skips what zone 0 holds) |
| CPS / the PC programmer | writes a whole codeplug, zones included (the PC tool's own zone 0) |
| Zones > Add channel / Create New Zone | picks existing channels; no new channel |

`zone_edit_join_all` (zone_join.inc) does nothing on virtual zones or when All channels was renamed. When zone 0 is full the
ones that do not fit stay out and the toast says "All channels full, not in it: ch N". A failed zone-0 write is
noted as "In no zone: channel N" and never undoes the import. Channels made by v1.0.0 are repaired by hand: Zones > All
channels > Zone options > "Add unzoned channels". Tests: `test_find_and_import_join` in `tests/plus/test_zone_cap.c`
(the owner's shape: 26 channels, a find zone, seven finds, All channels 33; an import's zone; zone 0 full; renamed) and
`tests/plus/test_dota_import.c` built with `CONFIG_CHAN_EXTRAS`.

#### Repeaters as channels (beta.8, branch `rptadd`)

Owner's request: in Tools > Repeaters, one key adds the selected repeater as a new channel in the zone the radio is in.
The page's keys before: Up / Down / the knob pick, OK the details (tune the VFO in the details), `#` the nearest repeater's
details, Back. `#` (ACT_CONTEXT) was taken, `*` (ACT_QUICK) was free: ui_app.c opens quick settings on it from every
screen but a few, so `tools/plus_chux.py` adds one exception: on the Repeaters screen `*` goes to the screen first (list
and details) and only where it does not take it (the province level, which has no pick) quick settings opens as before.

What the channel is (`integration/radiofoundry/rpt/ui_rpt.c`, `add_channel`, `post_add`; `CONFIG_CHAN_EXTRAS` with
`CONFIG_REPEATERS`; rpt_tune_plan's RX / TX / mode / tone / colour code / slot, so the VFO tune and the channel agree):

- FM: name = the callsign (10 characters at most; the channel name takes 16), RX = the repeater's output, TX = RX + offset
  (simplex: TX = RX), bandwidth 12.5 kHz when the list says narrow else 25 kHz, TX tone = the CTCSS access tone (none
  when the list has none), no RX tone, the radio's power (`CODEPLUG_POWER_DEFAULT`). Transmit allowed unless the TX is
  outside the radio's TX bands (`board_in_band`), then receive only.
- DMR: colour code as listed, slot 1 / 2 as listed, both or not known: Any (`CODEPLUG_TS_ANY`, with `CONFIG_DMR_ANY`; else
  1), RX group list Any, **receive only, no TX contact**: the list carries no talkgroup (it is never known there). The owner
  picks a TX contact in the channel editor to transmit.
- C4FM, D-STAR, P25, NXDN, M17 entries are info only (the radio has no channel for them, nor does the VFO tune): refused.
- No band-plan restriction (owner decision 2026-11-22, band plan only for DOTA); only the radio's own bands for RX.

Where it goes: the channel editor's own write, `ZONE_OP_ADD_JOIN` (the zone27 rule, "Zone size: the real cause" above):
one storage job writes it at a free number and puts it at the end of "All channels" and of the zone Home is on
(`ui_view()->zone_index`; on the VFO: All channels only). The usual notes follow from the job ("All channels full, in no
zone: ch N", ...). The toast right after posting is "Added: ch N NAME in zone ZONE" (the zone's name read through a
`noinline` zone reader, `zone_at`, so the 180 B zone copy never sits beside a channel copy on the UI task's stack; the
UI task keeps 184 B free, unchanged). A failing write raises the core's own "save failed" toast.

Home on a Find & save zone ("Bulunanlar N") behaves as the VFO: the join never puts a channel there, so the add goes to All channels only, the toast names no zone, and the duplicate check looks at zone 0 (All channels, its first 80). The toast is shown when the write is queued (as the channel editor's "Saved as channel N"); a failing job raises the core's own save-failed toast. A foreign codeplug (`codeplug_foreign`) is refused first ("Other firmware's codeplug: ignored"), so no add is queued that the "use the old codeplug" answer would drop. `*` with nothing picked is not taken (quick settings opens).

Refusals, before anything is written: not FM / DMR ("Info only: not a mode of this radio"); transmitting (`RS_TX`:
"Can't add while transmitting"); a zone job queued or running, or a Find & save run ("Saving: wait"); RX outside the radio's
bands ("Not in the radio's bands"); the zone unreadable; the repeater **already in the zone** (the zone's channels are
compared: same RX, TX, mode, and TX tone or colour code and slot): "Already in ZONE: ch N", no write; the zone full (80,
`codeplug_zone_capacity`): "Zone full: max 80 channels"; no free channel number: "No free channel".

Cost (measured, `--plus --stack-check --verify-rebuild`): FLASH 871,640 B (96.73 %, on ddm25 4e0348e), RAM 208,768 B (2,688 B free; the toast's 56 B text buffer,
`add_msg`, fits the longest Turkish toast), 0 warnings, forced rebuild identical. Tests: `tests/plus/test_ui_rptadd.c`
(`tools/test_rptprov.py`, with `CONFIG_CHAN_EXTRAS`; English and Turkish): FM channel fields and the zone positions, the
duplicate, narrow and simplex, the details, DMR (CC1 both slots: Any; CC2 TS2), C4FM refused, zone full, transmitting, the
VFO, the province level's quick settings. Not host-tested: a full codeplug (the simulator's codeplug has a fixed number of
channel slots; the storage side is `test_zone_cap.c`) and a zone write in progress. Radio rows RA-1 to RA-4.

#### Above 80 channels a zone? (owner's question; not changed)

Measured on the public build (`--plus --public`, base 743c1b7: RAM 209,368 B, 2,088 B free; rule >= 1,500 B free).
A `zone_t` is 180 B (name 17 + count 2 + 80 x 2); every extra channel costs 2 B in each copy. Static copies in the image
(map file): the radio core's `sm.zone` and `buf` (radio_sm.c), 12 in `ui_dual.c` (dual / multi-watch, `mw_z`), 8 in
`ui_menus.c` (zone list cache, the zone editor's `ze_z`, `chz_z`, Find, ...), 2 in `ui_find.c`, 1 each in
`ui_app.c`, `ui_svc_radio.c` and `zone_edit.c` (`work`): **27 copies, about 54 B per channel**; the tool screens'
shared buffer (`ui_scratch`, the cross-band picker) grows too if a zone becomes its largest member. Stack copies: the
codeplug's zone read buffer (176 B, every task that reads a zone, the UI task among them: 184 B free), `zone_t` locals
in the radio core (select_in_zone, RREQ_ZONE, persist), scan priority (3) and Find & save (3, UI task).

| Per zone | Static RAM | Free (rule 1,500) | UI stack | Data chip record | CPS tools |
|---:|---:|---:|---|---|---|
| 80 (today) | 0 | 2,088 | 184 B free | 0xB0, 68 slots at EE 0x8030-0xAEF0 | qdmr, upstream web CPS, our viewer: 80 |
| 90 | +540 | ~1,550 | ~140 B | does not fit the record | lost past 80 |
| 100 | +1,080 | ~1,010 (fails) | ~100 B | does not fit the record | lost past 80 |
| 128 | +2,590 | negative (does not link) | overflow likely | does not fit | lost past 80 |
| 250 | +9,180 | negative | overflow | does not fit | lost past 80 |

The format is the hard limit, not RAM: the open-firmware zone record is a fixed 0xB0 bytes (16 name + 80 x 2), 68 of
them packed from 0x8030 to 0xAEF0 with the layout byte at 0x806F (`docs/spec/open-firmware-cps.md` 7.3.4); qdmr, the
upstream web CPS and our programmer's read-only viewer (`pc/ddm32_app/codeplug.py`, `zone_capacity = 80`) all write or
read exactly that, and the 16-channel legacy layout is told apart by that byte. More channels would need a second
record type (an extension area or RFKV entries keyed by zone slot with a check of the base record, as the P25 tags do),
which the CPS tools would neither show nor keep: a CPS write of the zone would leave a stale extension behind. DOTA's
zone record also caps `total` at `CODEPLUG_ZONE_MAX` (a protocol change with other radios). Flash cost of a larger
constant is negligible (< 200 B).

Recommendation: **keep 80**. If the owner needs more in one place, the cheap path is two zones (Zones > Copy, or a
"continued" zone the zone step reaches next), not bigger records. If 100 is ever wanted on our own format, first fold
`ui_dual.c`'s 12 static zones into one shared buffer (-1,980 B at 80), which makes 100 fit with ~1,100 B margin left of
the rule's; 128 and 250 need on-demand reads instead of whole-zone copies everywhere.

### 2. DMR channel rows ("RX group list 'Any' doesn't work sensibly")

Any was digital monitor in disguise: the radio core set the call layer's `hear_all` for it, so such a channel also
played private calls between other stations, Home showed DMon whatever the user's toggle said, and the toggle could not
turn it off (item 3). Any is now its own filter, `dmr_listen_filter_t.any_group`: **every group call on the channel's
slot** (the talk target, the reply window and all call as before), nothing else; digital monitor is the user's alone.
In the channel editor:

| Row | Now |
|---|---|
| RX list (was "RX group list": the value didn't fit) | Any reads `All TGs TS1` (`All TGs` with timeslot Any); the picker offers None, **Any: all TGs**, then the lists (Any used to come after all 76 list slots); picking Any says "Any: every TG on this slot", None "None: only the TX contact's TG" |
| Mode | a channel made DMR gets the first group contact as its TX contact when it has none, colour code 1 and timeslot 1 when it has none |
| TX contact | an RX only DMR channel saves without one (before: "Pick a TX contact first" for every DMR channel) |
| Direct mode | on: "Direct: TX on the RX frequency" |
| Color code, Timeslot, Own ID | unchanged (Any colour code / timeslot make the channel RX only, as before; Own ID: empty is the radio's) |

The VFO's RX list row (VFO settings) shows the same text. Tests: `tests/plus/test_any_group.c` in upstream's DMR call
fixture (Any plays another talkgroup, not a private call between others, ours yes; digital monitor plays both),
`tests/plus/test_ui_chux.c` (made DMR, the picker order, both one-liners, the row, save, RX only without a contact,
Direct mode; English and Turkish, the layout).

### 3. Digital monitor ("I turn it on and off and the screen still says DMon")

Home drew DMon for `v->dmr.hear_all || s->hear_all`, and a channel with RX list Any kept `hear_all` on whatever the
toggle said. Since item 2 `hear_all` is the user's again (the toggle, the monitor key held, Settings > digital monitor
by default); the channel's own Any gets its own chip on Home's DMR row, **AllTG** (Turkish "TümG"; the normal colour:
nothing to turn off), and DMon (warning colour) wins when both are on. The toggle (monitor key, quick tile) says in one
line what it does: "Digital monitor on: every call", "Digital monitor off", and on a channel that hears every
talkgroup anyway "Monitor off: channel hears all TGs". Home's hint "Digital monitor  Back off" now shows only for the
user's monitor. Tests: `tests/plus/test_ui_chux.c` (AllTG without DMon, DMon on and off with their lines, a channel
without Any; English and Turkish, the layout).

### 4. Delete channel

Before, a channel could only leave a zone (# > Remove from zone); its record stayed. Now **Delete channel** is the last
row of the channel editor (Channels > OK on a channel; not on a new, unsaved one or on VFO settings) and the last entry
of a zone's channel menu (#, after Remove from zone / Set as priority: entry 7 in the public build, the hint says
1-7 or 1-8). It asks first, **No focused**: "Delete channel?", the name, "Leaves zones: n", "Can't be undone.". Yes
posts one zone editor job (`ZONE_OP_DROP` -> `zone_edit_drop_channel`, so the foreign codeplug question and the
failure toast are the zone editor's): the channel leaves every zone that holds it (a zone left empty stays: its name
is the user's), then `codeplug_delete_channel` clears its in-use bit and its RFKV record (P25); the slot is free for
the next new channel, which is in no zone. "Deleted <name>"; from the editor the editor closes too. Refused: the channel
in use ("In use: switch to another channel first": the radio would have to move first) and while cross-band runs
("Cross-band on: stop it first"; the screen is locked then anyway, and a session keeps frequencies, not channel
numbers). A channel dual watch's other side or the scan priority holds is handled as a channel deleted by the CPS:
the radio core moves on when it reads the codeplug again. The host simulator can delete a built-in channel for the
flows. Tests: `tests/plus/test_zone_cap.c` (the real codeplug: out of two zones and "All channels", the P25 tag gone,
the free slot reused in no zone, an empty zone kept, unknown numbers refused, after a power cycle),
`tests/plus/test_ui_chux.c` (No keeps it, Yes from the zone menu and from the editor, the channel in use refused, no
row on a new channel; English and Turkish, the layout).

### 5. P25 NAC in decimal (owner: "I want to type the decimal value")

`CONFIG_NAC_DEC` (`plus_features.prepare_nac_decimal`) now puts decimal first. The channel editor's and VFO settings'
RX NAC / TX NAC rows read **`659 ($293)`**; OK opens the entry in decimal: digits build the value (`[293] ($125)` while
typed; a digit that would pass 4095 is refused, "NAC goes 0 to 4095", the value kept), Up / Down and the knob step it by
one (wrapping 0-4095), Back takes the last digit back (an untouched value: Back leaves the row as before). The special
values: **RX Any** is `#` as before and reads `Any 3966 ($F7E)`; **TX Same as RX** is `#` on the TX NAC as before;
`#` again on either switches to the hex digits (`$2[9]3 (659)`, the cursor and the knob as before; `#` there back to
decimal). OK refuses an RX NAC 3967 ($F7F: "3967 ($F7F) is not a NAC: # is Any") and a TX NAC 3966 / 3967 ($F7E /
$F7F: "TX NAC can't be 3966 or 3967") and keeps the row open; before, those reached the save and got the general
"Check P25 NAC, talkgroup and ID". Home's VFO row (`tools/plus_p25nac.py`) shows the NACs in decimal too:
`P25 NAC 1110 TG 99`, `NAC 659>1625` with a TX NAC of its own (since 2026-11-21 both forms there too:
`NAC $456/1110`, see "NAC in both forms everywhere"). P25 search and P25 trunk keep listing both ways.
Upstream's own builds (no `NAC_DEC`) are unchanged. Updated with it: `tests/plus/test_ui_any.c`, `test_ui_vfox.c`,
`test_ui_p25nac.c` (their typed NACs and expected rows now decimal), and `integration/radiofoundry/vfox/ui_vfox.inc`
(the flag is `ced_nac_hex` now). New flows in `tests/plus/test_ui_chux.c` (English and Turkish).

## Round 15: search ranges and speed, the multi-watch ring (branch `r15-scan`)

The owner's requests after using v1.0.0-beta.3 on the radio. Code: `tools/plus_scan.py` (the hunks into upstream
files), `integration/radiofoundry/srange/` (installed into `core/radio`, `core/ui`), and our own search screens and
engines (`spectrum/ui_p25search.c`, `ui_dmrsearch.c`, `p25search.*`, `dmrsearch.*`). Host tests: `tools/test_scan.py`
(run by `tools/test_classic.py`). Radio rows: `docs/plus-radio-test.md` "Round 15 scan".

**Cost of the three** (public build on e5d8cbf, with the repeater lists of `research-data/`; the `--plus` build is the
same): FLASH 834,352 -> 837,952 B (+3,600), static RAM 209,488 -> 209,544 B (+56), **1,912 B free**. Zero warnings,
forced rebuilds identical, every task's stack fits. Each item's own figures below were measured on 743c1b7 with the
sample repeater list (the flash there is about 10.7 KB lower; RAM the same).

### 1. Search ranges (`CONFIG_SEARCH_RANGE`; needs P25_SEARCH or DMR_SEARCH)

Tools > P25 search and DMR search take any range of the receiver's bands and ten steps:

| Key (search screen) | Does |
|---|---|
| Left / Right | the presets as before (+-500 kHz, +-1 MHz, +-2.5 MHz around the frequency in use, 430-440, 144-146 MHz), then the manual range once one is set |
| * | opens the range editor ("Search range, MHz") on the range swept now |
| 0-9 | opens it typing Lower |

| Editor row | Left / Right (and the knob) | Held Left / Right (DM-32: long Left / Right) | Digits |
|---|---|---|---|
| Lower | - / + one step | - / + 1 MHz | type it (positional, as the VFO entry: "4 3 3 5" = 433.5); OK goes on to Upper |
| Upper | - / + one step | - / + 1 MHz | type it; OK applies the range |
| Step | 2.5, 5, 6.25, 10, 12.5, 20, 25, 50, 100 kHz, 1 MHz (round) | | |
| Move (the width shown) | the whole range - / + one step | - / + 1 MHz | |

OK applies (the range becomes the manual one; a running search starts again on it, a stopped one waits for OK);
Back deletes the last digit typed, else leaves the editor unchanged; Up / Down move between rows (a typed value is
taken first). Refused, with a toast and the editor kept: Upper not above Lower; a range not inside one of the
transmit bands (136-174, 400-480 MHz: the FD6818 the searches step; the air and broadcast bands are other receivers);
an end moved out of the bands is simply not moved. The range line shows "Range +-1 MHz  12.5k" (shorter forms when it
is too wide: without "Range ", or a long manual range alone).

**Remembered**: each search keeps its own preset, manual range and step in RAM while the radio is on (leaving the
screen and coming back finds them). Not across a power off: `settings_t` has no room (docs above, "Settings record"),
and the owner's request did not need a stored record; a later round can add it to a data pack style record.

**How the step reaches the radio**: `radio_req_p25_search(lo, hi)` and `radio_req_dmr_search(lo, hi)` keep their
form (no change for the simulators and other callers): the start frequency's last decimal digit carries the step
(`radio/srange.h`; every frequency the FD6818 takes is a multiple of 10 Hz). Digit 0 is 12.5 kHz, the step the
searches always had, so an untagged request sweeps as before. The radio core (`RREQ_P25_SEARCH`,
`RREQ_DMR_SEARCH`) passes the decoded start and step to `p25s_start` / `dmrs_start`; the engines already took any
step. * on the two search screens opens the editor instead of quick settings (`ui_app.c`'s QUICK exceptions).

Host tests: `tests/plus/test_ui_scan.c` (`tests/plus/ui_sim_scan.c` records the requests and decodes them as the
radio core does), 8 flows in English and Turkish with the layout checked on the screen and the editor: the presets and
the range line; typing (a digit opens the editor, OK on, OK applies, nothing asked before OK); Back deleting digits
and leaving; every step both ways, 6.25 kHz and 1 MHz in the request; one step, held Left / Right and the DM-32's
long Left / Right on Lower, Upper and Move; the refusals; a running search started again on an applied range, the
range kept across leaving the screen and then among the presets; the DMR search's range and step.
`tests/plus/test_scan_radio.inc`, after upstream's radio suite and the Classic / Plus P25 suites (the searches' own
state machines among them) built with the switch: the P25 search requested with a tagged start steps the receiver
by 25 kHz, 1 MHz (round to the start), 6.25 kHz, and by 12.5 kHz untagged.

Cost (public build): FLASH 819,832 -> 822,584 B (+2,752), static RAM 209,368 -> 209,408 B (+40: the two ranges
2 x 12 B, the editor 16 B), free 2,048 B. The ID database build (`--plus`) is the same size (the database is a data
pack since round 14).

### 2. Faster searches (`CONFIG_SEARCH_FAST`; needs P25_SEARCH or DMR_SEARCH)

**What a step cost, and what bounds it** (read from the code, measured in the host model below; nothing measured on
the radio yet). The radio task polls every 25 ms (`RADIO_POLL_MS`); a sweep step retunes the FD6818 at one poll and
reads its strength (register 0x67, one SPI read: no time worth counting) at a later one:

| | Before | Bound by |
|---|---|---|
| P25 search, a quiet step | 50 ms (2 polls): the reading must be `P25S_SETTLE_MS` = 30 ms after the retune, and the next poll is 25 ms after it. The old "30 ms a step" in "P25 search" above was the settle, not the step: a +-1 MHz pass (161 steps) is 8.0 s, 430-440 MHz 40 s | the settle: the PLL's lock and the strength reading's filter, neither measured on this radio (hardware-dm32.md 8.5: "the PLL lock time after each retune is not measured yet") |
| DMR search, a quiet step | 100 ms (4 polls): 3 readings from 30 ms on, a poll apart (a direct mode burst is on air 30 ms in every 60: three readings 25 ms apart always meet one) | the settle and the 60 ms TDMA frame |
| A hit that isn't P25 / DMR | P25: the native receiver's take and `P25S_PROBE_MS` 0.7 s for a frame with a NID (an LDU is 180 ms; the worker's start); DMR: 0.6 s for two bursts with a good check (sync once per 360 ms superframe in a call); then skipped 10 s (8 frequencies) | the frame sync windows: not shortened (a NID needs a whole frame, a DMR sync a burst; cutting them loses calls) |

**What changed** (only with the switch; the engines without it are byte for byte as before, the host model builds
both):

- **A quick reading gates the step.** A step's first reading is taken at the poll after the retune (`P25S_QUICK_MS` /
  `DMRS_QUICK_MS` 20 ms: the next poll even with a millisecond of jitter). Quiet: on to the next step at once. A quiet
  P25 step is one poll (25 ms), a quiet DMR step three (the quick reading and two settled ones: 75 ms).
- **Only settled readings make a hit.** P25: a strong quick reading is read again on the same step at the next poll
  (now 50 ms settled) before it counts. DMR: the quick reading only marks a step (with half the hit's margin, as a
  burst that began just before it reads part of its level), which then gets two more settled readings: together the
  settled ones cover every phase of the 60 ms frame.
- **A slow reading is caught by a look back.** If the receiver's reading lags the retune, the level read quickly on
  step k may be step k-1's: strong at once, quiet settled. The engine then reads step k-1 again, settled (P25: two
  polls; DMR: three readings), and goes on from k. So a signal is not lost when the reading is slower than 25 ms, only
  its step costs a few polls more; a strong step already known (skipped) gets no look back.
- **Busy carriers that are not P25 / DMR are probed less**: one found again within 60 s of its skip running out is
  skipped for 30 s (`P25S_SKIP_LONG_MS`, `DMRS_SKIP_LONG_MS`) instead of 10.

**Host model** (`tests/plus/test_search_model.c`, run by `tools/test_scan.py`; both engines built from the same source
with the switch off and on): the radio task's polls (25 ms +-1 ms), the receiver's strength reading through a
first-order lag of time constant tau after each retune (0, 5, 10, 15 ms), noise +-1 dB at -124 dBm, a neighbour 12.5
kHz away 60 dB down; 200 signals per row at a random step of +-1 MHz, level -112 to -60 dBm, random TDMA phase:

| | Before | After |
|---|---|---|
| P25, a quiet step / a +-1 MHz pass / 430-440 MHz | 50 ms / 8.0 s / 40.1 s | **25 ms / 4.0 s / 20.0 s** |
| DMR, a quiet step / a +-1 MHz pass / 430-440 MHz | 100 ms / 16.1 s / 80.1 s | **75 ms / 12.1 s / 60.1 s** |
| A busy FM carrier in the range, probes in 3 min (P25 / DMR) | 12 / 10 | 7 / 6 |
| P25 found, tau 0 / 5 / 10 / 15 ms | 200 / 200 / 200 / 200 | 200 / 200 / 200 / 200 |
| DMR repeater found, tau 0 / 5 / 10 / 15 ms | 200 / 200 / 200 / 200 | 200 / 200 / 200 / 200 |
| DMR direct mode found, tau 0 / 5 / 10 / 15 ms | 200 / 200 / 198 / 198 | 200 / 200 / 200 / 197 |
| Hits on another frequency (each a wasted probe), every row | 0 | 0 |

The weakest direct mode signals (-112 dBm, 12 dB over the floor) are at the noise's mercy at tau 15 ms in both: a case
either way. The model's checks: a quiet P25 step <= 26 ms and DMR <= 76 ms, fewer probes of the busy carrier, every
signal found up to tau 10 ms (and never fewer than before there), no hit elsewhere. The P25 and DMR searches' state
machine tests (`test_plus_p25search_sm`, `test_plus_dmrsearch_sm`) pass with the switch on (`tools/test_scan.py`'s
radio suites), and `tests/plus/test_scan_radio.inc` checks a quiet step is one poll in the radio core.

**To confirm on the radio** (rows SF-*): the quick reading assumes the FD6818's strength follows a retune within about
25 ms; if it is slower, the look back keeps the finds and only the steps near a signal cost more (the pass time shows
it). The revisits of found channels are unchanged (every 16 steps), so a find is re-read about every 0.4 s (P25) /
1.2 s (DMR) instead of 0.8 s / 1.6 s.

Cost (public build): FLASH 822,584 -> 823,184 B (+600), static RAM 209,408 -> 209,424 B (+16: the engines' stage,
the step before and the look back's start), free 2,032 B.

### 3. The multi-watch ring (`CONFIG_MWATCH_FAST`; needs MULTI_WATCH)

The owner misses calls with 6 channels. **Why** (read from the code, reproduced in the host model):

| # | Cause | Change (ring of 3..6 only; dual watch's pair keeps upstream's timing) |
|---|---|---|
| 1 | Every quiet stop listens the whole scan dwell (150 ms, Settings: scan dwell) although the receiver's reading is ready at the settle (`SCAN_SETTLE_MS` 50 ms): 6 channels took 0.9 s a round, so a call waited up to 0.9 s (and its first syllables) before the ring came to it | a stop with nothing heard since the settle (no carrier by the noise reading, nor sync, nor a signal to hold) ends at the first reading after the settle: 50 ms; a DMR stop at the third (100 ms), as direct mode bursts are on air 30 ms in 60. Anything heard keeps the dwell, the probe and the hold as before; a signal still holds at once |
| 2 | **A carrier on a P25 channel that brings no frame for us (an FM user on that frequency, another NAC) froze the ring**: the native receiver gave it back after 2.5 s with an 8 s cooldown, but the ring then stayed on the channel's FM path, holding on the carrier (the zone scan's pass-over of a channel in its cooldown was for zone scans only), until the carrier ended plus the wait. Host model: a 20 s carrier there, and the ring's A was visited **0 times** in those 20 s | the ring gives a P25 channel back by the zone scan's rules (`native_lab.c` `scan_by_frames`): no frame of ours in 1.2 s: back, 2 s cooldown (8 s when it repeats); frames then none for 0.6 s (a call's tail): back without a cooldown; frames without voice for us: 2.5 s and the cooldown. A channel in its cooldown is passed over at once. Host model: A visited **54 times** in the same 20 s |
| 3 | A P25 stop was found by the FM noise reading only (on this modem the reading may stay put on C4FM, "P25 in a zone scan" cause 4) | the strength counts too, on the DMR squelch scale, as in a zone scan: the second strong poll holds |
| 4 | The cooldown's key was the zone position only; a ring may hold VFOs (C..F) | `native_lab_scan_key`: the zone position or 0xFFF0 + the VFO's index, as the give back names it |

Not changed: the hold, the wait after a signal and its looks at the others, Busy, PTT on the selected letter, a DMR
channel's probe and late entry, the P25 hand-over to the native receiver (scan_allows: a hold on the ring), voice
given back 1.5 s after the last. One receiver: a call on one channel is still missed while the receiver is on
another, only for much less time.

**Host model** (`tests/plus/test_mwatch_radio.inc`: the real radio state machine, native receiver and the fake
board; run without the switch by `tools/test_classic.py`'s suites, with it by `tools/test_scan.py`):

| Ring | Before | After |
|---|---|---|
| 2 channels (dual watch), any mode | 0.30 s | 0.30 s (unchanged) |
| 3 / 4 / 5 / 6 channels, FM (or P25, NXDN, dPMR, AM on the FM path) | 0.45 / 0.60 / 0.75 / 0.90 s | **0.15 / 0.20 / 0.25 / 0.30 s** |
| 3 / 4 / 5 / 6 channels, DMR | 0.45 / 0.60 / 0.75 / 0.90 s | **0.30 / 0.40 / 0.50 / 0.60 s** |
| Time to hold on a call starting at a random moment, 3 / 4 / 6 FM channels: mean (worst) | 161 (375) / 275 (500) / 427 (825) ms | **86 (150) / 130 (200) / 163 (300) ms** |
| A P25 channel with a 2 s signal without voice for us: the ring held there | 3.6 s | **1.3 s** |
| A 20 s foreign carrier on a P25 channel of 6: rounds the others got | **0** (frozen) | **54** |

Home's "Ring 0.3 s" follows (`radio_mwatch.h` `radio_mw_ring_ms(n, n_dmr)`: the DMR letters counted; ", P25 +2.5 s"
for a P25 letter: the hold alone, no wait after it). On the radio each FM <-> DMR switch and each retune adds its
own time (not modelled; rows MR-*). Air watch (AM VFOs on the ring) and cross-band (which stops any watch) are
unchanged; air watch's suite passes with the switch (`tools/test_scan.py`).

Host tests with the switch: the multi-watch suite (order, a 50 ms stop, hold and wait with looks, PTT, refusals, a
P25 channel on the FM path, the period table against the estimate, the catch time, the foreign carrier) after
upstream's radio suite and the Classic / Plus P25 suites; air watch's and every mode in the VFO's suites;
`tests/plus/test_ui_mwfast.c` (Home's ring line with 4 and 6 letters, dual watch's panes without it, English and
Turkish, the layout). The test fixture's frame time is now cleared between the multi-watch cases
(`mw_start_radio`): a stale one from the suites before had made a take look like a call's tail.

Cost (public build): FLASH 823,184 -> 823,428 B (+244), static RAM unchanged (209,424 B, free 2,032 B). In the same
commit: the search range editor lets PTT, the monitor and the emergency key through (item 1's editor had taken every
key while open).

## Round 16: airfields by province, spectrum in colour (branch `r16-airprov`)

The owner's requests after using v1.0.0-beta.4 on the radio. Code: `tools/plus_airprov.py` (the switches),
`integration/radiofoundry/air/` (the airfield table, its walks and screen), `tools/airfields.py` (the province of each
airfield). Host tests: `tools/test_airprov.py` (run by `tools/test_classic.py`). Radio rows: `docs/plus-radio-test.md`
"Round 16 airprov".

### 1. Airfields by province (`CONFIG_AIR_PROV`; needs AIRFIELDS and MAP)

Tools > Airfields now opens as Tools > Repeaters does (item 37): a first level "All airfields (74)", then the provinces
that have airfields in plate order with their counts ("01 Adana (2)", "06 Ankara (5)", ... "76 Iğdır (1)": the map's
names, only provinces with airfields, "Unknown" last if an airfield had no province). OK opens that province's list:
the same rows (distance and direction, the tower or first frequency, "+N"), nearest first from the position APRS uses
(by code without one), Up / Down round within the province, # its nearest; OK on an airfield its details, listening
and air watch (#) as before. "All" is the whole list as before. Back: details -> the province's list -> the first
level (its focus kept) -> out. # on the first level: the nearest airfield's details in "All". The air band data pack
(`air_count` / `air_freq`) still answers every airfield's frequencies (the province only filters the walk).

- **Province of each airfield, at build time** (`tools/airfields.py`): the repeater list's own lookup
  (`tools/rpt_list.py` `Provinces`: the map's province outlines, then a district centre within 10 km, the
  municipality naming a province, a district centre within 30 km). One byte in what was `air_field_t`'s tail padding
  (44 B a row as before, `_Static_assert`), so the table costs no flash. **Deviation**: on the pinned data the
  outlines alone put two airports in the neighbouring province: Sabiha Gökçen (Pendik, İstanbul) inside the
  simplified Kocaeli outline and Çukurova (near Tarsus, Mersin) inside Adana's. OurAirports' own `iso_region` (ISO
  3166-2:TR, whose numbers are the plates) is now checked: where it differs and a district centre of that province is
  within 30 km (`REGION_KM`: a border the simplified outlines do not follow), the region wins; farther, the position
  stays and the build line reports it (none on the pinned data). Result: 74 airfields in 54 provinces, unknown 0 (71
  by outline, 1 by a district centre: Ordu-Giresun off the simplified coast, 2 by region). The generated table's
  comment line gives the distribution; `--list` prints each airfield's plate.
- **Walks**: `air_next_in` / `air_rank_in` / `air_count_in` keep to one province (`AIR_PROV_ALL`: all; `air_next` /
  `air_rank` are the All wrappers), one pass over the table a step as before: no RAM for the order.
- RAM: the first level's state (which groups have airfields: 11 B, the filter, the picked and top rows), as Tools >
  Repeaters keeps its own.

Host tests: synthetic OurAirports rows (inside an outline, off the coast, at both borders where the region wins, a
region far from the position kept and reported, no region), the generated rows and comment line, the committed table
(every airfield in a province, 14 known places); `tests/plus/test_airprov.c` (every province's walk from Kızılay and
Antalya and without a position: only its airfields, each once, nearest first, rank = place, backward the reverse; All
as before); `tests/plus/test_ui_airprov.c` in upstream's simulator with the data chip, English and Turkish, the layout
check on every page: the first level (counts, plate order, no empty province, round), every province label fitting a
row, Ankara's list (only its five, round, # its nearest), Antalya ("+1", every frequency, OK listens), air watch from a
province, an air band pack's frequencies in a province's list, no position (by code), All, Back and #. The screens'
older flows (`test_ui_misc`, `test_ui_air`, `test_ui_datapack`) are built without the switch and pass unchanged.

Cost (public build on bb6f554): FLASH 837,952 -> 838,908 B (+956), static RAM 209,544 -> 209,560 B (+16), free
1,896 B. The `--plus` build: the same figures.

### 2. The spectrum in colour (`CONFIG_SPECTRUM_COLOR`; needs SPECTRUM_WF)

Tools > Spectrum's waterfall and 3D view (item 45) drew each level in one of the theme's few colours (background,
line, idle, dim, RX, warning twice, TX: mostly greys). On a colour panel both views now draw the waterfall's 8 slots
(`wf_slot`: levels 1..15 above the floor, 3 dB each) in a signal strength ramp (`wfall.c` `wf_ramp`):

| Slot (levels) | 1 (1-3) | 2 (4-5) | 3 (6-7) | 4 (8-9) | 5 (10-12) | 6 (13-14) | 7 (15) |
|---|---|---|---|---|---|---|---|
| Dark and high contrast themes | dark blue (16,40,168) | blue (16,120,255) | cyan (0,216,232) | the theme's RX green | yellow (248,232,0) | orange (255,128,0) | the theme's TX red |
| Light theme (a light background) | pale blue (168,204,255) | blue (32,104,232) | teal (0,160,192) | the theme's RX green | dark yellow (200,168,0) | orange (232,104,0) | the theme's TX red |

The flat waterfall uses the same ramp (it was not coloured before either). A mono panel keeps the old slots (any
non-zero colour is ink there, so its picture is the same either way). The light ramp is chosen by the background's
brightness, so an accent or the high contrast theme needs nothing more.

- **The 16 colour palette** (the DM-32's bpp 4 panel, `gfx.c`): the screen's own solid colours are 8 (background,
  text, dim, line, idle, RX, warning, the status strip's grey), and anti-aliased text edges take entries while more
  than four are free. The ramp adds 5 colours of its own (green and red are the theme's RX and TX) plus TX red, which
  the screen does not otherwise draw. Counted in the simulator with the ramp drawn where the waterfall is (last): all
  16 entries taken (8 solids, 4 text edges, 4 ramp colours), orange and red fell to the nearest entry. Now each frame with the waterfall on first draws the
  ramp and the screen's own colours on one pixel (then the background over it, `wf_reserve`), so they hold their
  entries: 15 of 16 in use (dark and light themes, flat and 3D view), every level in its exact colour; the text edges
  take the nearest existing grey (the upstream rule once the palette is short; the dark theme's greys suit it).
- Host tests: `tests/plus/test_wfcolor.c` (each theme's ramp: background, RX and TX reused, the eight distinct, at most
  five added, the hues running blue > cyan > green > yellow > orange > red, the weakest dark on black and light on
  white; the 3D view drawn into a test frame buffer with every level's ridge in its slot's colour);
  `tests/plus/test_ui_wfcolor.c` (Tools > Spectrum in the simulator's 16 colour frame buffer, dark and light,
  English and Turkish: the newest waterfall row has every point in its level's exact ramp colour, the 3D view draws
  every slot, the colours on the screen counted, bars alone draw none of the ramp, the layout check). The existing
  3D view flows (`test_ui_wf3d`, built without the switch) pass unchanged.

Cost (public build): FLASH 838,908 -> 839,056 B (+148), static RAM 209,560 -> 209,560 B (+0), free 1,896 B.
The `--plus` build: the same figures. **Both items** (public build on bb6f554): FLASH 837,952 -> 839,056 B
(+1,104), static RAM 209,544 -> 209,560 B (+16), **1,896 B free**. Zero warnings, forced rebuilds identical,
every task's stack fits.

## Round 16 polish (branch `r16-polish`)

Small finishing work toward a near-final product. Code: `tools/plus_polish.py` (hunks into upstream files), host tests
`tools/test_polish.py` (run by `tools/test_classic.py`).

### 1. The Turkish catalogue complete

**Cause.** `tools/i18n.py` (upstream) extracts `TR()` / `TRN()` texts from core's `.c` and `.h` files only. Texts in
the `.inc` files the `.c` files include never reached `tr.po`, so `--sync` would not add them and the radio showed
them in English; they were translated only where a `.c` file happened to use the same English. Missing were the
multi-watch ring's line under the rows ("Ring 0.6 s", `ui_mwatch_draw.inc`), its # menu ("Talk on B", "Change C",
"Stop, stay on B") and toasts ("Talking on C", "P25 slows the ring", "Only a selected channel can be the VFO",
`ui_mwatch.inc`). Besides those, a few texts were drawn without `TR()` at all: upstream's zone toasts ("Zone full",
"Give it a name first", "Couldn't save: try again") and its "In Zones" list (prefix and hint), the caller line before
the first link control ("P25 call", "YSF call", NXDN's "call"), the battery's time left ("4 h 20 min",
`ui_battgraph.c`), About's "Based on ..." lines and the repeater data source "sample"; and the cross-band form's new
"Slot" row had no entry.

**Change.** `plus_polish.py` makes `tools/i18n.py` read `*.inc` as well and wraps those texts in `TR()` / `TRN()`; 18
entries appended to `tr.po` (one block, branch `r16-polish`) and one typo fixed ("Airbandnda" -> "Airband'de").
Turkish: "Döngü 0.6 s", "Konuş: B", "Değiş: C", "Durdur, kal: B", "Konuşulan: C" (the letter after a colon, so no
suffix has to agree with it), "4 sa 20 dk", "P25 çağrısı", "Bölgelerde", "Open25-DM32 Classic tabanlı".

**Test.** `tools/test_polish.py` runs i18n.py's own extraction (with the `.inc` files) against `tr.po` in the prepared
tree: every text the radio can show must be in the catalogue, translated, not fuzzy and drawable (`check_translation`:
Latin-5 bytes, the `{...|...}` alternates, leading / trailing spaces, the ending colon). A new text without its
Turkish now fails `make classic-test`. `tests/plus/test_ui_mwfast.c` checks the ring line by its number in Turkish.

**Turkish fit.** The simulator writes every text it shortens with an ellipsis to `SIM_FIT_LOG` when that is set
(`ui_sim.c` `gfx_fit_trace`). Run over every UI test (English and Turkish) the shortened Turkish texts of rounds 14-15
were three, now shorter: the multi-watch # menu's "Değiştir: C" ("Değiş: C"), DOTA's "Bir bölge" ("Bölge") and the
reply window hint "# arayan  Geri yanıtı bitir" ("# arayan  Geri bitir"). The rest shortened in both languages alike,
by design: long airfield and channel names (cut in the middle), "No frequencies in the data" beside a distance. The
layout check found nothing on any screen in either language.

Cost (public build = `--plus` build, on 01e8507): FLASH 837,952 -> 838,312 B (+360: the `TR()` lookups), static
RAM unchanged (209,544 B, 1,912 B free); stacks unchanged (UI 184, radio 760, start 348 B free). Zero warnings,
forced rebuilds identical.

### 2. `tools/datapack.py`: the aerodrome code next to underscores

`code_of` searched `\bLT[A-Z]{2}\b` in the file name; in `LT_AD_2_LTAC_en.pdf` the underscore before `LTAC` is a word
character, so there was no word boundary and the build stopped with "no aerodrome code". Now a code is any `LTxx` not
touching a letter or digit, the last one in the file name, else the last one in the page text before its AD 2.18
heading (as `AirText.CodeOf` in the Windows programmer). Tests in `tools/test_datapack.py`.

### 4. Text size option (ROADMAP item 40): measured, not built

Asked: Settings > Display "Text size" Normal / Large, the next larger fonts across lists and menus, built only if it
fits (public static RAM free >= 1,500 B, the layout check clean on every screen or Large limited to the screens where
it fits). **Not built: the layout does not fit.** The measurement and a proposal:

**Fonts.** The DM-32 build has `FONT_AA`, `FONT_BIG` and `FONT_XL`: lists, labels and the status strip use JetBrains
Mono 9x18 (`ui_layout.small`, 24 characters across the 220 px safe area), small print 8x16 (`tiny`), Home's channel
12x24 / 16x32. "One size up" is small 12x24 (18 characters a line) and tiny 9x18. Both fonts are already in the image,
so **no font flash**; a size between (10x20 / 11x22) would be a new 2 bpp font of about 4-5 KB.

**Flash, RAM, stack (estimated from the parts, not built).** The switch is a few lines in `ui_layout_init` and a
re-layout when the setting changes, one Display row and its Turkish: about 300-500 B flash. Static RAM: 0-1 B
(`ui_layout` already holds the font pointers). Stack: none (no new call depth). The setting needs one stored bit:
`settings_t.ui_flags` is full (all 8 bits used), so it would take a spare bit of another field as the Plus settings
already do (for example `accent`'s or `dual_state`'s free bits), which is a codeplug-independent change of the settings
record and needs its own test. The budget would fit (1,880 B free after this branch).

**Layout (the deciding part).** The simulator draws one size up when `SIM_TEXT_LARGE` is set (`plus_polish.py`,
host only: the firmware is unchanged). Every Plus UI test (about 30 binaries, English and Turkish) was run both ways:

| | Normal | Large |
|---|---:|---:|
| Layout check problems (text outside the screen, overlaps) | 0 | **59 distinct, on about 40 screens in 14 suites** |
| Distinct texts the screens shorten with an ellipsis | 92 | **490** |
| UI test binaries whose own checks pass | all | none (texts they look for are cut) |

Where it breaks: every page drawn line by line rather than as a list (`ui_draw_text_page` style and hand-placed
labels): the battery page ("Time left: 4 h 40 min" runs off the right), the search range editor's key lines, the P25 /
DMR search pages, the airfield details ("Seyrüsefer için değil"), the marine header, the clock, the GPS dashboard,
locator, follow, SOS page, the DMR audio diagnostics, the 3D waterfall's readout and its "No room" against the range,
the multi-watch rows ("467.375 MHz  TS1 CC1"), the cross-band and DOTA pages' "Henüz çağrı duyulmadı". List screens
(Tools, Settings, channel editor, last calls) stay inside the screen but cut most values: "Single-f…epeater", "USB
…work", "TX z…şımı", "dPM…321", in Turkish more than in English. Upstream's own gallery check (`uiSim --layout`) does not
build in the Plus host tree (the Plus screens need their own simulator wrappers), so upstream's screens were seen only
through the Plus suites that open them.

**Proposal** (for the owner to decide; a round of its own):

1. **Large lists only.** Apply the larger font to `ui_draw_list` rows (Tools, Settings, Zones, Channels, the editors,
   Recent, last calls, heard list) and leave pages, Home and the status strip as they are. Lists already shorten
   values safely; the cost is the shortened values, which need shorter Turkish for the common rows
   and a value column that gives way to the label. Pages stay readable as now. Estimated 0.5 KB flash, one bit stored.
2. Make each page that overflows fit its own lines (wrap or shorten through `gfx_text_fit`) before Large covers it:
   about 40 screens, each with its layout check in both sizes; worth it only screen by screen, starting with the most
   used (battery, search, airfield details).
3. Alternatively a 10x20 or 11x22 anti-aliased font (+4-5 KB flash, generated with upstream's `tools/fontconv.py`
   from the same JetBrains Mono): 20-21 characters a line instead of 18, far fewer cuts, but the same page work.

Already there: Settings > Display > Large text makes Home's channel and talk target up to twice as big
(`CONFIG_LARGE_SCALE`); the proposal above is for everything else.

## DOTA frequency: amateur bands only (branch `dotafreq`)

Owner, 2026-11-21: on Tools > DOTA Transfer a frequency can still be typed (Frequency source Manual), but only an
amateur band frequency is accepted, with the same rules as the cross-band (section "Cross-band store and forward").
One definition serves both: the band plan `xband_check_hz` (`radio/xband.c`) and its toasts with the repeater list's
check (`ui_xband_refusal`, `ui_xband.c`), built with `CONFIG_XBAND` or `CONFIG_DOTA` (the rest of the cross-band only
with `CONFIG_XBAND`). Design text: [dota.md](dota.md) 12.6.

| Frequency | DOTA (typed, stepped, any source at Send / Ready) | Toast (Turkish) |
|---|---|---|
| 144.000-146.000, 430.000-440.000 MHz (edges included), outside the rows below | accepted | |
| below 144, 146-430, above 440 MHz (162.550, 143.9875, 429.990, 440.0125, 146.0125) | refused | "Not an amateur band" ("Amatör bant değil") |
| 446.000-446.200 MHz (PMR446) | refused | "PMR446: no repeaters allowed" ("PMR446: röle yasak") |
| 144.800 MHz +- 6.25 kHz (APRS) | refused | "APRS frequency" ("APRS frekansı") |
| 145.000-145.1875 and 145.600-145.7875 MHz (RV48-RV63 inputs / outputs), 431.050-431.825 and 438.650-439.425 MHz (RU inputs / outputs), each +- 6.25 kHz; a frequency of the repeater list | refused | "Repeater frequency" ("Röle frekansı") |
| 145.800-146.000 and 435.000-438.000 MHz (satellites; 145.825 ISS APRS among them) | refused | "Satellite segment" ("Uydu bölümü") |
| APRS's own frequency (Settings > APRS), when the plan allows it | refused at Send / Ready | "APRS frequency" |

- **Typed** (6 digits kHz or 7 digits with 100 Hz, OK or Up / Down): a refused frequency is not taken; the toast says
  why and the frequency and its source stay as they were.
- **Left / Right** on the frequency: never out of the amateur bands (the toast, the frequency stays); a step into a
  refused segment inside them is taken, so the user can step across it, and Send / Ready refuses it.
- **Current channel** is offered only when it passes the same check (it was the upstream `aprs_amateur_hz`, 144-148,
  222-225 and 420-450 MHz). Default 433.450 and Last used pass by construction; Send / Ready checks every source.
- **The question "Not amateur band: send?" is gone** (its Turkish entry too): outside the bands DOTA sends nothing.
  The receiver (it answers on the air) is checked the same way.
- Host tests: `tests/plus/test_ui_dota.c` (`freq_typed`: 19 typed frequencies, each refused or started on exactly
  that frequency; `freq_stepped`: the band edges, a step into the satellite segment refused at Send for sender and
  receiver; `start_refusals`: APRS's own frequency), built with the real `xband.c` / `ui_xband.c`; the band plan's own
  table stays in `tests/plus/test_xband.c`. Radio rows D-B1 to D-B3 in [plus-radio-test.md](plus-radio-test.md).

Budget (`--plus --stack-check --verify-rebuild`: zero warnings, forced rebuild identical, every task inside its
stack, the least free prvIdleTask 136 B as before):

| | FLASH B | RAM B (free) |
|---|---:|---:|
| `ddm25` 6d846e3 | 840,656 | 209,568 (1,888) |
| this branch | 840,656 (+0: the shared check's code is about what the question, its Turkish and the ISS compare took) | 209,568 (1,888) |

Also fixed on the way: `tests/plus/test_dmrsearch.c` expected the search log's range from an earlier search
(433.000 MHz); the search running there starts at 432.500 MHz.

## Dual watch and multi-watch: the TX target (branch `mwfix`)

Owner's report on the v1.0.0-beta.7 candidate (f75f319a), triple watch with A DMR 436.275 CC1 TS1 TG1, B P25 145.500
TG1 RX NAC Any (F7E) TX NAC $293, C FM 433.500 no tone; a DMR radio on A's settings, a P25 radio on B's:

1. P25 on B sometimes not heard (sometimes it is; after power off/on it sometimes works again);
2. PTT on the P25 letter does not transmit inside dual / multi-watch (it does with the watch off);
3. sometimes the screen still shows TALKING / TX after PTT is released;
4. **with C (FM) selected, PTT transmitted P25 on B** (the P25 radio heard it): the wrong channel and mode.

**The TX target rule** (now true in every case): PTT transmits on the letter Home shows with the PTT pill, the
selected one (`dual_sel`), with that letter's own frequency, power, tones, CC / TS / talk group or NAC / talk group.
With 2 channels upstream's talk back may move the selection to the pane a call just came in on: the toast "Talk back on
B" says so and the PTT pill moves with it, so the rule is the same (talk back is off in the ring of 3..6). The receiver
being on another letter (a quiet stop of the ring, a look in the wait, a call held there) never changes the target: the
radio first tunes the selected letter, then keys it.

**Root causes** (read from the code, each reproduced in the host model on the real radio state machine and native
receiver before the fix):

| # | Report | Cause | Fix |
|---|---|---|---|
| 1 | 4, 2 | The native P25 owner sees PTT before the radio core (`radio_task.c`: `native_lab_request` first) and decided by the channel **the receiver happened to be on** (`sm->view.ch`), not the selected one. Ring on (or a call held on) B with C selected: it kept PTT and keyed P25 on B with B's NAC (report 4); ring on B quiet with C selected: PTT swallowed, nothing keyed. The radio core's own rule (`dual_talk`: tune the selected letter first) never ran | `native_lab.c`: PTT in dual watch / the ring asks the radio core first (`radio_sm_dual_away`, `tools/plus_mwfix.py`); the receiver on another letter: the native receiver lets that letter go (the request waits, `NATIVE_REQUEST_WAIT`), the radio core tunes the selected one (`dual_talk`), then a P25 / YSF letter is keyed by the native transmitter, an FM / DMR one by the radio core. A selected letter that can't be read ends the watch and refuses the PTT (never the letter underneath) |
| 2 | 2 | B selected, the ring on A or C: the radio core tuned B (a P25 channel) and keyed it as **FM** (an analog carrier on 145.500 the P25 radio ignores); its release went to the native owner (the view was P25 now), so the radio core never unkeyed it (`tx_off`) until the ring's next retune | 1 above sends it to the native transmitter; besides, `ptt_down` refuses (TXDENY_MODE) instead of keying FM on a P25 / YSF letter whatever reaches it (`tools/plus_mwfix.py`) |
| 3 | 2 | B selected, the ring on B but on a quiet stop (not holding a signal): the native receiver may take a ring letter only while the ring holds a signal there (`scan_allows`), so PTT took nothing and keyed nothing; a take that came later started receive only (`live_tx_pending` cleared) | `scan_allows`: PTT on the selected letter takes it whatever the ring does there (a quiet stop, the settle after a give back, a cooldown); a take while PTT is held keys at once |
| 4 | 3, 1 | The native receiver shows its own state in the view (`channel_view`: TX while its transmission arms, runs or drains). When it gave a ring letter back in the poll right after its transmission ended (the call's voice ended over 1.5 s before: a reply longer than that), no `channel_view` ran in between (the session's cleanup returns early), so **TX stayed in the view**: Home showed TALKING after release, the radio core took it for its own transmission, so the ring stood still (`scan_talked` every poll), the retune after the give back waited for the end of that TX, and nothing was heard on any letter, B included, until the time-out (3 min by default; never with the time-out off) or a power cycle. The same with TX denied | `native_lab.c` `native_view_clear`: a TX / TX denied / RX the native receiver showed is cleared whenever it hands the channel back (`restore_channel`, `channel_let_go`) |
| 5 | (1) | A take of the ring made for PTT and no reply afterwards would have been given back as a foreign carrier, with the 8 s cooldown (fast ring: 2 s, 8 s when it repeats): the reply to our over unheard | a take that transmitted waits 2.5 s after the release for the reply, then goes back to the ring without a cooldown (`scan_after_tx`) |
| 6 | 3 | A P25 transmission the native worker refused while PTT was held showed nothing (idle) | shown as TX denied (Busy) until release |

Not changed: the ring's order, dwell, hold, wait and looks, Busy, the P25 hand-over to the native receiver on a
signal and its give back by the zone scan's rules, talk back with 2 channels, the native P25 transmitter itself, the
TX checks (`radio_sm_tx_check`). One receiver: a call on one letter is missed while the receiver is
on another (the ring's limit, above).

**Host tests** (`tests/plus/test_mwatch_radio.inc`, run without and with the faster ring by `tools/test_classic.py`
and `tools/test_scan.py`, and inside the VFO-modes, priority-channel and air watch suites): each PTT goes the way the
radio task sends it (`classic_dispatch`: the native owner first, its wait kept). The owner's exact A DMR / B P25 / C FM
(PTT on each letter with the receiver parked on each letter, and on B held by a P25 call: the reply right after the
other station's over); 2..6 letters in two mixed patterns (`DPFPDF`, `FDPDFP`), every letter selected, the receiver on
every letter and held by a call on every P25 letter: 227 PTT cases per build. Each checks the letter keyed (FM / DMR
through the board, P25 through the native transmitter), its frequency, mode, power, FM tone or P25 NAC (RX Any, TX
$293) and talk group, the ring holding 2 s while PTT is down, then on release: the indicator cleared, the native
receiver let go, the ring going on, the board retuned, and a new P25 call heard again. An RX-only FM and P25 letter
refused and cleared; a TX / TX denied left in the view at the give back cleared (report 3's order played by hand: the
fixture's worker lets go inside its own pump). With the code before the fix the same tests fail thousands of checks (the
owner's setup: PTT on A or C from B and on B from anywhere keyed the wrong letter or nothing; the stale TX froze the
ring and B was not heard again).

Not host-tested: YSF / NXDN / dPMR letters (YSF has no transmitter in this build: refused as on a channel; NXDN /
dPMR receive only), VFO letters (they go through the same `dual_here` / `dual_talk`), the real worker's timing.
Radio rows MW9-MW16 in [plus-radio-test.md](plus-radio-test.md).


**Home's details** (part 2 of the same job; with VFO_MODES and NAC_DEC, i.e. every Plus build: `UI_DETAIL`,
`integration/radiofoundry/mwatch/ui_detail.inc`, `tools/plus_mwfix.py`): each channel row says its mode's own
settings, the first form that fits the 240 px row (the simulator's layout checks, English and Turkish, normal and
Large text):

| Where | Before | Now |
|---|---|---|
| Single channel, the chips row of a P25 / YSF / NXDN / dPMR channel | FM's "No tone 12.5k High SQ3" | `NAC $293/659 TG 42` (the owner's B: `NAC Any>$293/659 TG 1`), `DG-ID 12`, `RAN 5`, `CC 7`, then the power and squelch where they fit; tight `NAC$293/659 TG42`. FM (tones) and DMR (CC, TS, talk group) rows had theirs already; the VFO has them on its own row (round 15) |
| Dual watch panes (2 letters), a P25 / YSF / NXDN / dPMR pane | row 2 the frequency, row 3 "No tone 12.5k"; a P25 VFO pane said "VFO FM" | P25 as a DMR pane: row 2 what PTT talks to (`TG 42`), row 3 the frequency and the NAC (`145.5000 MHz  NAC Any>$293/659`); YSF / NXDN / dPMR (receive only) the frequency on row 2 and `DG-ID 12`, `RAN 5`, `CC 7` on row 3 |
| Multi-watch rows (3..6), line 2 | `P25 145.5000` | `P25 145.5000 NAC Any>$293/659 TG 1`, tight `...NACAny>$293/659 TG1`; then the frequency and the tight details (`467.375 CC1 TS1 TG3100`), the mode and the tight details (the selected row, beside its PTT pill: `DMR CC1 TS1 TG3100`), the tight details alone, last the mode and frequency as before. FM `T88.5 R100.0` / `T88.5` / `No tone`; DMR `CC1 TS1 TG 91` (Any `CC* TS*`, a private talk target `ID 1234`); YSF `DG-ID 12`, NXDN `RAN 5`, dPMR `CC 7`. A VFO letter's row follows its VFO as it is now (before, the mode it had when it became a VFO) |
| Large text | | unchanged: one line per letter / pane, the name only |

Not done (no room on the row or in RAM): NXDN's group (the channel keeps the RAN only), dPMR's own ID (the radio's),
the DMR talk group of a VFO letter (the radio core's, not in the VFO copy: CC and TS only). RAM: 4 B per ring row
(the three packed values in the row's padding and 4 more) and the row the drawing fills: +32 B static. Host tests:
`tests/plus/test_ui_mwdetail.c` (the formatter for every mode and form; Home with 4 and 6 letters, a P25 VFO letter,
dual watch with a P25 VFO pane; English and Turkish, normal and Large text, the layout checks), `test_ui_vfox.c` and
`test_ui_mwatch.c` unchanged; the single channel's chips row is covered by the formatter only (the simulator has no
P25 channel to put on Home). Radio rows HD1-HD4.

**Review round** (an independent check of the two commits above found these; fixed on the same branch):

| # | Found | Fix |
|---|---|---|
| B1 | **A refused PTT became an unstoppable P25 transmission**: the radio core keys by itself (the 1750 Hz burst, the DMR emergency hot mic, VOX, cross-band: `ptt_down`) and on a P25 letter refuses it (TXDENY_MODE) but sets `sm->ptt`; the native side took `sm->ptt` as its PTT (`scan_allows`, the take's `live_tx_pending`), keyed P25 on the selected letter and, the release never reaching it, held it until the time-out (never with the time-out off) | `native_lab.c` `native_ptt`: set and cleared only by its own PTT branch; only it lets the native receiver take a letter for PTT, arms a transmission or passes `eligible`; a native transmission ends as soon as `native_ptt` or `sm->ptt` goes; while the radio core holds PTT itself the native side leaves the view (its TX denied) alone |
| S1 | The PTT pill and the radio's selected letter could disagree: during TX the radio drops a selection (RREQ_DUAL / RREQ_MWATCH) but the UI moved the pill anyway (the keys, talk back) | `apply()` refuses a new selection while TX / TX denied ("Not while transmitting", the pill stays); `mw_tick` asks the radio again for the pill's letter after a transmission if they still differ (once a second at most); talk back waits through TX denied too |
| S2 | The 1750 Hz burst checked the mode of the letter the ring was on, then `dual_talk` keyed the selected one: 1750 Hz on a DMR (or P25) carrier | `tone_burst` tunes the selected letter first (`dual_to_selected`), then checks it is FM |
| S2b | SSTV send keyed the letter the ring was on; DOTA and cross-band ended the watch there; DOTA's "Current channel" frequency was the ring's letter | SSTV tunes the selected letter first (superseded: SSTV send is now refused while a watch runs, "Pre-release hole hunt: transmit safety"); DOTA and cross-band end the watch on the selected letter; DOTA's "Current channel" source has no frequency while a watch runs (another source must be picked) |
| S3 | Listening only: P25 frames without voice for us within 2.5 s (a late entry still waiting for its link control) were given back with the **8 s** cooldown, so most of a call of ours could be skipped | frames without voice: taken again after 2 s (the zone scan's retry); the whole cooldown only when it happens again within 10 s (another talk group's conversation). Host model, ring of 3 / 6, the call starting while the receiver is elsewhere: late entry heard after 250 / 450 ms; frames 1.5 s before voice: 1.5 s; frames 3 s without voice then voice: 4.8 / 5.0 s (before: over 10 s, failing) |
| M2 | A DMR row showed only the channel's contact; YSF / NXDN / dPMR values were shown as talk targets although this build can't transmit them | a DMR letter in a pane shows the talk target PTT uses there now (a target for now, Call back: dual watch's snapshot); YSF DG-ID, NXDN RAN, dPMR CC are shown as what the channel receives (pane row 3, not row 2's "PTT talks to") |
| M3 | With 2 letters, talk back moves the PTT pill and now P25 really goes out there | a short beep with the "Talk back on B" toast (the pill moves with it); the setting's default unchanged (off), the owner decides |

**Named by its letters** (owner 2026-11-22): the watch is Dual / Triple / Quad / 5x / 6x watch (Turkish Çift / Üçlü / Dörtlü / Beşli / Altılı izleme) by the ring's letters (else Settings > Watch channels): the status strip's word (DUAL, TRIPLE, QUAD, 5X, 6X; ÇİFT, ÜÇLÜ, DÖRTLÜ, BEŞLİ, ALTILI, where it fits), Quick settings tile 7 ("Quad watch" / "Quad"), Tools' row, the # screen's title, the toast when it starts ("Quad watch on" / "Dörtlü izleme açık"); its end says "Watch off: on C" as before. The settings rows keep their names ("Dual watch delay" and "talk back", "Watch channels", the key function "Dual/multi-watch"). The Turkish "Dual watch" entries are now "Çift izleme".

Host tests added: the burst and the hot mic from every letter of the owner's A / B / C and every ring position, and with a P25 call holding B, the time-out off (no native transmission, the burst only on an FM letter, nothing left on the air; the hot-mic cases fail with the code before); a selection asked during TX (radio side), the UI's refusal and the pill moving after it (`test_ui_mwdetail.c`); RS_RX left at the give back; the listen-only cases above (the 3 s case fails with the 8 s cooldown); the zone scan's frames-without-voice rule (`tests/classic/test_scan.inc`: 2 s, then 8 s); the names (EN toasts and strip words; the layout checks in EN and TR, normal and Large text).

**Second review round** (branch `mwfix2`):

| # | Found | Fix |
|---|---|---|
| S1 | The once-a-second re-ask of the pill's letter (RREQ_MWATCH) makes the native receiver let a letter go (`channel_let_go`): with a mismatch that stays (the radio refuses the ring), a P25 call held on a letter was cut every second | asked again twice at most, never while a call comes in (RS_RX); then the pill takes the radio's letter ("Talking on C"). The radio choosing another letter itself (the debug link) is taken at once, without a request back (`mw_adopt`). And a selection (the A/B key, a re-ask) whose ring still has the letter a P25 call is held on no longer lets the native receiver go: the radio core doesn't retune for it (`radio_sm_dual_keeps`), the call plays on, PTT goes to the new letter |
| S2 | The DMR emergency (alarm, hot mic, its talk target, `data_can_send`) works on the channel the radio is on: in the ring, the letter it happens to be on | the emergency key while a watch runs: the selected letter DMR: the watch ends there first; else refused, toast "Emergency: select a DMR letter" ("Acil durum: DMR harfi seçin"). ARS and text replies still answer on the letter the data came in on (superseded by the third round below: no refusal while the ring has a DMR letter) |
| M1 | A safety net for any TX / TX denied left in the view | in the ring's poll, TX / TX denied with PTT up and nothing keyed (burst, roger, sub-audio tail, VOX, DMR keying or TX, CW, the hot mic) is cleared, and a retune that waited for it is done |
| M3 | The S3 retry's cost | a P25 conversation on another talk group on a ring letter takes it 2.5 s, then 2 s free, then again (the other letters get about 45 % of the ring until the 8 s cooldown applies, from the second time within 10 s) |
| M5 | Ring PTT on VFO letters untested | host test (VFO modes build): C a P25 VFO (145.575, NAC $456, TG 99) keyed natively with its NAC from every ring position; D a YSF VFO refused (TX denied, nothing keyed) |

Host tests added: a selection during a held P25 call (`test_mwatch_radio.inc`; fails without the fix), the debug link's selection and the UI flows (`test_ui_mwdetail.c`: the radio selecting A, the emergency key on a DMR and an FM letter), the safety net (`test_mwatch_radio.inc`), the VFO letters (`test_vfox_radio.inc`).

**Third review round** (branch `mwfix3`):

| # | Found | Fix |
|---|---|---|
| S1 | The emergency check refused when the selected letter wasn't DMR, so the lone worker fell back to sound only and SOS said "no DMR" although the ring had a DMR letter | the emergency uses the selected letter when it is DMR, else the first DMR letter A..F, for the user's key, the lone worker and SOS alike, without asking; the stop's toast names the letter ("Watch off: on A"); only a ring with no DMR letter keeps the watch (the emergency then fails as on an FM channel). The UI check and its toast are gone |
| S2 | The watch's stop went through the request queue while the emergency start is a mailbox read in the radio tick: their order could go wrong | done in the radio core: `emergency_tick`, before `dmr_emergency_tick` takes the start (`dmr_emergency_start_pending`), ends the watch on the chosen letter (`mw_emergency`, `scan_stop_asked`: counted, so the UI stops its watch and adopts the letter first). While the native receiver holds a P25 letter the radio tick waits, so the emergency starts once it lets go |
| M1 | PTT while B's P25 voice still runs, after selecting C or A during the call | host test: the native receiver lets B go before the board keys (never both), C keyed in FM / A in DMR on their frequencies, no native transmission |
| M2 | Two copies of "the receiver is on this letter" | `dual_ref_here`, used by `dual_here` and `radio_sm_dual_keeps` |

Host tests: the emergency from each letter and ring position of the owner's A / B / C (always A), a ring with two DMR letters (the selected one, or the first), one without (the watch goes on, failed); PTT during the held call (`test_mwatch_radio.inc`). Radio row MW22 changes: with C (FM) selected the emergency goes out on A, the toast "Watch off: on A".

**Fourth review round** (branch `mwfix3`, same commit series):

| # | Found | Fix |
|---|---|---|
| B1 | The radio task runs no radio tick while the native receiver owns the channel, so an emergency asked for during a P25 call held on a ring letter waited for the whole call (31.5 s for a 30 s call; a busy net held it for good), and SOS / the lone worker waited with no fallback | `native_lab.c`: while `dmr_emergency_start_pending()`, the native receiver lets the channel go at once as for a request (`channel_let_go`, its wait honoured, then `restore_channel`) and takes none; the tick then runs `emergency_tick` (`mw_emergency`: the DMR letter). Host model: keyed on A 50 ms after the key, B's call still on the air |
| S1 | On a single P25 channel the native receiver owns all the time: the emergency never resolved (no FAILED, no fallback) | the same: the channel is let go, the start is taken on the P25 channel and fails at once (50 ms in the host model), so SOS and the lone worker fall back; the P25 channel is taken again after |
| M1 | An emergency pressed while PTT is held on a ring letter | the start waits (pending) while PTT is held or the radio transmits, then goes on the DMR letter, never the transmitting FM / P25 one; a native P25 transmission ends first, then the channel is let go |
| M2 | After the emergency | the watch is **not** restored: the radio stays on the DMR letter the emergency went out on (in emergency, further calls there carry the emergency option until it is canceled); start the watch again by hand (`* 7`, hold SK2) |

Host tests (`test_mwatch_radio.inc` `test_mwatch_emergency_now`, all failing with the code before): the emergency during a P25 call on B with C or A selected (keyed on A within 1 s, the call running), a single P25 channel with a call (FAILED within 1 s, the channel taken again), pressed while PTT is held on C (nothing until release, then on A).

**Fifth review round** (branch `mwfix4`):

| # | Found | Fix |
|---|---|---|
| S1 | The emergency check in `native_lab.c` `channel_service` came after the early returns of the DMR / all digital search, the P25 search and P25 trunk following: those (trunk following can run for hours) still held a pending emergency back, with no FAILED and no fallback | the check is the first thing in `channel_service`: a pending start ends them at once as PTT does (`dmrs_stop`, `p25s_stop` and the probe's `search_let_go`, `p25tk_stop`), their own give back hands the receiver over, nothing is taken meanwhile, and the radio tick takes the start (a DMR channel / letter, else FAILED so SOS and the lone worker fall back). Host model: P25 trunk following and the P25 search playing a find: the emergency failed (P25 / FM channel) 20-50 ms after the key |
| M1 | A start held while PTT is down (watch) could wait as long as the transmission | 10 s at most: then it is taken on the channel in use (a DMR letter goes out there, another mode fails: SOS / lone worker fall back); host model: taken after 10.05 s with PTT held on an FM letter |

Host tests: `tests/plus/test_trunk_sm.inc` (the emergency while following), `tests/classic/test_scan.inc` (while the P25 search plays a find; fails with the code before), `test_mwatch_radio.inc` `mwx_emergency_ptt_cap`.

The 10 s cap of M1 applies to the multi-watch only (`emergency_tick`'s `held_ms`, inside `dual_running`). On a single
P25 channel with native PTT held the start waits for the transmission to end (`channel_service` skips its let-go while
`native_ptt`), so it is bounded by the TOT, not by 10 s; on a single FM / DMR channel the radio tick takes the start at
once (a DMR channel's hot mic waits for PTT up as upstream's does).

Hardening (verifier's suggestion, branch `satfix`): S1's stop of a search the radio core ran (the DMR search, the all
digital search's sweep or DMR probe, the P25 search's sweep) left the board and the DMR stack in the search's set-up
(its frequency, every color code and slot heard): every other stop pairs with a retune, this one did not, so a DMR
channel's emergency keyed with the stack still in hear-all. `channel_service` now ends such a search through its own
stop request (RREQ_DMR_SEARCH / RREQ_P25_SEARCH with arg 0, handed to `radio_sm_request` at once), which tunes the
channel in the same call, before the radio tick takes the start (`restore_channel`'s RREQ_RETUNE was tried first: it
waits for the reference trim to settle, so the tick took the start in the search's set-up); a search whose probe the
native receiver holds is retuned by its own give back as before. Host tests: `tests/plus/test_dmrsearch_sm.inc` (an
emergency during the DMR search on a DMR channel: the stack back on color code 2 and the hot mic keyed; on an FM
channel: the channel tuned again, FAILED, nothing keyed) and `tests/plus/test_allsearch_sm.inc` (during the all
digital sweep: the FM channel tuned again, FAILED).

**The order race (satfix verifier, HIGH)**: the "window of one loop" first noted here is the common case. The UI task
sets the start (`ui_svc_emergency` -> `dmr_emergency_start`) while the radio task waits in its queue between the native
service and the 10 ms tick, so the radio tick nearly always saw the start first and took it in the search's set-up:
FAILED, the search going on (no TX, but the emergency lost). mwfix4's search part therefore did not work on the radio
in the usual order; its host tests ran the native service first. Fix: `emergency_tick` defers a pending start while a
search or trunk following the radio core runs (`dmrs_on`, `p25s_on`, `p25tk_on`, `dmrtk_on`) for at most 200 ms; the
native service stops it (and tunes the channel) within a loop, then the tick takes the start on the user's channel.
The search is not stopped inline in the tick (during an all digital probe the native receiver's `search_owned` /
`channel_selected` are set before `test.owned`). DMR trunk following (receive only) is now ended the same way
(RREQ_DMR_TRUNK stop), so on a DMR channel the emergency keys instead of failing with TXDENY_RX_ONLY. Host tests with
the radio tick first: the DMR search (DMR channel: HOT_MIC on CC 2 at 438.5 MHz; FM channel: FAILED, back on 146.52,
search off; both orders), the all digital sweep and DMR probe (FM: FAILED, channel again), the P25 sweep
(`tests/classic/test_scan.inc`: FAILED within 200 ms, channel again) and DMR trunk following
(`tests/plus/test_dmrtrunk_sm.inc`: following ended, keyed on the channel).

Second satfix verifier: when the native receiver held the search's receiver (the all digital search's P25 / YSF
probe, the P25 search's probe) or P25 trunk following's, `channel_service` stopped the search / following directly,
so the radio tick stopped holding the start back, while the give back went through `restore_channel`'s RREQ_RETUNE
(it waits 400 ms for the trim, more than the 200 ms cap): the tick took the start with the board still in the probe's
set-up (a DMR channel's emergency FAILED). Now the search / following stays on while its receiver is let go
(`search_let_go`; trunk following released as its own stop does), and the give back (`give_back`) ends it through its
own stop request (RREQ_DMR_SEARCH / RREQ_P25_SEARCH / RREQ_P25_TRUNK, arg 0), which tunes the channel at once; a
following the native side does not hold yet is stopped the same way at once. Host tests: during the all digital
search's native P25 probe on a DMR channel the hot mic keys on CC 2 at 438.5 MHz; on an FM channel the channel again
and FAILED (`tests/plus/test_allsearch_sm.inc`); P25 trunk following leaves no RREQ_RETUNE waiting
(`tests/plus/test_trunk_sm.inc`).

Budget (`--plus --stack-check --verify-rebuild`: zero warnings, forced rebuild identical, every task inside its stack;
radio task 728 B free (720 after the review round, 716 after the second), UI 184 B: the radio task's deepest path is still the P25 search's give back):

| | FLASH B | RAM B (free) |
|---|---:|---:|
| `ddm25` dc6376d | 857,584 | 209,856 (1,600) |
| the TX target fix | 858,176 (+592) | 209,856 (1,600; the one new flag sits in padding) |
| Home's details | 859,524 (+1,348) | 209,888 (1,568; +32 B, the 1,500 B floor kept) |
| review round and the names | 860,584 (+1,060) | 209,904 (1,552; +16 B: the # screen's title) |
| second review (on `ddm25` 415b519: 864,272 / 209,916) | 865,032 (+760) | 209,920 (1,536; +4 B) |
| third review (on `ddm25` ab6afc3: 865,552 / 208,568) | 865,808 (+256) | 208,568 (2,888; +0 B) |
| fourth review (same base) | 865,884 (+332 on the base, +76 this round) | 208,568 (2,888; +0 B) |
| fifth review (on `ddm25` 151a533: 867,420 / 208,576) | 867,536 (+116) | 208,576 (2,880; +0 B) |
## Multi-watch: the heard talk group (branch `mwtg`)

Owner report 2026-11-22 on the beta.7 candidate: in dual / triple / quad ... watch Home does not say which talk group a
call is on (the single channel's caller line does). The rows' second line already showed a caller, so the cause was
in how that text got there, not in the drawing alone:

| # | Cause | Fix |
|---|---|---|
| 1 | The watch's caller text (`d->caller`, what a ring row draws) was copied from the receiving pane only when the receiving pane changed, i.e. at the start of the call, when the receiver has not named the caller yet ("DMR call", "P25 call", or the talk group of the call before). It was never refreshed while the call went on. A letter outside the panes (C..F) had its own refresh, so it worked there: the owner's A / B were the broken ones | `ui_dual.c` tick (`tools/plus_mwfix.py` seventh round): the watch's caller follows the heard pane's text every tick |
| 2 | DMR callers: the shorter alternate dropped the talk group first ("Joe Smith TG 91" then "Joe Smith"), so a row or pane too narrow for both showed the name only | `caller_text`: "Joe Smith TG 91" then "TG 91"; a private call "Joe Smith to you" then "Pvt 3101234" (the caller's ID) |
| 3 | NXDN and dPMR letters said "FM signal" while receiving | `native_caller`: NXDN "NXDN 1234 > TG 101" then "TG 101" (private: "Pvt 1234", encrypted "NXDN ENC 1234"), dPMR the single channel's own caller line |

What each view shows now (the HEARD call, the receiver's own report, not the channel's settings: RX group list Any or
NAC Any can hear another group; the channel's details come back when the call has ended):

| View | While a call comes in |
|---|---|
| Multi-watch rows (3..6 letters), two lines per row | line 2, green: the caller as before (DMR `K1ABC Joe TG 91`, or `TG 91` when narrow; private `... to you` or `Pvt 3101234`; P25 `TG 101 ID 77285 NAC $293/659`, tight `TG101 ID77285`; YSF `YSF TA1ABC > ALL`; NXDN `NXDN 1234 > TG 101`). With no caller text, the short group alone |
| Multi-watch rows, one line per row (6 letters on a small display, Large text) | the short group `TG 101` / `Pvt 2345` (a private call `Pvt 2345`, `Pvt` alone where the ID does not fit; YSF: the callsign, NXDN encrypted: `ENC`) in green left of the RX / PTT pill; the name gives way to it (`ui_mwatch_draw.inc`) |
| Dual watch panes (2 letters) | row 2 of the pane, as before, now with the DMR group kept in the short form and with NXDN / dPMR callers |
| Dual watch, Large text | unchanged: the letters and names only (no second line) |

The heard group is the one the receiver last named (`p25_lab_p25_caller`, `radio_nxdn_caller`, the DMR call). A P25
receive now starts with the last call's talk group, source and kind cleared (`receive_run`, p25_lab.c; before, they were
never cleared, so a new call on another letter showed the old TG until its first link control): until that arrives a
row says "P25 call" and no TG. Checked by `tests/plus/test_p25x_worker.c` (a receive over noise after a call). A zero
ID is never drawn ("TG 0", "Pvt 0"); "Pvt" / NXDN / dPMR texts are translated ("Ozel"). After the call: the row's "Heard
7s ago" and the channel details, as before; the single channel's own hang time is not repeated on a row.
The native P25 receive path (`native_lab.c`) needed no change: it fills `p25_lab_p25_caller` as for the single channel;
the watch view only read it too late.

RAM about +72 B static (the row's 20 B, the NXDN / YSF scratch its short form reads; 2,840 to 2,768 B free); FLASH 96.55 %, RAM free 2,768 B
(floor 1,500). Host tests: `tests/plus/test_ui_mwheard.c` (a DMR call on A in a pane whose group arrives after the start
(fails with the code before), on C outside the panes, private, 6 letters, dual watch, a P25 VFO letter with a heard
group other than the channel's; normal and Large text, the simulator's layout checks). Not host-tested: NXDN / dPMR / YSF
letters through the UI (the formatter code compiles in the same test build), the real P25 worker's timing. Radio rows
MW27-MW29 in [plus-radio-test.md](plus-radio-test.md).

## Upstream RadioFoundry fixes (`CONFIG_RF_FIXES`, branch `rfports`)

Our RadioFoundry pin is `dfbaf20c`; upstream (MIT, The RadioFoundry Authors) is 194 commits ahead
(`docs/upstream-survey-2026-11-22.md` in the lab repo). Fixes for this radio are ported as transforms in
`tools/plus_rfports.py`, every hunk under `CONFIG_RF_FIXES` (on in `--plus` / `--public`, off in `--classic`).

Ported:

| RadioFoundry | What it fixes | Our change |
|---|---|---|
| `625b921` (#825) FD6818 sub-audio off on entering DMR | After an FM channel with an RX CTCSS/DCS tone, FD6818 register 0x51 kept the tone; its bit 15 also keys the chip's sub-audio transmitter, so the tone rode on the 4FSK and every DMR over went out unheard (upstream SDR bench: 0 of 3 heard, 3 of 3 with the fix) | Classic r13 already cleared 0x51 from the default and DMR-6943 set-up tables, the two the DM-32UV detects, so the radio was covered. Now it is the driver's rule: `fd6818_set_mode(DMR)` writes 0x51 = 0 for every set-up (set-up B's first DMR table had no such word), and on set-up B the board puts 0x2E/0x2F back to the no-tone pair. Every way into DMR goes through `board.radio->set_mode`: channel change, scan, dual watch, the multi-watch ring, the searches' DMR probe (`radio_alls.inc`), the VFO and the native P25 session (`dm32_native.inc`, so P25 TX after a toned FM channel too) |
| `916ac26` (#389) HR_C7000 lost interrupts | The PIC acts only on a request line *rising*; a modem request missed while its line stays high never interrupts again. A dead timeslot interrupt fits Open25 issue #28 ("any digital mode: shows TX for a split second, then idle, until a reboot": each key-up stalls) and nx #30 | Every receiver restart (DMR entry, colour code or framing change, lost/stale reception, end of every transmission including a stalled one) clears TS TX / TS RX / RF TX and the pending system requests; the 10 ms poll drops a system request pending 50 ms with no handler run (`st.sys_stuck`, shown as " k" on the DMR diagnostics line 6); after a stall or a stuck request the glue unmasks the modem sources again. Task-side glue code (event task, set-up, diagnostics lines) moved to flash (`.flashfunc`), as upstream did. Not ported: CHIP_REG, the IRQ stack canary, the Find speed-ups, the debug link health view |
| `947c139` (#541) polite access expires when slot interrupts stop | The busy window was counted in timeslot ticks; when the ticks stopped (timing released after a signal went away) the count froze and every polite PTT was refused ("I have to press PTT several times", RF #530) | Busy window (360 ms) and receive recovery (390 ms lost / 600 ms stale) by wall time, recovery also from the task poll; after a restart only new modem activity re-arms it, counted from that activity; a poll restart mid-call reports VOICE_LOST first. Adapted to the pin (no post-TX hold, `a0664450f`) |

Host tests: `tools/test_rfports.py` (run by `make classic-test`) builds the pinned `fd6818Test` and `hrc7000DmrTest`
with the switch on: upstream's `test_dmr_tone_off` (all three set-ups x CTCSS/DCS/DCS-inverted),
`test_lost_requests`, `test_polite_without_ticks` (with clock wrap), `test_resync_without_ticks`,
`test_resync_voice_lost`, and the long-silence case added to `test_rx_resync`; the old suites keep running with the
switch off. Mutation check: removing the driver's 0x51 write, the poll recovery, the request clearing or the wall-time
busy check each fails the suite. Radio rows RF-1..RF-6 in [plus-radio-test.md](plus-radio-test.md).

Branch `dmrs3` (beta.8 candidate) adds two HR_C7000 driver ports, each in its own function of `plus_rfports.py`:

| RadioFoundry | What it fixes | Our change |
|---|---|---|
| `d1a7ae4` (#583, Spencer Fowler) any color code = LOCAL_CC cc_opt 1 | With no color code filter the driver stepped LOCAL_CC through the codes; upstream found on the SDR bench that this scan hears nothing (it steps on slot interrupts, which stop while the chip hears a code it doesn't deframe) | the driver part only (`prepare_rfports_cc_any`): cc_opt 1 with the fixed sync threshold (RF_MODE b12) while no filter is set, no scan, the stale restart without a filter too, every restart applies the filter; ours: cc_opt 0 and b12 back when the engine halts. The DMR search and the all digital DMR probe ran the scan (they hear every code): "DMR search: the color code scan" above. Tests: upstream's `test_cc_any` (adapted), ours `test_search_probe_cc1` |
| `2093f64` (#933, Spencer Fowler) no BS slot labels without a CACH | A direct mode sender with BS sync (a simplex hotspot) had TS1 labelled TS2 from a junk TC and dropped | the driver part (`prepare_rfports_bs_direct`) on our pin's tick-based TC lock: numbered only on a repeater channel or after a TC lock (held while BS bursts come), else `ts` 0; an aligned reply as after MS sync. Tests: upstream's `test_rx_bs_direct_call` (adapted), the simplex case in `test_rx` |

Neither is proven on our radio (upstream: `d1a7ae4` merged "untested on a radio"; `2093f64` HIL on a DM-32UV, 120 of
120 bursts played from a BS-sync direct sender). Budget (`--plus --stack-check --verify-rebuild`, both ports and the
search target change): FLASH 869,384 -> 869,840 B (+456), RAM 208,616 -> 208,720 B (+104: the driver file is linked
into RAM; 2,736 B free), radio task 672 B free, the least free prvIdleTask 136 B, zero warnings, forced rebuild
identical. None of these
paths is proven on our radio yet (upstream: 625b921 on the SDR bench; 916ac26's recovery not exercised, no stall
happened; 947c139 not reproduced on demand).

Budget (`--plus --stack-check --verify-rebuild`: zero warnings, forced rebuild identical, every task inside its
stack, the least free prvIdleTask 136 B, dmr task 800 B free):

| | FLASH B | RAM B (free) |
|---|---:|---:|
| `ddm25` 3e1119a (switch off) | 861,280 | 209,872 (1,584) |
| this branch | 861,784 (+504) | 208,520 (2,936): +1,352 B free, the glue's task side in flash |

### Second round (branch `rfports2`, 2026-11-22)

Same switch (`CONFIG_RF_FIXES`), same file (`tools/plus_rfports.py`, `prepare_rfports2`, after the first round's hunks;
RF `2093f64` is not here, branch `dmrs3` ports it). Each row first asked whether the problem exists in our tree.

| RadioFoundry | Problem here? | Our change |
|---|---|---|
| `f5d2fd1` (#943) terminator ends the polite busy window | Yes. Our pin's call stack keys a direct reply aligned to the call it heard within `DMR_CALL_ALIGN_MS` (300 ms, `dmr_call.h`), and the 947c139 port's busy window is 360 ms from the last burst: a reply keyed in the first 360 ms after a terminator was refused "busy". Upstream measured it on a DM-32UV (refused before, keyed 3 of 3 after) | In direct mode a terminator with a good CRC, as the last burst taken, with no call left on either chip slot, ends the busy window (`rx_call_end`, in existing padding); any later burst opens it again. Through a repeater nothing changes (its terminator is its hang) |
| `18fdd29` (#918) FM squelch holds through voice peaks | Yes, by the code: the same FD6818 noise reading and Classic's close rule, closing after 2 polls (50 ms) over the line; upstream's DM-32UV bench closed 9-10 times on fricatives before, 0 after. Ours closes after two polls in every case (our pin has no fast close), so a peak of 100-300 ms always closed it | On a 12.5 kHz channel, noise over the close line with the RX tone still heard and the signal strength within 3 dB of the last poll that held closes only after 16 polls (400 ms), for a carrier 10 dB or more over the receiver's floor (learned on idle polls). A carrier that goes, a fade (the strength falls), a weak carrier near the floor, the APRS hold and 25 kHz channels close as before. `sql_close` (polls the last close took) is kept in `radio_sm_t`, not in the view (no debug link view key here) |
| `3d5940b` (#929) receive-copy watchdog, P25/NXDN, "RX deaf after 15-20 minutes" (RF #923; Open25 #40: P25 stops receiving after 10-20 minutes) | Possibly, in both our receive paths; not reproduced here. Upstream's code does not apply (its `hrc7000_air.c` is not in our pin). (1) **NXDN, dPMR, APRS receive** read the HR_C7000's FM copy (`fm_rx_audio.c`, system interrupt bit 14 every 32 ms) through the DMR glue's handler; outside DMR the engine's stuck-request check (916ac26 port) does not run, so a lost copy request or a masked system source leaves them deaf until the next start, the case upstream fixed. (2) **P25** is our native session (`hrc_native_chip.c`): `hn_sys` reads SYS_INTERP_LIST, then 24 diagnostic registers and the 36-byte block, and clears only the bits it read; a request rising in between keeps its line high and, the PIC acting on a rising line, never interrupts again. The session's slot interrupts keep it alive, so it does not stall out: it just hears nothing more | The idea, not the code, and nothing new in an ISR (RAM). (1) `fm_rx_audio.c` `copy_watch`, from the reader at task level: no half taken or dropped for 200 ms, and `hrc_dmr_fm_rx_kick` (glue, flash) drops the pending requests, sets the copy's mask bit and unmasks the system source; only outside DMR and only while the glue's own handler is installed (never under a native P25 session); counted (`hrc_fm_rx_restarts`). (2) `hn_watch` (`hrc_native_chip.c`, `.flashfunc`), from `native_lab_service` every radio poll while a session is owned: in a receive session, an owned request (RX_DONE, PHY_READY, ABNORMAL) enabled and pending with no `hn_sys` run for 50 ms is cleared and the system source unmasked (`hn_port_kick`); counted in `hn_chip.sys_stuck`. A busy channel (requests pending at a poll, the handler running between polls), a source the session doesn't own or enable, a transmit session and no session are left alone |
| `f4b19e9` (#827) one keying gate (TX inhibit, critical battery) | Yes, for some paths. Audit of every `board.radio->tx()`: PTT FM/DMR, the cross-band, VOX and the emergency hot mic go through `ptt_down` (`radio_sm_tx_check`: inhibit and battery); DMR data, the roaming probe, the SFR repeater and its CW ID, the CW beacon, the cross-band CW ID and SSTV check `radio_sm_tx_check` first; native P25 / YSF PTT check it in `eligible` and re-check the battery every 25 ms. **Not covered:** the hotspot's armed keying and its CW ID (no inhibit or battery check at all), the APRS key-up after its channel wait (checked when the job started, not when it keys, up to the CSMA give-up later), DOTA (inhibit checked, a critical battery not) | `key_tx` / `KEY_TX` in the radio core: every keying (the 8 in `radio_sm.c`, `radio_dota.inc`, `radio_sstvtx.inc`) refuses on TX inhibit or a critical battery. The hotspot drops an armed keying when held (`tx_off`, back to its receive frequency) and is armed again when TX inhibit is cleared (`use_settings`). **No band rule** (owner decision 2026-11-22). Not ported: the hardware option check (none in our pin), the net page checks (no network stack in our build), LRRP's period floor, Emergency with the backlight off (not checked here) |
| `22b27e8` (#790) received DMR text drops C1 controls and DEL | Yes: `latin1()` dropped only C0, and TMS kept every code point under 0x100; the UI font draws its own icons at 0x80-0x86 (`GLYPH_FIRST_EXTRA`), so a sender's U+0082 drew an arrow | 0x7F-0x9F dropped in every text path (ETSI short data, ETSI IP text, TMS) |

Host tests (`tools/test_rfports.py`, run by `make classic-test`; `make native-test` for the native one), each failing
with its fix removed (mutation run): `test_polite_after_terminator` / `test_polite_other_slot_terminator`
(hrc7000DmrTest), `test_squelch_voice_peak` (radioCoreTest, adapted: no fast close in our pin), the hotspot's TX
inhibit / critical battery checks in `test_hotspot` (radioCoreTest), `test_inhibit_during_wait` (aprsRadioTest, the
APRS key-up), the C1 cases in `testIpText` (dmrDataServiceTest), `tests/plus/test_fm_copy.c` (the copy watchdog on
the prepared `fm_rx_audio.c` with host doubles) and `tests/native/test_watch.c` (`hn_watch`). Radio rows RF-7..RF-12
in [plus-radio-test.md](plus-radio-test.md). **Nothing of this round is proven on our radio**; the two watchdogs
guard against a failure nobody has caught here, and their counts stay 0 unless it happens (not on a screen yet:
`hrc_fm_rx_restarts()`, `hn_chip.sys_stuck`).

Budget (`--plus --stack-check --verify-rebuild`: zero warnings, forced rebuild identical, every task inside its
stack, the least free prvIdleTask 136 B, dmr task 800 B free):

| | FLASH B | RAM B (free) |
|---|---:|---:|
| `ddm25` bd18936 | 869,384 | 208,616 (2,840) |
| this branch | 870,172 (+788) | 208,712 (2,744): -96 B (the DMR engine's ISR-side lines, the watchdogs' state) |

Other RadioFoundry commits after the pin looked at for this round (not ported; recommendations):

| RadioFoundry | What | Recommendation |
|---|---|---|
| `9e1f720` (#606) DM32: `transmitting = true` before the TX routing | already in our tree (`radio_dm32.c` `tx()`) | nothing to do |
| `7ae1cbf` (#816) APRS releases the FM receive copy before a retune | P25/NXDN/YSF engine not starting (PTT refused) after dual watch on the APRS frequency | M; check on the radio first (dual watch on the APRS frequency with a P25 channel, then P25 PTT); port if it shows |
| `2f97ed4` (#891) voice streams send the speaker route on start | the speaker amplifier left on after the first key-up's talk permit beep (battery) | M (ambeVoice, p25Voice, board); worth porting with an amplifier check on the radio |
| `eb17fce` (#858) slot numbers alone never bring a repeater up | noise-driven slot labels report a repeater up and a key-up skips its wake-up; seen on the HR_C6000; our condition is older and differs | S-M in `dmr_call.c`; leave for the `dmrs3` DMR work (same area as 2093f64) |
| `0787733` + `ff23ce6` (#789, #835) hotspot power level changes | re-keying a keyed hotspot (split pairs), then a regression fix | only if the owner uses the MMDVM hotspot; the gate above already drops a held keying |
| `0923f59` (#917) radio check, FID 0x10 form | interoperability with commercial portables' radio check | M; only if radio check is used |
| `a600035` (#586) hotspot ignores line noise on the host link | a loose cable's 0xE0 byte switched to hotspot mode | M; only with the hotspot |

### Evaluated, not ported (decision needed)

**`b93be31` (#777) cold buffers in modem SRAM, about 6 KB RAM.** Upstream puts the storage sector buffer (4,096 B,
`storage.c`) and the CPS request buffer (2,048 B, `cps_openfw.c`) in a `MODEM_BSS` region of the HR_C7000's modem
SRAM, 0x18004F90-0x18007EF0: past the codec table window (`__codec_tab_hi` 0x18003E38, which our build already sets
for Classic) with a 4,440 B margin, below the crash record (0x18007EF0). What it would take here: the `MODEM_BSS`
region in `boards/dm32/memory.ld`, the `.modem_bss` section and its link-time asserts in `common.ld`, crt0 zeroing it,
`RFOUNDRY_COLD_RAM` in `config.h` and on the two buffers; about 40 lines of transforms. Our own code does not touch
modem SRAM (grep: no 0x1800xxxx outside the codec window patch), and the native P25 modem uses only registers.
Risks: the codec (stock AMBE from the owner's 047 slot) may keep state past its tables; upstream checked "no modem
SRAM above the table window changed" with voice both ways on the 047 codec and a 30-minute soak, which is our
profile, but we have not; the storage buffer is used by DOTA and data-pack writes (task side, fine) and must never
be touched by an interrupt or DMA (none here). Gain: about 6 KB of RAM.
Decision: port it as its own branch with the owner's radio checks (DMR and P25 voice both ways, a codeplug save, a
CPS read/write, a data pack load, a 30-minute soak), or wait until RAM is needed again (this branch already freed
1.35 KB).

**`577c242` (#644) P25/NXDN TX deviation 1685 -> about 1776 Hz.** Upstream's own P25 TX (its `hrc7000_air.c` layer,
not in our pin) scaled the board's DMR modulation bytes by 1800/1944, assuming those bytes give DMR's nominal 1944 Hz;
measured they give about 1820 Hz, so P25 went out at 1685 Hz (93.6 %), and users saw a hotspot decode only after
calibrating its RX offset. The fix scales by 1800/1820. **Our P25 TX does not have that code:** the native modem
(`integration/radiofoundry/native/hrc_native_chip.c`) leaves RF_MOD_BIAS, DEV_LIMITER and the FIR at the board's DMR
calibration and scales nothing (grep for 1944 / dev_outer_hz / mod bias in our P25 path: none). With upstream's
measurement our outer deviation would be the DMR bytes' own, about 1820 Hz (101 % of 1800), so nothing to port.
Unmeasured on the owner's unit: an SDR check of our P25 TX outer deviation (row RF-6) settles it; if it comes out
low, the fix belongs in the native path (scale the modulation bytes there), not in a port of 577c242.

### Third round (2026-12-28, upstream survey of that day)

Same switch, `prepare_rfports3` in `tools/plus_rfports.py`. Both were bugs in our tree by reading the code; neither was
reproduced on our radio.

| RadioFoundry | Problem here | Our change |
|---|---|---|
| `3af56784` (#1525, issue #877) noise on the programming cable keys TX | PTT shares its pin with the cable's serial line. The gate looked at flagged (bad) characters only after a press was reported, so noise that reads low on every key scan pressed after the 20 ms hold | `shared_ptt.c`: each flagged character during the hold starts it over (counted in `ignored`); the hold counts only quiet low time. A held key grounds the line, so after its break and bounce nothing more arrives. The held-press and settle rules are unchanged: the worst case is a press delayed by its own bounce (about one scan) |
| `dc2b5234` (#1790) a CPS request cut short is handled on zeros | At the stall (50 ms) a request still short of its header was handled with zeros for the missing bytes: a cut `X 2` header wrapped `req_len - 8u` and the copy read past `req[]` into the pending sector; a cut `C 6` meant save and reboot; a cut `X 1` prepared another sector; a lone `C` started programming mode | `cps_openfw.c`: at the stall such a request is refused (`-`, counted in `refused`), a cut `X` also drops the pending sector. A data write whose 8-byte header came whole is still taken with the data that came; gap-terminated requests (C 2, C P, D) and the fast codeplug protocol (`cps_fast.c`) are unchanged |

Our programmers (Rust, Windows) always send each CPS request whole in one write (`rust/crates/ddm32-core/src/radio/cps.rs`,
`win/src/DDM32Plus.Core/Radio/CpsPack.cs`); the web updater speaks only to the ROM monitor. A refused `C` answers `-`,
the same byte as a done `C`, as before.

Host tests (`tools/test_rfports.py`): `sharedPttTest` gains upstream's noise cases (a 3 kHz square, one flagged
character a scan, late scans; a bouncing press; a clean press), `cpsTest` gains `test_cut_headers` (cut `X 2` at two
lengths, cut `X 1`, cut `C 6` in programming mode, a lone `C`, then a normal write); `cpsFastTest` runs with the
switch on too. With the fix lines neutralised both fail (PTT: noise keys; CPS: UBSan index out of bounds of `req`,
and without the sanitizer the cut requests are acknowledged, reboot or start programming mode). Radio rows RF-13 and
RF-14 in [plus-radio-test.md](plus-radio-test.md).

Budget (`--plus --public --stack-check --verify-rebuild`): FLASH 863,304 -> 863,416 B (+112), RAM 207,800 B
(unchanged), zero warnings, forced rebuild identical.

## Pre-release hole hunt: transmit safety (branch `txsafe`)

From the beta.7 hole hunt (`docs/holehunt-beta7.md` in the lab repo, items A1, B2, B3, B4, B7, B16). Rule now: **every
feature that keys by itself repeats its checks in the radio core**; the page's checks are advice only.

| # | Found | Fix |
|---|---|---|
| A1 | SSTV send checked the band plan only on its page, on the channel the ring or a scan was on at that moment; the radio core then moved to the selected letter (`dual_to_selected`) and keyed it for up to 2 minutes without the band plan | `radio_sstvtx.inc`: refused while anything moves the receiver (below, `SSTVTX_R_WATCH`, "Stop the scan or watch first" / "Önce taramayı veya izlemeyi durdurun"; the page says the same before asking). **Withdrawn 2026-11-22** (owner decision below): the band plan on SSTV's TX frequency (`xband_check_hz`, `SSTVTX_R_BAND`, and the page's own check). No more move to the selected letter. DOTA: `dota_key` and the DMR sender's `dmr_ready` refuse a session frequency the band plan refuses (the page's check is repeated). Cross-band already checks both frequencies in the radio core (`xband_begin` -> `xband_check`) |
| B7 | SSTV's busy test missed the spectrum and the searches, whose polls run before SSTV's and retune | the same `sstvtx_moving`: a scan, dual / multi-watch, the air watch, DMR / all digital / P25 search, the spectrum, DMR / P25 trunk following |
| B2 | The multi-watch emergency took the selected or first DMR letter without asking whether it may transmit (RX only, TX inhibit, out of band, Any CC / slot); the watch was stopped there and the emergency failed | `dual_dmr_tx`: the letter's channel (or VFO slot) is put on the view for `radio_sm_tx_check` (every PTT check) plus an own DMR ID, the view restored; the selected letter if it passes, else the first that does; none: the watch goes on and the emergency fails (SOS / the lone worker fall back) |
| B3 | All digital (and DMR / P25) search started over a dual / multi-watch or the air watch stopped the ring with `scan_stop(false)` and left `sm->air` set: the UI's `RREQ_AIR_END` then ended the new search and retuned, or nothing was noted (`persist`) until a power cycle | the three search requests are refused in the radio core while a watch ring runs or `sm->air` is set (`SEARCH_WATCH_ON`); the search screens say "Stop the scan or watch first" before asking. A plain zone / VFO scan is still stopped by a search, as before |
| B4 | OK on a search find made a TX-capable simplex VFO on any frequency (a public-safety P25 system, a repeater output): the next PTT transmitted there | **Withdrawn 2026-11-22** (owner decision below). Was: `ui_dmrsearch.c` `tune_find`: outside the band plan the VFO is receive only (`channel_t.rx_only` through the VFO copy for FM / DMR, DMR with the find's CC / slot; a P25 / YSF / NXDN find's VFO listens to Any and is receive only by `vfox_fix`'s rule anyway) and the toast says "This channel is RX only"; inside it as before. The radio core keeps the flag (`vfox_apply_request`) until the VFO's frequency changes (`vfo_set_hz`, FM / DMR; a native mode keeps `vfox_fix`'s own rule), the mode is set again, or a power off (RAM only: the settings record has no room) |
| B16 | The callsign check (SSTV's ID, the cross-band's CW ID, the CW beacon, the SFR CW ID, YSF TX) took any 4-7 letters and digits with one of each: "DM32UV", the factory radio name | `radio_cwid_callsign` also wants an ITU shape (`call_shape`, a hunk on upstream's `radio_cwid.c` in `tools/plus_sstvtx.py`): a prefix (a letter, two letters, letter + digit, digit + letter, digit + two letters), one digit, 1-4 letters. TA2DOU, TA2DOU/P (gives TA2DOU), YM2KDZ, W1AW, 2E0ABC, 9A1A, 3DA0XY taken; DM32UV, BAOFENG, 12345, RADIO1, TA22DOU refused |

**Withdrawn 2026-11-22** (owner decision below, which lists the current tests): the band-plan and find receive-only
tests in this paragraph. Host tests (each fails with the code before): `tests/plus/test_sstvtx_radio.inc` (146.520, PMR446, 145.000, 145.825,
144.800 and 150.000 refused in the core, 433.400 keyed; a zone scan and a dual watch with A on 146.520 refused
wherever the ring is; the callsign table and DM32UV in the core; the SSTV tests now send on 145.500, the fixture's
146.520 being outside Region 1's 2 m band), `test_dota_radio.inc` (FM sessions on PMR446, 145.000 and 146.520 and a
DMR session on PMR446 never key; an FM sender gives up at its first refused key-up), `test_mwatch_radio.inc` (RX-only DMR letters passed over; none usable:
the watch goes on, the emergency fails), `test_allsearch_sm.inc` (all digital, DMR and P25 search refused over a dual
watch, a zone scan still stopped), `test_airwatch_radio.inc` (P25 search refused during the air watch, the watch ends
as usual), `test_vfox_radio.inc` (a find's receive-only VFO in FM and DMR keys nothing, a new frequency transmits
again, a P25 find stays receive only). Radio rows: `docs/plus-radio-test.md` "Transmit safety (branch `txsafe`)".
Cost (first round): 632 B flash, no RAM.

**Second round** (branch `txsafe2`, the verifier's findings; `tools/plus_txsafe.py`):

| # | Found | Fix |
|---|---|---|
| 1 | The CW beacon keyed whatever letter a scan or the watch ring was on (`radio_sm_tx_check` on the view, then `scan_stop(false)`), repeated unattended, and never asked the band plan | `radio_moving()` (SSTV's rule moved into one helper) refuses it each time it keys; the beacon page says "Stop the scan or watch first" before asking. **Withdrawn 2026-11-22** (owner decision below): its band-plan refusal (`xband_check_hz`, TXDENY_BAND) |
| 2, 3 | Heard -> VFO made a VFO that may transmit on any heard frequency; B4's receive only was RAM only and ended with a VFO settings apply or a power off | **Withdrawn 2026-11-22** (owner decision below). Was: `CONFIG_VFO_PLAN` in `radio_sm_tx_check`: **the VFO** transmits only on 144-146 / 430-440 MHz, never PMR446, never simplex on a repeater output segment (145.600-145.7875, 438.650-439.425 MHz, half a channel either side); a repeater input with the VFO's split is fine, satellites and APRS are allowed. TXDENY_VFO_PLAN, "VFO: outside the amateur bands" / "VFO: amatör bantların dışında", hint "Tune into a band, then PTT". Whatever made the VFO, and after a restart. Codeplug channels are not affected (CPS-programmed channels are the user's). Heard -> VFO also applies the find's receive-only rule (`ui_heard.c`) |
| 4 | An in-plan repeater-output find said "RX only", and RREQ_VFO_TX left receive only set | **Withdrawn 2026-11-22** (owner decision below). Was: a find on a repeater segment keeps the VFO (simplex on an output is refused by the VFO plan) and says "Repeater: set the TX offset"; RREQ_VFO_TX with a split clears a find's receive only (FM / DMR) |
| 5 | `call_shape` refused real special-event calls (TC100A, TC1453, YM100TC, W100AW, TC18MRT); an SFR repeater with its CW ID on and no callsign repeated unidentified | 2-4 digits after a one / two character prefix ending in a letter; two digits take three letters or more, only four digits may stand alone (DM32UV, AT878, MD380, UV82, BF888, BAOFENG, 12345 stay refused; shape can't tell UV5R or DM1701 from a callsign). The SFR repeater role is not started then (`radio_dmr_view_t.sfr_nocall`); its page says "Set your callsign (the radio name) in qdmr." |
| 6 | `sm->air` set after its ring stopped (before the UI's RREQ_AIR_END): searches / SSTV refused without a word | the pages also ask the UI's air watch flag (`ui_air_watch_on`, weak) and say "Stop the scan or watch first" (UI only, not host-tested) |
| 7 | `dual_dmr_tx` reset `view.am` for a letter but not `view.bcast` | reset and restored too |

**Withdrawn 2026-11-22** (owner decision below): the beacon's 146.520 refusal, the VFO plan and split tests in this
paragraph. Host tests: CW beacon refused during a zone scan (`tests/classic/test_scan.inc`), 146.520 refused and 145.500 keyed
(`test_sstvtx_radio.inc`, now built with the beacon), the SFR role not started with DM32UV and started with TA2DOU,
both callsign lists; the VFO plan (`test_vfox_radio.inc` with `CONFIG_VFO_PLAN`): 159.125 FM / DMR / P25 and PMR446
refused, 145.500 allowed, 438.650 simplex refused and with TX 431.050 allowed, 159.125 still refused after a restart,
a find's receive only cleared by the split, a codeplug channel on 146.520 unaffected.

**Withdrawn 2026-11-22** (owner decision below): this round's VFO plan, native receive-only copy and their host tests;
the callsign and SFR parts stay.
**Third round** (branch `txsafe3`): callsigns: two digits take three letters or more (TC18MRT), three digits a round
number and two letters or more (YM100TC, W100AW, TC150TR), four digits a letter or more (TC2023X); no longer accepted:
**TC100A, TC1453** (shaped like FT991A / DM1701). Refused now too: IC7300, TS2000, TH9800, DM1701, DR1801, HT1000,
FT991A, FT857D, AT588UV. VFO plan: TX on a repeater output segment is refused whatever RX is (a reverse split), and
simplex on a repeater input segment (145.000-145.1875, 431.050-431.825 MHz) too; listening on the output and
transmitting on the input stays allowed. A receive-only VFO copy (a find, Heard) is honoured in a native mode (P25) as
well (`vfox_apply_request`); the VFO settings screen's copy is `vfox_fix`'s own. The SFR "no callsign" refusal is
checked again when the CW ID setting is switched off (`use_settings`): the role starts. Host tests: both callsign
lists, 431.050 / 145.100 simplex and the 431.050 -> 438.650 reverse split refused, a P25 VFO copy with receive only
keys nothing and without it talks, the SFR role started after the CW ID is switched off.

**Owner decision 2026-11-22: band plan only for DOTA** (branch `unplan`). The owner only ever asked that a DOTA
transfer refuse frequencies outside the amateur bands; the other band-plan transmit rules of the three rounds are
removed:

- **Removed:** `CONFIG_VFO_PLAN` (`vfo_plan_refused`, `TXDENY_VFO_PLAN`, "VFO: outside the amateur bands" and its tr.po
  entry, the build flag, `VFO_PLAN_TEST`): the VFO transmits wherever it did before this week (`radio_sm_tx_check`'s
  older checks: TX inhibit, receive only, the radio's band, P25's own band limit, the air band, the marine table, Any CC
  / slot ...). B4 and round 2 item 4: a search find (`ui_dmrsearch.c` `tune_find`) and Tools > Heard -> VFO
  (`ui_heard.c`) no longer make the VFO receive only, no "This channel is RX only" toast for a find; `vfox_apply_request`
  again ignores a copy's `rx_only` (`vfox_fix` decides, as before), and the `vfo_set_hz` / `RREQ_VFO_TX` hunks that
  cleared it are gone. The find's "Repeater: set the TX offset" toast is again only for a DMR repeater sync (as before
  the hole hunt). SSTV send: `SSTVTX_R_BAND` (radio core) and the page's `ui_xband_refusal` check are gone. The CW
  beacon: its `TXDENY_BAND` band-plan refusal is gone. `xband.c` / `ui_xband.c` are built for the cross-band and DOTA only.
- **Kept:** DOTA's band plan (the page's typed frequency, `dota_key` and the DMR sender's `dmr_ready` in the radio
  core); the cross-band's own checks (`xband_begin` -> `xband_check`, unchanged); `radio_moving()` for SSTV send and the
  CW beacon (refused while a scan, a dual / multi-watch, the air watch, a search, the spectrum or trunk following runs:
  that keeps them off a letter nobody chose, not a band rule); every `radio_sm_tx_check` check; the callsign shape
  (`call_shape`); the multi-watch emergency (B2) and search-over-watch (B3) fixes; SFR `sfr_nocall`. A P25 / YSF / NXDN
  VFO listening to "Any" stays receive only (`vfox_fix`, older than the hole hunt).
- Host tests changed: `test_vfox_radio.inc` (the find / plan tests replaced by `test_vfox_find_tx`: a find's FM / DMR
  VFO on 159.125 transmits, a copy's `rx_only` is not kept, a P25 NAC Any VFO stays receive only, a P25 Heard VFO with
  NAC / TG / ID talks with or without the flag), `test_sstvtx_radio.inc` (146.520, 446.00625, 145.000, 145.825, 144.800,
  150.000 and 433.400 now key and stop; the CW beacon keys on 146.520 and 145.500), `test_ui_sstvtx.c` (the page's
  band-plan refusal rows moved to a new case: 145.600, 145.800, 144.800, 162.550 and 446.00625 are asked of the radio
  core). DOTA's band-plan tests (`test_dota_radio.inc`, `test_ui_dota.c`) are unchanged.
- Build (`--plus --stack-check --verify-rebuild`): FLASH 869,384 B (96.48 %), RAM 208,616 B (98.66 %), 0 warnings,
  forced rebuild identical; all host test targets pass, 0 warnings in classic-test. Host-tested only; not run on the radio.

## VFO step key (`CONFIG_VFO_STEPKEY`, branch `vfostep`, v1.0.2 candidate)

Owner request 2026-11-24: on Home with the VFO selected, change the tuning step with one key that the screen names,
without the menus.

**How the step works today (unchanged).** The VFO's step is the setting Settings > Talk > VFO step (`UI_SET_VFO_STEP`,
`ui_menus.c` `v_step`: Auto, 2.5, 5, 6.25, 8.33, 10, 12.5, 20, 25, 50, 100 kHz). It is `settings_t.vfo_step_hz` (0 =
Auto: the width's step, 12.5 kHz on a 12.5 kHz VFO, 25 kHz on a 25 kHz or AM one, the broadcast step in the FM
broadcast band). `ui_svc_apply(UI_SET_VFO_STEP)` sends it to the radio core (`RREQ_VFO_STEP_SIZE`), which keeps it in the
settings (`vfo_step_set`) and in `view.vfo_step_hz`; Up / Down and the knob step the frequency by it, and a VFO scan
and search use it. Home's place row already said "Step 12.5k" at the right (not in Large text, which has no place row).

**The key: a short SK2 (the A/B key).** In the VFO every digit types a frequency, `*` is Quick settings, `#` the caller
key (long `#` the talk target, long `*` the key lock), the arrows leave the VFO for a zone and their long press is the
zone key, OK is the menu, Back undoes, SK1 is the monitor. SK2's short press is the only key whose job there was a
duplicate: with dual watch off it only *started* dual watch, which the held key (and the Dual watch key function) does
as well. So now, on Home, VFO selected, dual watch off, no scan, no frequency being typed, a short SK2 goes to the next
step in the menu row list (Auto, 2.5 ... 100 kHz, then Auto again; 8.33 kHz only on the air band and AM, see below) and says it in a toast: "Step 12.5 kHz",
"Step Auto" (Turkish "Adım 12.5 kHz", "Adım Otomatik"). The place row (normal text) shows the step at once. The step is
the same stored setting as the menu row: no new settings bit; it survives a power cycle exactly as the menu's value;
the menu row shows the value the key left. Cost: no new RAM except the toast's 24 bytes.

**8.33 kHz is skipped outside the air band and AM.** `radio_am_step` (`radio_am.c`) moves the frequency on the 8.33 kHz
grid, snapping it to the nearest grid point first (146.520 -> 146.525 on the next Up), so on a ham-band FM VFO that value
is a trap one key away. The key skips it unless the VFO is AM or its frequency is in the air band (`radio_am_band`); the
menu row keeps every value, and a step already at 8.33 goes on to 10 kHz. 6.25 kHz has no such effect (plain addition,
no snap) and stays in the cycle: 10 values on FM, 11 on the air band.

| Where | What short SK2 does |
|---|---|
| Home, VFO, dual off, not scanning, nothing typed | the next step (new) |
| Home, a channel | as before: starts dual watch |
| Dual watch or multi-watch running (VFO or channel letters) | as before: selects the other letter; a VFO letter has the same one step (it is one setting), changed in the menu |
| A scan running, a frequency being typed | as before (not the step key then) |
| Any other screen | as before |
| Held SK2 (dual watch on / off), SK2 given another job in Settings > Keys | as before |

The hint row on the VFO's Home reads "0-9 freq  * Quick  Up/Dn  SK2 step", in the longest of three forms that fits
("... * Quick  SK2 step", "0-9 freq  SK2 step"); Turkish "0-9 frek  * Hızlı  Yuk/Aşa  SK2 adım". It is not shown when
Settings > Keys has taken SK2's press for another function (the key then works only if A/B is on another key, which
the hint does not name). A frequency being typed, a scan, a temporary change and a held talk target keep their own hints
as before. Toast, hint and key: `integration/radiofoundry/vfostep/ui_vfostep.c`; the hooks (`ui_app.c` `ACT_AB`,
`ui_screens.c` `home_hint`, the config flag, the build flag) in `tools/plus_vfostep.py`.

**Considered and not done.** `5` or another digit: every digit types a frequency in the VFO. The arrows: a short Left /
Right is the only way on the DM-32UV's keypad to leave the VFO for a zone (there is no VFO key on the keypad), so taking
it would cost a function. A Quick settings tile: two key presses and a menu; the owner asked for one key. A key function
for Settings > Keys: not on screen by default, so the owner would still have to know it.

Host tests (`tests/plus/test_ui_vfostep.c`, `tools/test_vfostep.py`, EN + TR, normal and Large text, layout checks, in
`classic-test`): the whole cycle with the toast and `view.vfo_step_hz` of each press and the frequency untouched, Up by
the new step, a step set in the menu going on from there (and one outside the list going to Auto), no hint and no step on
a channel, dual watch's selection, a scan and a typed frequency leaving the step alone, SK2 reassigned hiding the hint.
Host-tested only; not run on the radio (docs/plus-radio-test.md, VS-1 to VS-5).

## ISS key on Home (branch `issk`, v1.0.3 candidate)

Owner request 2026-11-24: one key on Home that starts ISS tracking, named in Home's hint row.

**The key: hold 4, on a channel.** Every short key on Home already has a job (digits: Find on a channel, frequency
digits in the VFO; `*` Quick, `#` caller, OK menu, Back undo, arrows zone, SK1 monitor, SK2 dual watch / the VFO step).
The one free gesture is a *held* digit on a channel: it only showed the dead toast "Speed dial N is empty: set it in
qdmr" (no speed dial exists). In the VFO a held digit types the digit, so the key is not taken there (and the hint
is not shown there: the VFO has its own hint). 4 is the ISS's letter I on a phone keypad (GHI). A short 4 is Find as
before; held 0 / `#` / the other digits are untouched.

**What it does** (`ui_sat_home_iss` in `integration/radiofoundry/sat/ui_sat.c`; hooks in `tools/plus_satauto.py`
`prepare_iss_tool`): the same as OK on Tools > ISS. With a pass under way or due within 10 min and no hand track
running it asks for the held, receive-only track on the downlink chosen on Tools > ISS (145.800 at power on), and the
service answers as there ("ISS tracking, max 47°" once the radio holds, or a toast "Can't track: ..."). Otherwise it
opens Tools > ISS, which searches the pass and says when it comes (OK there tracks, 1 changes the downlink). That is
also what happens the first time: the pass search runs only while a satellite screen is open, so Home alone knows no
pass until Tools > ISS (or Satellites, or the pass alarm) has been open once since power on; after that the key
starts the track in one press. A running auto track ends on any key as before (`ui_sat_auto_key` runs first, so
the hold ends it).

**Hint.** The key is "Hold 4" and the row names it "4 ISS" where the idle hint shows: Home on a channel
("OK Menu  * Quick  4 ISS", Turkish "OK Menü  * Hızlı  4 ISS", 207 of the 220 px row) and dual watch / the ring
("# options  4 ISS  Back stop", second form "# more  4 ISS  Back stop"; Turkish "# seç  4 ISS  Geri dur"). With a
caller the row is "* Quick  # Joe  4 ISS": "OK Menu" goes (OK opens the menu anyway) and the name is cut with an
ellipsis until the row fits 220 px, so the keys and "4 ISS" are never cut (`ui_app.c` tick, patched in
`tools/plus_satauto.py`). A board without the quick key shows "Hold OK Quick  4 ISS" (the caller drops there, no room).
A board without digit keys (the few-key sim board) has no hold-4, so no "4 ISS". Not shown: the VFO (a held 4 types a
digit there) and the rows that replace the idle one (scanning, reply, temporary, locked, digital monitor, key entry,
the dual "# 1 talk on B" rows): the key still works in them but those rows name their own keys, and during a scan the
service refuses the track anyway. Built with `CONFIG_SATELLITES` only. Cost: `home_hint` 32 -> 40 B RAM; the rest flash.
Host tests (`tests/plus/test_ui_sat.c`, `classic-test`): the hint in English and Turkish with layout check, with a
caller by id and with a long caller name (the row asserted to fit), in dual watch (and the key tracking there), the
few-key board, the key tracking on 145.800 / 145.825, the service's word, too early and a hand track opening Tools >
ISS, a short 4 still Find, a VFO hold still typing with no "4 ISS" in its hint. Host-tested only
(docs/plus-radio-test.md IK-1, IK-2). Since the v1.0.4 candidate the held digits are configurable and 4 = ISS is only
their default: see "Hold keys: any digit, any tool" below (`home_hint` is 56 B there; the group comes from the setting).

### Hold keys: any digit, any tool (branch `holdkeys`, v1.0.4 candidate)

Owner request 2026-11-25: the long-press digits on Home are user-configurable. Each digit 0-9 held on Home (a channel;
in the VFO a held digit still types it) opens a tool picked from the Tools list, or None. Default: 4 = ISS, the rest
None, so a radio behaves as 1.0.3 until the owner sets one.

**Settings > Keys, last rows "0 hold" .. "9 hold"** (Turkish "0 uzun" ..): each is a list row of None and the Tools list in
its own order (OK or Left / Right cycles; the names are the Tools list's, `tool_names` in `ui_menus.c`, so no new
translation). They are the last rows of Keys, so the rows above keep their places and key paths; a board without a digit's
key (the few-key sim board) does not list that row. Find knows them ("hold digit shortcut tool"). A tool this build or
radio does not have (Battery without a voltmeter, the SOS key entry) shows in the list but the hold then falls back to the
old toast. Design choice: a flat list of ten rows, no sub-page (a page of its own would cost a screen definition).

**Stored** in one appended field, `settings_t.hold_tool[12]` (10 bytes, 2 spare for the size to stay a multiple of 4):
0 none, else the tool's number in Tools (its enum index + 1; Battery 41; the auto scans 42 and 43, after Battery; the zone offer is not offered). The record grows
from 392 to 404 B, page 1 only (still two pages: 168 of 236 B in page 1); no field moves. A record from before has
no such bytes: `settings_init` starts from `settings_defaults`, so an older record, a fresh radio and a factory reset
all read hold 4 = ISS (code 40, `SETTINGS_HOLD_ISS`) and the rest none. Firmware from before clamps the page it reads
(it ignores the 12 bytes) and saves its 392 B page: going back to 1.0.4 then returns the defaults. UI ids
`UI_SET_HOLD_FIRST..LAST` through `ui_svc_setting_get / _set` (a value above 255 or below 0 is refused). The codes are
the Tools list's own numbers, which "keep their numbers"; a later new tool goes after Battery (before the hidden zone
offer, never a hold code), as the auto scans did, so every stored code keeps its tool (the static assert in `ui_hold.inc` keeps the ISS default honest). `SETTINGS_LAYOUT` stays 1
(no field moves or changes meaning) and the release manifest's `settings_format` stays 1 as well: a downgrade loses only
the hold keys (back to the defaults), which does not warrant the programmers' "settings format goes back" warning. No
PC program parses the settings record (backups are whole flash images), so nothing there knows its size.

**What a hold does** (`ui_hold_tool`, `integration/radiofoundry/sat/ui_hold.inc`, included by `ui_menus.c` after the
Tools list; hooks in `tools/plus_satauto.py` `prepare_hold_keys`): `ui_home_key` asks it first for a held digit on a
channel; it opens the tool through the Tools menu's own dispatch (`tool_open`, which `tools_select` calls too: nothing is
duplicated). The ISS is the one exception: a hold set to ISS (4 by default, or any digit) does `ui_sat_home_iss` (the held
track of a pass under way, else Tools > ISS), exactly as in 1.0.3. None, a tool this radio lacks, or a digit with no key
keeps the old toast, which since the release hole hunt names where the hold is set: "Speed dial N is empty: Settings >
Keys" (it said "set it in qdmr", which cannot set it). A held 0 while a scan runs stays the fast / classic switch
(`ui_fscan_home_key` comes first), whatever "0 hold" says. The list offers every Tools name, also those this radio never
lists (SOS key, Battery without a voltmeter): picking one gives the toast. A tool that acts at once (Scan, Air band, Auto repeater,
Last call replay) runs from Home as from the list; most open a screen. The cache `hold_c[10]` holds what is usable; it
is read in the key and tick paths and again right after a change in Settings, never in a draw (the settings read is a
404 B frame, and Home's draw is the UI task's deepest path).

**Hint.** The group after the keys names the first digit set: "4 ISS", "7 Satellites"; a "+" after it when more are set
("4 ISS+"); none set: no group (as upstream). Home idle: "OK Menu  * Quick  4 ISS" (23 of 24 characters; "4 ISS+" exactly
24). A group too wide for that row (every tool but ISS) sends "OK Menu" away too ("* Quick  7 Satellites"); with a caller
the order is: "OK Menu" goes, the caller's name is cut with an ellipsis, and only if the keys and the group alone still
do not fit is the group cut with an ellipsis: the keys are never cut, nor the group before the caller's name. Dual watch /
the ring (`ui_hold_dual_hint`, used by `dual_hint` and `mw_hint`): "# options  4 ISS  Back stop" / "# more  4 ISS  Back
stop" with the group cut to 5 characters (digit, space, three of the name: "7 Sat") because the second form is already
24 of 24 characters; no "+" there. The template is translated whole with "%" where the group goes (`tr.po`).

**Cost** (`--plus --public`): FLASH 897,336 -> 898,712 B (+1,376), static RAM 205,216 -> 205,552 B (+336: the ten
labels 80, hint buffers 28 + 96, the cache 11, `home_hint` 40 -> 56, the settings copy). Stack: the build's stack check
passes; nothing reads the settings in a draw (ui and radio free unchanged, 184 / 316 B), but every settings_t copy on a
stack is 12 B bigger: start 348 -> 312 B free, host 576 -> 564 B free (measured on the merged candidate 38c3826).
Host tests: `tests/plus/test_sat_set.c` (the codes persist over power cycles through the real store, default 4 = ISS, a
factory reset's defaults, refused values, the satellites' bits untouched); `tests/plus/test_ui_sat.c` (a digit set to a
tool opens it, 4 set to another tool or None, the old toast for None and for 8, the VFO still types, a short digit is
unchanged, Settings > Keys cycles a row and a change is seen at once, the hint with none / one / several digits set, with
and without a caller, a long caller, the widest tool name, dual watch; English and Turkish, layout check on).
Host-tested only (docs/plus-radio-test.md IK-3 ... IK-8).

## P25 RX group list (`CONFIG_P25_RXGL`, branch `rxgl`)

A P25 channel can name one of the codeplug's 76 RX group lists, as a DMR channel does: the channel editor shows the
"RX list" row on P25 channels too (the existing picker: None, "Any: all TGs", the lists by name). With a list the
channel's own talkgroup and every P25 talkgroup of the list play (the list's group contacts with IDs 1-65535; private
contacts, All Call and DMR talkgroups above 65535 are skipped; All Call always plays); with Any every group plays (as
the Normal squelch); with None the channel's squelch decides as before. A channel talkgroup of Any (0) still hears
every group. The VFO has no lists. Picking None / Any on a P25 channel says "None: the channel's squelch" / "Any: every
TG" (Turkish in `tr.po`).

Stored in the channel record's own RX group byte (Any: the colour code byte's 0x20 bit, as on DMR), written by the
channel editor's existing save; the RFKV P25 block keeps the talkgroup explicit and no longer clears the list (Classic
r13 and the upstream CPS read the explicit talkgroup and ignore the list, as before). The lists and contacts are only
read (edit them in the CPS or a DOTA pack); an on-radio editor for the lists themselves needs the owner's decision
(docs/rx-group-list-budget.md section 4). At a P25 channel take the radio task reads the list and up to 32 contacts
(`integration/radiofoundry/p25rxgl/p25_rxgl.c`) and hands the talkgroups to the P25 worker (`p25_lab_set_groups`,
cleared by every `p25_lab_set_channel`: search, trunk following and YSF never see a channel's list); the admission in
`src/p25/voice.c` (`group_wanted`) takes the filter's talkgroup, All Call or a listed one. Build hooks in
`tools/plus_p25rxgl.py`.

Host tests: `tests/test_voice.c` with `CONFIG_P25_RXGL=1` (`tools/test_voice.py`: a listed talkgroup plays on a
channel filtering another, an unlisted one stays muted, the count bounds the list, no filter hears all);
`tests/plus/test_p25rxgl.c` (`tools/test_p25rxgl.py` in `classic-test`: the real codeplug over a simulated flash, list
/ Any / None and the talkgroup over a save and a reboot, the record byte, the filter rule, the talkgroups taken, the
worker hand-over faked). Host-tested only; not run on the radio. Budget and design: `docs/rx-group-list-budget.md`.

## Auto airfield scan and auto repeater scan (`CONFIG_AUTO_SCAN`, branch `autoscan`)

Design and review resolution: `docs/autoscan-design.md`. Tools > **Air scan** ("Hava tarama", tool 42, AM-capable
radios) and Tools > **Repeater scan** ("Röle tarama", tool 43), after Battery (41, unchanged: a stored hold key keeps
its tool; only the hidden zone offer moves). Each shows On / Off; OK toggles and goes to
Home; a digit held on Home can start / stop either (Settings > Keys, none by default; it works on a VFO too, not while
a frequency is typed). Needs the map pack and the GPS (refused with a toast without them; the scan never switches the
GPS on). RAM only: off after a power cycle.

- **What it watches.** The nearest repeaters of the map pack (FM and DMR together, a position, RX in the radio's
  bands) within 60 km, or the airfield frequencies within 100 km (each airfield's best first, round robin: TWR, APP /
  DEP, AFIS / INFO / CTAF, GND, the rest; ATIS left out; a frequency once), at most six, on the multi-watch ring: each
  letter its own VFO, FM letters before DMR ones when the ring is first built. Home's rows show a label on line 1 ("ELMADAG 12km", "LTAI TWR"),
  mode and frequency on line 2. Two letters make dual watch's pair; fewer than two: no ring, the user's state as it
  was, the scan waits ("Repeater scan: none within 60 km" / "1 repeater only, waiting").
- **Letters.** FM: the output, 12.5 / 25 kHz as listed, RX tone off, TX = the listed input, the access tone as the TX
  tone as listed, also one outside the CTCSS table (the settings of Tools > Repeaters' tune). DMR: the listed colour code and slot (unknown or both: slot 1), the
  user's DMR VFO talk target as it was at the start (none chosen: TG 9). Air: AM, receive only (as the air watch).
- **Refresh.** Looked at once a second; after the first fix, every 30 s at most and only after moving 1 km (air: 3 km).
  A letter goes beyond 110 % of the radius; a new one replaces the farthest only when 20 % and 2 km nearer (the auto
  repeater's rule): no flapping. A refresh replaces letters in place: only a letter whose repeater left changes, no
  other letter moves (no regrouping), so the selected letter keeps its repeater unless that one left; new ones go after
  the last; fewer letters close up and the selection follows its repeater. Only changed letters are retuned
  ("+YM2KA 9km"). Never while a call comes in, the ring
  holds a signal, looks at one or waits after one, or the radio transmits: the radio core refuses such a replacement
  too and the UI asks again once it is quiet (checked on the whole letter: RX, TX, mode, tone, colour code, slot). A new map pack: everything chosen again; a pack without the kind's data: off.
- **PTT.** While the ring holds a letter or waits after its call (the Dual watch delay), PTT talks on that letter (the
  one you hear) and the PTT pill moves there; with nothing heard, on the selected letter as in multi-watch. No new TX
  rule: an air letter is refused as always, an input outside the bands by the band check. This applies to an
  airfield's Watch all too (its letters refuse TX anyway).
- **Stops.** Back twice, # 5, the watch key, the same tool or digit again, an airfield's Watch all, a zone / VFO scan
  or dual watch, DOTA, cross-band, a power off. "Repeater scan off" / "Air scan off"; the user's VFOs, position and
  watch come back. A stopped scan stays stopped. The Change-letter pickers are refused while it runs ("The scan picks
  its letters: stop it first"); Up / Down step the selected letter's VFO until a refresh replaces it. The auto
  repeater's offers wait while a scan is on.
- **Fixes to the air watch on the way** (review M3, M5, m9): DOTA and cross-band end the air state before they take
  the radio (`air_session_end`; before, its end request was dropped and `sm->air` stayed set until a power cycle:
  nothing noted, the beacon refused); a zone / VFO scan or dual watch asked for ends it first (the UI's end no longer
  stops the new scan); the faster ring counts a stop's dwell from the end of a slow retune (FM <-> DMR ~170 ms: the
  first DMR letter after FM gets its whole window), as the zone scan does since v1.0.3.

Files: `integration/radiofoundry/map/autoscan.{c,h}` (selection, portable), `map/ui_autoscan.c` (the UI task's side),
`air/ui_airwatch.inc` / `air/radio_airwatch.inc` (letter kinds, replacement, talk back, session end),
`tools/plus_autoscan.py` (Tools entries, hooks; the last prepare). RREQ_AIR_VFO's arg: bits 0-2 letter, 3-4 kind,
5 narrow, 6 replace, 7 ATIS, 8-13 DMR CC / slot, 14-31 offset in 1.25 kHz (signed); arg2: an air letter's
frequency, a repeater letter's RX in 1.25 kHz steps (bits 0-19) and its access tone in Hz x 10 (bits 20-31). Not in this
version: NXDN repeaters (no rows and no RAN in the map pack), a "CC unknown" mark (the list's CC 1 is used as given), a
hold cap for a busy DMR repeater.

Host tests: `tests/plus/test_autoscan.c` (`tools/test_autoscan.py`: selection against brute force over the country,
merge, a drive without flapping, when a refresh is due; the radio core's hooks in the prepared source),
`tests/plus/test_airwatch_radio.inc` (FM / DMR letters, PTT on the held and waited-on letter, replacement refused under
a call, a zone scan during it), `tests/plus/test_ui_air.c` (the ring with labels, stop, moving, none / one, GPS, air
scan, map pack changes, DOTA; English and Turkish). Host-tested only (docs/plus-radio-test.md AS1 ... AS12).

## P25 TX on the radio's whole TX range (2026-11-30)

Owner decision 2026-11-30: P25 transmits wherever FM and DMR do, the radio's TX range 136-174 / 400-480 MHz
(`board_in_band`). Classic's rule (P25 TX only 144-148 / 420-450 MHz, `TXDENY_BAND`) is gone in Plus
(`plus_features.prepare_p25_tx_band`, behind `CONFIG_PLUS_UI`: a Classic tree keeps it). Every other gate is unchanged:
RX only, TX inhibit, battery, busy lockout, a valid NAC / talkgroup / unit ID, the channel time-out, the marine VFO
rule. YSF transmit (own builds only) keeps the 144-148 / 420-450 MHz rule. Unchanged on purpose: APRS beacons, DOTA,
cross-band, saved finds (RX only outside the amateur bands) and the channel editor's "Enable TX?" default.
Consequence: a P25 channel outside the amateur bands that is not RX only now really transmits on PTT (the owner's four
imported 159 MHz derivative channels, NAC $293, included). Tests: tests/plus/test_vfox_radio.inc (159 MHz allowed with
CONFIG_PLUS_UI, refused without; 481 MHz refused in both), the YSF TX suite with CONFIG_PLUS_UI=1 (148.5 MHz refused).
Radio test: PB1 in docs/plus-radio-test.md. Cost: FLASH about 0 B, RAM 0.
