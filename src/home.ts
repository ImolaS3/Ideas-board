/**
 * The Home page: a toolbar (new group, new board, open all, close all, find a board), an optional list of
 * groups down the left, and the boards themselves. Boards can be put into groups ("Hobbies", "House", …);
 * each group shows as one stacked tile, and double-clicking it opens a page of just its boards.
 */
import { App, Menu, Notice } from "obsidian";
import { icon as setIcon } from "./icon";
import { Board, BoardGroup, GROUP_COLOURS, IdeasBoardSettings } from "./types";
import type { BoardStore } from "./store";
import { ConfirmModal, TextPromptModal, pickColour } from "./modals";

/** Drag-and-drop type for a board tile being dragged on the Home page. */
const DRAG_BOARD = "text/x-ideas-board-board";

/** What the Home page needs from the Ideas Board view. */
export interface HomeHost {
	app: App;
	settings: IdeasBoardSettings;
	store: BoardStore;
	saveSettings(): void;
	/** Open a board (null shows Home). */
	show(id: string | null): void;
	renameBoard(id: string): void;
	deleteBoard(id: string): void;
	newBoardThen(fn: (b: Board) => void): void;
	drawThumb(el: HTMLElement, b: Board): void;
	/** Open these boards as tabs and show the first. */
	openAll(ids: string[]): void;
	/** Close every board tab. */
	closeAllTabs(): void;
	/** Redraw the board tabs (group colours may have changed). */
	renderTabs(): void;
}

// ---------- group data (kept in settings) ----------

