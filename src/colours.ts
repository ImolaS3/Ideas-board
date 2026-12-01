/**
 * Colour schemes for new boards and new post-its (Settings › Ideas Board › Colours).
 *
 * Each kind has a scheme: one colour, the 10 colour squares in turn, or a rainbow theme in turn.
 * Squares are used in reading order: along the top row, then along the bottom row.
 */
import { ColourScheme, IdeasBoardSettings, RAINBOWS } from "./types";

export type SchemeKind = "board" | "postit";

/** The single colour used when a scheme is set to "One colour". */
export function singleColour(s: IdeasBoardSettings, kind: SchemeKind): string {
	return kind === "board" ? s.boardColor : s.postItColor;
}

/** The colours a scheme cycles through (just one for "One colour"). */
export function schemeColours(s: IdeasBoardSettings, kind: SchemeKind, scheme: ColourScheme = s.schemes[kind]): string[] {
	if (scheme.mode === "swatches" && scheme.swatches.length) return scheme.swatches;
	if (scheme.mode === "rainbow") return rainbow(scheme.rainbow).colours;
	return [singleColour(s, kind)];
}

/** A rainbow theme by id (the first one if unknown). */
export function rainbow(id: string) {
	return RAINBOWS.find((r) => r.id === id) ?? RAINBOWS[0];
}

/** The colour for the next new board or post-it. Moves the scheme on by one; the caller saves settings. */
export function takeNextColour(s: IdeasBoardSettings, kind: SchemeKind): string {
	const scheme = s.schemes[kind];
	if (scheme.mode === "single") return singleColour(s, kind);
	const list = schemeColours(s, kind);
	const c = list[((scheme.next % list.length) + list.length) % list.length];
	scheme.next = (scheme.next + 1) % 1000000;
	return c;
}

/** Make sure a scheme loaded from settings has every field, with 10 squares. */
export function normaliseScheme(raw: Partial<ColourScheme> | null | undefined, fallback: ColourScheme): ColourScheme {
	const out: ColourScheme = { ...fallback, ...(raw && typeof raw === "object" ? raw : {}) };
	if (!["single", "swatches", "rainbow"].includes(out.mode)) out.mode = "single";
	out.swatches = Array.isArray(out.swatches) ? out.swatches.slice(0, 10) : [...fallback.swatches];
	while (out.swatches.length < 10) out.swatches.push(fallback.swatches[out.swatches.length] ?? "#ffffff");
	out.palettes = Array.isArray(out.palettes) ? out.palettes.filter((p) => p && typeof p.name === "string" && Array.isArray(p.colours)) : [];
	if (typeof out.next !== "number" || !isFinite(out.next)) out.next = 0;
	if (!RAINBOWS.some((r) => r.id === out.rainbow)) out.rainbow = RAINBOWS[0].id;
	return out;
}
