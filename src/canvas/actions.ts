/**
 * Board canvas, part 3 of 5: actions.
 *
 * In-place text editing, adding items from the palette or by dropping notes/files, linking notes,
 * delete / rotate / copy / paste / duplicate, moving items to another board, and the Arrange tools
 * (align, distribute, same size, auto-arrange). Every change takes an undo snapshot first.
 */
import { Menu, Notice, TFile } from "obsidian";
import { AUDIO_EXT, Board, BoardItem, clone, Connector, GroupItem, IMAGE_EXT, ItemType, LinkItem, MediaItem, newConnector, newItem, PDF_EXT, PostIt, ShapeKind, SketchItem, TaskItem, uid, VIDEO_EXT } from "../types";
import { BackgroundModal, ConfirmModal, GridModal, LinkModal, NotePickerModal } from "../modals";
import { StyleModal } from "../styleModal";
import { FontModal } from "../fontModal";
import { geometry } from "../connectors";
import { fetchLinkInfo, MediaSourceModal, NumbersModal, saveToVault, SketchModal, UrlModal } from "../media";
import { CLIP_MARK, hasText, MEDIA, MIN_H, MIN_W, shared } from "./state";
import { CanvasRender } from "./render";
import { groupsOf, isGroup, regroup, setMembers, withMembers } from "./groups";

export abstract class CanvasActions extends CanvasRender {
	// ---------- implemented in later parts ----------
	/** Offer the pictures a linked note has to show on a post-it (menus.ts). */
	abstract askPicture(id: string, always?: boolean): Promise<void>;
	/** Size a post-it's picture by the board's picture-fit rule (menus.ts). */
	protected abstract applyPicFit(p: PostIt): void;

	// ---------- editing ----------
	startEdit(id: string, focusField?: string) {
		const it = this.item(id);
		if (!it || it.locked || it.type === "group") return;
		if (it.type === "sketch") { void this.openSketch(it); return; }
		this.finishEdit();
		this.snapshot();
		this.editing = id;
		this.editFocus = focusField ?? null;
		this.selected = new Set([id]);
		this.selectedConn = null;
		this.render();
	}
	/** Copy what has been typed in an item back into the board data. Returns true if anything changed. */
	protected readEdits(): boolean {
		if (!this.editing) return false;
		const el = this.itemEls.get(this.editing);
		const it = this.item(this.editing);
		if (!el || !it) return false;
		el.querySelectorAll<HTMLElement>("[data-field]").forEach((e) => this.applyField(it, e.dataset.field!, e.innerText));
		return true;
	}
	/** Leave edit mode, keeping what was typed. */
	finishEdit() {
		if (!this.editing) return;
		this.readEdits();
		this.editing = null;
		this.editFocus = null;
		this.commit();
		this.el.focus({ preventScroll: true });
	}
	/** Store one edited text field (title, heading, task line…) on its item. */
	protected applyField(it: BoardItem, field: string, raw: string) {
		const v = raw.replace(/\n+$/, "");
		const one = v.replace(/\n/g, " ").trim();
		if (it.type === "postit") {
			if (field === "title") { const f = this.noteFile(it); it.title = f && one === f.basename ? "" : one; }
			if (field === "desc") it.description = v;
		} else if (it.type === "shape" && field === "text") it.text = v;
		else if (it.type === "task") {
			if (field === "title") it.title = one;
			else if (field.startsWith("line:")) { const l = it.lines.find((x) => x.id === field.slice(5)); if (l) l.text = one; }
		} else if (it.type === "card") {
			if (field === "title") it.title = one;
			if (field === "body") it.body = v;
		} else if (it.type === "link" && field === "title") it.title = one;
		else if (MEDIA.has(it.type) && field === "caption") (it as MediaItem).caption = v;
	}
	/** Insert a new empty task line under `lineId` and start typing in it. */
	protected addTaskLineAfter(lineId: string) {
		const it = this.item(this.editing);
		if (!it || it.type !== "task") return;
		this.readEdits();
		const i = it.lines.findIndex((l) => l.id === lineId);
		const nl = { id: uid(), text: "", done: false };
		it.lines.splice(i + 1, 0, nl);
		this.growTask(it);
		this.editFocus = `line:${nl.id}`;
		this.host.store.changed(this.board);
		this.render();
	}
	/** Make a task list taller when its lines no longer fit. */
	protected growTask(it: TaskItem) {
		const need = 50 + it.lines.length * (it.style.fontSize + 12) + 28;
		if (it.h < need) it.h = Math.min(this.board.height - it.y, need);
	}