/** The group a board is in, if any. */
export function groupOfBoard(s: IdeasBoardSettings, boardId: string): BoardGroup | undefined {
	return s.boardGroups.find((g) => g.boards.includes(boardId));
}
/** Groups in name order. */
export function sortedGroups(s: IdeasBoardSettings): BoardGroup[] {
	return [...s.boardGroups].sort((a, b) => a.name.localeCompare(b.name));
}
/** The boards in a group (null = boards in no group), in name order. Boards that no longer exist are skipped. */
export function boardsIn(s: IdeasBoardSettings, store: BoardStore, groupId: string | null): Board[] {
	if (groupId === null) return store.sorted().filter((b) => !groupOfBoard(s, b.id));
	const g = s.boardGroups.find((x) => x.id === groupId);
	if (!g) return [];
	return store.sorted().filter((b) => g.boards.includes(b.id));
}
/** Put a board into a group (null takes it out of every group). A board is only ever in one group. */
export function setBoardGroup(s: IdeasBoardSettings, boardId: string, groupId: string | null) {
	for (const g of s.boardGroups) g.boards = g.boards.filter((b) => b !== boardId);
	const g = s.boardGroups.find((x) => x.id === groupId);
	if (g) g.boards.push(boardId);
}
/** Make a new, empty group. */
export function addGroup(s: IdeasBoardSettings, name: string): BoardGroup {
	const used = new Set(s.boardGroups.map((g) => g.color));
	const color = GROUP_COLOURS.find((c) => !used.has(c)) ?? GROUP_COLOURS[s.boardGroups.length % GROUP_COLOURS.length];
	const g: BoardGroup = { id: "grp-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, color, boards: [] };
	s.boardGroups.push(g);
	return g;
}

// ---------- the page ----------

/** Draws the Home page into `main` and handles everything on it. */
export class HomePage {
	/** Groups folded up in the list on the left. */
	private folded = new Set<string>();
	/** Board tiles selected on the page (click, Cmd/Ctrl-click, Shift-click or drag a box). */
	private selected = new Set<string>();
	/** Where a Shift-click range starts. */
	private anchor: string | null = null;
	private findText = "";

	constructor(private host: HomeHost) {}

	private get s() { return this.host.settings; }
	private save() { this.host.saveSettings(); }

	/** The group being shown, or null for the top of Home. */
	get current(): BoardGroup | null {
		return this.s.boardGroups.find((g) => g.id === this.s.homeGroup) ?? null;
	}
	/** Show a group's page (null = top of Home). */
	goTo(groupId: string | null) {
		this.selected.clear();
		this.s.homeGroup = groupId;
		this.save();
		this.render();
	}

	private main: HTMLElement | null = null;
	/** Draw the page into `main` (or redraw it where it was drawn last). */
	render(main?: HTMLElement) {
		if (main) this.main = main;
		const el = this.main;
		if (!el) return;
		const findHadFocus = !!el.querySelector(".ib-find input:focus");
		el.empty();
		const wrap = el.createDiv({ cls: "ib-home-wrap" });
		if (this.s.homeNav) this.renderNav(wrap);
		const body = wrap.createDiv({ cls: "ib-home-body" });
		this.renderBar(body);
		this.renderPage(body);
		if (findHadFocus) body.querySelector<HTMLInputElement>(".ib-find input")?.focus();
	}

	// ----- toolbar -----
	private renderBar(parent: HTMLElement) {
		const bar = parent.createDiv({ cls: "ib-home-bar" });
		const g = this.current;
		const btn = (icon: string, label: string, tip: string, fn: () => void, on?: boolean) => {
			const b = bar.createDiv({ cls: "ib-tool" + (on ? " is-on" : ""), attr: { "aria-label": tip } });
			setIcon(b, icon);
			if (label) b.createSpan({ cls: "ib-tool-label", text: label });
			b.addEventListener("click", fn);
			return b;
		};
		const sep = () => bar.createDiv({ cls: "ib-tool-sep" });
		btn("panel-left|sidebar", "", this.s.homeNav ? "Hide the list of groups" : "Show the list of groups", () => { this.s.homeNav = !this.s.homeNav; this.save(); this.render(); }, this.s.homeNav);
		sep();
		btn("folder-plus|folder", "New group", "Make a new group of boards", () => this.newGroup());
		btn("plus", "New board", g ? `Make a new board in "${g.name}"` : "Make a new board", () => this.newBoard());
		sep();
		const list = boardsIn(this.s, this.host.store, g ? g.id : null);
		const open = btn("layers|copy", g ? "Open all in group" : "Open all here", g ? `Open every board in "${g.name}" as tabs` : "Open every board that isn't in a group as tabs", () => {
			if (list.length) this.host.openAll(list.map((b) => b.id));
			else new Notice("There are no boards here to open.");
		});
		open.toggleClass("is-disabled", !list.length);
		btn("x-square|x", "Close all tabs", "Close every board tab (the boards are kept)", () => this.host.closeAllTabs());
		const sel = bar.createDiv({ cls: "ib-sel-info" });
		sel.createSpan({ cls: "ib-sel-count" });
		const mv = sel.createDiv({ cls: "ib-tool", attr: { "aria-label": "Move the selected boards to a group" } });
		setIcon(mv, "folder-input|folder");
		mv.createSpan({ cls: "ib-tool-label", text: "Move to group…" });
		mv.addEventListener("click", (e) => this.pickGroup(e, [...this.selected]));
		this.renderFind(bar);
		this.paintSelection();
	}

	/** The find box: type part of a board's name to jump to it, from any group. */
	private renderFind(bar: HTMLElement) {
		const box = bar.createDiv({ cls: "ib-find" });
		setIcon(box.createSpan({ cls: "ib-find-icon" }), "search");
		const input = box.createEl("input", { attr: { type: "search", placeholder: "Find a board…", "aria-label": "Find a board by name, in any group" } });
		input.value = this.findText;
		const list = box.createDiv({ cls: "ib-find-list" });
		let hits: Board[] = [];
		let pick = 0;
		const draw = () => {
			list.empty();
			const q = input.value.trim().toLowerCase();
			this.findText = input.value;
			hits = q ? this.host.store.sorted().filter((b) => b.name.toLowerCase().includes(q) || (groupOfBoard(this.s, b.id)?.name.toLowerCase().includes(q) ?? false)).slice(0, 12) : [];
			pick = Math.min(pick, Math.max(0, hits.length - 1));
			list.toggleClass("is-open", !!q);
			if (q && !hits.length) list.createDiv({ cls: "ib-find-none", text: "No boards match" });
			hits.forEach((b, i) => {
				const row = list.createDiv({ cls: "ib-find-row" + (i === pick ? " is-picked" : "") });
				row.createSpan({ cls: "ib-find-name", text: b.name });
				const grp = groupOfBoard(this.s, b.id);
				const where = row.createSpan({ cls: "ib-find-where", text: grp ? grp.name : "Home" });
				if (grp) where.style.setProperty("--ib-group", grp.color);
				row.addEventListener("mousedown", (e) => { e.preventDefault(); this.openFound(b); });
			});
		};
		input.addEventListener("input", () => { pick = 0; draw(); });
		input.addEventListener("keydown", (e) => {
			e.stopPropagation();
			if (e.key === "ArrowDown") { e.preventDefault(); pick = Math.min(pick + 1, hits.length - 1); draw(); }
			else if (e.key === "ArrowUp") { e.preventDefault(); pick = Math.max(pick - 1, 0); draw(); }
			else if (e.key === "Enter" && hits[pick]) { e.preventDefault(); this.openFound(hits[pick]); }
			else if (e.key === "Escape") { input.value = ""; draw(); }
		});
		input.addEventListener("blur", () => list.removeClass("is-open"));
		input.addEventListener("focus", () => draw());
		if (this.findText) draw();
	}
	private openFound(b: Board) {
		this.findText = "";
		this.host.show(b.id);
	}

	// ----- list of groups on the left -----
	private renderNav(parent: HTMLElement) {
		const nav = parent.createDiv({ cls: "ib-home-nav" });
		const head = nav.createDiv({ cls: "ib-nav-head" });
		head.createSpan({ text: "Groups" });
		const hide = head.createSpan({ cls: "ib-nav-hide", attr: { "aria-label": "Hide this list" } });
		setIcon(hide, "chevrons-left|chevron-left");
		hide.addEventListener("click", () => { this.s.homeNav = false; this.save(); this.render(); });

		const top = nav.createDiv({ cls: "ib-nav-row ib-nav-home" + (this.current ? "" : " is-active") });
		setIcon(top.createSpan({ cls: "ib-nav-icon" }), "home|layout-grid");
		top.createSpan({ cls: "ib-nav-name", text: "Home" });
		top.addEventListener("click", () => this.goTo(null));
		this.dropTarget(top, null);

		for (const g of sortedGroups(this.s)) {
			const boards = boardsIn(this.s, this.host.store, g.id);
			const row = nav.createDiv({ cls: "ib-nav-row ib-nav-group" + (this.current?.id === g.id ? " is-active" : "") });
			row.dataset.group = g.id;
			const fold = row.createSpan({ cls: "ib-nav-fold" + (this.folded.has(g.id) ? " is-folded" : ""), attr: { "aria-label": this.folded.has(g.id) ? "Show its boards" : "Hide its boards" } });
			setIcon(fold, "chevron-down");
			fold.addEventListener("click", (e) => {
				e.stopPropagation();
				if (this.folded.has(g.id)) this.folded.delete(g.id); else this.folded.add(g.id);
				this.render();
			});
			const dot = row.createSpan({ cls: "ib-nav-dot" });
			dot.style.setProperty("--ib-group", g.color);
			row.createSpan({ cls: "ib-nav-name", text: g.name });
			row.createSpan({ cls: "ib-nav-count", text: String(boards.length) });
			row.addEventListener("click", () => this.goTo(g.id));
			row.addEventListener("contextmenu", (e) => this.groupMenu(e, g));
			this.dropTarget(row, g.id);
			if (!this.folded.has(g.id)) for (const b of boards) this.navBoard(nav, b);
		}
		const loose = boardsIn(this.s, this.host.store, null);
		if (this.s.boardGroups.length && loose.length) {
			nav.createDiv({ cls: "ib-nav-sub", text: "Not in a group" });
			for (const b of loose) this.navBoard(nav, b);
		}
		const add = nav.createDiv({ cls: "ib-nav-row ib-nav-add" });
		setIcon(add.createSpan({ cls: "ib-nav-icon" }), "plus");
		add.createSpan({ cls: "ib-nav-name", text: "New group" });
		add.addEventListener("click", () => this.newGroup());
	}
	private navBoard(nav: HTMLElement, b: Board) {
		const row = nav.createDiv({ cls: "ib-nav-row ib-nav-board", attr: { draggable: "true", "aria-label": "Click to open. Drag onto a group to move it." } });
		row.dataset.board = b.id;
		const sw = row.createSpan({ cls: "ib-nav-swatch" });
		sw.style.setProperty("--ib-group", b.background.color);
		row.createSpan({ cls: "ib-nav-name", text: b.name });
		row.addEventListener("click", () => this.host.show(b.id));
		row.addEventListener("contextmenu", (e) => this.boardMenu(e, b));
		this.dragSource(row, b.id);
	}

	// ----- the main area -----
	private renderPage(parent: HTMLElement) {
		const home = parent.createDiv({ cls: "ib-home", attr: { tabindex: "-1" } });
		this.marquee(home);
		home.addEventListener("keydown", (e) => {
			if ((e.target as HTMLElement).closest("input")) return;
			if (e.key === "Escape") { this.selected.clear(); this.paintSelection(); }
			else if (e.key.toLowerCase() === "a" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				home.querySelectorAll<HTMLElement>(".ib-thumb[data-board]").forEach((t) => this.selected.add(t.dataset.board!));
				this.paintSelection();
			}
		});
		home.addEventListener("contextmenu", (e) => {
			if ((e.target as HTMLElement).closest(".ib-thumb")) return;
			e.preventDefault();
			const m = new Menu();
			m.addItem((i) => i.setTitle("New board…").setIcon("plus").onClick(() => this.newBoard()));
			m.addItem((i) => i.setTitle("New group…").setIcon("folder-plus").onClick(() => this.newGroup()));
			m.showAtMouseEvent(e);
		});
		const head = home.createDiv({ cls: "ib-home-head" });
		const g = this.current;
		if (g) {
			const crumbs = head.createDiv({ cls: "ib-crumbs" });
			const up = crumbs.createSpan({ cls: "ib-crumb", text: "Home", attr: { "aria-label": "Back to Home. Drop a board here to take it out of the group." } });
			up.addEventListener("click", () => this.goTo(null));
			this.dropTarget(up, null);
			setIcon(crumbs.createSpan({ cls: "ib-crumb-sep" }), "chevron-right");
			crumbs.createSpan({ cls: "ib-crumb is-here", text: g.name });
			const h = head.createEl("h2", { cls: "ib-group-title" });
			const dot = h.createSpan({ cls: "ib-nav-dot" });
			dot.style.setProperty("--ib-group", g.color);
			h.createSpan({ text: g.name });
			head.createDiv({ cls: "ib-home-help", text: "Double-click a board to open it. Drag a board onto Home, or onto a group on the left, to move it. Right-click for more options." });
			this.boardGrid(home, boardsIn(this.s, this.host.store, g.id));
			return;
		}
		head.createEl("h2", { text: "Your boards" });
		const groups = sortedGroups(this.s);
		head.createDiv({ cls: "ib-home-help", text: groups.length
			? "Double-click a group or a board to open it. Drag a board onto a group to put it there. Right-click for more options."
			: "Double-click a board to open it. Right-click for more options. Use New group to sort your boards into groups." });
		if (groups.length) {
			home.createDiv({ cls: "ib-home-section", text: "Groups" });
			const grid = home.createDiv({ cls: "ib-home-grid" });
			for (const gr of groups) this.groupTile(grid, gr);
			const add = grid.createDiv({ cls: "ib-thumb ib-thumb-new ib-group-new" });
			setIcon(add.createDiv({ cls: "ib-thumb-pic" }), "folder-plus|plus");
			add.createDiv({ cls: "ib-thumb-name", text: "New group" });
			add.addEventListener("click", () => this.newGroup());
			home.createDiv({ cls: "ib-home-section", text: "Boards not in a group" });
		}
		this.boardGrid(home, boardsIn(this.s, this.host.store, null));
	}

	/** A grid of board tiles plus a New board tile. */
	private boardGrid(home: HTMLElement, boards: Board[]) {
		const grid = home.createDiv({ cls: "ib-home-grid" });
		for (const b of boards) {
			const card = grid.createDiv({ cls: "ib-thumb" + (this.selected.has(b.id) ? " is-selected" : ""), attr: { draggable: "true" } });
			card.dataset.board = b.id;
			this.host.drawThumb(card.createDiv({ cls: "ib-thumb-pic" }), b);
			card.createDiv({ cls: "ib-thumb-name", text: b.name });
			card.createDiv({ cls: "ib-thumb-meta", text: `${b.items.length} item${b.items.length === 1 ? "" : "s"}` });
			card.addEventListener("click", (e) => this.clickTile(e, b.id, boards));
			card.addEventListener("dblclick", () => this.host.show(b.id));
			card.addEventListener("contextmenu", (e) => this.boardMenu(e, b));
			this.dragSource(card, b.id);
		}
		const add = grid.createDiv({ cls: "ib-thumb ib-thumb-new" });
		setIcon(add.createDiv({ cls: "ib-thumb-pic" }), "plus");
		add.createDiv({ cls: "ib-thumb-name", text: "New board" });
		add.addEventListener("click", () => this.newBoard());
	}

	/** One group as a stack of its boards' pictures. */
	private groupTile(grid: HTMLElement, g: BoardGroup) {
		const boards = boardsIn(this.s, this.host.store, g.id);
		const card = grid.createDiv({ cls: "ib-thumb ib-group-tile" });
		card.dataset.group = g.id;
		card.style.setProperty("--ib-group", g.color);
		const pic = card.createDiv({ cls: "ib-thumb-pic ib-stack" });
		const shown = boards.slice(0, 3).reverse();
		shown.forEach((b, i) => {
			const layer = pic.createDiv({ cls: "ib-stack-layer ib-stack-" + (shown.length - 1 - i) });
			this.host.drawThumb(layer, b);
		});
		if (!boards.length) pic.createDiv({ cls: "ib-stack-empty", text: "Empty: drag boards here" });
		const name = card.createDiv({ cls: "ib-thumb-name" });
		name.createSpan({ cls: "ib-nav-dot" });
		name.createSpan({ text: g.name });
		card.createDiv({ cls: "ib-thumb-meta", text: `${boards.length} board${boards.length === 1 ? "" : "s"}` });
		card.addEventListener("dblclick", () => this.goTo(g.id));
		card.addEventListener("contextmenu", (e) => this.groupMenu(e, g));
		this.dropTarget(card, g.id);
	}

	// ----- drag a board onto a group -----
	private dragSource(el: HTMLElement, boardId: string) {
		el.addEventListener("dragstart", (e) => {
			// dragging one of several selected boards drags them all
			const ids = this.selected.has(boardId) ? [...this.selected] : [boardId];
			e.dataTransfer?.setData(DRAG_BOARD, ids.join("\n"));
			if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
			el.addClass("is-moving");
		});
		el.addEventListener("dragend", () => el.removeClass("is-moving"));
	}
	private dropTarget(el: HTMLElement, groupId: string | null) {
		el.addEventListener("dragover", (e) => {
			if (!e.dataTransfer?.types.includes(DRAG_BOARD)) return;
			e.preventDefault();
			e.dataTransfer.dropEffect = "move";
			el.addClass("is-drop-target");
		});
		el.addEventListener("dragleave", () => el.removeClass("is-drop-target"));
		el.addEventListener("drop", (e) => {
			el.removeClass("is-drop-target");
			const ids = e.dataTransfer?.getData(DRAG_BOARD);
			if (!ids) return;
			e.preventDefault();
			this.moveBoards(ids.split("\n"), groupId);
		});
	}

	/** Put boards into a group (null = no group) and say so. */
	moveBoards(ids: string[], groupId: string | null) {
		const boards = ids.map((id) => this.host.store.get(id)).filter((b): b is Board => !!b && (groupOfBoard(this.s, b.id)?.id ?? null) !== groupId);
		if (!boards.length) return;
		for (const b of boards) setBoardGroup(this.s, b.id, groupId);
		this.save();
		const g = this.s.boardGroups.find((x) => x.id === groupId);
		const what = boards.length === 1 ? `"${boards[0].name}"` : `${boards.length} boards`;
		new Notice(g ? `Moved ${what} into "${g.name}".` : `${what} ${boards.length === 1 ? "is" : "are"} no longer in a group.`);
		this.selected.clear();
		this.render();
		this.host.renderTabs();
	}

	// ----- selecting board tiles -----
	/** Click selects one board; Cmd/Ctrl-click adds or removes it; Shift-click selects a run from the last one clicked. */
	private clickTile(e: MouseEvent, id: string, order: Board[]) {
		const ids = order.map((b) => b.id);
		if (e.shiftKey && this.anchor && ids.includes(this.anchor)) {
			const [a, z] = [ids.indexOf(this.anchor), ids.indexOf(id)].sort((x, y) => x - y);
			if (!(e.metaKey || e.ctrlKey)) this.selected.clear();
			for (const x of ids.slice(a, z + 1)) this.selected.add(x);
		} else if (e.metaKey || e.ctrlKey) {
			if (this.selected.has(id)) this.selected.delete(id); else this.selected.add(id);
			this.anchor = id;
		} else {
			this.selected = new Set([id]);
			this.anchor = id;
		}
		this.paintSelection();
	}
	/** Show which tiles are selected, and the count and Move button in the toolbar. */
	private paintSelection() {
		const el = this.main;
		if (!el) return;
		const shown = new Set<string>();
		el.querySelectorAll<HTMLElement>(".ib-home .ib-thumb[data-board]").forEach((t) => {
			shown.add(t.dataset.board!);
			t.toggleClass("is-selected", this.selected.has(t.dataset.board!));
		});
		for (const id of [...this.selected]) if (!shown.has(id)) this.selected.delete(id);
		const info = el.querySelector<HTMLElement>(".ib-sel-info");
		if (!info) return;
		const n = this.selected.size;
		info.toggleClass("is-shown", n > 1);
		info.querySelector(".ib-sel-count")?.setText(`${n} selected`);
	}
	/** Drag on an empty part of the page to draw a box; boards it touches are selected (Cmd/Ctrl or Shift adds to the selection). */
	private marquee(home: HTMLElement) {
		home.addEventListener("mousedown", (e) => {
			if (e.button !== 0 || (e.target as HTMLElement).closest(".ib-thumb, .ib-crumb, input, button, a")) return;
			home.focus({ preventScroll: true });
			e.preventDefault();
			const doc = home.ownerDocument;
			const add = e.metaKey || e.ctrlKey || e.shiftKey;
			const base = add ? new Set(this.selected) : new Set<string>();
			const x0 = e.clientX, y0 = e.clientY;
			let box: HTMLElement | null = null;
			const move = (ev: MouseEvent) => {
				const l = Math.min(x0, ev.clientX), t = Math.min(y0, ev.clientY), r = Math.max(x0, ev.clientX), b = Math.max(y0, ev.clientY);
				if (!box && r - l < 4 && b - t < 4) return;
				const hr = home.getBoundingClientRect();
				box ??= home.createDiv({ cls: "ib-marquee" });
				box.style.setProperty("--ib-mq-l", `${l - hr.left + home.scrollLeft}px`);
				box.style.setProperty("--ib-mq-t", `${t - hr.top + home.scrollTop}px`);
				box.style.setProperty("--ib-mq-w", `${r - l}px`);
				box.style.setProperty("--ib-mq-h", `${b - t}px`);
				this.selected = new Set(base);
				home.querySelectorAll<HTMLElement>(".ib-thumb[data-board]").forEach((tile) => {
					const q = tile.getBoundingClientRect();
					if (q.right >= l && q.left <= r && q.bottom >= t && q.top <= b) this.selected.add(tile.dataset.board!);
				});
				this.paintSelection();
			};
			const up = () => {
				doc.removeEventListener("mousemove", move);
				doc.removeEventListener("mouseup", up);
				if (box) box.remove();
				else if (!add) { this.selected.clear(); this.paintSelection(); } // a plain click on empty space clears the selection
			};
			doc.addEventListener("mousemove", move);
			doc.addEventListener("mouseup", up);
		});
	}

	// ----- menus and actions -----
	private boardMenu(e: MouseEvent, b: Board) {
		e.preventDefault();
		e.stopPropagation();
		const m = new Menu();
		if (this.selected.has(b.id) && this.selected.size > 1) {
			const ids = [...this.selected];
			const n = ids.length;
			m.addItem((i) => i.setTitle(`Open ${n} boards`).setIcon("layers|copy").onClick(() => this.host.openAll(ids)));
			m.addItem((i) => i.setTitle(`Move ${n} boards to group…`).setIcon("folder-input|folder").onClick(() => this.pickGroup(e, ids)));
			if (ids.some((id) => groupOfBoard(this.s, id))) m.addItem((i) => i.setTitle(`Take ${n} boards out of their group`).setIcon("folder-minus|folder-x").onClick(() => this.moveBoards(ids, null)));
			m.showAtMouseEvent(e);
			return;
		}
		if (!this.selected.has(b.id)) { this.selected = new Set([b.id]); this.anchor = b.id; this.paintSelection(); }
		const inGroup = groupOfBoard(this.s, b.id);
		m.addItem((i) => i.setTitle("Open").setIcon("folder-open").onClick(() => this.host.show(b.id)));
		m.addItem((i) => i.setTitle("Rename board…").setIcon("pencil").onClick(() => this.host.renameBoard(b.id)));
		m.addItem((i) => i.setTitle("Move to group…").setIcon("folder-input|folder").onClick(() => this.pickGroup(e, [b.id])));
		if (inGroup) m.addItem((i) => i.setTitle(`Take out of "${inGroup.name}"`).setIcon("folder-minus|folder-x").onClick(() => this.moveBoards([b.id], null)));
		m.addItem((i) => i.setTitle("Delete board…").setIcon("trash-2").onClick(() => this.host.deleteBoard(b.id)));
		m.addSeparator();
		m.addItem((i) => i.setTitle("New board…").setIcon("plus").onClick(() => this.newBoard()));
		m.showAtMouseEvent(e);
	}
	/** A second menu, where the first one was, listing the groups to move boards to. */
	private pickGroup(e: MouseEvent, ids: string[]) {
		if (!ids.length) return;
		const where = new Set(ids.map((id) => groupOfBoard(this.s, id)?.id ?? null));
		const now = where.size === 1 ? [...where][0] : undefined; // ticked only when they are all in the same place
		const m = new Menu();
		for (const g of sortedGroups(this.s))
			m.addItem((i) => i.setTitle(g.name).setIcon("folder").setChecked(g.id === now).onClick(() => this.moveBoards(ids, g.id)));
		m.addItem((i) => i.setTitle("Not in a group").setIcon("home|layout-grid").setChecked(now === null).onClick(() => this.moveBoards(ids, null)));
		m.addSeparator();
		m.addItem((i) => i.setTitle("New group…").setIcon("folder-plus").onClick(() => this.newGroup((g) => this.moveBoards(ids, g.id))));
		m.showAtMouseEvent(e);
	}
	private groupMenu(e: MouseEvent, g: BoardGroup) {
		e.preventDefault();
		e.stopPropagation();
		const anchor = e.currentTarget as HTMLElement;
		const m = new Menu();
		m.addItem((i) => i.setTitle("Open group").setIcon("folder-open").onClick(() => this.goTo(g.id)));
		m.addItem((i) => i.setTitle("Open all its boards").setIcon("layers|copy").onClick(() => {
			const ids = boardsIn(this.s, this.host.store, g.id).map((b) => b.id);
			if (ids.length) this.host.openAll(ids); else new Notice(`"${g.name}" has no boards yet.`);
		}));
		m.addItem((i) => i.setTitle("New board in this group…").setIcon("plus").onClick(() => this.newBoard(g.id)));
		m.addSeparator();
		m.addItem((i) => i.setTitle("Rename group…").setIcon("pencil").onClick(() => {
			new TextPromptModal(this.host.app, "Rename group", g.name, "Rename", (name) => { g.name = name; this.save(); this.render(); this.host.renderTabs(); }).open();
		}));
		m.addItem((i) => i.setTitle("Group colour…").setIcon("palette").onClick(() => {
			pickColour(g.color, (hex) => { g.color = hex; this.save(); this.render(); this.host.renderTabs(); }, anchor);
		}));
		m.addItem((i) => i.setTitle("Delete group…").setIcon("trash-2").onClick(() => {
			new ConfirmModal(this.host.app, "Delete group", `Delete the group "${g.name}"? Its ${g.boards.length} board(s) are kept and go back onto Home.`, "Delete group", () => {
				this.s.boardGroups = this.s.boardGroups.filter((x) => x.id !== g.id);
				if (this.s.homeGroup === g.id) this.s.homeGroup = null;
				this.save();
				this.render();
				this.host.renderTabs();
				new Notice(`Deleted the group "${g.name}". Its boards are on Home.`);
			}, true).open();
		}));
		m.showAtMouseEvent(e);
	}

	/** Ask for a name and make a group. */
	newGroup(then?: (g: BoardGroup) => void) {
		new TextPromptModal(this.host.app, "New group", "", "Create", (name) => {
			const g = addGroup(this.s, name);
			this.save();
			if (then) then(g); else this.render();
		}).open();
	}
	/** Make a board in the group being shown (or the one given) and open it. */
	private newBoard(groupId: string | null = this.current?.id ?? null) {
		this.host.newBoardThen((b) => {
			if (groupId) { setBoardGroup(this.s, b.id, groupId); this.save(); }
			this.host.show(b.id);
		});
	}
}
