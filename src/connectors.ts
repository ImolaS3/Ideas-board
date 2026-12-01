/**
 * Geometry for connector lines: where they leave and enter items, and the straight, curved
 * or stepped path between, including any bend points the user has added.
 */
import { Board, BoardItem, ConnEnd, Connector } from "./types";

/** A point on the board. */
export interface Pt { x: number; y: number }
type Side = "left" | "right" | "top" | "bottom" | "free";

/** Centre of an item. */
export function centre(it: BoardItem): Pt {
	return { x: it.x + it.w / 2, y: it.y + it.h / 2 };
}

/** Where a connector end attaches: an item edge or a free point. */
function endBase(board: Board, e: ConnEnd): { it: BoardItem | null; p: Pt } {
	const it = e.item ? board.items.find((i) => i.id === e.item) ?? null : null;
	return { it, p: it ? centre(it) : { x: e.x, y: e.y } };
}

/** Where a line from the item's centre towards `toward` leaves the item's box. */
function edgePoint(it: BoardItem, toward: Pt): { p: Pt; side: Side } {
	const c = centre(it);
	const dx = toward.x - c.x, dy = toward.y - c.y;
	if (!dx && !dy) return { p: { x: it.x + it.w, y: c.y }, side: "right" };
	const tx = dx ? (it.w / 2) / Math.abs(dx) : Infinity;
	const ty = dy ? (it.h / 2) / Math.abs(dy) : Infinity;
	const t = Math.min(tx, ty);
	const p = { x: c.x + dx * t, y: c.y + dy * t };
	const side: Side = tx < ty ? (dx > 0 ? "right" : "left") : (dy > 0 ? "bottom" : "top");
	return { p, side };
}

/** For stepped lines: leave from the middle of the side that faces the other end. */
function sidePoint(it: BoardItem, toward: Pt): { p: Pt; side: Side } {
	const c = centre(it);
	const dx = (toward.x - c.x) / Math.max(1, it.w), dy = (toward.y - c.y) / Math.max(1, it.h);
	if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? { p: { x: it.x + it.w, y: c.y }, side: "right" } : { p: { x: it.x, y: c.y }, side: "left" };
	return dy >= 0 ? { p: { x: c.x, y: it.y + it.h }, side: "bottom" } : { p: { x: c.x, y: it.y }, side: "top" };
}

const NORMAL: Record<Side, Pt> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }, free: { x: 0, y: 0 } };

/** Everything needed to draw a connector: its SVG path and end points/angles. */
export interface ConnGeom { d: string; a: Pt; b: Pt; dirA: Pt; dirB: Pt; mid: Pt }

/** A chosen attachment point on an item, and the side it is on. */
export function anchorPoint(it: BoardItem, fx: number, fy: number): { p: Pt; side: Side } {
	const p = { x: it.x + fx * it.w, y: it.y + fy * it.h };
	const d = [fx, 1 - fx, fy, 1 - fy];
	const k = d.indexOf(Math.min(...d));
	return { p, side: (["left", "right", "top", "bottom"] as Side[])[k] };
}

