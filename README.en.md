<div align="center">

<img src="images/ddm32/splash.png" alt="DDM32 Plus boot screen, dark and light theme" width="480">

# DDM32 Plus

**Open-source firmware for the Baofeng DM-32UV, Turkish first, English too.**
P25, DMR, YSF, NXDN, dPMR, APRS, an offline map of Turkey, satellite tracking and more.

**d0ukan · TA2DOU**

[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSING.md)
[![Based on Open25-DM32](https://img.shields.io/badge/based%20on-Open25--DM32%20r13-6f42c1)](https://github.com/tylerwatt12/Open25-DM32)
[![Release: v1.2.3](https://img.shields.io/badge/release-v1.2.3-green)](https://github.com/d0ukan/DDM32-Plus/releases/tag/v1.2.3)

[Türkçe](README.md) · **English**

</div>

> [!CAUTION]
> **Read this first.** DDM32 Plus is unofficial, experimental software. It is not affiliated with Baofeng,
> RadioFoundry or Open25-DM32.
>
> - Flashing firmware **can brick your radio**, erase calibration and channels, and void your warranty.
> - The software comes **"as is", with no warranty**. **All risk and responsibility are yours.** The authors
>   (d0ukan / TA2DOU) accept no liability for any malfunction, damage or data loss.
> - Transmitting is legal **only with a licence, on authorised frequencies**. Do not rely on it for emergency
>   communication.
> - Make a **full backup** before flashing (the programmer does this for you).
>
> By using this software you accept these terms. If you do not, do not use it.

## What is it?

Replacement firmware for the DM-32UV handheld. It adds many digital modes including P25, a map, a repeater list,
satellite tracking and dozens of tools. The radio runs in Turkish by default; English can be chosen.

- **Latest release:** [v1.2.3-app3.2.1](https://github.com/d0ukan/DDM32-Plus/releases/tag/v1.2.3-app3.2.1) (2026-12-17): firmware 1.2.3, programmer 3.2.1.
- **Beta:** [v1.2.4-beta.2](https://github.com/d0ukan/DDM32-Plus/releases/tag/v1.2.4-beta.2) (2026-12-28): noise on the programming cable can no longer key the transmitter; a cut CPS request is refused (both bugs are in every earlier release; until you update, unplug the programming cable when you are not programming). From beta.1: Tools > Scan fix for zones with many P25 channels, Last calls replays several P25 calls, ğ ı ş in search. **Not yet tried on the radio.**
- **Updating from the web (beta):** **https://d0ukan.github.io/DDM32-Plus/**: updates only a radio that already runs
  DDM32 Plus, in Chrome or Edge. Details below.
- **How well tested:** a stable line since v1.0.0. Every feature passes host tests, but **many changes after 1.0.2 have
  not yet been fully tried on a radio**. [CHANGELOG.md](CHANGELOG.md) says per release what ran on a radio; the radio
  test list is [`docs/plus-radio-test.md`](docs/plus-radio-test.md).

## Installing (Windows 10/11)

1. From the [latest release](https://github.com/d0ukan/DDM32-Plus/releases/latest) download **only**
   `DDM32Plus-Setup-<version>.exe` and run it. The other files are for the program itself.
   If Windows warns about an unknown publisher: **More info → Run anyway**.
2. Start the program and pick **English**.
3. Connect the cable (CH340), press **Update the radio** and follow the steps. The program backs up first, shows what
   will change and tells you when to switch the radio off and on.

Backups stay in the program's `backups` folder, also after an update or uninstall. The program can also go back to an
earlier version or to the radio's original firmware.

More: the programmer [`rust/README.md`](rust/README.md) (source: [`rust/`](rust/)), the retired Windows program
[`win/README.md`](win/README.md) and [`win/docs/kullanim.md`](win/docs/kullanim.md), the old Python program
[`pc/`](pc/) (its backups in `%LOCALAPPDATA%\DDM32Plus` are found by the new program).

## Updating from the web (beta)

[`web/`](web/) holds a page that updates an installed DDM32 Plus from the browser: it updates only a radio that
**already runs DDM32 Plus**, in **Chrome or Edge** on a desktop computer (Web Serial). A first install from stock,
backups, restore and data packs stay with the Windows program.

The page is live as a beta: **https://d0ukan.github.io/DDM32-Plus/**. Reading, rewriting the same version and updating
1.2.2 to 1.2.3 were tried on a real radio; a cable lost during a write has not been tried yet. If something goes wrong,
recovery is with the Windows program; if in doubt, use it. If the page opens but stays empty, reload it with
**Ctrl+Shift+R**. The page preselects the latest stable release; 1.2.4-beta.2 is listed but only chosen by hand. Details: [`web/README.md`](web/README.md).

## What's in it?

**Modes**

| Mode | Receive | Transmit | Frequency search |
| --- | :---: | :---: | :---: |
| FM / AM | ✅ | ✅ FM | — |
| DMR Tier I (446 MHz direct; the legal limit is 0.5 W, the firmware does not enforce it) | ✅ | ✅ | ✅ |
| DMR Tier II | ✅ | ✅ | ✅ |
| DMR Tier III / Trunk | ✅ following \* | — | — |
| P25 Phase 1 | ✅ | ✅ | ✅ |
| P25 Trunk (Phase 1) | ✅ following \* | — | — |
| P25 Phase 2 (TDMA) | ❌ not possible on this hardware \*\* | — | — |
| YSF (C4FM) | ✅ | — (experimental, own build only) | ✅ |
| NXDN48 | ✅ | — | ✅ |
| dPMR | ✅ | — | 🕓 Planned |

\* Trunk: follows the control channel and plays the calls (Tools > P25 trunk / DMR trunk). Host-tested, not yet tried
on a radio.

\*\* P25 Phase 2 was studied: it needs H-DQPSK at 6000 symbols/s; this radio's modem is fixed at 4800 symbols/s and the
audio path is not enough ([`docs/plus.md`](docs/plus.md)). If a new way turns up, it will be looked at again.

Frequency search: **P25 search**, **DMR search** and **All digital search**, which finds P25 / DMR / YSF / NXDN
together (Tools). You enter your own range and step; the finds are listed.

**Listening**
- Watch 2–6 channels at once (rows A–F on Home).
- Every mode in the VFO: type a frequency, pick the mode.
- Fast channel scan, priority channel, P25 / DMR / all-digital search, spectrum.
- P25 NAC in hex and decimal, the received NAC on Home, RX group lists.

**Map and position**
- Offline map of Turkey: 81 provinces, 973 districts, 252 repeaters, airfields, APRS stations.
- Auto repeater scan and auto airfield scan (1.2.0).
- APRS send / receive, messages, SOS, GPS Go-To, Sun & Moon.
- Satellites and the ISS: pass times, alarm, Doppler-corrected tracking, sky plot. Talk through the ISS repeater
  (Tools > ISS, key 1 to "437.800 repeater": listen 437.800, talk 145.990, 67 Hz; 1.2.2, not yet tried on a radio).
  After a repeater track the radio stays in the VFO (the repeater frequencies replace your VFO settings); switch back
  to your channel yourself. Hold `4` on Home and the "ISS overhead" pop-up only listen on 145.800; to talk, choose the
  repeater on Tools > ISS and press OK.

**Tools**
- DOTA Transfer: send channels to another DDM32 Plus radio over the air (beta).
- Cross-band relay, last calls, air band watch, tone finder, DTMF, CW, POCSAG, ACARS, SSTV receive, MMDVM hotspot and
  more.
- Hold keys: hold a digit on Home to open a tool you choose (`4` = ISS).

Radio user guide (Turkish): [`docs/kullanim-telsiz.md`](docs/kullanim-telsiz.md).
All technical details: [`docs/plus.md`](docs/plus.md).

<details>
<summary><b>Screenshots</b> (host simulator, made-up data, English UI)</summary>

| Multi-watch | A call on C |
| :---: | :---: |
| ![Multi-watch with four rows](images/ddm32/multiwatch.png) | ![Multi-watch, a call on row C](images/ddm32/multiwatch-call.png) |

| P25 call with NAC | P25 RX group list | P25 search | All-digital search |
| :---: | :---: | :---: | :---: |
| ![P25 call](images/ddm32/home-p25-call.png) | ![RX group list](images/ddm32/rx-list.png) | ![P25 search](images/ddm32/search-p25.png) | ![All-digital search](images/ddm32/search-all.png) |

| APRS on the map | Track | Repeater pick |
| :---: | :---: | :---: |
| ![APRS on the map](images/ddm32/map-aprs.png) | ![Track on the map](images/ddm32/map-track.png) | ![Repeater on the map](images/ddm32/map-repeater.png) |

| ISS page | Sky plot | Sun & Moon |
| :---: | :---: | :---: |
| ![ISS page](images/ddm32/iss-page.png) | ![Sky plot](images/ddm32/sky-plot.png) | ![Sun & Moon](images/ddm32/sun-moon.png) |

| Cross-band (DMR) | Cross-band (P25 / NXDN) | Pick from a zone | Segments free |
| :---: | :---: | :---: | :---: |
| ![Cross-band form](images/ddm32/xband-dmr-sides.png) | ![Cross-band modes](images/ddm32/xband-modes.png) | ![Pick from a zone](images/ddm32/xband-pick.png) | ![Segments free](images/ddm32/xband-free.png) |

| Form (top) | The question | Listening on A | Sending on B |
| :---: | :---: | :---: | :---: |
| ![Form top](images/ddm32/xband-form.png) | ![The question](images/ddm32/xband-question.png) | ![Listening on A](images/ddm32/xband-home.png) | ![Sending on B](images/ddm32/xband-sending.png) |

| Tools | Tools, more icons | Settings > Keys | Hold-key hint |
| :---: | :---: | :---: | :---: |
| ![Tools](images/ddm32/tools.png) | ![Tools icons](images/ddm32/tools-more.png) | ![Keys](images/ddm32/keys-hold.png) | ![Hint](images/ddm32/home-holdhint.png) |

| Airfields | Marine VHF |
| :---: | :---: |
| ![Airfields](images/ddm32/airfields.png) | ![Marine VHF](images/ddm32/marine.png) |

| Last calls | APRS station | Data packs | DOTA frequency |
| :---: | :---: | :---: | :---: |
| ![Last calls](images/ddm32/lastcalls.png) | ![APRS station](images/ddm32/aprs-station.png) | ![Data packs](images/ddm32/about-packs.png) | ![DOTA frequency](images/ddm32/dota-freq.png) |

| Search range | Delete channel | NAC in decimal |
| :---: | :---: | :---: |
| ![Search range](images/ddm32/search-range.png) | ![Delete channel](images/ddm32/delete-channel.png) | ![NAC in decimal](images/ddm32/nac-decimal.png) |

</details>

## Coming next

These are **plans, not promises**; order and dates may change.

- **Faster P25 search**: recognise P25 in software to cut the wait per frequency.
- **dPMR frequency search**.
- **Repeater list**: NXDN repeaters, single slot and colour code for DMR repeaters.
- **Two-radio tests** of DOTA Transfer and Cross-band.
- **Programmer**: Linux and macOS packages.
- **Real radio photos**, and full radio tests of the changes since 1.0.2.

## Where it comes from

```
RadioFoundry (MIT)  ──►  Open25-DM32 Classic r13 (MIT)  ──►  DDM32 Plus (GPL-3.0-or-later)
```

DDM32 Plus is an independent fork, **not** an official RadioFoundry or Open25-DM32 release. Report problems
[here](https://github.com/d0ukan/DDM32-Plus/issues), not upstream. The upstream README:
[`docs/UPSTREAM-README.md`](docs/UPSTREAM-README.md).

## Building it yourself

Follow upstream's [`BUILD.md`](BUILD.md) (csky-elf toolchain), then:

```sh
python3 tools/build_radiofoundry.py --plus --public --stack-check --verify-rebuild
make test
```

## Licence and credits

- Upstream files are **MIT**; DDM32 Plus additions and the firmware image are **GPL-3.0-or-later**:
  [`LICENSING.md`](LICENSING.md).
- Third-party code and data: [`THIRD_PARTY.md`](THIRD_PARTY.md) (RadioFoundry, Open25-DM32, FreeRTOS, DM32-nxdn-p25,
  MMDVMHost, dsdcc, Natural Earth, GeoNames, OurAirports, RadioID.net, TRAC, CelesTrak).
- Many thanks to the RadioFoundry and Open25-DM32 authors, whose work this is built on.
