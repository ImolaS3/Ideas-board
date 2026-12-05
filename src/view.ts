/**
 * The Ideas Board view (one Obsidian tab): board tabs along the top, a toolbar, the item palette,
 * the board canvas (see canvas/), and a two-line status bar. With no board open it shows the home page.
 */
import { ItemView, Menu, Notice, Platform, WorkspaceLeaf } from "obsidian";
import { icon as setIcon } from "./icon";
import type IdeasBoardPlugin from "./main";
import { Board, PostIt } from "./types";
import { BoardCanvas } from "./canvas/input";
import { CanvasHost } from "./canvas/state";
import { ConfirmModal, TextPromptModal } from "./modals";
import { ApplySchemeModal } from "./schemeModal";
import { SHAPES, lineTypeName, shapeIcon } from "./shapes";
import { NumbersModal } from "./media";

export const VIEW_TYPE = "ideas-board-view";

/**
 * Colour a board's tab with the board's background colour, so boards can be colour-coded.
 * The text turns dark or light, whichever reads better on that colour.
 * Tabs are redrawn whenever a board changes, so a new background colour shows straight away.
 */
export function paintTab(tab: HTMLElement, colour: string | undefined) {
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((colour ?? "").trim());
	if (!m) return;
	let hex = m[1];
	if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
	const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
	// relative luminance (WCAG): bright colours get dark text, dark colours get white text
	const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
	const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
	tab.addClass("has-colour");
	tab.style.setProperty("--ib-tab-bg", "#" + hex);
	tab.style.setProperty("--ib-tab-fg", lum > 0.18 ? "#1e1e1e" : "#ffffff");
}

/** Items in the "Board items" palette on the left. */
const PALETTE: { id: string; name: string; icon: string; tip: string }[] = [
	{ id: "postit", name: "Post-it", icon: "sticky-note", tip: "A post-it linked to one of your notes" },
	{ id: "task", name: "Task", icon: "list-checks", tip: "A tick list: press Enter for a new line" },
	{ id: "card", name: "Card", icon: "notebook-text|notebook|book", tip: "An index card: blank, ruled, dots or squares" },
	{ id: "sketch", name: "Sketch", icon: "pen-tool|pencil", tip: "Draw with your mouse or pen" },
	{ id: "photo", name: "Photo", icon: "image", tip: "A picture from your vault or your computer" },
	{ id: "video", name: "Video", icon: "clapperboard|video", tip: "A video: from a file, your recordings folder, or record now" },
	{ id: "audio", name: "Audio", icon: "music", tip: "A sound file, or record now" },
	{ id: "pdf", name: "PDF", icon: "file-text", tip: "A PDF, showing its first page" },
	{ id: "link", name: "Link preview", icon: "globe", tip: "A web page with its title and picture" },
	{ id: "connector", name: "Connector", icon: "spline|waypoints|git-commit-horizontal", tip: "A line joining two items" },
	{ id: "arrow", name: "Arrow", icon: "move-right", tip: "A line with an arrowhead" },
	{ id: "group", name: "Group", icon: "box-select|square-dashed|group", tip: "A border around items. Select items first to put them in it, or drop it and drag items in" },
];

/** The Ideas Board tab: board tabs, toolbar, palette, canvas and status bar, or the home page. */
export class IdeasBoardView extends ItemView implements CanvasHost {
	private tabsEl!: HTMLElement;
	private toolbarEl!: HTMLElement;
	private mainEl!: HTMLElement;
	private statusEl!: HTMLElement;
	canvas: BoardCanvas | null = null;
	private histories = new Map<string, { undo: string[]; redo: string[] }>();
	private views = new Map<string, { zoom: number; panX: number; panY: number }>();
	private collapsed = new Set<string>();
	private homeSelected: string | null = null;
	private unsub: (() => void) | null = null;
	private statusFrame = 0;

	constructor(leaf: WorkspaceLeaf, private plugin: IdeasBoardPlugin) {
		super(leaf);
	}
	/** Obsidian view type id. */
	getViewType() { return VIEW_TYPE; }
	/** Tab title. */
	getDisplayText() { return "Ideas Board"; }
	/** Tab icon. */
	getIcon() { return "sticky-note"; }

	/** All boards. */
	get store() { return this.plugin.store; }
	/** Note picture cache. */
	get images() { return this.plugin.images; }
	/** Plugin settings. */
	get settings() { return this.plugin.settings; }

