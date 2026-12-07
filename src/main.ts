/**
 * Ideas Board: an Obsidian plugin that shows your notes as post-its on corkboards.
 *
 * This file is the entry point. It loads settings, opens the Ideas Board view, and adds commands,
 * file-menu entries and the settings tab.
 */
import { App, Notice, Platform, Plugin, PluginSettingTab, Setting, SettingDefinitionItem, TFile, WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS, IdeasBoardSettings, normaliseBoardGroups, setTextDefaults } from "./types";
import { BoardStore, PROPERTY } from "./store";
import { SchemeKind, normaliseScheme, takeNextColour } from "./colours";
import { groupSettings, schemeSettings } from "./settingsColours";
import { fontControls } from "./fontModal";
import { NoteImages } from "./images";
import { IdeasBoardView, VIEW_TYPE } from "./view";
import { BoardPickerModal, TextPromptModal, setSwatchStore, trackPointer } from "./modals";
import { setNoteBrowserHooks } from "./noteBrowser";
import { newPostIt } from "./types";

/** The plugin: registers the view, commands, menus and settings. */
export default class IdeasBoardPlugin extends Plugin {
	settings!: IdeasBoardSettings;
	store!: BoardStore;
	images!: NoteImages;

	/** Set everything up when Obsidian loads the plugin. */
	async onload() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, (await this.loadData()) as Partial<IdeasBoardSettings> | null);
		if (!Array.isArray(this.settings.swatches) || this.settings.swatches.length !== 12) this.settings.swatches = [...DEFAULT_SETTINGS.swatches];
		const ns: IdeasBoardSettings["newItemSize"] | null = this.settings.newItemSize;
		if (!ns || !(ns.w >= 30) || !(ns.h >= 20)) this.settings.newItemSize = { ...DEFAULT_SETTINGS.newItemSize };
		const pf: IdeasBoardSettings["picFit"] | null = this.settings.picFit;
		if (!pf || !["third", "height", "width"].includes(pf.by) || !(pf.size >= 10)) this.settings.picFit = { ...DEFAULT_SETTINGS.picFit };
		const nf: IdeasBoardSettings["noteFolders"] | null = this.settings.noteFolders;
		this.settings.noteFolders = { ...DEFAULT_SETTINGS.noteFolders, ...(nf && typeof nf === "object" ? nf : {}) };
		for (const k of ["favourites", "recent"] as const) if (!Array.isArray(this.settings.noteFolders[k])) this.settings.noteFolders[k] = [];
		if (!this.settings.fileFolders || typeof this.settings.fileFolders !== "object") this.settings.fileFolders = {};
		// colour schemes and group defaults: fill in anything missing (older settings files lack them)
		const sc: Partial<IdeasBoardSettings["schemes"]> = this.settings.schemes ?? {};
		this.settings.schemes = {
			board: normaliseScheme(sc.board, DEFAULT_SETTINGS.schemes.board),
			postit: normaliseScheme(sc.postit, DEFAULT_SETTINGS.schemes.postit),
		};
		this.settings.group = { ...DEFAULT_SETTINGS.group, ...this.settings.group };
		const ar: Partial<IdeasBoardSettings["arrange"]> = this.settings.arrange ?? {};
		const gap = (v: unknown, d: number) => (typeof v === "number" && v >= 0 ? v : d);
		this.settings.arrange = { dx: gap(ar.dx, DEFAULT_SETTINGS.arrange.dx), dy: gap(ar.dy, DEFAULT_SETTINGS.arrange.dy) };
		this.settings.text = { ...DEFAULT_SETTINGS.text, ...this.settings.text };
		if (!/^#[0-9a-f]{6}$/i.test(this.settings.text.textColor)) this.settings.text.textColor = DEFAULT_SETTINGS.text.textColor;
		setTextDefaults(() => this.settings.text);
		this.settings.boardGroups = normaliseBoardGroups(this.settings.boardGroups);
		if (!this.settings.boardGroups.some((g) => g.id === this.settings.homeGroup)) this.settings.homeGroup = null;
		if (typeof this.settings.homeNav !== "boolean") this.settings.homeNav = true;
		if (!/^#[0-9a-f]{6}$/i.test(this.settings.boardColor ?? "")) this.settings.boardColor = DEFAULT_SETTINGS.boardColor;
		setNoteBrowserHooks({
			get: (kind) => kind === "note" ? this.settings.noteFolders
				: (this.settings.fileFolders[kind] ??= { favourites: [], recent: [], last: "", subfolders: true }),
			save: () => { void this.saveSettings(); },
		}, (path) => this.store.findNote(path)?.board.name ?? null);
		setSwatchStore({ get: () => this.settings.swatches, set: (l) => { this.settings.swatches = l; void this.saveSettings(); } });
		this.store = new BoardStore(this.app, () => this.settings);
		this.images = new NoteImages(this.app, () => this.view()?.canvas?.render());

		this.registerView(VIEW_TYPE, (leaf) => new IdeasBoardView(leaf, this));
		this.addRibbonIcon("sticky-note", "Open Ideas Board", () => this.activate());
		this.addSettingTab(new IdeasBoardSettingTab(this.app, this));

		this.addCommand({ id: "open", name: "Open", callback: () => this.activate() });
		this.addCommand({
			id: "show-current-note",
			name: "Show this note on its board",
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || !this.store.findNote(f.path)) return false;
				if (!checking) void this.showNote(f);
				return true;
			},
		});
		this.addCommand({
			id: "add-current-note",
			name: "Add this note to a board…",
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || f.extension !== "md" || this.store.findNote(f.path)) return false;
				if (!checking) void this.addNoteToBoard(f);
				return true;
			},
		});

		this.registerObsidianProtocolHandler("ideas-board", async (p) => {
			await this.activate(p.board, p.item);
		});

		// right-click a note in the file list (or the note's ••• menu)
		// pop-ups (colour, line type) open in whichever window was clicked, including pop-out windows
		trackPointer(this.app.workspace.containerEl.ownerDocument);
		this.registerEvent(this.app.workspace.on("window-open", (_w: unknown, win: Window) => trackPointer(win.document)));
		this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
			if (!(file instanceof TFile) || file.extension !== "md") return;
			const where = this.store.loaded ? this.store.findNote(file.path) : null;
			if (where) menu.addItem((i) => i.setTitle(`Show on Ideas Board (${where.board.name})`).setIcon("sticky-note").onClick(() => this.showNote(file)));
			else menu.addItem((i) => i.setTitle("Add to Ideas Board…").setIcon("sticky-note").onClick(() => this.addNoteToBoard(file)));
		}));

		// clicking the "board" property in a note opens the board, even if Obsidian shows it as plain text
		const mainDoc = this.app.workspace.containerEl.ownerDocument;
		this.registerDomEvent(mainDoc, "click", (e) => {
			const t = e.target as HTMLElement;
			const prop = t.closest?.(`.metadata-property[data-property-key="${PROPERTY}"]`);
			if (!prop || !t.closest(".metadata-property-value")) return;
			if (t.closest("a")) return; // a rendered link opens through obsidian:// itself
			const f = this.app.workspace.getActiveFile();
			if (f && this.store.findNote(f.path)) { e.preventDefault(); void this.showNote(f); }
		}, { capture: true });

		this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
			if (file instanceof TFile) this.store.noteRenamed(oldPath, file.path);
		}));

		this.app.workspace.onLayoutReady(() => this.store.load());
	}

	/** Save any pending board changes when the plugin is turned off. */
	onunload() {
		void this.store.flush();
	}

	/** The colour for the next new board or post-it, from the colour scheme in settings. */
	nextColour(kind: SchemeKind): string {
		const c = takeNextColour(this.settings, kind);
		if (this.settings.schemes[kind].mode !== "single") void this.saveSettings();
		return c;
	}

	/** Write the plugin settings to disk. */
	async saveSettings() {
		await this.saveData(this.settings);
	}

	/** The open Ideas Board view, if there is one. */
	view(): IdeasBoardView | null {
		const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
		return leaf && leaf.view instanceof IdeasBoardView ? leaf.view : null;
	}

	/** Open the app (only ever one copy), optionally on a board and centred on an item. */
	async activate(boardId?: string, itemId?: string) {
		if (!this.store.loaded) await this.store.load();
		let leaf: WorkspaceLeaf | undefined = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
		if (!leaf) {
			leaf = this.app.workspace.getLeaf("tab");
			await leaf.setViewState({ type: VIEW_TYPE, active: true });
		}
		await this.app.workspace.revealLeaf(leaf);
		if (boardId) {
			const v = this.view();
			if (!this.store.get(boardId)) { new Notice("Ideas Board: that board no longer exists."); return; }
			v?.openBoard(boardId, itemId);
		}
	}

	/** Open the board a note is on and centre its post-it. */
	async showNote(f: TFile) {
		if (!this.store.loaded) await this.store.load();
		const where = this.store.findNote(f.path);
		if (!where) { new Notice(`"${f.basename}" isn't on a board yet.`); return; }
		await this.activate(where.board.id, where.item.id);
	}

	/** Add a note to a board chosen by the user. */
	async addNoteToBoard(f: TFile) {
		if (!this.store.loaded) await this.store.load();
		const place = async (boardId: string) => {
			const b = this.store.get(boardId)!;
			const p = newPostIt(0, 0, this.settings.postItColor, this.settings.newItemSize);
			// next free spot, left to right, top to bottom
			const hit = (x: number, y: number) => b.items.some((o) => x < o.x + o.w && x + p.w > o.x && y < o.y + o.h && y + p.h > o.y);
			let spot = { x: 20, y: 20 };
			outer: for (let y = 20; y + p.h <= b.height; y += 20) for (let x = 20; x + p.w <= b.width; x += 20) if (!hit(x, y)) { spot = { x, y }; break outer; }
			p.x = spot.x; p.y = spot.y; p.notePath = f.path;
			p.image.fitBy = this.settings.picFit.by; p.image.fitSize = this.settings.picFit.size;
			b.items.push(p);
			this.store.changed(b);
			await this.activate(b.id, p.id);
			window.setTimeout(() => { void this.view()?.canvas?.askPicture(p.id); }, 150);
		};
		new BoardPickerModal(this.app, this.store.sorted(), (choice) => {
			if (choice === "new") new TextPromptModal(this.app, "New board", "", "Create", async (name) => place((await this.store.create(name, this.nextColour("board"))).id)).open();
			else void place(choice.id);
		}, `Add "${f.basename}" to which board?`).open();
	}
}

