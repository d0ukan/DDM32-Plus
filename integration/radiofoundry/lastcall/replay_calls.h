/* SPDX-License-Identifier: GPL-3.0-or-later */
/* DDM32 Plus call replay, several calls (CONFIG_CALL_REPLAY, docs/plus.md "Last calls"): the bookkeeping of the P25
 * receiver's replay ring (p25_lab.c rp_buf). The ring is written continuously, one IMBE frame (20 ms) a slot; this
 * table says which calls its frames belong to: for each, the absolute number of its first frame (a call runs up to
 * the next call's first frame, the newest up to the frame written next; the number also names the call), who it was
 * (source; talkgroup, or the unit called with RPC_PRIV), the call log's number of the call (its low 8 bits: what the
 * list's row of that call carries) and when its last frame came.
 * A frame overwritten is gone from its call: a call partly overwritten keeps its tail (the last frames, played from
 * there), a call with no frame left is dropped, and so is the oldest of more than RPC_CALLS. A long call may push all
 * others out. Portable (no RTOS, no ring storage): p25_lab.c holds the lock and the frames; installed as
 * core/p25/replay_calls.h. RAM: 8 + RPC_CALLS x 16 B. */
#ifndef PLUS_REPLAY_CALLS_H
#define PLUS_REPLAY_CALLS_H

#include <stdint.h>
#include <string.h>

#define RPC_CALLS 8u
#define RPC_PRIV (1ul << 24)	/* dst: a unit-to-unit call, dst & 0xFFFFFF the unit called */

typedef struct {
	uint32_t start;		/* the absolute number of its first frame */
	uint32_t end_ms;	/* when its last frame was written (the caller's clock) */
	uint32_t src : 24;
	uint32_t call : 8;	/* the call log's call number, its low 8 bits (0 without a call log) */
	uint32_t dst;		/* the talkgroup, or RPC_PRIV | the unit called */
} rpc_call_t;

typedef struct {
	uint32_t seq;		/* frames written so far: the next frame's number (it wraps; only differences count) */
	uint16_t head;		/* the slot the next frame goes to */
	uint8_t n;		/* calls held, c[0] the newest */
	rpc_call_t c[RPC_CALLS];
} rpc_table_t;

static inline void rpc_clear(rpc_table_t *t)
{
	memset(t, 0, sizeof *t);
}

/* Frames of call i still in a ring of cap frames, 0 for none (or no such call); *first (may be NULL): the number of
 * the first of them */
static inline uint16_t rpc_held(const rpc_table_t *t, uint8_t i, uint16_t cap, uint32_t *first)
{
	if (i >= t->n)
		return 0;
	uint32_t end = i == 0 ? t->seq : t->c[i - 1u].start, s = t->c[i].start;
	if (t->seq - s > cap)
		s = t->seq - cap;	/* partly overwritten: its tail */
	int32_t n = (int32_t)(end - s);
	if (n <= 0)
		return 0;
	if (first != NULL)
		*first = s;
	return (uint16_t)n;
}

/* The ring slot of frame number k, one of the last cap frames written */
static inline uint16_t rpc_slot(const rpc_table_t *t, uint32_t k, uint16_t cap)
{
	return (uint16_t)((t->head + cap - (uint16_t)(t->seq - k)) % cap);
}

/* The call whose first frame is number start, -1 when it is no longer held */
static inline int rpc_find(const rpc_table_t *t, uint32_t start)
{
	for (uint8_t i = 0; i < t->n; i++)
		if (t->c[i].start == start)
			return i;
	return -1;
}

/* A frame heard: returns the slot it goes to (the caller writes it there). It starts a new call with another call
 * number (the call log's new call), when none is held, after more than gap_ms without a frame, or with another
 * destination or source (24 bits); otherwise the newest call goes on. Calls left with no frame, and the oldest of
 * more than RPC_CALLS, are dropped. */
static inline uint16_t rpc_frame(rpc_table_t *t, uint32_t call_dst, uint32_t call_src, uint8_t call_no, uint32_t now_ms,
				 uint32_t gap_ms, uint16_t cap)
{
	call_src &= 0xFFFFFFu;
	if (t->n == 0 || t->c[0].call != call_no || now_ms - t->c[0].end_ms > gap_ms || t->c[0].dst != call_dst ||
	    t->c[0].src != call_src) {
		if (t->n < RPC_CALLS)
			t->n++;
		memmove(&t->c[1], &t->c[0], (size_t)(t->n - 1u) * sizeof t->c[0]);
		t->c[0].start = t->seq;
		t->c[0].dst = call_dst;
		t->c[0].src = call_src;
		t->c[0].call = call_no;
	}
	t->c[0].end_ms = now_ms;
	uint16_t slot = t->head;
	t->head = (uint16_t)((t->head + 1u) % cap);
	t->seq++;
	while (t->n != 0 && rpc_held(t, (uint8_t)(t->n - 1u), cap, NULL) == 0)
		t->n--;
	return slot;
}

#endif