	/** Build the view when the tab opens. */
	async onOpen() {
		const root = this.contentEl;
		root.empty();
		root.addClass("ib-app");
		this.tabsEl = root.createDiv({ cls: "ib-tabs" });
		this.toolbarEl = root.createDiv({ cls: "ib-toolbar" });
		this.mainEl = root.createDiv({ cls: "ib-main" });
		this.statusEl = root.createDiv({ cls: "ib-status" });
		// Undo / redo work whenever this board is the active tab, even if the board itself lost keyboard focus
		// (for example after a pop-up closes or after using the toolbar or status bar).
		this.registerDomEvent(this.app.workspace.containerEl.ownerDocument, "keydown", (e: KeyboardEvent) => this.globalKey(e));
		if (!this.store.loaded) await this.store.load();
		// drop tabs for boards that no longer exist
		this.settings.openTabs = this.settings.openTabs.filter((id) => this.store.get(id));
		if (this.settings.activeTab && !this.store.get(this.settings.activeTab)) this.settings.activeTab = null;
		this.unsub = this.store.onChange((id) => this.storeChanged(id));
		this.show(this.settings.activeTab);
		this.registerEvent(this.app.workspace.on("resize", () => this.avoidObsidianStatusBar()));
		const sbEl = document.querySelector<HTMLElement>(".status-bar");
		if (sbEl && typeof ResizeObserver !== "undefined") {
			const ro = new ResizeObserver(() => this.avoidObsidianStatusBar());
			ro.observe(sbEl);
			this.register(() => ro.disconnect());
		}
		this.registerEvent(this.app.metadataCache.on("changed", (f) => {
			this.images.invalidate(f.path);
			if (this.canvas?.board.items.some((i) => i.type === "postit" && i.notePath === f.path)) this.canvas.render();
		}));
	}

	/** Save and tidy up when the tab closes. */
	async onClose() {
		this.unsub?.();
		this.canvas?.dispose();
		this.canvas = null;
		await this.store.flush();
	}

	/** Boards changed elsewhere (e.g. renamed): refresh tabs and the home page. */
	private storeChanged(id: string | null) {
		if (id === null || !this.canvas) {
			if (!this.canvas) this.renderHomeIfShown();
			this.renderTabs();
			return;
		}
		if (this.canvas && id !== this.canvas.board.id) return;
		this.renderTabs();
	}
	/** Redraw the home page if it is showing. */
	private renderHomeIfShown() {
		if (!this.canvas && this.mainEl) this.renderHome();
	}

	// ---------- switching ----------
	show(boardId: string | null, focusItem?: string) {
		this.canvas?.dispose();
		this.canvas = null;
		this.mainEl.empty();
		const b = this.store.get(boardId);
		if (b && !this.settings.openTabs.includes(b.id)) this.settings.openTabs.push(b.id);
		this.settings.activeTab = b ? b.id : null;
		void this.plugin.saveSettings();
		if (!b) {
			this.toolbarEl.hide();
			this.statusEl.hide();
			this.renderTabs();
			this.renderHome();
			return;
		}
		this.toolbarEl.show();
		this.statusEl.show();
		this.renderPalette();
		this.canvas = new BoardCanvas(this, this.mainEl, b);
		this.renderToolbar();
		this.renderTabs();
		this.selectionChanged();
		if (focusItem) window.setTimeout(() => this.canvas?.centreOn(focusItem), 50);
		window.setTimeout(() => this.canvas?.el.focus({ preventScroll: true }), 0);
	}

	/** Undo / redo whenever this tab is active, even if the board lost keyboard focus. */
	private globalKey(e: KeyboardEvent) {
		const c = this.canvas;
		if (!c || e.defaultPrevented || !this.contentEl.isConnected || !this.contentEl.offsetParent && !this.contentEl.getClientRects().length) return;
		const mod = Platform.isMacOS ? e.metaKey : e.ctrlKey;
		const k = e.key.toLowerCase();
		if (!mod || (k !== "z" && k !== "y")) return;
		const t = e.target as HTMLElement | null;
		if (t && (c.el.contains(t) || t.closest("input, textarea, select, [contenteditable='true'], .modal, .menu"))) return;
		if (this.contentEl.ownerDocument.querySelector(".modal-container, .modal")) return;
		if (this.app.workspace.getActiveViewOfType(IdeasBoardView) !== this) return;
		e.preventDefault();
		if (k === "y" || e.shiftKey) c.redo(); else c.undo();
		c.el.focus({ preventScroll: true });
	}

	/** Show a board (opening a tab for it), optionally centred on an item. */
	openBoard(id: string, focusItem?: string) {
		this.show(id, focusItem);
	}

	/** Close a board's tab (the board itself is kept). */
	closeTab(id: string) {
		const i = this.settings.openTabs.indexOf(id);
		if (i < 0) return;
		this.settings.openTabs.splice(i, 1);
		if (this.settings.activeTab === id) {
			const next = this.settings.openTabs[Math.min(i, this.settings.openTabs.length - 1)] ?? null;
			this.show(next);
		} else {
			void this.plugin.saveSettings();
			this.renderTabs();
		}
	}

