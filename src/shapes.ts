/**
 * The basic shapes, defined as SVG paths in a 100 × 100 box so they can be stretched to any size,
 * plus small SVG helpers.
 */
import { ShapeKind } from "./types";

/** Shape outlines drawn in a 100 x 100 box, using only absolute M, L, C, Q and Z so they can be stretched. */
function poly(n: number, rot = -90, r = 50): string {
	const pts: string[] = [];
	for (let i = 0; i < n; i++) {
		const a = ((rot + (360 / n) * i) * Math.PI) / 180;
		pts.push(`${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`);
	}
	return "M " + pts.join(" L ") + " Z";
}
/** A star with `points` points; `inner` is the inner radius (outer is 50). */
function starPath(points: number, inner: number, rot = -90): string {
	const pts: string[] = [];
	for (let i = 0; i < points * 2; i++) {
		const r = i % 2 ? inner : 50;
		const a = ((rot + (180 / points) * i) * Math.PI) / 180;
		pts.push(`${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`);
	}
	return "M " + pts.join(" L ") + " Z";
}
/** An ellipse as four Bézier curves (so it can be stretched like the other paths). */
function ellipse(cx: number, cy: number, rx: number, ry: number): string {
	const k = 0.5523;
	return `M ${cx - rx} ${cy} C ${cx - rx} ${cy - ry * k} ${cx - rx * k} ${cy - ry} ${cx} ${cy - ry} C ${cx + rx * k} ${cy - ry} ${cx + rx} ${cy - ry * k} ${cx + rx} ${cy} C ${cx + rx} ${cy + ry * k} ${cx + rx * k} ${cy + ry} ${cx} ${cy + ry} C ${cx - rx * k} ${cy + ry} ${cx - rx} ${cy + ry * k} ${cx - rx} ${cy} Z`;
}
/** A round seal with a scalloped edge. */
function sealPath(): string {
	const pts: string[] = [];
	const n = 16;
	for (let i = 0; i <= n; i++) {
		const a1 = ((360 / n) * i * Math.PI) / 180, a2 = ((360 / n) * (i + 0.5) * Math.PI) / 180;
		if (i === 0) pts.push(`M ${50 + 46 * Math.cos(a1)} ${50 + 46 * Math.sin(a1)}`);
		else pts.push(`Q ${(50 + 52 * Math.cos(((360 / n) * (i - 0.5) * Math.PI) / 180)).toFixed(2)} ${(50 + 52 * Math.sin(((360 / n) * (i - 0.5) * Math.PI) / 180)).toFixed(2)} ${(50 + 46 * Math.cos(a1)).toFixed(2)} ${(50 + 46 * Math.sin(a1)).toFixed(2)}`);
		void a2;
	}
	return pts.join(" ") + " Z";
}
/** A circle with rays. */
function sunPath(): string {
	let d = ellipse(50, 50, 24, 24);
	for (let i = 0; i < 12; i++) {
		const a = ((30 * i) * Math.PI) / 180, b = a + 0.12, c = a - 0.12;
		d += ` M ${(50 + 30 * Math.cos(b)).toFixed(2)} ${(50 + 30 * Math.sin(b)).toFixed(2)} L ${(50 + 50 * Math.cos(a)).toFixed(2)} ${(50 + 50 * Math.sin(a)).toFixed(2)} L ${(50 + 30 * Math.cos(c)).toFixed(2)} ${(50 + 30 * Math.sin(c)).toFixed(2)} Z`;
	}
	return d;
}

