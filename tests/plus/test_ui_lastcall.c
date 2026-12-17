/* SPDX-License-Identifier: GPL-3.0-or-later */
/* DDM32 Plus Tools > Last call, the list of the last calls (core/ui/ui_lastcall.c, docs/plus.md "Last calls"), through
 * the real UI in upstream's simulator on the DM-32UV's display class (240 x 320, insets 10 x 5, key map M), in English
 * and in Turkish. Built by tools/test_xband.py with multi-watch, the call log, the P25 call replay and FM caller ID.
 * Each case runs in a child process (the screens' static state starts over). Covers:
 *   - calls of every mode reaching the list: DMR through the simulator's call (Recent's own feed), FM caller IDs (MDC,
 *     FleetSync, DTMF) through radio_fmid_logged as the radio task reports them, P25 / YSF / NXDN / dPMR as
 *     call_log_update hands them to Recent; one row a call, newest first, names from Recent, encrypted marked;
 *   - the watched channel's letter: multi-watch with six channels, a call on each of A..F; dual watch's A / B; none
 *     without a watch;
 *   - Tools > Last call opens the list; OK on any P25 call the receiver still holds (several, paired with the rows by
 *     talkgroup, source and order, newest first): that call plays (not on a P25 channel: the toast; while one plays:
 *     stopped); every held row marked; OK on another row (other modes, a P25 call no longer held, an encrypted one, a
 *     held call that ended long before the row): no audio kept; empty list;
 *   - the layout of every page in both languages. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>
#include "sim/ui_sim.h"
#include "ui/ui_app.h"
#include "ui/ui_nav.h"
#include "ui/i18n.h"
#include "ui/lastcall.h"
#include "ui/ui_lastcall.h"
#include "radio/radio_fmid.h"
#include "p25/p25_lab.h"
#include "codeplug/codeplug.h"

/* --- The radio task's side, faked --- */

/* FM caller ID: Home's line shows none; the IDs logged one after another (call_log_update reads them each tick) */
static radio_fmid_id_t fm_log;
static uint32_t fm_seq;
void radio_fmid_shown(radio_fmid_id_t *out)
{
	memset(out, 0, sizeof *out);
}
uint32_t radio_fmid_logged(radio_fmid_id_t *out)
{
	if (out != NULL)
		*out = fm_log;
	return fm_seq;
}
void radio_fmid_enable(bool on)
{
	(void)on;
}
/* As core/radio/radio_fmid.c writes them */
void radio_fmid_text(uint8_t kind, uint16_t unit, uint16_t fleet, const char *dtmf, char *out, size_t size)
{
	if (kind == RADIO_FMID_MDC || kind == RADIO_FMID_MDC_EMERG)
		snprintf(out, size, "MDC %04X", unit);
	else if (kind == RADIO_FMID_FLEETSYNC)
		snprintf(out, size, "FleetSync %u-%u", fleet, unit);
	else if (kind == RADIO_FMID_DTMF)
		snprintf(out, size, "DTMF %s", dtmf != NULL ? dtmf : "");
	else if (size)
		out[0] = '\0';
}

/* The P25 receiver's last calls (CONFIG_CALL_REPLAY): up to 8 held, newest first, each with an id of its own
 * (p25_lab_replay_play takes it; rp_played: the index of the call it named) and the call log's call number */
static struct { uint32_t id, dst, src; uint8_t no; } held[8];
static uint8_t held_n;
static uint32_t held_ids = 1000;
static int rp_playing, rp_starts, rp_stops, rp_played = -1;
static void hold_dst(uint8_t i, uint32_t dst, uint32_t src, uint32_t call_no)
{
	held[i].id = held_ids++;
	held[i].dst = dst;
	held[i].src = src;
	held[i].no = (uint8_t)call_no;
	if (held_n < i + 1u)
		held_n = (uint8_t)(i + 1u);
}
static void hold(uint8_t i, uint16_t tg, uint32_t src, uint32_t call_no)
{
	hold_dst(i, tg, src, call_no);
}
uint16_t p25_lab_replay_call(uint8_t which, uint32_t *id, uint32_t *dst, uint32_t *src, uint8_t *call_no)
{
	bool on = which < held_n;
	if (id)
		*id = on ? held[which].id : 0;
	if (dst)
		*dst = on ? held[which].dst : 0;
	if (src)
		*src = on ? held[which].src : 0;
	if (call_no)
		*call_no = on ? held[which].no : 0;
	return on ? 100 : 0;
}
int p25_lab_replay_play(uint32_t id)
{
	if (rp_playing)
		return 0;
	for (uint8_t k = 0; k < held_n; k++) {
		if (held[k].id == id) {
			rp_starts++;
			rp_played = k;
			rp_playing = 1;
			return 1;
		}
	}
	return 0;
}
int p25_lab_replay(int start)
{
	if (!start) {
		rp_playing = 0;
		rp_stops++;
		return 1;
	}
	return held_n != 0 && p25_lab_replay_play(held[0].id);
}
int p25_lab_replaying(void)
{
	return rp_playing;
}