/** Work out a connector's path (straight, curved or stepped, through any bend points). */
export function geometry(board: Board, c: Connector): ConnGeom {
	const A = endBase(board, c.from), B = endBase(board, c.to);
	const at = (it: BoardItem, e: ConnEnd, toward: Pt) =>
		typeof e.fx === "number" && typeof e.fy === "number" ? anchorPoint(it, e.fx, e.fy) : sidePoint(it, toward);
	const fixedA = A.it && typeof c.from.fx === "number" ? anchorPoint(A.it, c.from.fx, c.from.fy ?? 0.5) : null;
	const nodes = c.points ?? [];
	if (nodes.length) {
		// with nodes, each end faces its nearest node
		const ea = A.it ? at(A.it, c.from, nodes[0]) : { p: A.p, side: "free" as Side };
		const eb = B.it ? at(B.it, c.to, nodes[nodes.length - 1]) : { p: B.p, side: "free" as Side };
		return throughNodes(c.route, ea.p, ea.side, nodes, eb.p, eb.side);
	}
	const ea = A.it ? (fixedA ?? at(A.it, c.from, B.p)) : { p: A.p, side: "free" as Side };
	const eb = B.it ? at(B.it, c.to, ea.p) : { p: B.p, side: "free" as Side };
	// recompute A against B's actual end point for a tidier line
	const ea2 = A.it ? at(A.it, c.from, eb.p) : ea;
	const a = ea2.p, b = eb.p;
	const sa = ea2.side, sb = eb.side;
	const f = (n: number) => n.toFixed(1);
	let d: string, dirA: Pt, dirB: Pt, mid: Pt;
	if (c.route === "curved") {
		const dist = Math.hypot(b.x - a.x, b.y - a.y);
		const k = Math.max(30, dist / 2.5);
		const na = sa === "free" ? unit(b.x - a.x, b.y - a.y) : NORMAL[sa];
		const nb = sb === "free" ? unit(a.x - b.x, a.y - b.y) : NORMAL[sb];
		const c1 = { x: a.x + na.x * k, y: a.y + na.y * k }, c2 = { x: b.x + nb.x * k, y: b.y + nb.y * k };
		d = `M ${f(a.x)} ${f(a.y)} C ${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(b.x)} ${f(b.y)}`;
		dirA = unit(a.x - c1.x, a.y - c1.y);
		dirB = unit(b.x - c2.x, b.y - c2.y);
		mid = bez(a, c1, c2, b, 0.5);
	} else if (c.route === "elbow") {
		const hA = sa === "free" ? Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) : sa === "left" || sa === "right";
		const hB = sb === "free" ? hA : sb === "left" || sb === "right";
		let pts: Pt[];
		if (hA && hB) { const mx = (a.x + b.x) / 2; pts = [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b]; }
		else if (!hA && !hB) { const my = (a.y + b.y) / 2; pts = [a, { x: a.x, y: my }, { x: b.x, y: my }, b]; }
		else if (hA) pts = [a, { x: b.x, y: a.y }, b];
		else pts = [a, { x: a.x, y: b.y }, b];
		d = "M " + pts.map((p) => `${f(p.x)} ${f(p.y)}`).join(" L ");
		const p1 = pts[1], pn = pts[pts.length - 2];
		dirA = unit(a.x - p1.x, a.y - p1.y);
		dirB = unit(b.x - pn.x, b.y - pn.y);
		mid = pts.length === 4 ? { x: (pts[1].x + pts[2].x) / 2, y: (pts[1].y + pts[2].y) / 2 } : pts[1];
	} else {
		d = `M ${f(a.x)} ${f(a.y)} L ${f(b.x)} ${f(b.y)}`;
		dirA = unit(a.x - b.x, a.y - b.y);
		dirB = unit(b.x - a.x, b.y - a.y);
		mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
	}
	return { d, a, b, dirA, dirB, mid };
}

const f1 = (n: number) => n.toFixed(1);

/** The middle of a polyline, by length. */
function midOf(pts: Pt[]): Pt {
	let total = 0;
	for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
	let half = total / 2;
	for (let i = 1; i < pts.length; i++) {
		const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
		if (l >= half && l > 0) { const t = half / l; return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t }; }
		half -= l;
	}
	return pts[0];
}