/** Every basic shape: its name, outline, and whether it is an open line or has a hole (evenodd). */
export const SHAPES: { kind: ShapeKind; name: string; d: string; open?: boolean; evenodd?: boolean }[] = [
	{ kind: "circle", name: "Circle", d: ellipse(50, 50, 50, 50) },
	{ kind: "square", name: "Square", d: "M 0 0 L 100 0 L 100 100 L 0 100 Z" },
	{ kind: "rounded", name: "Rounded", d: "M 15 0 L 85 0 Q 100 0 100 15 L 100 85 Q 100 100 85 100 L 15 100 Q 0 100 0 85 L 0 15 Q 0 0 15 0 Z" },
	{ kind: "diamond", name: "Diamond", d: "M 50 0 L 100 50 L 50 100 L 0 50 Z" },
	{ kind: "triangle", name: "Triangle", d: "M 50 0 L 100 100 L 0 100 Z" },
	{ kind: "pentagon", name: "Pentagon", d: poly(5) },
	{ kind: "hexagon", name: "Hexagon", d: poly(6, 0) },
	{ kind: "octagon", name: "Octagon", d: poly(8, 22.5) },
	{ kind: "heart", name: "Heart", d: "M 50 92 C 20 70 0 52 0 30 C 0 12 13 2 27 2 C 38 2 46 9 50 18 C 54 9 62 2 73 2 C 87 2 100 12 100 30 C 100 52 80 70 50 92 Z" },
	{ kind: "arrow-right", name: "Right arrow", d: "M 0 30 L 60 30 L 60 5 L 100 50 L 60 95 L 60 70 L 0 70 Z" },
	{ kind: "arrow-left", name: "Left arrow", d: "M 100 30 L 40 30 L 40 5 L 0 50 L 40 95 L 40 70 L 100 70 Z" },
	{ kind: "arrow-up", name: "Up arrow", d: "M 30 100 L 30 40 L 5 40 L 50 0 L 95 40 L 70 40 L 70 100 Z" },
	{ kind: "arrow-down", name: "Down arrow", d: "M 30 0 L 30 60 L 5 60 L 50 100 L 95 60 L 70 60 L 70 0 Z" },
	{ kind: "arrow-leftright", name: "Left-right", d: "M 0 50 L 28 10 L 28 32 L 72 32 L 72 10 L 100 50 L 72 90 L 72 68 L 28 68 L 28 90 Z" },
	{ kind: "arrow-updown", name: "Up-down", d: "M 50 0 L 90 28 L 68 28 L 68 72 L 90 72 L 50 100 L 10 72 L 32 72 L 32 28 L 10 28 Z" },
	{ kind: "cloud", name: "Cloud", d: "M 25 85 C 8 85 0 72 3 60 C 5 50 13 44 22 45 C 20 30 32 18 46 20 C 54 8 74 8 81 22 C 94 22 100 34 97 46 C 104 56 98 75 84 78 C 82 86 74 88 66 85 Z" },
	{ kind: "star", name: "Star", d: starPath(5, 20) },
	{ kind: "cross", name: "Cross", d: "M 35 0 L 65 0 L 65 35 L 100 35 L 100 65 L 65 65 L 65 100 L 35 100 L 35 65 L 0 65 L 0 35 L 35 35 Z" },
	{ kind: "callout", name: "Callout", d: "M 8 0 L 92 0 Q 100 0 100 8 L 100 62 Q 100 70 92 70 L 40 70 L 20 98 L 24 70 L 8 70 Q 0 70 0 62 L 0 8 Q 0 0 8 0 Z" },
	{ kind: "line", name: "Line", d: "M 50 0 L 50 100", open: true },
	{ kind: "oblique", name: "Oblique", d: "M 0 0 L 100 100 M 100 0 L 0 100", open: true },
	{ kind: "ring", name: "Ring", d: ellipse(50, 50, 50, 50) + " " + ellipse(50, 50, 30, 30), evenodd: true },
	{ kind: "frame", name: "Frame", d: "M 0 0 L 100 0 L 100 100 L 0 100 Z M 15 15 L 15 85 L 85 85 L 85 15 Z", evenodd: true },
	{ kind: "house", name: "House", d: "M 50 0 L 100 45 L 85 45 L 85 100 L 15 100 L 15 45 L 0 45 Z" },
	{ kind: "sparkle", name: "Sparkle", d: "M 50 0 C 54 35 65 46 100 50 C 65 54 54 65 50 100 C 46 65 35 54 0 50 C 35 46 46 35 50 0 Z" },
	{ kind: "page", name: "Page", d: "M 10 0 L 70 0 L 90 20 L 90 100 L 10 100 Z" },
	{ kind: "shield", name: "Shield", d: "M 50 0 L 95 15 L 95 45 C 95 72 75 90 50 100 C 25 90 5 72 5 45 L 5 15 Z" },
	{ kind: "seal", name: "Seal", d: sealPath() },
	{ kind: "sun", name: "Sun", d: sunPath() },
	{ kind: "bulb", name: "Light bulb", d: "M 50 0 C 75 0 90 18 90 38 C 90 55 75 63 70 75 L 30 75 C 25 63 10 55 10 38 C 10 18 25 0 50 0 Z M 32 80 L 68 80 L 68 88 L 32 88 Z M 38 92 L 62 92 L 58 100 L 42 100 Z" },
	{ kind: "drop", name: "Drop", d: "M 50 0 C 60 25 85 45 85 65 C 85 85 70 100 50 100 C 30 100 15 85 15 65 C 15 45 40 25 50 0 Z" },
];

/** Look up a shape by kind (a square if unknown). */
export function shapeDef(kind: ShapeKind) {
	return SHAPES.find((s) => s.kind === kind) ?? SHAPES[1];
}

