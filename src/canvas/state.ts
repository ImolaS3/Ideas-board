/**
 * Board canvas, part 1 of 5: shared state.
 *
 * The board canvas is split over five files that build on each other:
 *   state.ts    fields, coordinates, zoom/pan, undo history and small helpers   (CanvasBase)
 *   render.ts   drawing items and connector lines into the DOM / SVG          (CanvasRender)
 *   actions.ts  editing text and everything that changes the board            (CanvasActions)
 *   menus.ts    right-click menus, post-it pictures, task lines               (CanvasMenus)
 *   input.ts    mouse, pen, keyboard, drag-and-drop and clipboard events      (BoardCanvas)
 * Each class extends the one before it, so the finished BoardCanvas has everything.
 * Methods that an earlier part needs from a later part are declared "abstract" here.
 */
import { App, TFile } from "obsidian";
import { Rect, fitGroups } from "./groups";
import { Board, BoardItem, Connector, PostIt } from "../types";
import { BoardStore } from "../store";
import { NoteImages } from "../images";

/** What the canvas needs from the view that hosts it (settings, storage, tabs). */
export interface CanvasHost {
	app: App;
	store: BoardStore;
	images: NoteImages;
	postItColor(): string;
	/** The colour for the next new board or post-it, following the colour scheme chosen in settings (moves the scheme on by one). */
	nextColour(kind: "board" | "postit"): string;
	/** Starting look of new group containers (from settings). */
	groupDefaults(): { color: string; width: number; type: string; padding: number; radius: number };
	mediaFolder(): string;
	recordingsFolder(): string;
	newItemSize(): { w: number; h: number };
	picFit(): { by: "third" | "height" | "width"; size: number };
	history(boardId: string): { undo: string[]; redo: string[] };
	viewState(boardId: string): { zoom: number; panX: number; panY: number } | undefined;
	saveViewState(boardId: string, v: { zoom: number; panX: number; panY: number }): void;
	selectionChanged(): void;
	tabAt(x: number, y: number): string | null;
	highlightTab(boardId: string | null): void;
	openBoard(id: string, focusItem?: string): void;
	newBoardThen(fn: (b: Board) => void): void;
	renameBoard(id: string): void;
}

/** Smallest size an item can be resized to. */
export const MIN_W = 30, MIN_H = 20;
/** Text put on the system clipboard so a later paste knows our own copied items are waiting. */
export const CLIP_MARK = "ideas-board-clip:";
/** Copied items, shared by every open board so you can copy on one board and paste on another. */
export const shared: { clipboard: { items: BoardItem[]; connectors: Connector[]; cut: boolean } | null } = { clipboard: null };
/** First-page pictures of PDFs, made once per file. */
export const pdfThumbs = new Map<string, string>();
export const badImages = new Set<string>(); // pictures that failed to load: skipped from now on
/** Whether an item shows text that the font settings change (pictures, videos, sketches and group borders don't). */
export function hasText(i: BoardItem): boolean {
	return !["sketch", "photo", "video", "group"].includes(i.type);
}
/** Item types that show a file from the vault. */
export const MEDIA = new Set(["photo", "video", "audio", "pdf"]);

/** What the pointer is doing between pointerdown and pointerup. */
export type Drag =
	| { kind: "pan"; sx: number; sy: number; px: number; py: number }
	| { kind: "move"; sx: number; sy: number; start: Map<string, { x: number; y: number }>; moved: boolean; lead: string; bends?: Map<string, { x: number; y: number }[]>;
		/** Group boxes before the drag, and the items carried along because their group is moving. */
		groups?: Map<string, Rect>; carried?: Set<string>; dropGroup?: string | null }
	| { kind: "resize"; id: string; sx: number; sy: number; w: number; h: number; moved: boolean }
	| { kind: "rotate"; id: string; sx: number; sy: number; r0: number; a0: number; moved: boolean }
	| { kind: "pic"; id: string; sx: number; sy: number; x: number; y: number; moved: boolean }
	| { kind: "picsize"; id: string; sx: number; sy: number; w: number; moved: boolean }
	| { kind: "marquee"; sx: number; sy: number; bx: number; by: number; base: Set<string>; moved: boolean }
	| { kind: "connend"; conn: string; end: "from" | "to"; sx: number; sy: number; moved: boolean }
	| { kind: "connnode"; conn: string; index: number; sx: number; sy: number; moved: boolean };