	/** Ask for a name, create a board, then call `fn` with it. */
	newBoardThen(fn: (b: Board) => void) {
		new TextPromptModal(this.app, "New board", "", "Create", async (name) => {
			const b = await this.store.create(name, this.plugin.nextColour("board"));
			fn(b);
		}).open();
	}
	/** Ask for a new name for a board. */
	renameBoard(id: string) {
		const b = this.store.get(id);
		if (!b) return;
		new TextPromptModal(this.app, "Rename board", b.name, "Rename", async (name) => {
			await this.store.rename(id, name);
			this.renderTabs();
			if (!this.canvas) this.renderHome();
			this.selectionChanged();
		}).open();
	}
	/** Ask, then delete a board. */
	deleteBoard(id: string) {
		const b = this.store.get(id);
		if (!b) return;
		new ConfirmModal(this.app, "Delete board", `Delete the board "${b.name}" and its ${b.items.length} item(s)? Your notes are not deleted; only the board and the items on it are.`, "Delete board", async () => {
			const wasOpen = this.settings.openTabs.includes(id);
			this.settings.openTabs = this.settings.openTabs.filter((x) => x !== id);
			if (this.settings.activeTab === id) this.settings.activeTab = null;
			await this.store.remove(id);
			void this.plugin.saveSettings();
			if (wasOpen) this.show(this.settings.activeTab); else this.renderHome();
			new Notice(`Deleted the board "${b.name}".`);
		}, true).open();
	}