	/** Add "https://" to a web address typed without it. */
	protected fixUrl(u: string) {
		return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : "https://" + u;
	}
	/** A short readable name for a web address (its host name). */
	protected niceName(u: string) {
		try {
			const base = new URL(u).hostname.replace(/^www\./, "").split(".")[0];
			return base.charAt(0).toUpperCase() + base.slice(1);
		} catch { return u; }
	}
	/** Ask for a web link to show on a post-it. */
	editLink(it: PostIt) {
		new LinkModal(this.app, it.linkText, it.linkUrl, (text, url) => {
			this.snapshot();
			if (!url.trim()) { it.linkUrl = ""; it.linkText = ""; }
			else { it.linkUrl = this.fixUrl(url.trim()); it.linkText = text.trim() || this.niceName(it.linkUrl); }
			this.commit();
		}).open();
	}

	// ---------- adding things ----------
	/** Create a new item from the palette, centred on (x, y) on the board. */
	addFromPalette(kind: string, x: number, y: number) {
		if (kind === "connector" || kind === "arrow") {
			this.snapshot();
			const c = newConnector({ item: null, x: Math.round(x - 80), y: Math.round(y) }, { item: null, x: Math.round(x + 80), y: Math.round(y) }, kind === "arrow" ? "end" : "none");
			this.board.connectors.push(c);
			this.selected.clear();
			this.selectedConn = c.id;
			this.commit();
			new Notice("Drag each end of the line onto an item to attach it. Right-click the line for its shape, style and arrowheads.");
			return;
		}
		const [type, shape] = kind.split(":") as [ItemType, ShapeKind | undefined];
		if (type === "group") return this.addGroup(x, y);
		this.snapshot();
		const it = newItem(type, x, y, type === "postit" ? this.host.nextColour("postit") : this.host.postItColor(), shape, this.host.newItemSize());
		if (it.type === "postit") this.applyPicFit(it);
		it.x = this.snap(it.x); it.y = this.snap(it.y);
		this.clampItem(it);
		this.board.items.push(it);
		regroup(this.board, [it.id]); // dropped inside a group: it joins the group
		this.selected = new Set([it.id]);
		this.selectedConn = null;
		this.commit();
		if (it.type === "postit") new NotePickerModal(this.app, (f) => this.linkNote(it.id, f)).open();
		else if (MEDIA.has(it.type)) this.chooseMedia(it as MediaItem);
		else if (it.type === "link") this.chooseUrl(it);
		else if (it.type === "sketch") void this.openSketch(it);
		else if (it.type === "task") { this.host.history(this.board.id).undo.pop(); this.editing = null; this.startEdit(it.id, `line:${it.lines[0].id}`); this.host.history(this.board.id).undo.pop(); this.snapshotBefore(it.id); }
		else if (it.type === "card") { this.startEdit(it.id); }
	}
	/**
	 * Add a group container. With items selected it is drawn around them; otherwise an empty group
	 * is placed at (x, y), ready for items to be dragged into it.
	 */
	addGroup(x: number, y: number) {
		this.snapshot();
		const g = newItem("group", x, y, "#ffffff") as GroupItem;
		const d = this.host.groupDefaults();
		g.style.outline = d.color; g.style.outlineWidth = d.width; g.style.outlineType = d.type;
		g.padding = d.padding; g.radius = d.radius;
		const picked = this.selectedItems().filter((i) => !isGroup(i)).map((i) => i.id);
		this.clampItem(g);
		this.board.items.unshift(g);
		if (picked.length) setMembers(this.board, g, picked);
		this.selected = new Set([g.id]);
		this.selectedConn = null;
		this.commit();
		if (!picked.length) new Notice("Drag items into the group. It grows and shrinks to fit them.");
	}
	/** Put the selected items in a new group (Cmd/Ctrl+G). */
	groupSelection() {
		const picked = this.selectedItems().filter((i) => !isGroup(i));
		if (!picked.length) { new Notice("Select the items to group first."); return; }
		const r = picked.reduce((a, i) => ({ x: a.x + i.x + i.w / 2, y: a.y + i.y + i.h / 2 }), { x: 0, y: 0 });
		this.addGroup(r.x / picked.length, r.y / picked.length);
	}
	/** Remove a group's border but keep the items that were in it. */
	ungroup(g: GroupItem) {
		this.snapshot();
		const members = g.members;
		this.board.items = this.board.items.filter((i) => i.id !== g.id);
		this.selected = new Set(members);
		this.commit();
	}

