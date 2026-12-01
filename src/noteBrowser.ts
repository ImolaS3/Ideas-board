/**
 * A folder browser for choosing a note (or a picture, video, sound file or PDF) in a large vault:
 * favourite and recent folders, a folder tree with counts, and search within the chosen folder.
 */
import { App, Menu, Modal, TFile } from "obsidian";
import { icon as setIcon } from "./icon";

/** Folder preferences kept in the plugin's settings. */
export interface FolderPrefs {
	favourites: string[];
	recent: string[];
	last: string;
	subfolders: boolean;
	seeded?: boolean;
}
/** What the browser lists: notes, or one kind of media file. */
export type BrowseKind = "note" | "photo" | "video" | "audio" | "pdf";
/** Wording and icons for each kind of browser. */
const KIND: Record<BrowseKind, { one: string; many: string; all: string; title: string; icon: string }> = {
	note: { one: "note", many: "notes", all: "Whole vault", title: "Link to note", icon: "file-text" },
	photo: { one: "picture", many: "pictures", all: "All pictures in vault", title: "Choose a picture from your vault", icon: "image" },
	video: { one: "video", many: "videos", all: "All videos in vault", title: "Choose a video from your vault", icon: "film|video" },
	audio: { one: "sound file", many: "sound files", all: "All sound files in vault", title: "Choose a sound file from your vault", icon: "music|file-audio" },
	pdf: { one: "PDF", many: "PDFs", all: "All PDFs in vault", title: "Choose a PDF from your vault", icon: "file-text" },
};
/** Where favourite / recent folders are kept (set by the plugin at start-up). */
let prefsStore: { get: (kind: BrowseKind) => FolderPrefs; save: () => void } = {
	get: (() => { const m: Record<string, FolderPrefs> = {}; return (k: BrowseKind) => (m[k] ??= { favourites: [], recent: [], last: "", subfolders: true }); })(),
	save: () => {},
};
let whereIs: (path: string) => string | null = () => null;
/** Connect the browser to the plugin's settings and to "which board is this note on?". */
export function setNoteBrowserHooks(store: typeof prefsStore, onBoard: (path: string) => string | null) {
	prefsStore = store;
	whereIs = onBoard;
}

/** One folder in the tree, with how many matching files it holds (including subfolders). */
interface FolderNode { path: string; name: string; children: Map<string, FolderNode>; count: number }
const MAX_ROWS = 300;

/**
 * Folder browser used for "Link to note" and for choosing a picture, video, sound file or PDF from the vault.
 * "Link to note" window for big vaults: favourite and recent folders, a folder tree,
 * and the notes in the chosen folder with a search box that only searches there.
 */
export class NoteBrowserModal extends Modal {
	private folder = "";
	private query = "";
	private root!: FolderNode;
	private notes: TFile[] = [];
	private expanded = new Set<string>();
	private active = 0;
	private shown: TFile[] = [];
	private sideEl!: HTMLElement;
	private crumbEl!: HTMLElement;
	private listEl!: HTMLElement;
	private searchEl!: HTMLInputElement;
	private starEl!: HTMLElement;
	private subEl!: HTMLInputElement;

	private kind: BrowseKind;
	private exts: Set<string> | null;
	private t: (typeof KIND)[BrowseKind];

	constructor(app: App, private onPick: (f: TFile) => void, opts: { kind?: BrowseKind; exts?: Set<string>; title?: string } = {}) {
		super(app);
		this.kind = opts.kind ?? "note";
		this.exts = this.kind === "note" ? null : opts.exts ?? null;
		this.t = { ...KIND[this.kind], ...(opts.title ? { title: opts.title } : {}) };
	}

	/** Folder preferences for this kind of file. */
	private get prefs() { return prefsStore.get(this.kind); }
	/** True when choosing pictures (shows thumbnails). */
	private get isPics() { return this.kind === "photo"; }