export abstract class CanvasBase {
	// ---------- implemented in later parts ----------
	/** Rebuild every item and line from the board data (render.ts). */
	abstract render(): void;
	/** Save any text being typed into an item and leave edit mode (actions.ts). */
	abstract finishEdit(): void;
	/** Attach all mouse, keyboard and drop listeners (input.ts). */
	protected abstract bind(): void;

	el: HTMLElement;
	protected world: HTMLElement;
	protected boardEl: HTMLElement;
	protected itemsEl!: HTMLElement;
	protected linesSvg!: SVGSVGElement;
	protected marqueeEl: HTMLElement | null = null;
	zoom = 1;
	panX = 40;
	panY = 40;
	selected = new Set<string>();
	selectedConn: string | null = null;
	protected editing: string | null = null;
	protected editFocus: string | null = null;
	protected picEditing: string | null = null;
	protected spaceDown = false;
	protected drag: Drag | null = null;
	protected itemEls = new Map<string, HTMLElement>();
	protected hoverTarget: string | null = null;
	protected disposed = false;

	constructor(protected host: CanvasHost, parent: HTMLElement, public board: Board) {
		this.el = parent.createDiv({ cls: "ib-viewport", attr: { tabindex: "0" } });
		this.world = this.el.createDiv({ cls: "ib-world" });
		this.boardEl = this.world.createDiv({ cls: "ib-board" });
		const vs = host.viewState(board.id);
		if (vs) { this.zoom = vs.zoom; this.panX = vs.panX; this.panY = vs.panY; }
		this.bind();
		this.render();
		if (!vs) window.requestAnimationFrame(() => this.fitAll());
	}

	/** The Obsidian app, via the hosting view. */
	get app() { return this.host.app; }

	/** Remove the canvas from the page, remembering zoom and scroll for next time. */
	dispose() {
		this.finishEdit();
		this.disposed = true;
		this.host.saveViewState(this.board.id, { zoom: this.zoom, panX: this.panX, panY: this.panY });
		this.el.remove();
	}

	// ---------- coordinates ----------
	toBoard(cx: number, cy: number) {
		const r = this.el.getBoundingClientRect();
		return { x: (cx - r.left - this.panX) / this.zoom, y: (cy - r.top - this.panY) / this.zoom };
	}
	/** Move/zoom the board on screen without telling the view (used while dragging). */
	protected applyTransformOnly() {
		this.world.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
		this.el.style.setProperty("--ib-handle-scale", String(Math.min(3, Math.max(0.5, 1 / this.zoom))));
	}
	/** Move/zoom the board on screen and save the new view position. */
	protected applyTransform() {
		this.applyTransformOnly();
		this.host.saveViewState(this.board.id, { zoom: this.zoom, panX: this.panX, panY: this.panY });
		this.host.selectionChanged();
	}
	/** Zoom to `z`, keeping the screen point (cx, cy) still if given. */
	setZoom(z: number, cx?: number, cy?: number) {
		z = Math.min(4, Math.max(0.1, z));
		const r = this.el.getBoundingClientRect();
		const ax = cx === undefined ? r.width / 2 : cx - r.left;
		const ay = cy === undefined ? r.height / 2 : cy - r.top;
		const bx = (ax - this.panX) / this.zoom, by = (ay - this.panY) / this.zoom;
		this.zoom = z;
		this.panX = ax - bx * z;
		this.panY = ay - by * z;
		this.applyTransform();
	}
	/** Zoom and scroll so the whole board fits in the window. */
	fitAll() {
		const r = this.el.getBoundingClientRect();
		if (r.width < 10 || r.height < 10) return;
		const pad = 30;
		const z = Math.min((r.width - pad * 2) / this.board.width, (r.height - pad * 2) / this.board.height, 4);
		this.zoom = Math.max(0.1, z);
		this.panX = (r.width - this.board.width * this.zoom) / 2;
		this.panY = (r.height - this.board.height * this.zoom) / 2;
		this.applyTransform();
	}
	/** Scroll so an item is in the middle of the window, and select it. */
	centreOn(id: string) {
		const it = this.item(id);
		if (!it) return;
		const r = this.el.getBoundingClientRect();
		if (this.zoom < 0.6) this.zoom = 1;
		this.panX = r.width / 2 - (it.x + it.w / 2) * this.zoom;
		this.panY = r.height / 2 - (it.y + it.h / 2) * this.zoom;
		this.applyTransform();
		this.selected = new Set([id]);
		this.render();
		const el = this.itemEls.get(id);
		if (el) { el.addClass("ib-flash"); window.setTimeout(() => el.removeClass("ib-flash"), 1800); }
	}