	/** Make sure undo after adding a task removes the whole task, not just the typing. */
	protected snapshotBefore(id: string) {
		const h = this.host.history(this.board.id);
		const state = clone(this.boardState());
		state.items = state.items.filter((i) => i.id !== id);
		h.undo.push(JSON.stringify(state));
	}
	/** Add a post-it at a board point, optionally linked to a note or asking which note. */
	addPostItAt(x: number, y: number, notePath: string | null = null, pick = false): PostIt {
		this.snapshot();
		const p = newItem("postit", x, y, this.host.nextColour("postit"), undefined, this.host.newItemSize()) as PostIt;
		this.applyPicFit(p);
		p.x = this.snap(p.x); p.y = this.snap(p.y);
		this.clampItem(p);
		p.notePath = notePath;
		this.board.items.push(p);
		regroup(this.board, [p.id]);
		this.selected = new Set([p.id]);
		this.commit();
		if (pick) new NotePickerModal(this.app, (f) => this.linkNote(p.id, f)).open();
		return p;
	}

	/** Ask where a Photo / Video / Audio / PDF item's file should come from. */
	chooseMedia(it: MediaItem) {
		new MediaSourceModal(this.app, it.type, this.host.mediaFolder(), this.host.recordingsFolder(), (path) => {
			const cur = this.item(it.id) as MediaItem | undefined;
			if (!cur) return;
			this.snapshot();
			cur.src = path;
			this.commit();
		}).open();
	}
	/** Ask for the web address of a Link preview item and fetch its title and picture. */
	chooseUrl(it: LinkItem) {
		new UrlModal(this.app, it.url, async (u) => {
			const url = this.fixUrl(u);
			this.snapshot();
			it.url = url; it.title = ""; it.site = ""; it.image = null;
			this.commit();
			const info = await fetchLinkInfo(url);
			const cur = this.item(it.id) as LinkItem | undefined;
			if (!cur || cur.url !== url) return;
			cur.title = info.title; cur.site = info.site; cur.image = info.image;
			this.commit();
		}).open();
	}
	/** Open the drawing window for a Sketch item; saves the drawing into the vault. */
	async openSketch(it: SketchItem) {
		const f0 = it.src ? this.app.vault.getAbstractFileByPath(it.src) : null;
		// Load the saved drawing from its bytes, not from its app:// address. A picture from another
		// address "taints" the drawing canvas, after which the browser refuses to let the tools read it
		// back, so nothing could be drawn on a reopened sketch.
		let existing: string | null = null;
		if (f0 instanceof TFile) {
			try { existing = URL.createObjectURL(new Blob([await this.app.vault.readBinary(f0)], { type: "image/png" })); }
			catch { existing = null; }
		}
		new SketchModal(this.app, it.w, it.h, existing, async (png) => {
			let path = it.src;
			const f = path ? this.app.vault.getAbstractFileByPath(path) : null;
			if (f instanceof TFile) await this.app.vault.modifyBinary(f, png);
			else path = await saveToVault(this.app, this.host.mediaFolder(), `Sketch ${it.id}.png`, png);
			const cur = this.item(it.id) as SketchItem | undefined;
			if (!cur) return;
			this.snapshot();
			cur.src = path;
			this.commit();
		}).open();
	}

