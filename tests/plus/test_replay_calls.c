/* SPDX-License-Identifier: GPL-3.0-or-later */
/* DDM32 Plus call replay, several calls: the ring's call table (core/p25/replay_calls.h, built by tools/test_xband.py)
 * with a ring of its own here, each frame a counter so every slot says which frame it holds. Checked: frames go round
 * the ring; a new call per talkgroup / unit called / source change, pause, or the caller's word (the call log's new
 * call); a private call apart from a talkgroup of the same number; several calls held, newest first, each with its own
 * frames in order; the oldest dropped as the ring overwrites it, its tail held while partly overwritten; a long call
 * pushes all others out and keeps its own last cap frames; the ninth call drops the oldest; finding a call again by its
 * first frame after it moved down or went; the clear (the cross-band lend); the frame numbers past the wrap. */
#include <stdio.h>
#include <string.h>
#include "replay_calls.h"

static int fails;
#define CHECK(c, ...) do { if (!(c)) { fails++; printf("FAIL %s:%d: ", __FILE__, __LINE__); printf(__VA_ARGS__); \
	printf("\n"); } } while (0)

enum { CAP = 400, GAP = 1500 };
static rpc_table_t t;
static uint32_t ring[CAP];	/* the frame each slot holds: its absolute number + 1 */
static uint32_t now;

static uint8_t call_no;	/* the call log's number the frames come with */
static void frames(uint32_t dst, uint32_t src, unsigned n)
{
	for (unsigned k = 0; k < n; k++) {
		uint32_t number = t.seq;
		ring[rpc_frame(&t, dst, src, call_no, now, GAP, CAP)] = number + 1u;
		now += 20;
	}
}

/* Call i's held frames are in the ring, in order, from *first */
static int intact(uint8_t i, uint16_t want)
{
	uint32_t first = 0;
	uint16_t n = rpc_held(&t, i, CAP, &first);
	if (n != want)
		return 0;
	for (uint16_t k = 0; k < n; k++)
		if (ring[rpc_slot(&t, first + k, CAP)] != first + k + 1u)
			return 0;
	return 1;
}

static void test_several(void)
{
	rpc_clear(&t);
	now = 1000;
	CHECK(t.n == 0 && rpc_held(&t, 0, CAP, NULL) == 0, "empty");
	frames(101, 77285, 50);			/* 1 s */
	now += 1000;
	frames(101, 77285, 25);			/* the same station after 1 s: the same call (the gap is 1.5 s) */
	CHECK(t.n == 1 && intact(0, 75), "a pause shorter than the gap: one call");
	now += 2000;
	frames(101, 77285, 30);			/* after 2 s: a call of its own */
	frames(102, 5555, 40);			/* another talkgroup and source right after */
	frames(102, 6666, 10);			/* another source */
	CHECK(t.n == 4, "four calls: %u", t.n);
	CHECK(intact(0, 10) && intact(1, 40) && intact(2, 30) && intact(3, 75), "each call's own frames, in order");
	CHECK(t.c[0].dst == 102 && t.c[0].src == 6666 && t.c[1].src == 5555 && t.c[2].dst == 101 && t.c[3].dst == 101,
	      "newest first");
	CHECK(t.c[0].end_ms == now - 20u && t.c[1].end_ms == now - 20u * 11u, "the last frame's time");
	CHECK(rpc_find(&t, t.c[2].start) == 2 && rpc_find(&t, 12345) == -1, "a call found by its first frame");
}

static void test_fresh_private(void)
{
	rpc_table_t keep = t;	/* (test_eviction goes on from test_several's table) */
	rpc_clear(&t);
	now = 100;
	call_no = 255;
	frames(102, 5555, 20);
	call_no = 0;				/* the call log's next call (past the 8-bit wrap), no pause: a call of its own */
	frames(102, 5555, 20);
	CHECK(t.n == 2 && intact(0, 20) && intact(1, 20) && t.c[0].call == 0 && t.c[1].call == 255,
	      "the call log's new call starts a call, its number kept");
	frames(RPC_PRIV | 102u, 5555, 10);	/* a unit-to-unit call to unit 102: not talkgroup 102 */
	CHECK(t.n == 3 && t.c[0].dst == (RPC_PRIV | 102u) && intact(0, 10), "a private call apart");
	t = keep;
}

static void test_eviction(void)
{
	/* 155 frames held so far (test_several); 250 more fill the ring past the oldest call's first 5 frames */
	uint32_t oldest = t.c[3].start;
	frames(103, 1, 250);
	CHECK(t.n == 5 && intact(4, 70) && intact(0, 250), "the oldest partly overwritten: its tail (70 of 75)");
	uint32_t first = 0;
	CHECK(rpc_held(&t, 4, CAP, &first) == 70 && first == oldest + 5u, "the tail starts 5 frames in");
	frames(103, 1, 70);			/* the same call goes on: the oldest's last frame overwritten */
	CHECK(t.n == 4 && rpc_find(&t, oldest) == -1, "a call with no frame left goes");
	CHECK(intact(0, 320) && intact(1, 10) && intact(2, 40) && intact(3, 30), "the others intact");
	/* a long call (10 s) pushes every other out and keeps its last 8 s */
	now += 6000;
	frames(104, 2, 500);
	CHECK(t.n == 1 && intact(0, CAP) && t.c[0].dst == 104, "a long call: alone, its last %u frames", CAP);
	CHECK(rpc_held(&t, 0, CAP, &first) == CAP && first == t.seq - CAP && t.seq - t.c[0].start == 500, "its tail");
}

static void test_many(void)
{
	rpc_clear(&t);
	now = 50;
	for (uint32_t k = 0; k < 10; k++)
		frames((uint16_t)(200 + k), 300 + k, 5);
	CHECK(t.n == RPC_CALLS && t.c[0].dst == 209 && t.c[RPC_CALLS - 1u].dst == 202, "the 8 newest calls of 10");
	for (uint8_t i = 0; i < RPC_CALLS; i++)
		CHECK(intact(i, 5), "call %u intact", i);
	CHECK(rpc_held(&t, RPC_CALLS, CAP, NULL) == 0, "past the table: none");
	/* the clear (the cross-band lend): every call gone, the next frame a new call at slot 0 */
	rpc_clear(&t);
	CHECK(t.n == 0 && rpc_held(&t, 0, CAP, NULL) == 0 && t.head == 0, "cleared");
	frames(101, 77285, 3);
	CHECK(t.n == 1 && intact(0, 3) && rpc_slot(&t, t.c[0].start, CAP) == 0, "a fresh call after the clear");
}

static void test_wrap(void)
{
	/* the frame numbers wrap (after 2^32 frames: years of voice); only differences count */
	rpc_clear(&t);
	t.seq = 0xFFFFFF00u;
	t.head = 123;
	now = 0;
	frames(101, 1, 200);
	frames(102, 2, 300);
	CHECK(t.n == 2 && intact(0, 300) && intact(1, 100), "across the wrap: both calls, the older's tail");
}

int main(void)
{
	_Static_assert(sizeof(rpc_call_t) == 16 && sizeof(rpc_table_t) <= 8 + 16 * RPC_CALLS, "the table's size");
	test_several();
	test_fresh_private();
	test_eviction();
	test_many();
	test_wrap();
	printf("replay calls: %s (%u bytes a table)\n", fails ? "FAIL" : "ok", (unsigned)sizeof(rpc_table_t));
	return fails != 0;
}
