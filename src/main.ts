/**
 * Ideas Board: an Obsidian plugin that shows your notes as post-its on corkboards.
 *
 * This file is the entry point. It loads settings, opens the Ideas Board view, and adds commands,
 * file-menu entries and the settings tab.
 */
import { App, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS, IdeasBoardSettings } from "./types";
import { BoardStore, PROPERTY } from "./store";
import { SchemeKind, normaliseScheme, takeNextColour } from "./colours";
import { groupSettings, schemeSettings } from "./settingsColours";
import { NoteImages } from "./images";
import { IdeasBoardView, VIEW_TYPE } from "./view";
import { BoardPickerModal, TextPromptModal, pickColour, setSwatchStore, trackPointer } from "./modals";
import { setNoteBrowserHooks } from "./noteBrowser";
import { newPostIt } from "./types";

/** The plugin: registers the view, commands, menus and settings. */
export default class IdeasBoardPlugin extends Plugin {
	settings!: IdeasBoardSettings;
	store!: BoardStore;
	images!: NoteImages;

	/** Set everything up when Obsidian loads the plugin. */
	async onload() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
		if (!Array.isArray(this.settings.swatches) || this.settings.swatches.length !== 12) this.settings.swatches = [...DEFAULT_SETTINGS.swatches];
		const ns = this.settings.newItemSize as any;
		if (!ns || !(ns.w >= 30) || !(ns.h >= 20)) this.settings.newItemSize = { ...DEFAULT_SETTINGS.newItemSize };
		const pf = this.settings.picFit as any;
		if (!pf || !["third", "height", "width"].includes(pf.by) || !(pf.size >= 10)) this.settings.picFit = { ...DEFAULT_SETTINGS.picFit };
		const nf = this.settings.noteFolders as any;
		this.settings.noteFolders = { ...DEFAULT_SETTINGS.noteFolders, ...(nf && typeof nf === "object" ? nf : {}) };
		for (const k of ["favourites", "recent"] as const) if (!Array.isArray(this.settings.noteFolders[k])) this.settings.noteFolders[k] = [];
		if (!this.settings.fileFolders || typeof this.settings.fileFolders !== "object") this.settings.fileFolders = {};
		// colour schemes and group defaults: fill in anything missing (older settings files lack them)
		const sc = (this.settings.schemes ?? {}) as any;
		this.settings.schemes = {
			board: normaliseScheme(sc.board, DEFAULT_SETTINGS.schemes.board),
			postit: normaliseScheme(sc.postit, DEFAULT_SETTINGS.schemes.postit),
		};
		this.settings.group = { ...DEFAULT_SETTINGS.group, ...((this.settings.group as any) ?? {}) };
		if (!/^#[0-9a-f]{6}$/i.test(this.settings.boardColor ?? "")) this.settings.boardColor = DEFAULT_SETTINGS.boardColor;
		setNoteBrowserHooks({
			get: (kind) => kind === "note" ? this.settings.noteFolders
				: (this.settings.fileFolders[kind] ??= { favourites: [], recent: [], last: "", subfolders: true }),
			save: () => this.saveSettings(),
		}, (path) => this.store.findNote(path)?.board.name ?? null);
		setSwatchStore({ get: () => this.settings.swatches, set: (l) => { this.settings.swatches = l; this.saveSettings(); } });
		this.store = new BoardStore(this.app, () => this.settings);
		this.images = new NoteImages(this.app, () => this.view()?.canvas?.render());

		this.registerView(VIEW_TYPE, (leaf) => new IdeasBoardView(leaf, this));
		this.addRibbonIcon("sticky-note", "Open Ideas Board", () => this.activate());
		this.addSettingTab(new IdeasBoardSettingTab(this.app, this));

		this.addCommand({ id: "open", name: "Open Ideas Board", callback: () => this.activate() });
		this.addCommand({
			id: "show-current-note",
			name: "Show this note on its board",
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || !this.store.findNote(f.path)) return false;
				if (!checking) this.showNote(f);
				return true;
			},
		});
		this.addCommand({
			id: "add-current-note",
			name: "Add this note to a board…",
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || f.extension !== "md" || this.store.findNote(f.path)) return false;
				if (!checking) this.addNoteToBoard(f);
				return true;
			},
		});

		this.registerObsidianProtocolHandler("ideas-board", async (p) => {
			await this.activate(p.board, p.item);
		});

		// right-click a note in the file list (or the note's ••• menu)
		// pop-ups (colour, line type) open in whichever window was clicked, including pop-out windows
		this.registerEvent(this.app.workspace.on("window-open", (_w: unknown, win: Window) => trackPointer(win.document)));
		this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
			if (!(file instanceof TFile) || file.extension !== "md") return;
			const where = this.store.loaded ? this.store.findNote(file.path) : null;
			if (where) menu.addItem((i) => i.setTitle(`Show on Ideas Board (${where.board.name})`).setIcon("sticky-note").onClick(() => this.showNote(file)));
			else menu.addItem((i) => i.setTitle("Add to Ideas Board…").setIcon("sticky-note").onClick(() => this.addNoteToBoard(file)));
		}));

		// clicking the "board" property in a note opens the board, even if Obsidian shows it as plain text
		this.registerDomEvent(document, "click", (e) => {
			const t = e.target as HTMLElement;
			const prop = t.closest?.(`.metadata-property[data-property-key="${PROPERTY}"]`);
			if (!prop || !t.closest(".metadata-property-value")) return;
			if (t.closest("a")) return; // a rendered link opens through obsidian:// itself
			const f = this.app.workspace.getActiveFile();
			if (f && this.store.findNote(f.path)) { e.preventDefault(); this.showNote(f); }
		}, { capture: true });

		this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
			if (file instanceof TFile) this.store.noteRenamed(oldPath, file.path);
		}));

		this.app.workspace.onLayoutReady(() => this.store.load());
	}

	/** Save any pending board changes when the plugin is turned off. */
	async onunload() {
		await this.store.flush();
	}

	/** The colour for the next new board or post-it, from the colour scheme in settings. */
	nextColour(kind: SchemeKind): string {
		const c = takeNextColour(this.settings, kind);
		if (this.settings.schemes[kind].mode !== "single") this.saveSettings();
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
			window.setTimeout(() => this.view()?.canvas?.askPicture(p.id), 150);
		};
		new BoardPickerModal(this.app, this.store.sorted(), (choice) => {
			if (choice === "new") new TextPromptModal(this.app, "New board", "", "Create", async (name) => place((await this.store.create(name, this.nextColour("board"))).id)).open();
			else place(choice.id);
		}, `Add "${f.basename}" to which board?`).open();
	}
}