	/** Link a post-it to a note, checking the note isn't already on a board. */
	linkNote(id: string, f: TFile) {
		const it = this.item(id);
		if (!it || it.type !== "postit") return;
		const where = this.host.store.findNote(f.path);
		const doLink = () => {
			this.snapshot();
			it.notePath = f.path;
			if (it.image.mode === "custom" && !it.image.src) it.image.mode = "note";
			this.commit();
			void this.askPicture(it.id);
		};
		if (!where) return doLink();
		if (where.board.id === this.board.id) {
			if (where.item.id === id) return;
			new ConfirmModal(this.app, "Note already on this board", `"${f.basename}" already has a post-it on this board. Link it to this post-it instead? The other post-it will be removed.`, "Move it here", () => {
				this.board.items = this.board.items.filter((i) => i.id !== where.item.id);
				doLink();
			}).open();
			return;
		}
		new ConfirmModal(this.app, "Note is on another board", `"${f.basename}" is already on the board "${where.board.name}". A note can only be on one board. Move it to this board?`, "Move it here", () => {
			where.board.items = where.board.items.filter((i) => i.id !== where.item.id);
			this.host.store.changed(where.board);
			doLink();
		}).open();
	}

	/** Add a post-it for each note dropped on the board. */
	addNotes(files: TFile[], x: number, y: number) {
		let i = 0;
		for (const f of files) {
			if (f.extension !== "md") continue;
			const where = this.host.store.findNote(f.path);
			if (where) {
				if (where.board.id === this.board.id) { this.selected = new Set([where.item.id]); this.render(); new Notice(`"${f.basename}" is already on this board.`); continue; }
				const p = this.addPostItAt(x + i * 30, y + i * 30);
				this.linkNote(p.id, f);
			} else {
				const p = this.addPostItAt(x + i * 30, y + i * 30, f.path);
				if (files.length === 1) void this.askPicture(p.id);
			}
			i++;
		}
	}
	/** Files (not notes) dropped from the vault or Finder become Photo / Video / Audio / PDF items. */
	addMediaFiles(paths: string[], x: number, y: number) {
		const ids = new Set<string>();
		let first = true;
		paths.forEach((p, i) => {
			const ext = p.split(".").pop()!.toLowerCase();
			const type = IMAGE_EXT.has(ext) ? "photo" : VIDEO_EXT.has(ext) ? "video" : AUDIO_EXT.has(ext) ? "audio" : PDF_EXT.has(ext) ? "pdf" : null;
			if (!type) return;
			if (first) { this.snapshot(); first = false; }
			const it = newItem(type, x + i * 30, y + i * 30, this.host.postItColor(), undefined, this.host.newItemSize()) as MediaItem;
			it.src = p;
			this.clampItem(it);
			this.board.items.push(it);
			ids.add(it.id);
		});
		if (!ids.size) { if (paths.length) new Notice("Only pictures, videos, sound files and PDFs can be dropped here."); return; }
		regroup(this.board, ids);
		this.selected = ids;
		this.commit();
	}

	// ---------- actions ----------
	deleteItems(ids: string[]) {
		if (!ids.length) return;
		this.snapshot();
		const gone = new Set(this.board.items.filter((i) => ids.includes(i.id) && !i.locked).map((i) => i.id));
		this.board.items = this.board.items.filter((i) => !gone.has(i.id));
		this.board.connectors = this.board.connectors.filter((c) => !(c.from.item && gone.has(c.from.item)) && !(c.to.item && gone.has(c.to.item)));
		gone.forEach((id) => this.selected.delete(id));
		this.commit();
	}
	/** Delete one connector line. */
	deleteConnector(id: string) {
		this.snapshot();
		this.board.connectors = this.board.connectors.filter((c) => c.id !== id);
		if (this.selectedConn === id) this.selectedConn = null;
		this.commit();
	}
	/** Turn items by `by` degrees (90 by default). */
	rotate(ids: string[], by = 90) {
		this.snapshot();
		for (const id of ids) { const it = this.item(id); if (it && !it.locked) it.rotation = (((it.rotation + by) % 360) + 360) % 360; }
		this.commit();
	}