	// ---------- tabs ----------
	private renderTabs() {
		const el = this.tabsEl;
		el.empty();
		const home = el.createDiv({ cls: "ib-tab ib-tab-home" + (this.canvas ? "" : " is-active"), attr: { "aria-label": "Home: all boards" } });
		setIcon(home.createSpan({ cls: "ib-tab-icon" }), "layout-grid|grid-2x2|home");
		home.createSpan({ cls: "ib-tab-name", text: "Home" });
		home.addEventListener("click", () => this.show(null));
		home.addEventListener("contextmenu", (e) => this.tabMenu(e, null));

		for (const id of this.settings.openTabs) {
			const b = this.store.get(id);
			if (!b) continue;
			const t = el.createDiv({ cls: "ib-tab" + (this.canvas?.board.id === id ? " is-active" : ""), attr: { draggable: "true" } });
			t.dataset.board = id;
			paintTab(t, b.background.color);
			t.createSpan({ cls: "ib-tab-name", text: b.name });
			const x = t.createSpan({ cls: "ib-tab-close", attr: { "aria-label": "Close tab" } });
			setIcon(x, "x");
			x.addEventListener("click", (e) => { e.stopPropagation(); this.closeTab(id); });
			t.addEventListener("click", () => { if (this.canvas?.board.id !== id) this.show(id); });
			t.addEventListener("auxclick", (e) => { if (e.button === 1) this.closeTab(id); });
			t.addEventListener("contextmenu", (e) => this.tabMenu(e, id));
			t.addEventListener("dragstart", (e) => { e.dataTransfer?.setData("text/x-ideas-board-tab", id); t.addClass("is-moving"); });
			t.addEventListener("dragend", () => t.removeClass("is-moving"));
			t.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("text/x-ideas-board-tab")) { e.preventDefault(); t.addClass("is-drop-target"); } });
			t.addEventListener("dragleave", () => t.removeClass("is-drop-target"));
			t.addEventListener("drop", (e) => {
				t.removeClass("is-drop-target");
				const from = e.dataTransfer?.getData("text/x-ideas-board-tab");
				if (!from || from === id) return;
				e.preventDefault();
				const tabs = this.settings.openTabs.filter((x) => x !== from);
				tabs.splice(tabs.indexOf(id), 0, from);
				this.settings.openTabs = tabs;
				void this.plugin.saveSettings();
				this.renderTabs();
			});
		}
		const plus = el.createDiv({ cls: "ib-tab-new", attr: { "aria-label": "New board" } });
		setIcon(plus, "plus");
		plus.addEventListener("click", () => this.newBoardThen((b) => this.show(b.id)));
		el.addEventListener("contextmenu", (e) => { if (e.target === el) this.tabMenu(e, null); });
	}

	/** Right-click menu for a board tab. */
	private tabMenu(e: MouseEvent, id: string | null) {
		e.preventDefault();
		e.stopPropagation();
		const m = new Menu();
		m.addItem((i) => i.setTitle("New board…").setIcon("plus").onClick(() => this.newBoardThen((b) => this.show(b.id))));
		m.addItem((i) => i.setTitle("Open board…").setIcon("folder-open").onClick(() => this.show(null)));
		if (id) {
			m.addItem((i) => i.setTitle("Rename board…").setIcon("pencil").onClick(() => this.renameBoard(id)));
			m.addItem((i) => i.setTitle("Close tab").setIcon("x").onClick(() => this.closeTab(id)));
		}
		m.showAtMouseEvent(e);
	}

	/** Which board tab is at a screen point (for dragging items onto tabs). */
	tabAt(x: number, y: number): string | null {
		for (const el of Array.from(this.tabsEl.querySelectorAll<HTMLElement>(".ib-tab[data-board]"))) {
			const r = el.getBoundingClientRect();
			if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return el.dataset.board!;
		}
		return null;
	}
	/** Highlight the tab items are being dragged onto. */
	highlightTab(id: string | null) {
		this.tabsEl.querySelectorAll<HTMLElement>(".ib-tab[data-board]").forEach((el) => el.toggleClass("is-drop-target", el.dataset.board === id));
	}

	// ---------- home ----------
	private renderHome() {
		const main = this.mainEl;
		main.empty();
		const home = main.createDiv({ cls: "ib-home" });
		const head = home.createDiv({ cls: "ib-home-head" });
		head.createEl("h2", { text: "Your boards" });
		head.createDiv({ cls: "ib-home-help", text: "Double-click a board to open it. Right-click for more options." });
		const grid = home.createDiv({ cls: "ib-home-grid" });
		for (const b of this.store.sorted()) {
			const card = grid.createDiv({ cls: "ib-thumb" + (this.homeSelected === b.id ? " is-selected" : "") });
			const pic = card.createDiv({ cls: "ib-thumb-pic" });
			this.drawThumb(pic, b);
			card.createDiv({ cls: "ib-thumb-name", text: b.name });
			card.createDiv({ cls: "ib-thumb-meta", text: `${b.items.length} item${b.items.length === 1 ? "" : "s"}` });
			card.addEventListener("click", () => { this.homeSelected = b.id; grid.querySelectorAll(".ib-thumb").forEach((x) => x.removeClass("is-selected")); card.addClass("is-selected"); });
			card.addEventListener("dblclick", () => this.show(b.id));
			card.addEventListener("contextmenu", (e) => {
				e.preventDefault();
				const m = new Menu();
				m.addItem((i) => i.setTitle("Open").setIcon("folder-open").onClick(() => this.show(b.id)));
				m.addItem((i) => i.setTitle("Rename board…").setIcon("pencil").onClick(() => this.renameBoard(b.id)));
				m.addItem((i) => i.setTitle("Delete board…").setIcon("trash-2").onClick(() => this.deleteBoard(b.id)));
				m.addSeparator();
				m.addItem((i) => i.setTitle("New board…").setIcon("plus").onClick(() => this.newBoardThen((nb) => this.show(nb.id))));
				m.showAtMouseEvent(e);
			});
		}
		const add = grid.createDiv({ cls: "ib-thumb ib-thumb-new" });
		const ap = add.createDiv({ cls: "ib-thumb-pic" });
		setIcon(ap, "plus");
		add.createDiv({ cls: "ib-thumb-name", text: "New board" });
		add.addEventListener("click", () => this.newBoardThen((b) => this.show(b.id)));
		home.addEventListener("contextmenu", (e) => {
			if ((e.target as HTMLElement).closest(".ib-thumb")) return;
			e.preventDefault();
			const m = new Menu();
			m.addItem((i) => i.setTitle("New board…").setIcon("plus").onClick(() => this.newBoardThen((b) => this.show(b.id))));
			m.showAtMouseEvent(e);
		});
	}

	/** Small preview of a board for the home page. */
	private drawThumb(el: HTMLElement, b: Board) {
		const W = 200, H = 130;
		const k = Math.min(W / b.width, H / b.height);
		const mini = el.createDiv({ cls: "ib-thumb-board" });
		mini.style.width = b.width * k + "px";
		mini.style.height = b.height * k + "px";
		mini.style.backgroundColor = b.background.color;
		if (b.background.kind === "image" && b.background.image) {
			const src = this.images.src(b.background.image);
			if (src) {
				mini.style.backgroundImage = `url("${src}")`;
				mini.style.backgroundSize = b.background.mode === "stretch" ? "100% 100%" : `${Math.max(8, 200 * k)}px auto`;
			}
		}
		for (const it of b.items) {
			const r = mini.createDiv({ cls: "ib-thumb-item" });
			r.style.left = it.x * k + "px";
			r.style.top = it.y * k + "px";
			r.style.width = Math.max(2, it.w * k) + "px";
			r.style.height = Math.max(2, it.h * k) + "px";
			r.style.background = it.style.fill;
			if (it.rotation) r.style.transform = `rotate(${it.rotation}deg)`;
		}
	}

	// ---------- palette ----------
	private renderPalette() {
		const pal = this.mainEl.createDiv({ cls: "ib-palette" });
		const section = (key: string, title: string, fill: (body: HTMLElement) => void) => {
			const sec = pal.createDiv({ cls: "ib-pal-section" + (this.collapsed.has(key) ? " is-collapsed" : "") });
			const head = sec.createDiv({ cls: "ib-pal-head" });
			head.createSpan({ text: title });
			setIcon(head.createSpan({ cls: "ib-pal-chevron" }), "chevron-down");
			head.addEventListener("click", () => {
				if (this.collapsed.has(key)) this.collapsed.delete(key); else this.collapsed.add(key);
				sec.toggleClass("is-collapsed", this.collapsed.has(key));
			});
			fill(sec.createDiv({ cls: "ib-pal-body" }));
		};
		const tile = (body: HTMLElement, kind: string, name: string, tip: string, iconFn: (el: HTMLElement) => void) => {
			const t = body.createDiv({ cls: "ib-pal-tile", attr: { draggable: "true", "aria-label": `${tip}. Drag onto the board, or double-click.` } });
			iconFn(t.createDiv({ cls: "ib-pal-icon" }));
			t.createDiv({ cls: "ib-pal-name", text: name });
			t.addEventListener("dragstart", (e) => { e.dataTransfer?.setData("text/x-ideas-board", kind); if (e.dataTransfer) e.dataTransfer.effectAllowed = "copy"; });
			t.addEventListener("dblclick", () => {
				const c = this.canvas;
				if (!c) return;
				const ns = this.settings.newItemSize;
				const spot = c.freeSpot(ns.w, ns.h);
				c.addFromPalette(kind, spot.x + ns.w / 2, spot.y + ns.h / 2);
			});
		};
		section("items", "Board items", (body) => {
			for (const p of PALETTE) tile(body, p.id, p.name, p.tip, (el) => setIcon(el, p.icon));
		});
		section("shapes", "Basic shapes", (body) => {
			for (const sh of SHAPES) tile(body, `shape:${sh.kind}`, sh.name, sh.name, (el) => el.appendChild(shapeIcon(sh.kind)));
		});
	}

	// ---------- toolbar ----------
	private renderToolbar() {
		const tb = this.toolbarEl;
		tb.empty();
		const btn = (icon: string, label: string, fn: () => void, active?: boolean) => {
			const b = tb.createDiv({ cls: "ib-tool" + (active ? " is-on" : ""), attr: { "aria-label": label } });
			setIcon(b, icon);
			b.addEventListener("click", () => { fn(); this.renderToolbar(); this.canvas?.el.focus({ preventScroll: true }); });
			return b;
		};
		const sep = () => tb.createDiv({ cls: "ib-tool-sep" });
		const c = this.canvas;
		if (!c) return;
		const modKey = Platform.isMacOS ? "Cmd" : "Ctrl";
		btn("undo-2|undo", `Undo (${modKey}+Z)`, () => c.undo());
		btn("redo-2|redo", Platform.isMacOS ? "Redo (Shift+Cmd+Z)" : "Redo (Ctrl+Y)", () => c.redo());
		sep();
		btn("palette", "Style of selected items", () => c.openStyle(c.selectedItems()));
		btn("rotate-cw", "Rotate selected 90°", () => c.selected.size && c.rotate([...c.selected]));
		btn("arrow-right-left", "Move selected to another board", () => c.selected.size && c.pickMoveTarget([...c.selected]));
		btn("trash-2", "Delete selected", () => c.selectedConn ? c.deleteConnector(c.selectedConn) : c.deleteItems([...c.selected]));
		sep();
		const ar = tb.createDiv({ cls: "ib-tool", attr: { "aria-label": "Align, space out, same size, auto-arrange" } });
		setIcon(ar, "layout-grid|align-start-vertical");
		ar.createSpan({ cls: "ib-tool-label", text: "Arrange" });
		ar.addEventListener("click", (e) => { const m = new Menu(); c.arrangeMenu(m); m.showAtMouseEvent(e); });
		const nl = btn("waypoints|share-2", "Show dotted lines between post-its whose notes link to each other", () => c.toggleNoteLinks(), c.board.showNoteLinks);
		nl.createSpan({ cls: "ib-tool-label", text: "Note links" });
		sep();
		const bc = btn("paintbrush|palette", "Colour boards with your colour squares, a saved palette or a rainbow", () => this.colourBoards());
		bc.createSpan({ cls: "ib-tool-label", text: "Board colours" });
		const pc = btn("sticky-note", "Colour the post-its on this board with your colour squares, a saved palette or a rainbow", () => this.colourPostIts());
		pc.createSpan({ cls: "ib-tool-label", text: "Post-it colours" });
		sep();
		const g = c.board.grid; // only for the initial state: undo replaces the grid object, so clicks read c.board.grid
		const snap = btn("magnet|grid", g.snap ? "Snap to grid: on" : "Snap to grid: off", () => { c.snapshot(); c.board.grid.snap = !c.board.grid.snap; c.commit(); }, g.snap);
		snap.createSpan({ cls: "ib-tool-label", text: "Snap" });
		const show = btn("grid-3x3|grid|hash", g.show ? "Hide grid" : "Show grid", () => { c.snapshot(); c.board.grid.show = !c.board.grid.show; c.commit(); }, g.show);
		show.createSpan({ cls: "ib-tool-label", text: "Grid" });
		btn("settings-2|settings", "Grid settings…", () => c.openGrid());
		sep();
		const ns = this.settings.newItemSize;
		const nsb = tb.createDiv({ cls: "ib-tool", attr: { "aria-label": "Size of new items you add to the board (doesn't change items already placed). Click to change." } });
		setIcon(nsb, "ruler|scaling");
		nsb.createSpan({ cls: "ib-tool-label", text: `New ${ns.w}×${ns.h} px` });
		nsb.addEventListener("click", () => new NumbersModal(this.app, "Size of new items",
			[{ name: "Width", value: ns.w, desc: "In pixels" }, { name: "Height", value: ns.h, desc: "In pixels" }], "Save", ([w, h]) => {
				this.settings.newItemSize = { w: Math.max(30, Math.round(w)), h: Math.max(20, Math.round(h)) };
				void this.plugin.saveSettings();
				this.renderToolbar();
				new Notice(`New items will be ${this.settings.newItemSize.w} × ${this.settings.newItemSize.h} pixels.`);
			}).open());
		// picture size for new post-its
		const pf = this.settings.picFit;
		const pw = tb.createDiv({ cls: "ib-tool-field", attr: { "aria-label": "Picture size on new post-its (post-its already placed don't change)" } });
		setIcon(pw.createSpan({ cls: "ib-tool-fieldicon" }), "image");
		const sel = pw.createEl("select", { cls: "dropdown ib-tool-select" });
		for (const [v, t] of [["third", "Picture: ⅓ of height"], ["height", "Picture height"], ["width", "Picture width"]] as const) sel.createEl("option", { text: t, attr: { value: v } });
		sel.value = pf.by;
		const num = pw.createEl("input", { cls: "ib-tool-num", attr: { type: "number", min: "10", max: "2000", step: "5", "aria-label": "Picture size in pixels" } });
		num.value = String(pf.size);
		const px = pw.createSpan({ cls: "ib-tool-label", text: "px" });
		const showNum = () => { const on = sel.value !== "third"; num.style.display = on ? "" : "none"; px.style.display = on ? "" : "none"; };
		showNum();
		const savePf = () => {
			const n = Math.round(Number(num.value));
			this.settings.picFit = { by: sel.value as "third" | "height" | "width", size: n >= 10 ? Math.min(2000, n) : pf.size };
			void this.plugin.saveSettings();
			showNum();
		};
		sel.addEventListener("change", () => { savePf(); if (sel.value !== "third") num.focus(); });
		num.addEventListener("change", savePf);
		num.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { savePf(); num.blur(); new Notice(`New post-its: picture ${this.settings.picFit.by} ${this.settings.picFit.size} px.`); } });
		sep();
		btn("paint-bucket|palette", "Board background…", () => c.openBackground());
		btn("maximize", "Fit all", () => c.fitAll());
	}

	// ---------- status bar ----------
	selectionChanged() {
		if (this.statusFrame) return;
		this.statusFrame = window.requestAnimationFrame(() => { this.statusFrame = 0; this.renderStatus(); });
	}
	/** Two-line status bar: the selection on top, the board underneath. */
	private renderStatus() {
		const c = this.canvas;
		const s = this.statusEl;
		if (!c || !s) return;
		const focused = s.contains(s.ownerDocument.activeElement);
		if (focused) return; // don't redraw while the user is typing a number
		s.empty();
		const b = c.board;
		const top = s.createDiv({ cls: "ib-st-line ib-st-sel" });
		const bottom = s.createDiv({ cls: "ib-st-line" });

		// ----- top line: what is selected -----
		const numIn = (parent: HTMLElement, v: number, label: string, apply: (n: number) => void, min = 0) => {
			const i = parent.createEl("input", { cls: "ib-st-num", attr: { type: "number", step: "1", min: String(min), "aria-label": label } });
			i.value = String(Math.round(v));
			const go = () => { const n = Number(i.value); if (Number.isFinite(n) && n >= min) apply(n); };
			i.addEventListener("keydown", (e) => { if (e.key === "Enter") { go(); i.blur(); } e.stopPropagation(); });
			i.addEventListener("change", go);
			i.addEventListener("blur", () => this.selectionChanged());
			return i;
		};
		const colour = (parent: HTMLElement, label: string, col: string) => {
			parent.createSpan({ cls: "ib-st-label", text: label });
			const x = parent.createSpan({ cls: "ib-st-swatch" });
			x.style.background = col;
			parent.createSpan({ cls: "ib-st-hex", text: col.toUpperCase() });
		};
		const TYPE: Record<string, string> = { postit: "Post-it", shape: "Shape", task: "Task", card: "Card", sketch: "Sketch", photo: "Photo", video: "Video", audio: "Audio", pdf: "PDF", link: "Link preview", group: "Group" };
		const sel = c.selectedItems();
		const conn = c.conn(c.selectedConn);
		if (sel.length) {
			const it = sel[0], st = it.style;
			const what = top.createDiv({ cls: "ib-st-group ib-st-name" });
			what.setText(sel.length > 1 ? `${sel.length} selected (showing the first)` : TYPE[it.type] ?? it.type);
			const edit = (fn: (x: typeof it) => void) => { c.snapshot(); for (const x of c.selectedItems()) if (!x.locked) fn(x); c.commit(); };
			const size = top.createDiv({ cls: "ib-st-group", attr: { "aria-label": "Size in pixels: type a number and press Enter" } });
			size.createSpan({ cls: "ib-st-label", text: "Size" });
			numIn(size, it.w, "Width", (n) => edit((x) => (x.w = Math.max(30, n))), 30);
			size.createSpan({ text: "×" });
			numIn(size, it.h, "Height", (n) => edit((x) => (x.h = Math.max(20, n))), 20);
			const pos = top.createDiv({ cls: "ib-st-group", attr: { "aria-label": "Position on the board (X across, Y down from the top left), in pixels" } });
			pos.createSpan({ cls: "ib-st-label", text: "X" });
			numIn(pos, it.x, "X position", (n) => edit((x) => (x.x = Math.min(n, b.width - x.w))));
			pos.createSpan({ cls: "ib-st-label", text: "Y" });
			numIn(pos, it.y, "Y position", (n) => edit((x) => (x.y = Math.min(n, b.height - x.h))));
			if (it.rotation) pos.createSpan({ text: `${it.rotation}°` });
			const fill = top.createDiv({ cls: "ib-st-group ib-st-click", attr: { "aria-label": "Click to change the style" } });
			colour(fill, "Fill", st.fill);
			if (st.opacity < 1) fill.createSpan({ cls: "ib-st-label", text: `${Math.round((1 - st.opacity) * 100)}% see-through` });
			fill.addEventListener("click", () => c.openStyle(c.selectedItems()));
			const line = top.createDiv({ cls: "ib-st-group ib-st-click", attr: { "aria-label": "Click to change the style" } });
			colour(line, "Line", st.outline);
			line.createSpan({ text: st.outlineWidth ? `${st.outlineWidth}px ${lineTypeName(st.outlineType)}` : "no outline" });
			line.addEventListener("click", () => c.openStyle(c.selectedItems()));
			const font = top.createDiv({ cls: "ib-st-group ib-st-click", attr: { "aria-label": "Click to change the style" } });
			font.createSpan({ cls: "ib-st-label", text: "Font" });
			font.createSpan({ text: `${st.font || "Default"} ${st.fontSize}px${st.bold ? " bold" : ""}${st.italic ? " italic" : ""}${st.underline ? " underline" : ""}` });
			const tc = font.createSpan({ cls: "ib-st-swatch" }); tc.style.background = st.textColor;
			font.addEventListener("click", () => c.openStyle(c.selectedItems()));
			if (it.locked) top.createDiv({ cls: "ib-st-group", text: "Locked" });
		} else if (conn) {
			top.createDiv({ cls: "ib-st-group ib-st-name", text: conn.arrows === "none" ? "Connector" : "Arrow" });
			const g = top.createDiv({ cls: "ib-st-group" });
			colour(g, "Line", conn.color);
			g.createSpan({ text: `${conn.width}px ${lineTypeName(conn.line)}` });
			const route = { straight: "Straight", curved: "Curved", elbow: "Stepped" }[conn.route];
			const heads = { none: "no arrowheads", end: "arrowhead at one end", start: "arrowhead at the other end", both: "arrowheads at both ends" }[conn.arrows];
			top.createDiv({ cls: "ib-st-group", text: `${route}, ${heads}` });
			top.createDiv({ cls: "ib-st-group ib-st-label", text: "Right-click the line to change it" });
		} else {
			top.createDiv({ cls: "ib-st-group ib-st-label", text: "Nothing selected. Click an item to see its size, position, colours and line style here." });
		}

		// ----- bottom line: the board -----
		const zoom = bottom.createDiv({ cls: "ib-st-group" });
		const zb = (icon: string, label: string, fn: () => void) => { const x = zoom.createDiv({ cls: "ib-st-btn", attr: { "aria-label": label } }); setIcon(x, icon); x.addEventListener("click", fn); };
		zb("minus", "Zoom out", () => c.setZoom(c.zoom / 1.2));
		const zin = zoom.createEl("input", { cls: "ib-st-zoom", attr: { type: "text", "aria-label": "Zoom: type a percentage, Enter to apply" } });
		zin.value = Math.round(c.zoom * 100) + "%";
		zin.addEventListener("keydown", (e) => { if (e.key === "Enter") { const n = parseFloat(zin.value); if (n > 0) c.setZoom(n / 100); zin.blur(); } e.stopPropagation(); });
		zin.addEventListener("dblclick", () => c.setZoom(1));
		zin.addEventListener("blur", () => this.selectionChanged());
		zb("plus", "Zoom in", () => c.setZoom(c.zoom * 1.2));
		const fit = zoom.createDiv({ cls: "ib-st-btn ib-st-text", text: "Fit all" });
		fit.addEventListener("click", () => c.fitAll());
		const one = zoom.createDiv({ cls: "ib-st-btn ib-st-text", text: "100%" });
		one.addEventListener("click", () => c.setZoom(1));

		const size = bottom.createDiv({ cls: "ib-st-group ib-st-board", attr: { "aria-label": "Board size in pixels" } });
		size.createSpan({ cls: "ib-st-label", text: "Board" });
		const wi = numIn(size, b.width, "Board width in pixels", () => {}, 200);
		size.createSpan({ text: "×" });
		const hi = numIn(size, b.height, "Board height in pixels", () => {}, 200);
		size.createSpan({ cls: "ib-st-label", text: "px" });
		const apply = () => c.setSize(Number(wi.value) || b.width, Number(hi.value) || b.height);
		for (const i of [wi, hi]) { i.addEventListener("change", apply); i.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); }); }

		bottom.createDiv({ cls: "ib-st-group ib-st-name", text: b.name });
		const bg = bottom.createDiv({ cls: "ib-st-group ib-st-click" });
		bg.createSpan({ cls: "ib-st-label", text: "Background" });
		if (b.background.kind === "image" && b.background.image) bg.createSpan({ text: `${b.background.image.split("/").pop()} (${b.background.mode === "tile" ? "tiled" : "stretched"})` });
		else { const x = bg.createSpan({ cls: "ib-st-swatch" }); x.style.background = b.background.color; }
		bg.addEventListener("click", () => c.openBackground());
		const grid = bottom.createDiv({ cls: "ib-st-group ib-st-click" });
		grid.createSpan({ cls: "ib-st-label", text: "Grid" });
		grid.createSpan({ text: `${b.grid.size}px${b.grid.snap ? ", snap on" : ""}` });
		grid.addEventListener("click", () => c.openGrid());
		this.renderToolbarStateOnly();
		this.avoidObsidianStatusBar();
	}
	/** Obsidian's own status bar floats over the bottom-right corner; leave room for it on whichever line it covers. */
	private avoidObsidianStatusBar() {
		const s = this.statusEl;
		if (!s) return;
		const sb = document.querySelector<HTMLElement>(".app-container .status-bar, body > .status-bar, .status-bar");
		const r = sb && sb.getClientRects().length && getComputedStyle(sb).display !== "none" ? sb.getBoundingClientRect() : null;
		s.querySelectorAll<HTMLElement>(".ib-st-line").forEach((line) => {
			let pad = 8;
			if (r && r.width > 0) {
				const a = line.getBoundingClientRect();
				if (r.top < a.bottom && r.bottom > a.top && r.left < a.right && r.right > a.left) pad = Math.ceil(a.right - r.left) + 12;
			}
			line.style.paddingRight = pad + "px";
		});
	}
	/** Update toolbar buttons that show on/off state. */
	private renderToolbarStateOnly() {
		// keep the Snap / Grid buttons showing the right state after undo etc.
		const c = this.canvas;
		if (!c) return;
		const tools = this.toolbarEl.querySelectorAll<HTMLElement>(".ib-tool");
		tools.forEach((t) => {
			const l = t.getAttr("aria-label") ?? "";
			if (l.startsWith("Snap to grid")) t.toggleClass("is-on", c.board.grid.snap);
			if (l === "Hide grid" || l === "Show grid") t.toggleClass("is-on", c.board.grid.show);
			if (l.startsWith("Show dotted lines")) t.toggleClass("is-on", c.board.showNoteLinks);
		});
	}

	// ---------- CanvasHost ----------
	postItColor() { return this.settings.postItColor; }
	/** "Board colours" button: recolour chosen boards' backgrounds. */
	colourBoards() {
		const boards = this.store.sorted();
		new ApplySchemeModal(this.app, "board", this.settings, boards.map((b) => ({ id: b.id, name: b.name, colour: b.background.color })), (plan) => {
			const c = this.canvas;
			if (c && plan.has(c.board.id)) c.snapshot(); // the open board can be undone
			for (const b of boards) {
				const col = plan.get(b.id);
				if (!col) continue;
				b.background.color = col;
				if (c && c.board.id === b.id) c.commit(); else this.store.changed(b);
			}
			this.renderTabs();
		}).open();
	}
	/** "Post-it colours" button: recolour chosen post-its on the open board. */
	colourPostIts() {
		const c = this.canvas;
		if (!c) return;
		const notes = c.board.items.filter((i): i is PostIt => i.type === "postit");
		const name = (p: PostIt, i: number) => (p.notePath ? p.notePath.split("/").pop()!.replace(/\.md$/, "") : "") || p.title || `Post-it ${i + 1} (no note)`;
		new ApplySchemeModal(this.app, "postit", this.settings, notes.map((p, i) => ({ id: p.id, name: name(p, i), colour: p.style.fill })), (plan) => {
			c.snapshot();
			for (const p of notes) { const col = plan.get(p.id); if (col) p.style.fill = col; }
			c.commit();
		}).open();
	}

	/** Colour for the next new board or post-it, following the colour scheme. */
	nextColour(kind: "board" | "postit") { return this.plugin.nextColour(kind); }
	/** Starting look of new group containers. */
	groupDefaults() { return this.settings.group; }
	/** Where added files are saved. */
	mediaFolder() { return this.settings.mediaFolder; }
	/** Where "Newest recording" looks. */
	recordingsFolder() { return this.settings.recordingsFolder; }
	/** Size for new items. */
	newItemSize() { return this.settings.newItemSize; }
	/** How big pictures on new post-its are. */
	picFit() { return this.settings.picFit; }
	/** Undo history for a board (kept while Obsidian is open). */
	history(id: string) {
		let h = this.histories.get(id);
		if (!h) { h = { undo: [], redo: [] }; this.histories.set(id, h); }
		return h;
	}
	/** Last zoom and scroll for a board. */
	viewState(id: string) { return this.views.get(id); }
	/** Remember zoom and scroll for a board. */
	saveViewState(id: string, v: { zoom: number; panX: number; panY: number }) { this.views.set(id, v); }
}