/** Settings › Ideas Board. */
class IdeasBoardSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: IdeasBoardPlugin) {
		super(app, plugin);
	}
	/** Build the settings page. */
	display() {
		const c = this.containerEl;
		c.empty();
		const s = this.plugin.settings;
		const save = () => this.plugin.saveSettings();
		new Setting(c).setName("Boards folder").setDesc("Where board files are kept in your vault. Change this only before you make boards; existing boards aren't moved.")
			.addText((t) => t.setValue(s.boardsFolder).onChange((v) => { s.boardsFolder = v.trim() || DEFAULT_SETTINGS.boardsFolder; save(); }));
		new Setting(c).setName("Media folder").setDesc("Pictures, videos, sound files, PDFs and sketches you add from your computer or record are saved here, inside your vault.")
			.addText((t) => t.setValue(s.mediaFolder).onChange((v) => { s.mediaFolder = v.trim() || DEFAULT_SETTINGS.mediaFolder; save(); }));
		new Setting(c).setName("Recordings folder").setDesc("Optional. The folder on your computer where your screen or video recorder saves files, for example the Movies folder in your home folder. \"Newest recording\" picks the latest file from here and copies it into the media folder.")
			.addText((t) => t.setPlaceholder(Platform.isWin ? "C:\\Users\\you\\Videos" : "~/Movies").setValue(s.recordingsFolder).onChange((v) => { s.recordingsFolder = v.trim(); save(); }));
		new Setting(c).setName("New board size").setDesc("Width and height in pixels")
			.addText((t) => { t.inputEl.type = "number"; t.setValue(String(s.defaultWidth)).onChange((v) => { const n = Number(v); if (n >= 200) { s.defaultWidth = n; save(); } }); })
			.addText((t) => { t.inputEl.type = "number"; t.setValue(String(s.defaultHeight)).onChange((v) => { const n = Number(v); if (n >= 200) { s.defaultHeight = n; save(); } }); });
		new Setting(c).setName("Size of new items").setDesc("Width and height in pixels for anything you add to a board from now on. You can also change this from the toolbar.")
			.addText((t) => { t.inputEl.type = "number"; t.setValue(String(s.newItemSize.w)).onChange((v) => { const n = Number(v); if (n >= 30) { s.newItemSize = { ...s.newItemSize, w: n }; save(); } }); })
			.addText((t) => { t.inputEl.type = "number"; t.setValue(String(s.newItemSize.h)).onChange((v) => { const n = Number(v); if (n >= 20) { s.newItemSize = { ...s.newItemSize, h: n }; save(); } }); });
		new Setting(c).setName("Grid spacing for new boards").setDesc("In pixels")
			.addText((t) => { t.inputEl.type = "number"; t.setValue(String(s.defaultGrid)).onChange((v) => { const n = Number(v); if (n >= 4) { s.defaultGrid = n; save(); } }); });
		// colour schemes for new boards and post-its, then group border defaults (settingsColours.ts)
		const redraw = () => { const y = c.scrollTop; this.display(); c.scrollTop = y; };
		schemeSettings(this.app, c, s, "board", save, redraw);
		schemeSettings(this.app, c, s, "postit", save, redraw);
		groupSettings(c, s, save);
	}
}
