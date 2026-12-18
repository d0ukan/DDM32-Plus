/* SPDX-License-Identifier: GPL-3.0-or-later */
/* DM32 Plus Turkish names on the radio's fonts (tools/turkish_ui.py, tools/test_misc.py builds this as the radio is
 * built: CONFIG_LANG_TR, both font sets). The airfield and district names are ISO-8859-9 (airfield_data.c,
 * turkey_district_data.c, the map pack made from them); a build whose fonts are plain Latin-1 drew "Esenbo\xF0a" as
 * Esenboda with an eth, "Ak\xFDnc\xFD" with y-acutes, "G\xF6lba\xFE\xFD" with a thorn (the README screenshots of
 * 2026-11-21). Checked here, for every font size and both sets:
 *   - the three names are in the shipped tables as those bytes;
 *   - each Turkish byte draws the Turkish letter: g-breve holds every pixel of g and more (an eth does not hold the
 *     g's descender), s-cedilla every pixel of s and more, dotless i a part of i without its dot; a font without
 *     the Latin-1 glyphs (5x8) draws the plain g, s, i (the fold table), not d, p, y;
 *   - font_fold (T9 search keys) folds the six Latin-5 letters to G I S g i s. */
#include <stdio.h>
#include <string.h>
#include "ui/font.h"
#include "ui/airfield_data.h"
#include "turkey_district_data.h"

static int fails;

static void check(int ok, const char *what)
{
	if (!ok) {
		printf("FAIL %s\n", what);
		fails++;
	}
}

/* The glyph of byte c as a w x h pixel grid (0 = no ink) */
static void grid(const font_t *f, uint8_t c, uint8_t *out)
{
	int top = 0, rows = 0;
	memset(out, 0, (size_t)f->w * f->h);
	const uint8_t *g = font_glyph(f, c, &top, &rows);
	if (g == NULL)
		return;
	int rb = (f->w * f->bpp + 7) / 8, mask = (1 << f->bpp) - 1;
	for (int y = 0; y < rows; y++)
		for (int x = 0; x < f->w; x++) {
			int bit = x * f->bpp;
			out[(top + y) * f->w + x] = (uint8_t)((g[y * rb + bit / 8] >> (8 - f->bpp - bit % 8)) & mask);
		}
}

/* Every inked pixel of a is inked in b */
static int within(const uint8_t *a, const uint8_t *b, int n)
{
	for (int i = 0; i < n; i++)
		if (a[i] && !b[i])
			return 0;
	return 1;
}

static void font_case(const char *name, const font_t *f)
{
	static uint8_t tr[64 * 64], base[64 * 64];
	int n = f->w * f->h;
	char what[120];
	static const struct { uint8_t code; char base; int superset; } letters[] = {
		{ 0xF0, 'g', 1 }, { 0xFE, 's', 1 }, { 0xD0, 'G', 1 }, { 0xDE, 'S', 1 }, { 0xDD, 'I', 1 }, { 0xFD, 'i', 0 },
	};
	for (unsigned k = 0; k < sizeof letters / sizeof letters[0]; k++) {
		grid(f, letters[k].code, tr);
		grid(f, (uint8_t)letters[k].base, base);
		int same = memcmp(tr, base, (size_t)n) == 0;
		if (!f->latin1) {
			snprintf(what, sizeof what, "%s: 0x%02X folds to %c", name, letters[k].code, letters[k].base);
			check(same, what);
			continue;
		}
		if (letters[k].superset) {	/* the base letter plus its mark */
			/* a capital whose top row is row 0 or 1 leaves no row for a mark above it (tools/turkish_ui.py
			 * place_above keeps a blank row): drawn as the plain capital (aa 6x12's G and I) */
			int top = 0;
			while (top < f->h && !memchr(base + top * f->w, 1, (size_t)f->w) &&
			       !memchr(base + top * f->w, 2, (size_t)f->w) && !memchr(base + top * f->w, 3, (size_t)f->w))
				top++;
			int no_room = letters[k].base >= 'A' && letters[k].base <= 'Z' && letters[k].base != 'S' && top <= 1;
			snprintf(what, sizeof what, "%s: 0x%02X is %c with a mark", name, letters[k].code, letters[k].base);
			check(within(base, tr, n) && (!same || no_room), what);
		} else {			/* dotless i: i without its dot */
			snprintf(what, sizeof what, "%s: 0x%02X is i without its dot", name, letters[k].code);
			check(within(tr, base, n) && !same, what);
		}
	}
}

static int in_districts(const char *name)
{
	size_t len = strlen(name) + 1;
	for (size_t i = 0; i + len <= sizeof turkey_district_names; i++)
		if (memcmp(turkey_district_names + i, name, len) == 0 && (i == 0 || turkey_district_names[i - 1] == 0))
			return 1;
	return 0;
}

static int airfield(const char *code, const char *name)
{
	for (unsigned i = 0; i < AIR_FIELDS; i++)
		if (strcmp(air_fields[i].code, code) == 0)
			return strcmp(air_fields[i].name, name) == 0;
	return 0;
}

int main(void)
{
	check(CONFIG_LANG_TR && FONT_LATIN1, "built as the radio: CONFIG_LANG_TR");
	check(airfield("LTAC", "Esenbo\xF0" "a"), "LTAC Esenbo\\xF0a (g-breve) in airfield_data.c");
	check(airfield("LTAE", "Ak\xFDnc\xFD AB"), "LTAE Ak\\xFDnc\\xFD AB (dotless i) in airfield_data.c");
	check(in_districts("G\xF6lba\xFE\xFD"), "G\\xF6lba\\xFE\\xFD (s-cedilla, dotless i) in turkey_district_data.c");
	font_case("5x8", &font_5x8);
	font_case("6x12", &font_6x12);
	font_case("8x16", &font_8x16);
	font_case("12x24", &font_12x24);
#if CONFIG_FONT_XL
	font_case("16x32", &font_16x32);
#endif
#if CONFIG_FONT_AA && defined(FONT_BOTH)
	font_case("aa 6x12", &font_aa_6x12);
	font_case("aa 8x16", &font_aa_8x16);
	font_case("aa 12x24", &font_aa_12x24);
#if CONFIG_FONT_BIG
	font_case("aa 9x18", &font_aa_9x18);
#endif
#if CONFIG_FONT_XL
	font_case("aa 16x32", &font_aa_16x32);
#endif
#endif
	static const char from[] = "\xD0\xDD\xDE\xF0\xFD\xFE", to[] = "GISgis";
	for (int i = 0; i < 6; i++) {
		char what[60];
		snprintf(what, sizeof what, "font_fold(0x%02X) is %c", (uint8_t)from[i], to[i]);
		check(font_fold(from[i]) == to[i], what);
	}
	/* a Latin-1 letter still folds as before (the o of "Configuraci\xF3n") */
	check(font_fold('\xF3') == 'o' && font_fold('\xC7') == 'C' && font_fold('\xFC') == 'u', "Latin-1 folds unchanged");
	if (fails == 0)
		printf("Turkish names on the fonts: Esenbo\\xF0a, Ak\\xFDnc\\xFD, G\\xF6lba\\xFE\\xFD; 6 letters on every font, fold ok\n");
	return fails != 0;
}