	/** Move items (and the lines between them) to another board. */
	moveToBoard(ids: string[], target: Board) {
		if (target.id === this.board.id) return;
		ids = withMembers(this.board, ids); // a group takes its items with it
		const items = this.board.items.filter((i) => ids.includes(i.id));
		if (!items.length) return;
		this.snapshot();
		const moving = new Set(items.map((i) => i.id));
		const keep: Connector[] = [];
		for (const c of this.board.connectors) {
			const fa = !!c.from.item && moving.has(c.from.item), ta = !!c.to.item && moving.has(c.to.item);
			if (fa && ta) target.connectors.push(c);
			else if (fa || ta) {
				// one end leaves: keep the line here, with that end left loose where it was
				const geo = geometry(this.board, c);
				if (fa) c.from = { item: null, x: Math.round(geo.a.x), y: Math.round(geo.a.y) };
				if (ta) c.to = { item: null, x: Math.round(geo.b.x), y: Math.round(geo.b.y) };
				keep.push(c);
			} else keep.push(c);
		}
		this.board.connectors = keep;
		this.board.items = this.board.items.filter((i) => !moving.has(i.id));
		for (const it of items) {
			it.x = Math.max(0, Math.min(target.width - it.w, it.x));
			it.y = Math.max(0, Math.min(target.height - it.h, it.y));
			target.items.push(it);
		}
		this.selected.clear();
		this.host.store.changed(target);
		this.commit();
		new Notice(`Moved ${items.length === 1 ? "1 item" : items.length + " items"} to "${target.name}".`);
	}

	/** Copy (or cut) the selected items and the lines between them. */
	copy(cut: boolean) {
		// a copied group brings the items inside it along
		const ids = new Set(withMembers(this.board, this.selectedItems().map((i) => i.id)));
		const items = this.board.items.filter((i) => ids.has(i.id));
		if (!items.length) return;
		const conns = this.board.connectors.filter((c) => c.from.item && c.to.item && ids.has(c.from.item) && ids.has(c.to.item));
		shared.clipboard = { items: clone(items), connectors: clone(conns), cut };
		navigator.clipboard?.writeText(CLIP_MARK + uid()).catch(() => {});
		if (cut) this.deleteItems([...ids]);
	}
	/** Paste copied items, at a board point or slightly offset from the originals. */
	paste(at?: { x: number; y: number }) {
		if (!shared.clipboard) return;
		this.snapshot();
		const clip = shared.clipboard;
		const minX = Math.min(...clip.items.map((i) => i.x)), minY = Math.min(...clip.items.map((i) => i.y));
		const base = at ?? { x: minX + 20, y: minY + 20 };
		const ids = new Set<string>();
		const map = new Map<string, string>();
		let unlinked = 0;
		for (const src of clip.items) {
			const it = clone(src);
			it.id = uid();
			map.set(src.id, it.id);
			if (it.type === "postit" && it.notePath && (!clip.cut || this.host.store.findNote(it.notePath))) {
				it.notePath = null;
				if (it.image.mode === "note") it.image.mode = "none";
				unlinked++;
			}
			it.x = this.snap(base.x + (src.x - minX));
			it.y = this.snap(base.y + (src.y - minY));
			this.clampItem(it);
			this.board.items.push(it);
			ids.add(it.id);
		}
		for (const c of clip.connectors) {
			const n = clone(c);
			n.id = uid();
			n.from.item = map.get(c.from.item!) ?? null;
			n.to.item = map.get(c.to.item!) ?? null;
			if (n.points) n.points = n.points.map((p) => ({ x: Math.round(p.x + base.x - minX), y: Math.round(p.y + base.y - minY) }));
			this.board.connectors.push(n);
		}
		// pasted groups hold the pasted copies of their items; other pasted items join a group they land in
		for (const id of ids) { const g = this.item(id); if (isGroup(g)) g.members = g.members.map((m) => map.get(m)).filter((m): m is string => !!m); }
		regroup(this.board, [...ids].filter((id) => !groupsOf(this.board).some((g) => ids.has(g.id) && g.members.includes(id))));
		if (clip.cut) shared.clipboard = { ...clip, cut: false };
		this.selected = ids;
		this.commit();
		if (unlinked) new Notice("Copies of post-its aren't linked to a note, because a note can only be on one board. Use Cut and Paste to move a post-it instead.");
	}
	/** Copy and paste the selection in one step (Cmd/Ctrl+D). */
	duplicate() {
		if (!this.selected.size) return;
		const saved = shared.clipboard;
		this.copy(false);
		this.paste();
		shared.clipboard = saved;
	}