/* --- The harness --- */

static int fails;
static const char *name;
static bool turkish;
#define T(en, trk) (turkish ? (trk) : (en))

static void ok_run(const char *script)
{
	char err[300];
	if (!sim_run(script, err, sizeof err)) {
		printf("FAIL %s (%s): %s: %s\n", name, turkish ? "tr" : "en", script, err);
		fails++;
	}
}

static void expect(const char *e)
{
	char buf[500], *o = buf;
	while (*e && o < buf + sizeof buf - 16) {
		while (*e == ' ')
			e++;
		if (!*e)
			break;
		memcpy(o, "expect:", 7);
		o += 7;
		while (*e && *e != ' ' && o < buf + sizeof buf - 2)
			*o++ = *e++;
		*o++ = ' ';
	}
	*o = 0;
	ok_run(buf);
}

static void check(bool c, const char *what)
{
	if (!c) {
		printf("FAIL %s (%s): %s\n", name, turkish ? "tr" : "en", what);
		fails++;
	}
}

static void layout(void)
{
	char issues[SIM_LAYOUT_MAX][160];
	int n = sim_layout_issues(issues, SIM_LAYOUT_MAX);
	for (int k = 0; k < n; k++)
		printf("FAIL %s (%s): layout: %s\n", name, turkish ? "tr" : "en", issues[k]);
	fails += n != 0;
}

static void start(const char *n)
{
	name = n;
	sim_reset(sim_geom_find("240x320i10x5"), SIM_MAP_M);
	const char *shots = getenv("LASTCALL_SHOTS");	/* a directory: the pages as PNG files */
	if (shots != NULL)
		sim_set_shot_dir(shots, turkish ? "tr-" : "en-");
	if (turkish && !lang_set(lang_find('t' << 8 | 'r'))) {
		printf("FAIL %s: no Turkish in this build\n", name);
		fails++;
	}
	ok_run("wait:100");
}

/* A call as call_log_update hands it to Recent (P25, YSF, NXDN, dPMR: their feeds are the radio task's); a new P25
 * call takes the call log's next number (p25_n), a P25 call going on the current one */
static uint32_t p25_n = 253;	/* (near the 8-bit wrap: call 256 is number 0) */
static void feed_call(uint8_t mode, uint32_t src, uint32_t dst, bool group, uint16_t nac, bool enc, const char *callsign,
		      bool new_call)
{
	ui_recent_t r;
	memset(&r, 0, sizeof r);
	if (mode == RADIO_MODE_P25)
		r.call = new_call ? ++p25_n : p25_n;
	r.mode = mode;
	r.src = src;
	r.dst = dst;
	r.group = group;
	r.nac = nac;
	r.enc = enc;
	if (callsign != NULL)
		strcpy(r.name, callsign);
	ui_lastcall_view(NULL);
	ui_lastcall_recent(&r, new_call);
}

static void feed(uint8_t mode, uint32_t src, uint32_t dst, bool group, uint16_t nac, bool enc, const char *callsign)
{
	feed_call(mode, src, dst, group, nac, enc, callsign, true);
}

static void fm_id(uint8_t kind, uint16_t unit, uint16_t fleet, const char *dtmf)
{
	memset(&fm_log, 0, sizeof fm_log);
	fm_log.kind = kind;
	fm_log.unit = unit;
	fm_log.fleet = fleet;
	if (dtmf != NULL)
		strcpy(fm_log.dtmf, dtmf);
	fm_seq++;
	ok_run("wait:300");
}