/** A line from a to b passing through every node: straight segments, a smooth curve, or right-angled steps. */
function throughNodes(route: Connector["route"], a: Pt, sa: Side, nodes: Pt[], b: Pt, sb: Side): ConnGeom {
	const P = [a, ...nodes, b];
	if (route === "curved") {
		const n = P.length;
		const na = NORMAL[sa], nb = NORMAL[sb];
		let d = `M ${f1(a.x)} ${f1(a.y)}`;
		let c1First: Pt = a, c2Last: Pt = b;
		for (let i = 0; i < n - 1; i++) {
			const p0 = P[i], p1 = P[i + 1];
			const len = Math.hypot(p1.x - p0.x, p1.y - p0.y) / 3;
			let c1: Pt, c2: Pt;
			if (i === 0 && sa !== "free") c1 = { x: p0.x + na.x * len, y: p0.y + na.y * len };
			else { const pm = P[i - 1] ?? { x: 2 * p0.x - p1.x, y: 2 * p0.y - p1.y }; c1 = { x: p0.x + (p1.x - pm.x) / 6, y: p0.y + (p1.y - pm.y) / 6 }; }
			if (i === n - 2 && sb !== "free") c2 = { x: p1.x + nb.x * len, y: p1.y + nb.y * len };
			else { const pp = P[i + 2] ?? { x: 2 * p1.x - p0.x, y: 2 * p1.y - p0.y }; c2 = { x: p1.x - (pp.x - p0.x) / 6, y: p1.y - (pp.y - p0.y) / 6 }; }
			if (i === 0) c1First = c1;
			if (i === n - 2) c2Last = c2;
			d += ` C ${f1(c1.x)} ${f1(c1.y)} ${f1(c2.x)} ${f1(c2.y)} ${f1(p1.x)} ${f1(p1.y)}`;
		}
		return { d, a, b, dirA: unit(a.x - c1First.x, a.y - c1First.y), dirB: unit(b.x - c2Last.x, b.y - c2Last.y), mid: nodes[Math.floor((nodes.length - 1) / 2)] };
	}
	let pts: Pt[];
	if (route === "elbow") {
		// leave and arrive square to each item's side, passing through every node
		pts = [a];
		const dirOf = (s: Side) => (s === "left" || s === "right" ? "h" : s === "top" || s === "bottom" ? "v" : null);
		let dir: "h" | "v" = dirOf(sa) ?? (Math.abs(nodes[0].x - a.x) >= Math.abs(nodes[0].y - a.y) ? "h" : "v");
		for (let i = 1; i < P.length; i++) {
			const p = pts[pts.length - 1], q = P[i];
			const last = i === P.length - 1;
			const endDir = last ? dirOf(sb) ?? (dir === "h" ? "v" : "h") : dir === "h" ? "v" : "h";
			if (dir === endDir) {
				if (dir === "h") { const mx = (p.x + q.x) / 2; pts.push({ x: mx, y: p.y }, { x: mx, y: q.y }); }
				else { const my = (p.y + q.y) / 2; pts.push({ x: p.x, y: my }, { x: q.x, y: my }); }
			} else pts.push(dir === "h" ? { x: q.x, y: p.y } : { x: p.x, y: q.y });
			pts.push(q);
			dir = endDir; // carry straight on through the node; the next leg turns if it needs to
		}
		pts = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 0.01);
	} else pts = P;
	const d = "M " + pts.map((p) => `${f1(p.x)} ${f1(p.y)}`).join(" L ");
	const p1 = pts[1] ?? b, pn = pts[pts.length - 2] ?? a;
	return { d, a, b, dirA: unit(a.x - p1.x, a.y - p1.y), dirB: unit(b.x - pn.x, b.y - pn.y), mid: midOf(pts) };
}

/** Unit vector for a side of an item. */
function unit(x: number, y: number): Pt {
	const l = Math.hypot(x, y) || 1;
	return { x: x / l, y: y / l };
}
/** Point on a cubic Bézier curve at t (0 to 1). */
function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
	const u = 1 - t;
	return {
		x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
		y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
	};
}

/** A filled triangle for an arrowhead whose tip is at `tip`, pointing along `dir`. */
export function arrowHead(tip: Pt, dir: Pt, width: number): string {
	const len = 6 + width * 3, half = 3 + width * 1.6;
	const bx = tip.x - dir.x * len, by = tip.y - dir.y * len;
	const px = -dir.y, py = dir.x;
	return `M ${tip.x.toFixed(1)} ${tip.y.toFixed(1)} L ${(bx + px * half).toFixed(1)} ${(by + py * half).toFixed(1)} L ${(bx - px * half).toFixed(1)} ${(by - py * half).toFixed(1)} Z`;
}

/** Straight segment between two items' edges (for the automatic note-link lines). */
export function between(a: BoardItem, b: BoardItem): { a: Pt; b: Pt } {
	return { a: edgePoint(a, centre(b)).p, b: edgePoint(b, centre(a)).p };
}