	/** Double-click: open a post-it's note, edit text, or open the item's file or link. */
	openItem(it: BoardItem) {
		if (it.type === "postit") {
			const f = this.noteFile(it);
			if (!f) { new NotePickerModal(this.app, (file) => this.linkNote(it.id, file)).open(); return; }
			void this.app.workspace.getLeaf("tab").openFile(f);
		} else if (MEDIA.has(it.type)) {
			const m = it as MediaItem;
			const f = m.src ? this.app.vault.getAbstractFileByPath(m.src) : null;
			if (f instanceof TFile) void this.app.workspace.getLeaf("tab").openFile(f);
			else this.chooseMedia(m);
		} else if (it.type === "link") {
			if (!it.url) this.chooseUrl(it); else window.open(it.url);
		} else if (it.type === "sketch") void this.openSketch(it);
		else if (it.type === "group") { this.selected = new Set(it.members.length ? it.members : [it.id]); this.render(); this.host.selectionChanged(); }
		else this.startEdit(it.id);
	}

	/** Open the Style pop-up for the given items. */
	openStyle(items: BoardItem[]) {
		if (!items.length) return;
		this.snapshot();
		new StyleModal(this.app, items.map((i) => i.style), () => this.commit(), items.some(hasText)).open();
	}
	/** Open the Font pop-up for the selected items that have text. */
	openFont(items: BoardItem[]) {
		const withText = items.filter(hasText);
		if (!withText.length) { new Notice("Select one or more items with text first."); return; }
		this.finishEdit(); // keep anything being typed
		this.snapshot();
		new FontModal(this.app, withText.map((i) => i.style), () => this.commit()).open();
	}
	/** Open the board background pop-up. */
	openBackground() {
		this.snapshot();
		new BackgroundModal(this.app, this.board, this.host.mediaFolder(), () => this.commit()).open();
	}
	/** Open the grid settings pop-up. */
	openGrid() {
		this.snapshot();
		new GridModal(this.app, this.board, () => this.commit()).open();
	}
	/** Change the board's width and height. */
	setSize(w: number, h: number) {
		w = Math.round(Math.max(200, Math.min(20000, w)));
		h = Math.round(Math.max(200, Math.min(20000, h)));
		if (w === this.board.width && h === this.board.height) return;
		this.snapshot();
		this.board.width = w;
		this.board.height = h;
		this.board.items.forEach((i) => this.clampItem(i));
		this.commit();
	}
	/** Select every item on the board. */
	selectAll() {
		this.selected = new Set(this.board.items.map((i) => i.id));
		this.selectedConn = null;
		this.render();
	}
	/** Show or hide the dotted lines between post-its whose notes link to each other. */
	toggleNoteLinks() {
		this.snapshot();
		this.board.showNoteLinks = !this.board.showNoteLinks;
		this.commit();
	}

