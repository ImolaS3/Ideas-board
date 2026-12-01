/**
 * Group containers: rounded borders drawn around other items.
 *
 * A group remembers its members by id. Whenever the board changes, every group with members is
 * resized to fit them plus its padding (fitGroups, called from commit()). Items join a group by
 * being dropped (or added) with their centre inside it, and leave by being dragged out.
 * Groups never contain other groups.
 */
import { Board, BoardItem, GroupItem } from "../types";

export type Rect = { x: number; y: number; w: number; h: number };

/** True for a group container. */
export function isGroup(it: BoardItem | undefined | null): it is GroupItem {
	return !!it && it.type === "group";
}

/** All group containers on a board. */
export function groupsOf(board: Board): GroupItem[] {
	return board.items.filter(isGroup);
}

/** The group an item belongs to, if any. */
export function groupOf(board: Board, id: string): GroupItem | undefined {
	return groupsOf(board).find((g) => g.members.includes(id));
}

/** The box around some items: smallest rectangle containing them all. */
export function boundsOf(items: BoardItem[]): Rect | null {
	if (!items.length) return null;
	const x1 = Math.min(...items.map((i) => i.x)), y1 = Math.min(...items.map((i) => i.y));
	const x2 = Math.max(...items.map((i) => i.x + i.w)), y2 = Math.max(...items.map((i) => i.y + i.h));
	return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Resize and move one group so it wraps its members with `padding` all round. Empty groups keep their size. */
export function fitGroup(board: Board, g: GroupItem) {
	const members = g.members.map((id) => board.items.find((i) => i.id === id)).filter((i): i is BoardItem => !!i && !isGroup(i));
	const r = boundsOf(members);
	if (!r) return;
	const p = Math.max(0, g.padding);
	g.x = Math.round(r.x - p); g.y = Math.round(r.y - p);
	g.w = Math.round(r.w + 2 * p); g.h = Math.round(r.h + 2 * p);
	g.rotation = 0;
}

/**
 * Tidy every group: forget members that were deleted (or are groups, or already belong to an
 * earlier group), then fit each group around what is left.
 */
export function fitGroups(board: Board) {
	const ids = new Set(board.items.filter((i) => !isGroup(i)).map((i) => i.id));
	const taken = new Set<string>();
	for (const g of groupsOf(board)) {
		g.members = g.members.filter((id) => ids.has(id) && !taken.has(id));
		g.members.forEach((id) => taken.add(id));
		fitGroup(board, g);
	}
}

/** The smallest group (by area) whose box contains the point, using `rects` for group boxes when given. */
export function groupAtPoint(board: Board, x: number, y: number, rects?: Map<string, Rect>, skip?: Set<string>): GroupItem | undefined {
	let best: GroupItem | undefined, area = Infinity;
	for (const g of groupsOf(board)) {
		if (skip?.has(g.id)) continue;
		const r = rects?.get(g.id) ?? g;
		if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h && r.w * r.h < area) { best = g; area = r.w * r.h; }
	}
	return best;
}

/**
 * Put items into whichever group their centre is now inside, or take them out of their group
 * when their centre is outside every group. Group boxes come from `rects` when given (for example
 * the boxes as they were before a drag started, so a group stretching to follow an item doesn't
 * keep it in). Groups in `skip` are ignored.
 */
export function regroup(board: Board, ids: Iterable<string>, rects?: Map<string, Rect>, skip?: Set<string>) {
	for (const id of ids) {
		const it = board.items.find((i) => i.id === id);
		if (!it || isGroup(it)) continue;
		const target = groupAtPoint(board, it.x + it.w / 2, it.y + it.h / 2, rects, skip);
		for (const g of groupsOf(board)) if (g !== target) g.members = g.members.filter((m) => m !== id);
		if (target && !target.members.includes(id)) target.members.push(id);
	}
}

/** Put some items in a group (taking them out of any other group first). */
export function setMembers(board: Board, g: GroupItem, ids: string[]) {
	const want = ids.filter((id) => { const it = board.items.find((i) => i.id === id); return !!it && !isGroup(it); });
	for (const o of groupsOf(board)) if (o !== g) o.members = o.members.filter((m) => !want.includes(m));
	g.members = want;
	fitGroup(board, g);
}

/** Item ids plus the members of any groups among them. */
export function withMembers(board: Board, ids: Iterable<string>): string[] {
	const out = new Set(ids);
	for (const id of [...out]) {
		const it = board.items.find((i) => i.id === id);
		if (isGroup(it)) it.members.forEach((m) => out.add(m));
	}
	return [...out];
}