/* Tools > Last call, found by its (translated) name */
static void open_tools_entry(void)
{
	ui_push(SCR_TOOLS, 0);
	ok_run("wait:100");
	const char *want = tr("Last call");
	for (int i = 0; i < 40 && strcmp(ui_app_focus_label(), want) != 0; i++)
		ok_run("down");
	check(strcmp(ui_app_focus_label(), want) == 0, "Tools has Last call");
	ok_run("ok wait:200");
	expect("screen=lastcall");
}

/* --- The cases --- */

static void every_mode(void)
{
	start("every mode");
	ok_run("call:3101234,2862,g wait:500");				/* DMR, through Recent's own feed */
	fm_id(RADIO_FMID_MDC, 0x1A2B, 0, NULL);
	fm_id(RADIO_FMID_FLEETSYNC, 1772, 107, NULL);
	fm_id(RADIO_FMID_DTMF, 0, 0, "1234#");
	feed(RADIO_MODE_P25, 77285, 101, true, 0x659, false, NULL);
	feed(RADIO_MODE_YSF, 0, 0, false, 0, false, "TA2DOU");
	feed(RADIO_MODE_NXDN, 1234, 5, true, 3, false, NULL);
	feed(RADIO_MODE_DPMR, 4321, 99, false, 2, true, NULL);
	const lastcall_list_t *l = ui_lastcall_list();
	check(l->n == 8, "eight calls kept");
	static const uint8_t modes[] = { RADIO_MODE_DPMR, RADIO_MODE_NXDN, RADIO_MODE_YSF, RADIO_MODE_P25, RADIO_FMID_DTMF,
					 RADIO_FMID_FLEETSYNC, RADIO_FMID_MDC, RADIO_MODE_DMR };
	for (unsigned i = 0; i < l->n && i < 8; i++)
		check(l->e[i].mode == modes[i], "newest first, every mode");
	check(l->e[7].id == 3101234 && l->e[7].tg == 2862 && l->e[7].letter == 0, "the DMR call, no watch");
	check((l->e[0].flags & (LASTCALL_ENC | LASTCALL_PRIV)) == (LASTCALL_ENC | LASTCALL_PRIV), "dPMR: private, encrypted");
	check((l->e[2].flags & LASTCALL_TEXT) && l->e[6].id == 0x1A2B && l->e[5].tg == 107, "YSF's callsign, MDC, FleetSync");
	/* the oldest goes with one more */
	feed(RADIO_MODE_YSF, 0, 0, false, 0, false, "TA1XYZ");
	check(l->n == 8 && l->e[7].mode == RADIO_FMID_MDC, "the oldest dropped");
	open_tools_entry();
	expect("shows=YSF_TA1XYZ shows=dPMR_4321 shows=NXDN_1234 shows=TG5 shows=YSF_TA2DOU shows=P25_77285 "
	       "shows=TG101");
	expect(T("shows=Encrypted shows=Last_calls", "shows=Son"));
	layout();
	ok_run("shot:lastcall-modes");
	/* the oldest rows below */
	ok_run("down down down down down down down wait:100");
	expect("shows=FM_DTMF_1234# shows=FM_FleetSync_107-1772 shows=FM_MDC_1A2B");
	layout();
}

static void dmr_names_and_ages(void)
{
	start("DMR names and ages");
	ok_run("call:3101234,91,g wait:6000 call:3101234,91,g call:3102222,9,p wait:1000");
	const lastcall_list_t *l = ui_lastcall_list();
	check(l->n == 3 && l->e[0].id == 3102222 && (l->e[0].flags & LASTCALL_PRIV) && l->e[1].id == 3101234 &&
	      l->e[2].id == 3101234, "a call a row, the same station twice after a pause");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200");
	expect("shows=TG91 shows=DMR");
	layout();
	ok_run("wait:120000");
	expect("shows=2m");
	ok_run("ok wait:100");
	expect(T("toast=No_audio", "toast=Bu"));
}