	/** Build the browser: folder list on the left, search and results on the right. */
	onOpen() {
		this.modalEl.addClass("ib-notebrowser-wrap");
		this.titleEl.setText(this.t.title);
		if (this.kind !== "note") this.modalEl.addClass("ib-nb-files");
		this.notes = this.exts ? this.app.vault.getFiles().filter((f) => this.exts!.has(f.extension.toLowerCase())) : this.app.vault.getMarkdownFiles();
		this.buildTree();
		const last = this.prefs.last;
		this.folder = last && this.node(last) ? last : "";
		for (const p of this.ancestors(this.folder)) this.expanded.add(p);

		const c = this.contentEl;
		c.addClass("ib-notebrowser");
		this.sideEl = c.createDiv({ cls: "ib-nb-side" });
		const main = c.createDiv({ cls: "ib-nb-main" });
		const head = main.createDiv({ cls: "ib-nb-head" });
		this.crumbEl = head.createDiv({ cls: "ib-nb-crumbs" });
		this.starEl = head.createDiv({ cls: "ib-nb-star", attr: { "aria-label": "Add this folder to your favourites" } });
		this.starEl.addEventListener("click", () => this.toggleFavourite(this.folder));
		const bar = main.createDiv({ cls: "ib-nb-bar" });
		this.searchEl = bar.createEl("input", { cls: "ib-nb-search", attr: { type: "search", placeholder: `Type part of a ${this.t.one}'s name…`, spellcheck: "false" } });
		this.searchEl.addEventListener("input", () => { this.query = this.searchEl.value; this.active = 0; this.renderList(); });
		this.searchEl.addEventListener("keydown", (e) => this.onKey(e));
		const lab = bar.createEl("label", { cls: "ib-nb-sub" });
		this.subEl = lab.createEl("input", { attr: { type: "checkbox" } });
		this.subEl.checked = this.prefs.subfolders !== false;
		lab.appendText(" Include subfolders");
		this.subEl.addEventListener("change", () => { this.prefs.subfolders = this.subEl.checked; prefsStore.save(); this.renderList(); });
		this.listEl = main.createDiv({ cls: "ib-nb-list" });
		this.modalEl.addEventListener("keydown", (e) => { if (e.target !== this.searchEl && e.target !== this.subEl) this.onKey(e); });
		this.renderAll();
		window.setTimeout(() => this.searchEl.focus(), 0);
	}
	/** Clear the window when it closes. */
	onClose() { this.contentEl.empty(); }

	// ---------- folders ----------
	private buildTree() {
		this.root = { path: "", name: this.app.vault.getName?.() ?? "Vault", children: new Map(), count: 0 };
		for (const f of this.notes) {
			let n = this.root;
			n.count++;
			const parts = f.path.split("/").slice(0, -1);
			let path = "";
			for (const part of parts) {
				path = path ? `${path}/${part}` : part;
				let next = n.children.get(part);
				if (!next) { next = { path, name: part, children: new Map(), count: 0 }; n.children.set(part, next); }
				next.count++;
				n = next;
			}
		}
	}
	/** The folder at a path, or null if it holds no matching files. */
	private node(path: string): FolderNode | null {
		if (!path) return this.root;
		let n: FolderNode | undefined = this.root;
		for (const part of path.split("/")) { n = n?.children.get(part); if (!n) return null; }
		return n ?? null;
	}
	/** A folder path and all its parents, from the vault root down. */
	private ancestors(path: string): string[] {
		const out = [""];
		const parts = path ? path.split("/") : [];
		for (let i = 1; i <= parts.length; i++) out.push(parts.slice(0, i).join("/"));
		return out;
	}
	/** Star or unstar a folder. */
	private toggleFavourite(path: string) {
		const p = this.prefs;
		if (p.favourites.includes(path)) p.favourites = p.favourites.filter((x) => x !== path);
		else p.favourites = [...p.favourites, path];
		prefsStore.save();
		this.renderAll();
		this.searchEl.focus();
	}
	/** Show a folder's files. */
	private go(path: string) {
		this.folder = path;
		for (const a of this.ancestors(path)) this.expanded.add(a);
		this.active = 0;
		this.renderAll();
		this.searchEl.focus();
	}
	/** Display name of a folder. */
	private label(path: string) { return path ? path.split("/").pop()! : this.root.name; }

	// ---------- drawing ----------
	private renderAll() { this.renderSide(); this.renderHead(); this.renderList(); }