	// ---------- arranging ----------
	align(how: "left" | "centre" | "right" | "top" | "middle" | "bottom") {
		const items = this.selectedItems().filter((i) => !i.locked);
		if (items.length < 2) { new Notice("Select two or more items first (Shift-click them, or drag a box around them)."); return; }
		this.snapshot();
		const minX = Math.min(...items.map((i) => i.x)), maxX = Math.max(...items.map((i) => i.x + i.w));
		const minY = Math.min(...items.map((i) => i.y)), maxY = Math.max(...items.map((i) => i.y + i.h));
		for (const i of items) {
			if (how === "left") i.x = minX;
			if (how === "right") i.x = maxX - i.w;
			if (how === "centre") i.x = Math.round((minX + maxX) / 2 - i.w / 2);
			if (how === "top") i.y = minY;
			if (how === "bottom") i.y = maxY - i.h;
			if (how === "middle") i.y = Math.round((minY + maxY) / 2 - i.h / 2);
		}
		this.commit();
	}
	/**
	 * The items to space out: the selected items (not group borders), or, when only a group is
	 * selected, the items inside it.
	 */
	private spacingItems(): BoardItem[] {
		const sel = this.selectedItems();
		let items = sel.filter((i) => !isGroup(i));
		if (!items.length) {
			const ids = new Set(sel.filter(isGroup).flatMap((g) => g.members));
			items = this.board.items.filter((i) => ids.has(i.id));
		}
		return items.filter((i) => !i.locked);
	}
	/**
	 * "Space evenly": put the items in a row (side to side) or column (top to bottom), in their
	 * current order, with the board's chosen gap between each one. The first item stays put. Any
	 * group they are in resizes to fit (commit() refits groups).
	 */
	distribute(axis: "x" | "y") {
		const items = this.spacingItems();
		if (items.length < 2) { new Notice("Select two or more items first (or a group with two or more items in it)."); return; }
		this.snapshot();
		const gap = axis === "x" ? this.board.arrange.dx : this.board.arrange.dy;
		const s = axis === "x" ? "w" : "h";
		// order by centre, so items that overlap keep a sensible order
		items.sort((a, b) => (a[axis] + a[s] / 2) - (b[axis] + b[s] / 2));
		let pos = items[0][axis];
		for (const i of items) { i[axis] = Math.round(pos); pos += i[s] + gap; this.clampItem(i); }
		this.commit();
	}
	/** Make the selected items the same width, height or both as the first one. */
	sameSize(what: "w" | "h" | "both") {
		const items = this.selectedItems();
		if (items.length < 2) { new Notice("Select two or more items first. The first one you select sets the size."); return; }
		this.snapshot();
		const lead = items[0];
		for (const i of items.slice(1)) {
			if (i.locked) continue;
			if (what !== "h") i.w = lead.w;
			if (what !== "w") i.h = lead.h;
			this.clampItem(i);
		}
		this.commit();
	}
	/** Ask for an exact width and height for the selected items. */
	askSize() {
		const items = this.selectedItems();
		if (!items.length) { new Notice("Select one or more items first."); return; }
		new NumbersModal(this.app, "Set width and height", [{ name: "Width", value: items[0].w }, { name: "Height", value: items[0].h }], "Apply", ([w, h]) => {
			this.snapshot();
			for (const i of items) if (!i.locked) { i.w = Math.max(MIN_W, Math.round(w)); i.h = Math.max(MIN_H, Math.round(h)); this.clampItem(i); }
			this.commit();
		}).open();
	}
	/** "Set gap…": choose the gap that "Space evenly" uses. This only stores it; nothing moves. */
	askGap(axis: "x" | "y") {
		new NumbersModal(this.app, axis === "x" ? "Gap used by \"Space evenly side to side\"" : "Gap used by \"Space evenly top to bottom\"",
			[{ name: "Gap", value: axis === "x" ? this.board.arrange.dx : this.board.arrange.dy, desc: "In pixels" }], "Save", ([g]) => {
				g = Math.max(0, Math.round(g));
				this.snapshot();
				if (axis === "x") this.board.arrange.dx = g; else this.board.arrange.dy = g;
				this.commit();
				new Notice(`Gap set to ${g} px. Use "Space evenly ${axis === "x" ? "side to side" : "top to bottom"}" to apply it.`);
			}).open();
	}
	/** Ask for the spacing to use when tidying items into a grid. */
	askAutoArrange() {
		const sel = this.selectedItems();
		new NumbersModal(this.app, sel.length > 1 ? `Auto-arrange the ${sel.length} selected items` : "Auto-arrange the whole board",
			[{ name: "X spacing", value: this.board.arrange.dx, desc: "Gap side to side, in pixels" }, { name: "Y spacing", value: this.board.arrange.dy, desc: "Gap top to bottom, in pixels" }],
			"Arrange", ([dx, dy]) => this.autoArrange(Math.max(0, dx), Math.max(0, dy))).open();
	}
	/**
	 * Lay items out in tidy rows in reading order, wrapping at the board's edge. The X spacing is
	 * also left at the left and right edges of the board, and the Y spacing at the top and bottom.
	 */
	autoArrange(dx: number, dy: number) {
		const sel = this.selectedItems();
		const items = (sel.length > 1 ? sel : this.board.items).filter((i) => !i.locked);
		this.snapshot();
		this.board.arrange = { dx, dy };
		if (!items.length) { this.commit(); return; }
		const rowH = Math.max(...items.map((i) => i.h)) * 0.5;
		items.sort((a, b) => (Math.abs(a.y - b.y) < rowH ? a.x - b.x : a.y - b.y));
		// Start in the top-left corner: the X spacing in from the left edge, the Y spacing down from the top.
		const startX = dx;
		let x = startX, y = dy, lineH = 0;
		for (const i of items) {
			if (x > startX && x + i.w > this.board.width - dx) { x = startX; y += lineH + dy; lineH = 0; }
			i.x = Math.round(x); i.y = Math.round(y); i.rotation = 0;
			x += i.w + dx;
			lineH = Math.max(lineH, i.h);
		}
		if (y + lineH > this.board.height) { this.board.height = Math.ceil(y + lineH + dy); new Notice("The board was made taller so everything fits."); }
		this.commit();
	}
	/** Fill a menu with the Arrange tools (align, distribute, size, tidy). */
	arrangeMenu(m: Menu) {
		m.addItem((i) => i.setTitle("Align left edges").setIcon("align-start-vertical").onClick(() => this.align("left")));
		m.addItem((i) => i.setTitle("Align centres (across)").setIcon("align-center-vertical").onClick(() => this.align("centre")));
		m.addItem((i) => i.setTitle("Align right edges").setIcon("align-end-vertical").onClick(() => this.align("right")));
		m.addItem((i) => i.setTitle("Align tops").setIcon("align-start-horizontal").onClick(() => this.align("top")));
		m.addItem((i) => i.setTitle("Align middles (up and down)").setIcon("align-center-horizontal").onClick(() => this.align("middle")));
		m.addItem((i) => i.setTitle("Align bottoms").setIcon("align-end-horizontal").onClick(() => this.align("bottom")));
		m.addSeparator();
		m.addItem((i) => i.setTitle(`Space evenly side to side (${this.board.arrange.dx} px gap)`).setIcon("align-horizontal-space-around").onClick(() => this.distribute("x")));
		m.addItem((i) => i.setTitle(`Space evenly top to bottom (${this.board.arrange.dy} px gap)`).setIcon("align-vertical-space-around").onClick(() => this.distribute("y")));
		m.addItem((i) => i.setTitle("Set gap side to side…").setIcon("move-horizontal").onClick(() => this.askGap("x")));
		m.addItem((i) => i.setTitle("Set gap top to bottom…").setIcon("move-vertical").onClick(() => this.askGap("y")));
		m.addSeparator();
		m.addItem((i) => i.setTitle("Make same size (as first selected)").setIcon("copy").onClick(() => this.sameSize("both")));
		m.addItem((i) => i.setTitle("Make same width").setIcon("move-horizontal").onClick(() => this.sameSize("w")));
		m.addItem((i) => i.setTitle("Make same height").setIcon("move-vertical").onClick(() => this.sameSize("h")));
		m.addItem((i) => i.setTitle("Set width and height…").setIcon("ruler").onClick(() => this.askSize()));
		m.addSeparator();
		m.addItem((i) => i.setTitle("Auto-arrange…").setIcon("layout-grid").onClick(() => this.askAutoArrange()));
	}
}