static void letters_ring(void)
{
	start("letters A-F");
	ok_run("mwatch:6 quick 7 wait:200");
	static const char *const tune[] = { "tune:a", "tune:b", "tune:c", "tune:d", "tune:e", "tune:f" };
	for (unsigned k = 0; k < 6; k++) {
		char s[64];
		snprintf(s, sizeof s, "%s call:%u,91,g wait:500", tune[k], 3101000u + k);
		ok_run(s);
	}
	const lastcall_list_t *l = ui_lastcall_list();
	check(l->n == 6, "six calls");
	for (unsigned k = 0; k < 6 && k < l->n; k++)
		check(l->e[5 - k].letter == 'A' + k && l->e[5 - k].id == 3101000u + k, "each call with its letter");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200");
	expect("shows=F_DMR_3101005 shows=E_DMR shows=D_DMR shows=C_DMR shows=B_DMR shows=A_DMR_3101000");
	layout();
	ok_run("shot:lastcall-letters");
}

static void letters_dual(void)
{
	start("letters A / B (dual watch)");
	ok_run("mwatch:2 quick 7 wait:200 tune:b call:3107002,91,g wait:500 tune:a call:3107001,91,g wait:500");
	const lastcall_list_t *l = ui_lastcall_list();
	check(l->n == 2 && l->e[0].letter == 'A' && l->e[1].letter == 'B', "dual watch's panes");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200");
	expect("shows=A_DMR_3107001 shows=B_DMR_3107002");
	layout();
}

/* The channel in use as the radio core would have it (the simulator's view): a P25 channel, or the VFO (FM) */
static void p25_channel(bool p25)
{
	radio_view_t *v = (radio_view_t *)sim_view();	/* (the simulator's own view: the test is its radio core) */
	v->vfo = !p25;
	v->ch.mode = p25 ? RADIO_MODE_P25 : RADIO_MODE_FM;
	radio_req_bandwidth(RADIO_BW_12K5);	/* the simulator's "changed": the UI takes the view again */
	ok_run("wait:100");
}

static void replay(void)
{
	start("P25 replay");
	/* rows: P25 TG102 (newest), DMR, P25 TG101; the receiver holds both P25 calls */
	feed(RADIO_MODE_P25, 77285, 101, true, 0x659, false, NULL);
	ok_run("call:3101234,91,g wait:500");
	feed(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL);
	hold(0, 102, 5555, p25_n);
	hold(1, 101, 77285, p25_n - 1u);
	check(ui_lastcall_playable(0, NULL) == 0 && ui_lastcall_playable(1, NULL) == -1 && ui_lastcall_playable(2, NULL) == 1,
	      "both P25 calls can play, each its own; the DMR call not");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200");
	expect("shows=>_TG102 shows=>_TG101");
	layout();
	ok_run("shot:lastcall-replay");
	/* OK on the DMR call: no audio kept */
	ok_run("down ok wait:100");
	expect(T("toast=No_audio_kept", "toast=Bu"));
	/* OK on the older P25 call, here on an FM channel: the replay's own refusal; nothing started */
	ok_run("down ok wait:100");
	expect(T("toast=Last_call:_go_to_a_P25", "toast=Son_"));
	check(rp_starts == 0, "not on a P25 channel: no replay");
	/* on a P25 channel: the older call plays, Home shows */
	p25_channel(true);
	ok_run("ok wait:100");
	expect(T("toast=Playing_the_last_call", "toast=Son_"));
	check(rp_starts == 1 && rp_played == 1 && rp_playing, "the older call plays");
	expect("screen=home");
	/* the list again: OK stops it */
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200 ok wait:100");
	expect(T("toast=Replay_stopped", "toast=Tekrar_durdu"));
	check(rp_stops == 1 && rp_playing == 0, "stopped");
	/* the newest plays too */
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200 ok wait:100");
	check(rp_starts == 2 && rp_played == 0, "the newest call plays");
	p25_lab_replay(0);
	/* the older call overwritten since: no audio kept, no mark */
	held_n = 1;
	check(ui_lastcall_playable(2, NULL) == -1 && ui_lastcall_playable(0, NULL) == 0, "an overwritten call: not held");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200 down down ok wait:100");
	expect(T("toast=No_audio_kept", "toast=Bu"));
	check(rp_starts == 2, "nothing started");
	layout();
	/* the number decides, the talkgroup and source only check it: a held call of another number never plays here */
	held_n = 0;
	hold(0, 102, 5555, p25_n + 1u);
	check(ui_lastcall_playable(0, NULL) == -1, "another call of the same station: not this row's");
	held_n = 0;
	hold(0, 103, 5555, p25_n);
	check(ui_lastcall_playable(0, NULL) == -1, "the number with another talkgroup: refused");
	p25_channel(false);
}