	/** Draw the left side: favourites, recent folders and the folder tree. */
	private renderSide() {
		const s = this.sideEl;
		const scroll = s.scrollTop;
		s.empty();
		const p = this.prefs;
		const folderRow = (parent: HTMLElement, path: string, icon: string, title?: string) => {
			const r = parent.createDiv({ cls: "ib-nb-folder" + (path === this.folder ? " is-active" : "") });
			setIcon(r.createSpan({ cls: "ib-nb-ficon" }), icon);
			r.createSpan({ cls: "ib-nb-fname", text: title ?? this.label(path) });
			const n = this.node(path);
			if (n) r.createSpan({ cls: "ib-nb-count", text: String(n.count) });
			r.setAttr("aria-label", path || this.t.all);
			r.addEventListener("click", () => this.go(path));
			r.addEventListener("contextmenu", (e) => this.folderMenu(e, path));
			return r;
		};
		const favs = p.favourites.filter((f) => this.node(f));
		if (this.kind !== "note") folderRow(s, "", "vault|library|folder", this.t.all).addClass("ib-nb-allrow");
		s.createDiv({ cls: "ib-nb-sec", text: "Favourite folders" });
		const nice = (f: string) => { const parts = f.split("/"); return parts.length > 1 ? `${parts[parts.length - 1]}  (${parts[parts.length - 2]})` : f; };
		if (favs.length) for (const f of favs) folderRow(s, f, "star", nice(f));
		else s.createDiv({ cls: "ib-nb-hint", text: "Click ☆ next to a folder's name to keep it here." });
		const rec = p.recent.filter((f) => this.node(f) && !favs.includes(f)).slice(0, 5);
		if (rec.length) {
			s.createDiv({ cls: "ib-nb-sec", text: "Recent folders" });
			for (const f of rec) folderRow(s, f, "history|clock", nice(f));
		}
		s.createDiv({ cls: "ib-nb-sec", text: "All folders" });
		const tree = s.createDiv({ cls: "ib-nb-tree" });
		const draw = (n: FolderNode, depth: number) => {
			const row = folderRow(tree, n.path, n.path ? "folder" : "vault|library|folder", n.path ? n.name : this.t.all);
			row.style.paddingLeft = 6 + depth * 14 + "px";
			if (n.children.size) {
				const open = this.expanded.has(n.path);
				const tw = row.createSpan({ cls: "ib-nb-twisty" });
				row.prepend(tw);
				setIcon(tw, open ? "chevron-down" : "chevron-right");
				tw.addEventListener("click", (e) => {
					e.stopPropagation();
					if (open) this.expanded.delete(n.path); else this.expanded.add(n.path);
					this.renderSide();
					this.searchEl.focus();
				});
				if (open) [...n.children.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })).forEach((ch) => draw(ch, depth + 1));
			} else row.prepend(createSpan({ cls: "ib-nb-twisty" }));
		};
		draw(this.root, 0);
		s.scrollTop = scroll;
		s.querySelector<HTMLElement>(".ib-nb-tree .is-active")?.scrollIntoView({ block: "nearest" });
	}

	/** Right-click menu for a folder. */
	private folderMenu(e: MouseEvent, path: string) {
		e.preventDefault();
		const fav = this.prefs.favourites.includes(path);
		const m = new Menu();
		m.addItem((i) => i.setTitle(fav ? "Remove from favourites" : "Add to favourites").setIcon("star").onClick(() => this.toggleFavourite(path)));
		m.showAtMouseEvent(e);
	}

	/** Draw the breadcrumb path and the favourite star. */
	private renderHead() {
		const c = this.crumbEl;
		c.empty();
		const parts = this.folder ? this.folder.split("/") : [];
		const crumb = (text: string, path: string) => {
			const b = c.createSpan({ cls: "ib-nb-crumb" + (path === this.folder ? " is-current" : ""), text });
			b.addEventListener("click", () => this.go(path));
		};
		crumb(this.t.all, "");
		parts.forEach((p, i) => { c.createSpan({ cls: "ib-nb-sep", text: "›" }); crumb(p, parts.slice(0, i + 1).join("/")); });
		const fav = this.prefs.favourites.includes(this.folder);
		this.starEl.empty();
		this.starEl.toggleClass("is-on", fav);
		this.starEl.setText(fav ? "★ Favourite" : "☆ Add to favourites");
		this.starEl.style.display = this.folder ? "" : "none";
	}

	/** Files in the current folder that match the search, best matches first. */
	private matches(): TFile[] {
		const base = this.folder ? this.folder + "/" : "";
		const sub = this.subEl?.checked !== false;
		const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
		const out: { f: TFile; score: number }[] = [];
		for (const f of this.notes) {
			if (base && !f.path.startsWith(base)) continue;
			const rest = f.path.slice(base.length);
			if (!sub && rest.includes("/")) continue;
			const hay = rest.toLowerCase();
			if (words.length && !words.every((w) => hay.includes(w))) continue;
			const name = f.basename.toLowerCase();
			const score = !words.length ? 0 : words.every((w) => name.includes(w)) ? (name.startsWith(words[0]) ? 0 : 1) : 2;
			out.push({ f, score });
		}
		out.sort((a, b) => a.score - b.score || a.f.basename.localeCompare(b.f.basename, undefined, { numeric: true, sensitivity: "base" }));
		return out.map((x) => x.f);
	}

	/** Draw the list of matching files (up to 300). */
	private renderList() {
		const l = this.listEl;
		l.empty();
		const all = this.matches();
		this.shown = all.slice(0, MAX_ROWS);
		if (this.active >= this.shown.length) this.active = Math.max(0, this.shown.length - 1);
		const base = this.folder ? this.folder + "/" : "";
		if (!all.length) {
			l.createDiv({ cls: "ib-nb-empty", text: this.query ? `No ${this.t.many} here match that. Try "${this.t.all}" or fewer letters.` : `No ${this.t.many} in this folder.` });
			return;
		}
		this.shown.forEach((f, i) => {
			const r = l.createDiv({ cls: "ib-nb-note" + (i === this.active ? " is-active" : "") });
			r.dataset.path = f.path;
			if (this.isPics) {
				const th = r.createDiv({ cls: "ib-nb-thumb" });
				const im = th.createEl("img", { attr: { src: this.app.vault.getResourcePath(f), loading: "lazy", decoding: "async", draggable: "false" } });
				im.addEventListener("error", () => { th.empty(); setIcon(th, "image"); });
			} else setIcon(r.createSpan({ cls: "ib-nb-nicon" }), this.t.icon);
			const t = r.createDiv({ cls: "ib-nb-ntext" });
			t.createDiv({ cls: "ib-nb-nname", text: this.kind === "note" ? f.basename : f.name });
			const sub = f.path.slice(base.length).split("/").slice(0, -1).join(" › ");
			if (sub) t.createDiv({ cls: "ib-nb-npath", text: sub });
			const on = this.kind === "note" ? whereIs(f.path) : null;
			if (on) r.createSpan({ cls: "ib-nb-onboard", text: `on "${on}"` });
			r.addEventListener("mouseenter", () => this.setActive(i, false));
			r.addEventListener("click", () => this.pick(f));
		});
		if (all.length > MAX_ROWS) l.createDiv({ cls: "ib-nb-more", text: `Showing ${MAX_ROWS} of ${all.length} ${this.t.many}. Type part of a name, or pick a folder, to narrow it down.` });
		else l.createDiv({ cls: "ib-nb-more", text: `${all.length} ${all.length === 1 ? this.t.one : this.t.many}` });
	}
	/** Highlight a row (arrow keys or mouse). */
	private setActive(i: number, scroll = true) {
		const rows = this.listEl.querySelectorAll<HTMLElement>(".ib-nb-note");
		rows[this.active]?.removeClass("is-active");
		this.active = Math.max(0, Math.min(rows.length - 1, i));
		rows[this.active]?.addClass("is-active");
		if (scroll) rows[this.active]?.scrollIntoView({ block: "nearest" });
	}
	/** Arrow keys move the highlight, Enter chooses. */
	private onKey(e: KeyboardEvent) {
		if (e.key === "ArrowDown") { e.preventDefault(); this.setActive(this.active + 1); }
		else if (e.key === "ArrowUp") { e.preventDefault(); this.setActive(this.active - 1); }
		else if (e.key === "Enter") { e.preventDefault(); const f = this.shown[this.active]; if (f) this.pick(f); }
	}

	/** Choose a file, remember its folder, and close. */
	private pick(f: TFile) {
		const p = this.prefs;
		const folder = f.parent?.path && f.parent.path !== "/" ? f.parent.path : f.path.split("/").slice(0, -1).join("/");
		p.last = this.folder;
		p.recent = [folder, ...p.recent.filter((x) => x !== folder)].slice(0, 8);
		prefsStore.save();
		this.close();
		this.onPick(f);
	}

	/** For tests: pick a note by its path without ".md". */
	choose(text: string) {
		const f = this.notes.find((n) => n.path.replace(/\.md$/, "") === text || n.path === text);
		if (!f) throw new Error("no note " + text);
		this.pick(f);
	}
}
