/**
 * Loads and saves boards. Each board is one JSON file in the board folder ("Ideas Board" by default),
 * named after the board. Saves are batched so dragging doesn't write the file on every move.
 */
import { App, Notice, TFile, normalizePath } from "obsidian";
import { Board, IdeasBoardSettings, PostIt, newBoard, normaliseBoard } from "./types";

export const PROPERTY = "board";

type Listener = (boardId: string | null) => void;

/**
 * Holds every board in memory, saves them as JSON files in the boards folder,
 * and keeps the "board" property in linked notes up to date.
 */
export class BoardStore {
	boards = new Map<string, Board>();
	private linked = new Map<string, Map<string, string>>(); // boardId -> (notePath -> itemId) as last written to notes
	private saveTimers = new Map<string, number>();
	private files = new Map<string, string>(); // boardId -> its file path in the vault
	private listeners = new Set<Listener>();
	loaded = false;

	constructor(private app: App, private settings: () => IdeasBoardSettings) {}

	/** Be told whenever any board changes. Returns a function that stops listening. */
	onChange(fn: Listener): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}
	/** Tell listeners that boards changed. */
	emit(boardId: string | null) {
		this.listeners.forEach((l) => l(boardId));
	}

	/** The vault folder where board files are kept. */
	get folder(): string {
		return normalizePath(this.settings().boardsFolder || "Ideas Board");
	}
	/** Board files are named after the board, e.g. "Woodwork.board.json"; a number is added if two boards share a name. */
	private pathFor(id: string): string {
		const b = this.boards.get(id);
		const base = (b?.name || "Untitled").replace(/[\\/:*?"<>|#^[\]]/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled";
		const taken = new Set([...this.files.entries()].filter(([k]) => k !== id).map(([, v]) => v.toLowerCase()));
		let n = 1, path = normalizePath(`${this.folder}/${base}.board.json`);
		while (taken.has(path.toLowerCase())) path = normalizePath(`${this.folder}/${base} ${++n}.board.json`);
		return path;
	}
	/** Rename a board's file to match its name, if needed. */
	private async placeFile(b: Board): Promise<string> {
		const want = this.pathFor(b.id);
		const have = this.files.get(b.id);
		const adapter = this.app.vault.adapter;
		if (have && have !== want && (await adapter.exists(have))) {
			try {
				if (have.toLowerCase() === want.toLowerCase()) { // only the letter case changed: go via a temporary name
					await adapter.rename(have, have + ".tmp");
					await adapter.rename(have + ".tmp", want);
				} else if (!(await adapter.exists(want))) await adapter.rename(have, want);
				else { await adapter.remove(have); }
			} catch (e) { console.error("Ideas Board: could not rename", have, e); return have; }
		}
		this.files.set(b.id, want);
		return want;
	}

	/** Read every board file in the folder (and rename old-style file names). */
	async load() {
		const adapter = this.app.vault.adapter;
		this.boards.clear();
		this.linked.clear();
		this.files.clear();
		if (await adapter.exists(this.folder)) {
			const list = await adapter.list(this.folder);
			for (const f of list.files) {
				if (!/\.json$/i.test(f)) continue;
				try {
					const raw = JSON.parse(await adapter.read(f)) as Partial<Board> | null;
					if (!raw || typeof raw.id !== "string" || !Array.isArray(raw.items)) continue; // not a board file
					const b = normaliseBoard(raw, this.settings());
					this.boards.set(b.id, b);
					this.files.set(b.id, f);
					this.linked.set(b.id, this.linksOf(b));
				} catch (e) {
					console.error("Ideas Board: could not read", f, e);
					new Notice(`Ideas Board: could not read ${f}`);
				}
			}
		}
		// give old-style files ("board-mx3c….json") readable names
		for (const b of this.sorted()) await this.placeFile(b);
		this.loaded = true;
		this.emit(null);
	}

	/** All boards, in the order shown on the home page. */
	sorted(): Board[] {
		return [...this.boards.values()].sort((a, b) => a.name.localeCompare(b.name));
	}

	/** A board by id. */
	get(id: string | null | undefined): Board | undefined {
		return id ? this.boards.get(id) : undefined;
	}

	/** Which boards a note is on. */
	private linksOf(b: Board): Map<string, string> {
		const m = new Map<string, string>();
		for (const it of b.items) if (it.type === "postit" && it.notePath) m.set(it.notePath, it.id);
		return m;
	}

	/** Which board (and post-it) a note is on, if any. */
	findNote(path: string): { board: Board; item: PostIt } | null {
		for (const b of this.boards.values())
			for (const it of b.items) if (it.type === "postit" && it.notePath === path) return { board: b, item: it };
		return null;
	}

	/** Make a new, empty board and save it. */
	async create(name: string, colour?: string): Promise<Board> {
		const b = newBoard(name, this.settings(), colour);
		this.boards.set(b.id, b);
		this.linked.set(b.id, new Map());
		await this.writeNow(b);
		this.emit(b.id);
		return b;
	}

	/** Rename a board (its file is renamed to match). */
	async rename(id: string, name: string) {
		const b = this.boards.get(id);
		if (!b) return;
		b.name = name;
		this.linked.set(id, new Map()); // force every note link to be rewritten with the new name
		await this.writeNow(b);
		this.emit(id);
	}

	/** Delete a board and its file. */
	async remove(id: string) {
		const b = this.boards.get(id);
		if (!b) return;
		b.items = [];
		await this.syncNoteLinks(b); // clears the property from its notes
		this.boards.delete(id);
		this.linked.delete(id);
		const p = this.files.get(id);
		this.files.delete(id);
		if (p && (await this.app.vault.adapter.exists(p))) await this.app.vault.adapter.remove(p);
		this.emit(null);
	}

	/** Call after any change to a board. Saves shortly afterwards. */
	changed(b: Board) {
		this.emit(b.id);
		const t = this.saveTimers.get(b.id);
		if (t) window.clearTimeout(t);
		this.saveTimers.set(b.id, window.setTimeout(() => {
			this.saveTimers.delete(b.id);
			void this.writeNow(b);
		}, 400));
	}

	/** Write any boards waiting to be saved now. */
	async flush() {
		for (const [id, t] of this.saveTimers) {
			window.clearTimeout(t);
			const b = this.boards.get(id);
			if (b) await this.writeNow(b);
		}
		this.saveTimers.clear();
	}

	/** Save one board to its file immediately. */
	private async writeNow(b: Board) {
		if (!this.boards.has(b.id)) return;
		const adapter = this.app.vault.adapter;
		if (!(await adapter.exists(this.folder))) await this.app.vault.createFolder(this.folder).catch(() => {});
		await adapter.write(await this.placeFile(b), JSON.stringify(b, null, 1));
		await this.syncNoteLinks(b);
	}

	/** Obsidian link to a board, for the note property. */
	linkFor(b: Board, itemId: string): string {
		const v = encodeURIComponent(this.app.vault.getName());
		return `obsidian://ideas-board?vault=${v}&board=${b.id}&item=${itemId}`;
	}

	/** Value of the "boards" property for a note on these boards. */
	private propertyValue(b: Board, itemId: string): string {
		const name = b.name.replace(/[[\]]/g, "");
		return `[${name}](${this.linkFor(b, itemId)})`;
	}

	/** Add / remove the "board" property in notes whose post-its were added to / removed from this board. */
	private async syncNoteLinks(b: Board) {
		const before = this.linked.get(b.id) ?? new Map<string, string>();
		const now = this.linksOf(b);
		for (const [path] of before) {
			if (now.has(path)) continue;
			const f = this.app.vault.getAbstractFileByPath(path);
			if (f instanceof TFile) {
				await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
					const value = fm[PROPERTY];
					if (typeof value === "string" && value.includes(`board=${b.id}`)) delete fm[PROPERTY];
				}).catch((e) => console.error("Ideas Board", e));
			}
		}
		for (const [path, itemId] of now) {
			if (before.get(path) === itemId) continue;
			const f = this.app.vault.getAbstractFileByPath(path);
			if (f instanceof TFile && f.extension === "md") {
				const value = this.propertyValue(b, itemId);
				await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
					fm[PROPERTY] = value;
				}).catch((e) => console.error("Ideas Board", e));
			}
		}
		this.linked.set(b.id, now);
	}

	/** Keep post-its pointing at notes that are renamed or moved in Obsidian. */
	noteRenamed(oldPath: string, newPath: string) {
		for (const b of this.boards.values()) {
			let hit = false;
			for (const it of b.items) if (it.type === "postit" && it.notePath === oldPath) { it.notePath = newPath; hit = true; }
			if (hit) {
				const m = this.linked.get(b.id);
				if (m && m.has(oldPath)) { m.set(newPath, m.get(oldPath)!); m.delete(oldPath); }
				this.changed(b);
			}
		}
	}
}