static void replay_same_station(void)
{
	start("P25 replay, the same station twice");
	feed(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL);
	uint32_t first = p25_n;
	ok_run("wait:7000");
	feed(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL);	/* after the gap: a row of its own */
	const lastcall_list_t *l = ui_lastcall_list();
	check(l->n == 2 && l->e[0].call == (uint8_t)p25_n && l->e[1].call == (uint8_t)first, "two rows, each its number");
	/* the receiver holds only the earlier call (the later one heard while a replay played) */
	held_n = 0;
	hold(0, 102, 5555, first);
	check(ui_lastcall_playable(0, NULL) == -1 && ui_lastcall_playable(1, NULL) == 0, "the earlier call to the earlier row");
	/* both held: each row its own */
	held_n = 0;
	hold(0, 102, 5555, p25_n);
	hold(1, 102, 5555, first);
	check(ui_lastcall_playable(0, NULL) == 0 && ui_lastcall_playable(1, NULL) == 1, "each row its own call");
	/* a fading tail: the row's time runs on 3 s past the last frame recorded (muted frames, erasures); still its own */
	ok_run("wait:1000");
	feed_call(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL, false);
	ok_run("wait:1000");
	feed_call(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL, false);
	ok_run("wait:1000");
	feed_call(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL, false);
	check(ui_lastcall_playable(0, NULL) == 0 && ui_lastcall_playable(1, NULL) == 1, "a fading tail keeps its audio");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200");
	expect("shows=>_TG102");
	layout();
	p25_channel(true);
	ok_run("down ok wait:100");
	check(rp_starts == 1 && rp_played == 1, "the older row plays the older call");
	p25_lab_replay(0);
	/* an encrypted P25 call never plays, though a held call has its talkgroup, source and number */
	feed(RADIO_MODE_P25, 999, 103, true, 0x659, true, NULL);
	held_n = 0;
	hold(0, 103, 999, p25_n);
	hold(1, 102, 5555, p25_n - 1u);
	hold(2, 102, 5555, first);
	check(ui_lastcall_playable(0, NULL) == -1, "encrypted: no replay");
	check(ui_lastcall_playable(1, NULL) == 1 && ui_lastcall_playable(2, NULL) == 2, "the rows below still theirs");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200 ok wait:100");
	expect(T("toast=No_audio_kept", "toast=Bu"));
	check(rp_starts == 1, "nothing started");
	p25_channel(false);
}

static void empty(void)
{
	start("empty");
	open_tools_entry();
	expect(T("shows=No_calls_heard_yet", "shows=Hen"));
	layout();
	ok_run("back wait:100");
	expect("screen=tools");
	/* power off and on: gone */
	feed(RADIO_MODE_P25, 77285, 101, true, 0x659, false, NULL);
	check(ui_lastcall_list()->n == 1, "one call");
	ok_run("reboot wait:200");
	check(ui_lastcall_list()->n == 0, "RAM only");
}

/* The same station keys up again 3 s later (after the call log's 1.5 s gap): its HDU names no source, so the list
 * makes a second row, and the receiver a second call; each row plays its own. A private (unit-to-unit) call maps by
 * the unit called, never to a talkgroup of the same number */