	// ---------- model helpers ----------
	item(id: string | null | undefined): BoardItem | undefined {
		return id ? this.board.items.find((i) => i.id === id) : undefined;
	}
	/** Find a connector line by id. */
	conn(id: string | null | undefined): Connector | undefined {
		return id ? this.board.connectors.find((c) => c.id === id) : undefined;
	}
	/** The items currently selected. */
	selectedItems(): BoardItem[] {
		const order = [...this.selected];
		return this.board.items.filter((i) => this.selected.has(i.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
	}
	/** Record the board as it is now, so the next change can be undone. */
	snapshot() {
		const h = this.host.history(this.board.id);
		h.undo.push(JSON.stringify(this.boardState()));
		if (h.undo.length > 100) h.undo.shift();
		h.redo.length = 0;
	}
	/** Everything about the board that undo needs to restore. */
	protected boardState() {
		const { items, connectors, width, height, background, grid, arrange, showNoteLinks } = this.board;
		return { items, connectors, width, height, background, grid, arrange, showNoteLinks };
	}
	/** Put the board back to a state recorded by snapshot(). */
	protected restore(json: string) {
		Object.assign(this.board, JSON.parse(json));
		this.selected = new Set([...this.selected].filter((id) => this.item(id)));
		if (!this.conn(this.selectedConn)) this.selectedConn = null;
		this.commit();
	}
	/** Undo the last change (Cmd/Ctrl+Z). */
	undo() {
		const h = this.host.history(this.board.id);
		const s = h.undo.pop();
		if (!s) return;
		h.redo.push(JSON.stringify(this.boardState()));
		this.restore(s);
	}
	/** Redo the last undone change (Shift+Cmd+Z, or Ctrl+Y). */
	redo() {
		const h = this.host.history(this.board.id);
		const s = h.redo.pop();
		if (!s) return;
		h.undo.push(JSON.stringify(this.boardState()));
		this.restore(s);
	}
	/** Save the board and redraw it after a change. */
	commit() {
		fitGroups(this.board); // group containers follow their members
		this.host.store.changed(this.board);
		this.render();
	}
	/** Round a coordinate to the grid when "Snap to grid" is on. */
	protected snap(v: number): number {
		const g = this.board.grid;
		return g.snap ? Math.round(v / g.size) * g.size : Math.round(v);
	}
	/** Keep an item inside the board and no smaller than the minimum size. */
	protected clampItem(it: BoardItem) {
		it.x = Math.max(0, Math.min(this.board.width - Math.min(it.w, this.board.width), it.x));
		it.y = Math.max(0, Math.min(this.board.height - Math.min(it.h, this.board.height), it.y));
	}
	/** The note a post-it is linked to, if it still exists. */
	noteFile(it: PostIt): TFile | null {
		if (!it.notePath) return null;
		const f = this.app.vault.getAbstractFileByPath(it.notePath);
		return f instanceof TFile ? f : null;
	}
	/** Find an empty place on the board for an item of the given size. */
	freeSpot(w: number, h: number, x = 20, y = 20) {
		const step = Math.max(this.board.grid.size, 20);
		const hit = (px: number, py: number) => this.board.items.some((o) => px < o.x + o.w && px + w > o.x && py < o.y + o.h && py + h > o.y);
		for (let yy = y; yy + h <= this.board.height; yy += step)
			for (let xx = yy === y ? x : 20; xx + w <= this.board.width; xx += step)
				if (!hit(xx, yy)) return { x: xx, y: yy };
		return { x, y };
	}
	/** The top-most item under a board point, ignoring `exclude`. */
	protected itemAt(p: { x: number; y: number }, exclude?: string | null): BoardItem | undefined {
		for (let i = this.board.items.length - 1; i >= 0; i--) {
			const it = this.board.items[i];
			if (it.type === "group") continue; // a group's empty middle isn't a target
			if (it.id !== exclude && p.x >= it.x && p.x <= it.x + it.w && p.y >= it.y && p.y <= it.y + it.h) return it;
		}
		return undefined;
	}
}