/** Stretch a 100 x 100 path to w x h. */
export function scalePath(d: string, w: number, h: number): string {
	const sx = w / 100, sy = h / 100;
	const tokens = d.trim().split(/\s+/);
	const out: string[] = [];
	let i = 0, isX = true;
	while (i < tokens.length) {
		const t = tokens[i++];
		if (/^[A-Za-z]$/.test(t)) { out.push(t); isX = true; continue; }
		const n = parseFloat(t);
		out.push((isX ? n * sx : n * sy).toFixed(2));
		isX = !isX;
	}
	return out.join(" ");
}

export const SVGNS = "http://www.w3.org/2000/svg";
/** Create an SVG element with attributes, optionally adding it to a parent. */
export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element): SVGElementTagNameMap[K] {
	const el = (parent?.ownerDocument ?? activeDocument).createElementNS(SVGNS, tag);
	for (const k in attrs) el.setAttribute(k, String(attrs[k]));
	if (parent) parent.appendChild(el);
	return el;
}

/** SVG dash pattern for a line type at a given thickness. */
/**
 * Every line type the user can choose, for outlines, connector lines and group borders.
 * `pattern` lists dash and gap lengths in multiples of the line thickness, as they should LOOK
 * (0 = a round dot). An empty pattern is a solid line. The first four keep their original ids so
 * existing boards look the same.
 */
export const LINE_TYPES: { id: string; name: string; pattern: number[] }[] = [
	{ id: "solid", name: "Solid", pattern: [] },
	{ id: "dotted", name: "Round dots", pattern: [0, 1.2] },
	{ id: "dashed", name: "Dash", pattern: [5, 1.5] },
	{ id: "dotdash", name: "Dash dot", pattern: [6, 1, 0, 1] },
	{ id: "squaredot", name: "Close dots", pattern: [0, 0.6] },
	{ id: "spaceddot", name: "Spaced dots", pattern: [0, 3] },
	{ id: "shortdash", name: "Short dash", pattern: [2.5, 1.5] },
	{ id: "longdash", name: "Long dash", pattern: [9, 2] },
	{ id: "xlongdash", name: "Extra long dash", pattern: [16, 3] },
	{ id: "spaceddash", name: "Spaced dash", pattern: [4, 4] },
	{ id: "spacedlong", name: "Spaced long dash", pattern: [9, 6] },
	{ id: "longdashdot", name: "Long dash dot", pattern: [10, 2, 0, 2] },
	{ id: "dashdotdot", name: "Dash dot dot", pattern: [6, 1, 0, 1, 0, 1] },
	{ id: "longdashdotdot", name: "Long dash dot dot", pattern: [10, 2, 0, 2, 0, 2] },
	{ id: "spaceddashdot", name: "Spaced dash dot", pattern: [5, 3.5, 0, 3.5] },
	{ id: "dashdashdot", name: "Dash dash dot", pattern: [5, 1.5, 5, 1.5, 0, 1.5] },
	{ id: "shortlong", name: "Short long dash", pattern: [2.5, 1.5, 9, 1.5] },
	{ id: "longspaceddot", name: "Long dash, spaced dot", pattern: [12, 4, 0, 4] },
	{ id: "dotlong", name: "Dot long dash", pattern: [0, 1.5, 9, 1.5] },
	{ id: "fine", name: "Fine dashes", pattern: [1.2, 1] },
];

/** Name of a line type, for menus and the status bar. */
export function lineTypeName(id: string): string {
	return LINE_TYPES.find((t) => t.id === id)?.name ?? "Solid";
}

/**
 * SVG stroke-dasharray for a line type at a given thickness. Lines are drawn with round caps,
 * which add half the thickness to each end of every dash, so the dashes are shortened and the
 * gaps lengthened here to make the line look like its pattern.
 */
export function dashFor(type: string, width: number): string {
	const t = LINE_TYPES.find((x) => x.id === type);
	if (!t || !t.pattern.length) return "";
	const w = Math.max(1, width);
	return t.pattern.map((p, i) => (i % 2 === 0 ? Math.max(0.1, p * w - w) : p * w + w)).map((n) => +n.toFixed(2)).join(" ");
}

/** A small icon of a shape for the palette. */
export function shapeIcon(kind: ShapeKind): SVGSVGElement {
	const def = shapeDef(kind);
	const svg = svgEl("svg", { viewBox: "-4 -4 108 108", width: 26, height: 26 });
	/** Create an SVG element with attributes, optionally adding it to a parent. */
	svgEl("path", {
		d: def.d, fill: def.open ? "none" : "currentColor", "fill-opacity": 0.15, stroke: "currentColor",
		"stroke-width": 6, "fill-rule": def.evenodd ? "evenodd" : "nonzero", "stroke-linejoin": "round",
	}, svg);
	return svg;
}