static void replay_rekey_private(void)
{
	start("P25 replay, a re-key and a private call");
	/* an older call of the station, more than 5 s before */
	feed(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL);
	uint32_t old = p25_n;
	ok_run("wait:6000");
	/* a call with an HDU, then 3 s later a re-key: no source yet, so a row of its own */
	feed(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL);
	uint32_t a = p25_n;
	ok_run("wait:3000");
	feed(RADIO_MODE_P25, 0, 102, true, 0x659, false, NULL);		/* the HDU: no source yet */
	uint32_t b = p25_n;
	ok_run("wait:200");
	feed_call(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL, false);	/* its LDU1 names it */
	const lastcall_list_t *l = ui_lastcall_list();
	check(l->n == 3 && l->e[0].id == 5555 && l->e[1].id == 5555 && l->e[2].id == 5555, "three rows, one station");
	hold(0, 102, 5555, b);
	hold(1, 102, 5555, a);
	hold(2, 102, 5555, old);
	check(ui_lastcall_playable(0, NULL) == 0 && ui_lastcall_playable(1, NULL) == 1 && ui_lastcall_playable(2, NULL) == 2,
	      "each row its own call");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200");
	layout();
	p25_channel(true);
	ok_run("down ok wait:100");
	check(rp_starts == 1 && rp_played == 1, "the first transmission plays from its own row");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200 ok wait:100");
	expect(T("toast=Replay_stopped", "toast=Tekrar_durdu"));
	ok_run("wait:100 ok wait:100");
	check(rp_starts == 2 && rp_played == 0, "the re-key plays from the newer row");
	p25_lab_replay(0);
	/* a late entry (no HDU) re-keys 2 s later with its source known: the list takes it as the same call (a caller
	 * reported twice) and the row carries the newer number; the receiver holds two calls. The row plays the newer,
	 * the older has no row, and the station's older rows still play their own */
	ok_run("wait:2000");
	feed(RADIO_MODE_P25, 5555, 102, true, 0x659, false, NULL);
	uint32_t c = p25_n;
	check(l->n == 3 && l->e[0].call == (uint8_t)c, "one row, the newest number");
	held_n = 0;
	hold(0, 102, 5555, c);
	hold(1, 102, 5555, b);
	hold(2, 102, 5555, a);
	hold(3, 102, 5555, old);
	check(ui_lastcall_playable(0, NULL) == 0 && ui_lastcall_playable(1, NULL) == 2 && ui_lastcall_playable(2, NULL) == 3,
	      "late entry: the merged row its newest call, the older rows their own");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200 down down ok wait:100");
	check(rp_starts == 3 && rp_played == 3, "the station's oldest row plays its own call");
	p25_lab_replay(0);
	/* a private call to unit 3101234, and a group call to talkgroup 3101234's number held too */
	feed(RADIO_MODE_P25, 77285, 3101234, false, 0x659, false, NULL);
	check((l->e[0].flags & LASTCALL_PRIV) && l->e[0].tg == 3101234, "a private row");
	held_n = 0;
	hold_dst(0, 3101234u, 77285, p25_n);		/* a talkgroup of that number: not this row's */
	check(ui_lastcall_playable(0, NULL) == -1, "a group call never maps to a private row");
	held_n = 0;
	hold_dst(0, P25_LAB_REPLAY_PRIV | 3101234u, 77285, p25_n);
	hold(1, 102, 5555, c);
	check(ui_lastcall_playable(0, NULL) == 0 && ui_lastcall_playable(1, NULL) == 1, "the private call maps");
	ui_push(SCR_LASTCALL, 0);
	ok_run("wait:200");
	expect("shows=>");
	ok_run("ok wait:100");
	check(rp_starts == 4 && rp_played == 0, "the private call plays");
	p25_channel(false);
}

typedef void (*case_fn)(void);

int main(void)
{
	static const case_fn all[] = { every_mode, dmr_names_and_ages, letters_ring, letters_dual, replay, replay_same_station,
					 replay_rekey_private, empty };
	int bad = 0, run = 0;
	for (int lang = 0; lang < 2; lang++) {
		for (unsigned i = 0; i < sizeof all / sizeof all[0]; i++) {
			fflush(stdout);
			pid_t pid = fork();
			if (pid == 0) {
				turkish = lang == 1;
				all[i]();
				fflush(stdout);
				_exit(fails != 0);
			}
			int st = 0;
			waitpid(pid, &st, 0);
			run++;
			if (!WIFEXITED(st) || WEXITSTATUS(st) != 0) {
				bad++;
				if (!WIFEXITED(st))
					printf("FAIL case %u (%s): crashed\n", i, lang ? "tr" : "en");
			}
		}
	}
	printf("Last calls screens: %d flows (English and Turkish), %d failed\n", run, bad);
	return bad != 0;
}