/** Settings › Ideas Board. */
class IdeasBoardSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: IdeasBoardPlugin) {
		super(app, plugin);
	}
	/** The settings page, as a list Obsidian draws and can search. */
	getSettingDefinitions(): SettingDefinitionItem[] {
		const s = this.plugin.settings;
		const save = () => { void this.plugin.saveSettings(); };
		const redraw = () => this.update();
		/** Add a number box that ignores values below `min`. */
		const number = (row: Setting, value: number, min: number, set: (n: number) => void) => row.addText((t) => {
			t.inputEl.type = "number";
			t.setValue(String(value)).onChange((v) => { const n = Number(v); if (n >= min) { set(n); save(); } });
		});
		return [
			{
				name: "Boards folder",
				desc: "Where board files are kept in your vault. Change this only before you make boards; existing boards aren't moved.",
				render: (row) => { row.addText((t) => t.setValue(s.boardsFolder).onChange((v) => { s.boardsFolder = v.trim() || DEFAULT_SETTINGS.boardsFolder; save(); })); },
			},
			{
				name: "Media folder",
				desc: "Pictures, videos, sound files, PDFs and sketches you add from your computer or record are saved here, inside your vault.",
				render: (row) => { row.addText((t) => t.setValue(s.mediaFolder).onChange((v) => { s.mediaFolder = v.trim() || DEFAULT_SETTINGS.mediaFolder; save(); })); },
			},
			{
				name: "Recordings folder",
				desc: "Optional. The folder on your computer where your screen or video recorder saves files, for example the Movies folder in your home folder. \"Newest recording\" picks the latest file from here and copies it into the media folder.",
				render: (row) => { row.addText((t) => t.setPlaceholder(Platform.isWin ? "C:\\Users\\you\\Videos" : "~/Movies").setValue(s.recordingsFolder).onChange((v) => { s.recordingsFolder = v.trim(); save(); })); },
			},
			{
				name: "New board size",
				desc: "Width and height in pixels",
				render: (row) => {
					number(row, s.defaultWidth, 200, (n) => (s.defaultWidth = n));
					number(row, s.defaultHeight, 200, (n) => (s.defaultHeight = n));
				},
			},
			{
				name: "Size of new items",
				desc: "Width and height in pixels for anything you add to a board from now on. You can also change this from the toolbar.",
				render: (row) => {
					number(row, s.newItemSize.w, 30, (n) => (s.newItemSize = { ...s.newItemSize, w: n }));
					number(row, s.newItemSize.h, 20, (n) => (s.newItemSize = { ...s.newItemSize, h: n }));
				},
			},
			{
				name: "Grid spacing for new boards",
				desc: "In pixels",
				render: (row) => { number(row, s.defaultGrid, 4, (n) => (s.defaultGrid = n)); },
			},
			{
				name: "Auto-arrange spacing for new boards",
				desc: "X (side to side) and Y (top to bottom) gaps in pixels. Auto-arrange also leaves the X gap at the left edge of the board and the Y gap at the top. Each board then remembers the last spacing you used on it.",
				render: (row) => {
					number(row, s.arrange.dx, 0, (n) => (s.arrange = { ...s.arrange, dx: Math.round(n) }));
					number(row, s.arrange.dy, 0, (n) => (s.arrange = { ...s.arrange, dy: Math.round(n) }));
				},
			},
			{
				type: "group",
				heading: "Text on new items",
				items: fontControls(s.text, save),
			},
			// colour schemes for new boards and post-its, then group border defaults (settingsColours.ts)
			schemeSettings(this.app, s, "board", save, redraw),
			schemeSettings(this.app, s, "postit", save, redraw),
			groupSettings(s, save),
		];
	}
}
