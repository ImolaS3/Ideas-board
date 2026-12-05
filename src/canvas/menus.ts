/**
 * Board canvas, part 4 of 5: menus and pictures.
 *
 * The right-click menus for items, connector lines, bend points and the empty board,
 * plus choosing / fitting / adjusting the picture shown on a post-it and ticking task lines.
 */
import { Menu, Notice } from "obsidian";
import { BoardItem, Connector, MediaItem, PostIt, TaskItem, uid, GroupItem } from "../types";
import { BoardPickerModal, ImageChoiceModal, NotePickerModal, pickColour, pickLineType } from "../modals";
import { lineTypeName } from "../shapes";
import { groupOf, groupsOf, isGroup } from "./groups";
import { geometry } from "../connectors";
import { clipboardImage, findNotePictures, PictureChoiceModal } from "../pictures";
import { NumbersModal } from "../media";
import { badImages, hasText, MEDIA, shared } from "./state";
import { LabelModal, ShapePickerModal } from "./dialogs";
import { CanvasActions } from "./actions";

export abstract class CanvasMenus extends CanvasActions {
	// ---------- menus ----------
	protected itemMenu(e: MouseEvent, it: BoardItem, lineId?: string) {
		if (!this.selected.has(it.id)) { this.selected = new Set([it.id]); this.selectedConn = null; this.render(); }
		const ids = [...this.selected];
		const many = ids.length > 1;
		if (!many && isGroup(it)) return this.groupMenu(e, it);
		if (this.editing === it.id) return this.textMenu(e, it);
		const m = new Menu();
		if (!many) {
			if (it.type === "postit") {
				m.addItem((i) => i.setTitle("Open note").setIcon("file-text").setDisabled(!this.noteFile(it)).onClick(() => this.openItem(it)));
				m.addItem((i) => i.setTitle(it.notePath ? "Link to a different note…" : "Link to note…").setIcon("link").onClick(() =>
					new NotePickerModal(this.app, (f) => this.linkNote(it.id, f)).open()));
				m.addItem((i) => i.setTitle("Change picture…").setIcon("image").onClick(() => it.notePath ? this.askPicture(it.id, true) : this.changePicture(it)));
				m.addItem((i) => i.setTitle("Adjust picture (drag to move, corner to resize)").setIcon("move").setDisabled(it.image.mode === "none").onClick(() => {
					this.startPicAdjust(it); this.picEditing = it.id; this.render();
				}));
				if (it.image.manual) m.addItem((i) => i.setTitle("Fit picture to the top third").setIcon("minimize-2").onClick(() => { this.snapshot(); it.image.manual = false; this.commit(); }));
				m.addItem((i) => i.setTitle("Edit text").setIcon("pencil").onClick(() => this.startEdit(it.id)));
				m.addItem((i) => i.setTitle(it.linkUrl ? "Edit web link…" : "Add web link…").setIcon("globe").onClick(() => this.editLink(it)));
				if (it.linkUrl) m.addItem((i) => i.setTitle("Remove web link").setIcon("unlink").onClick(() => { this.snapshot(); it.linkUrl = ""; it.linkText = ""; this.commit(); }));
			} else if (it.type === "task") {
				if (lineId) {
					const line = it.lines.find((l) => l.id === lineId);
					m.addItem((i) => i.setTitle("Delete item").setIcon("trash").onClick(() => { this.snapshot(); it.lines = it.lines.filter((l) => l.id !== lineId); this.commit(); }));
					if (line) m.addItem((i) => i.setTitle(line.done ? "Mark as not done" : "Tick off").setIcon("check").onClick(() => this.toggleLine(it, lineId)));
					m.addSeparator();
				}
				m.addItem((i) => i.setTitle("Edit text").setIcon("pencil").onClick(() => this.startEdit(it.id)));
				m.addItem((i) => i.setTitle("Add item").setIcon("plus").onClick(() => this.appendTaskLine(it)));
				m.addItem((i) => i.setTitle("Delete all ticked items").setIcon("list-x").onClick(() => { this.snapshot(); it.lines = it.lines.filter((l) => !l.done); this.commit(); }));
			} else if (it.type === "card") {
				m.addItem((i) => i.setTitle("Edit text").setIcon("pencil").onClick(() => this.startEdit(it.id)));
				for (const [v, name] of [["blank", "Blank"], ["ruled", "Ruled lines"], ["dots", "Dot grid"], ["grid5", "Square grid, 5 mm"], ["grid10", "Square grid, 10 mm"]] as const)
					m.addItem((i) => i.setTitle(`Card surface: ${name}`).setChecked(it.surface === v).onClick(() => { this.snapshot(); it.surface = v; this.commit(); }));
			} else if (it.type === "shape") {
				m.addItem((i) => i.setTitle("Edit text").setIcon("pencil").onClick(() => this.startEdit(it.id)));
				m.addItem((i) => i.setTitle("Change shape…").setIcon("shapes").onClick(() => new ShapePickerModal(this.app, (k) => { this.snapshot(); it.shape = k; this.commit(); }).open()));
			} else if (it.type === "sketch") {
				m.addItem((i) => i.setTitle("Edit sketch…").setIcon("pencil").onClick(() => this.openSketch(it)));
			} else if (it.type === "link") {
				m.addItem((i) => i.setTitle("Open web page").setIcon("globe").setDisabled(!it.url).onClick(() => window.open(it.url)));
				m.addItem((i) => i.setTitle("Change web address…").setIcon("link").onClick(() => this.chooseUrl(it)));
				m.addItem((i) => i.setTitle("Edit title").setIcon("pencil").onClick(() => this.startEdit(it.id)));
			} else if (MEDIA.has(it.type)) {
				const md = it as MediaItem;
				m.addItem((i) => i.setTitle("Open in Obsidian").setIcon("file").setDisabled(!md.src).onClick(() => this.openItem(md)));
				m.addItem((i) => i.setTitle(md.src ? "Replace…" : "Choose…").setIcon("replace").onClick(() => this.chooseMedia(md)));
				m.addItem((i) => i.setTitle("Edit caption").setIcon("pencil").onClick(() => this.startEdit(md.id)));
				if (md.type === "photo" || md.type === "video") {
					m.addItem((i) => i.setTitle("Show the whole picture").setChecked(md.fit === "contain").onClick(() => { this.snapshot(); md.fit = "contain"; this.commit(); }));
					m.addItem((i) => i.setTitle("Fill the frame (crop)").setChecked(md.fit === "cover").onClick(() => { this.snapshot(); md.fit = "cover"; this.commit(); }));
				}
			}
			m.addSeparator();
		}
		m.addItem((i) => i.setTitle("Cut").setIcon("scissors").onClick(() => this.copy(true)));
		m.addItem((i) => i.setTitle("Copy").setIcon("copy").onClick(() => this.copy(false)));
		m.addItem((i) => i.setTitle("Duplicate").setIcon("copy-plus").onClick(() => this.duplicate()));
		m.addItem((i) => i.setTitle("Delete").setIcon("trash-2").onClick(() => this.deleteItems(ids)));
		m.addSeparator();
		// quick colour changes, using the same colour pop-up as everywhere else (all selected items change)
		const recolour = (key: "fill" | "outline" | "textColor") => () => {
			const items = this.selectedItems();
			if (!items.length) return;
			this.snapshot();
			pickColour(items[0].style[key], (hex) => { items.forEach((x) => (x.style[key] = hex)); this.host.store.changed(this.board); this.render(); this.host.selectionChanged(); });
		};
		m.addItem((i) => i.setTitle("Fill colour…").setIcon("paint-bucket").onClick(recolour("fill")));
		m.addItem((i) => i.setTitle("Line colour…").setIcon("pen-line|pencil").onClick(recolour("outline")));
		m.addItem((i) => i.setTitle("Text colour…").setIcon("type|text").onClick(recolour("textColor")));
		if (this.selectedItems().some(hasText)) m.addItem((i) => i.setTitle("Font…").setIcon("case-sensitive").onClick(() => this.openFont(this.selectedItems())));
		m.addItem((i) => i.setTitle("Style…").setIcon("palette").onClick(() => this.openStyle(this.selectedItems())));
		// grouping
		const loose = this.selectedItems().filter((x) => !isGroup(x));
		if (loose.length) m.addItem((i) => i.setTitle(loose.length > 1 ? "Put in a group" : "Put in a group of its own").setIcon("box-select|square-dashed").onClick(() => this.groupSelection()));
		if (loose.some((x) => groupOf(this.board, x.id))) m.addItem((i) => i.setTitle("Take out of its group").setIcon("log-out").onClick(() => {
			this.snapshot();
			const out = new Set(loose.map((x) => x.id));
			for (const g of groupsOf(this.board)) g.members = g.members.filter((mm) => !out.has(mm));
			this.commit();
		}));
		m.addItem((i) => i.setTitle("Rotate 90°").setIcon("rotate-cw").onClick(() => this.rotate(ids)));
		m.addItem((i) => i.setTitle("Straighten").setIcon("rotate-ccw").onClick(() => { this.snapshot(); this.selectedItems().forEach((x) => (x.rotation = 0)); this.commit(); }));
		m.addItem((i) => i.setTitle("Bring to front").setIcon("bring-to-front").onClick(() => this.reorder(ids, true)));
		m.addItem((i) => i.setTitle("Send to back").setIcon("send-to-back").onClick(() => this.reorder(ids, false)));
		const allLocked = this.selectedItems().every((x) => x.locked);
		m.addItem((i) => i.setTitle(allLocked ? "Unlock" : "Lock").setIcon(allLocked ? "unlock" : "lock").onClick(() => {
			this.snapshot(); this.selectedItems().forEach((x) => (x.locked = !allLocked)); this.commit();
		}));
		m.addItem((i) => i.setTitle("Set width and height…").setIcon("ruler").onClick(() => this.askSize()));
		if (many) { m.addSeparator(); this.arrangeMenu(m); }
		m.addSeparator();
		m.addItem((i) => i.setTitle("Move to board…").setIcon("arrow-right-left").onClick(() => this.pickMoveTarget(ids)));
		m.showAtMouseEvent(e);
	}

	/**
	 * Right-click menu while typing in an item: the font options. They change all the text in the
	 * item, so editing finishes first and what was typed is kept.
	 */
	protected textMenu(e: MouseEvent, it: BoardItem) {
		const m = new Menu();
		const st = it.style;
		m.addItem((i) => i.setTitle("Font…").setIcon("case-sensitive").onClick(() => this.openFont([it])));
		const flip = (key: "bold" | "italic" | "underline") => () => { this.finishEdit(); this.snapshot(); st[key] = !st[key]; this.commit(); };
		m.addItem((i) => i.setTitle("Bold").setIcon("bold").setChecked(st.bold).onClick(flip("bold")));
		m.addItem((i) => i.setTitle("Italic").setIcon("italic").setChecked(st.italic).onClick(flip("italic")));
		m.addItem((i) => i.setTitle("Underline").setIcon("underline").setChecked(st.underline).onClick(flip("underline")));
		m.addSeparator();
		m.addItem((i) => i.setTitle("Finish editing").setIcon("check").onClick(() => this.finishEdit()));
		m.showAtMouseEvent(e);
	}

	/** Right-click menu for a connector line. */
	protected connMenu(e: MouseEvent, c: Connector) {
		this.selectedConn = c.id;
		this.selected.clear();
		this.render();
		const set = (fn: () => void) => () => { this.snapshot(); fn(); this.commit(); };
		const m = new Menu();
		for (const [v, name] of [["straight", "Straight"], ["curved", "Curved"], ["elbow", "Stepped (right angles)"]] as const)
			m.addItem((i) => i.setTitle(`Shape: ${name}`).setChecked(c.route === v).onClick(set(() => (c.route = v))));
		m.addSeparator();
		m.addItem((i) => i.setTitle(`Line type: ${lineTypeName(c.line)}…`).setIcon("minus").onClick(() => pickLineType(c.line, (id) => { this.snapshot(); c.line = id; this.commit(); })));
		m.addSeparator();
		for (const w of [1, 2, 3, 5, 8])
			m.addItem((i) => i.setTitle(`Thickness: ${w} px`).setChecked(c.width === w).onClick(set(() => (c.width = w))));
		m.addItem((i) => i.setTitle("Thickness: other…").onClick(() => new NumbersModal(this.app, "Line thickness", [{ name: "Thickness", value: c.width }], "Apply", ([w]) => { this.snapshot(); c.width = Math.max(1, Math.min(40, Math.round(w))); this.commit(); }).open()));
		m.addItem((i) => i.setTitle("Colour…").setIcon("palette").onClick(() => { this.snapshot(); pickColour(c.color, (h) => { c.color = h; this.host.store.changed(this.board); this.renderLines(); }); }));
		m.addSeparator();
		for (const [v, name] of [["none", "No arrowhead"], ["end", "Arrowhead at one end"], ["start", "Arrowhead at the other end"], ["both", "Arrowheads at both ends"]] as const)
			m.addItem((i) => i.setTitle(name).setChecked(c.arrows === v).onClick(set(() => (c.arrows = v))));
		m.addSeparator();
		m.addItem((i) => i.setTitle(c.label ? "Edit label…" : "Add label…").setIcon("text").onClick(() => new LabelModal(this.app, c.label, (t) => { this.snapshot(); c.label = t; this.commit(); }).open()));
		const at = this.toBoard(e.clientX, e.clientY);
		m.addItem((i) => i.setTitle("Add a bend here").setIcon("spline").onClick(() => this.addBend(c, at)));
		if (c.points?.length) m.addItem((i) => i.setTitle("Reset shape (remove all bends)").setIcon("rotate-ccw").onClick(set(() => { delete c.points; })));
		if ([c.from, c.to].some((x) => x.item && typeof x.fx === "number"))
			m.addItem((i) => i.setTitle("Attach both ends on the best side automatically").setIcon("magnet").onClick(set(() => { for (const x of [c.from, c.to]) { delete x.fx; delete x.fy; } })));
		m.addItem((i) => i.setTitle("Delete line").setIcon("trash-2").onClick(() => this.deleteConnector(c.id)));
		m.showAtMouseEvent(e);
	}

	/** Add a bend (node) to a line at p, in the right place along it. */
	addBend(c: Connector, p: { x: number; y: number }) {
		const geo = geometry(this.board, c);
		const ctrl = [geo.a, ...(c.points ?? []), geo.b];
		let best = 0, bd = Infinity;
		for (let i = 0; i < ctrl.length - 1; i++) {
			const a = ctrl[i], b = ctrl[i + 1];
			const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
			const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2));
			const dd = Math.hypot(a.x + vx * t - p.x, a.y + vy * t - p.y);
			if (dd < bd) { bd = dd; best = i; }
		}
		this.snapshot();
		c.points = [...(c.points ?? [])];
		c.points.splice(best, 0, { x: this.snap(p.x), y: this.snap(p.y) });
		this.selectedConn = c.id;
		this.selected.clear();
		this.commit();
	}
	/** Right-click menu for a group container: its border's look, padding, corners, and ungrouping. */
	protected groupMenu(e: MouseEvent, g: GroupItem) {
		const s = g.style;
		const set = (fn: () => void) => () => { this.snapshot(); fn(); this.commit(); };
		const m = new Menu();
		m.addItem((i) => i.setTitle("Line colour…").setIcon("palette").onClick(() => { this.snapshot(); pickColour(s.outline, (h) => { s.outline = h; this.host.store.changed(this.board); this.render(); this.host.selectionChanged(); }); }));
		m.addItem((i) => i.setTitle(`Line type: ${lineTypeName(s.outlineType)}…`).setIcon("minus").onClick(() => pickLineType(s.outlineType, (id) => { this.snapshot(); s.outlineType = id; this.commit(); })));
		for (const w of [1, 2, 3, 5, 8])
			m.addItem((i) => i.setTitle(`Thickness: ${w} px`).setChecked(s.outlineWidth === w).onClick(set(() => (s.outlineWidth = w))));
		m.addItem((i) => i.setTitle("Thickness: other…").onClick(() => new NumbersModal(this.app, "Border thickness", [{ name: "Thickness", value: s.outlineWidth }], "Apply",
			([w]) => { this.snapshot(); s.outlineWidth = Math.max(1, Math.min(40, Math.round(w))); this.commit(); }).open()));
		m.addSeparator();
		m.addItem((i) => i.setTitle(`Padding: ${g.padding} px…`).setIcon("square-dashed|maximize").onClick(() => new NumbersModal(this.app, "Space between the border and the items", [{ name: "Padding", value: g.padding }], "Apply",
			([p]) => { this.snapshot(); g.padding = Math.max(0, Math.min(400, Math.round(p))); this.commit(); }).open()));
		m.addItem((i) => i.setTitle(`Corner rounding: ${g.radius} px…`).setIcon("square").onClick(() => new NumbersModal(this.app, "Corner rounding", [{ name: "Radius", value: g.radius, desc: "In pixels; 0 = square corners" }], "Apply",
			([r]) => { this.snapshot(); g.radius = Math.max(0, Math.min(400, Math.round(r))); this.commit(); }).open()));
		m.addItem((i) => i.setTitle("Shade the inside…").setIcon("paint-bucket").onClick(() => { this.snapshot(); if (s.opacity === 0) s.opacity = 0.15; pickColour(s.fill, (h) => { s.fill = h; this.host.store.changed(this.board); this.render(); }); }));
		if (s.opacity > 0) m.addItem((i) => i.setTitle("Clear the inside").onClick(set(() => (s.opacity = 0))));
		m.addSeparator();
		m.addItem((i) => i.setTitle("Select the items in it").setIcon("mouse-pointer-click|pointer").setDisabled(!g.members.length).onClick(() => { this.selected = new Set(g.members); this.render(); this.host.selectionChanged(); }));
		m.addItem((i) => i.setTitle("Ungroup (remove the border, keep the items)").setIcon("ungroup|box-select").onClick(() => this.ungroup(g)));
		m.addItem((i) => i.setTitle("Delete the group and everything in it").setIcon("trash-2").onClick(() => this.deleteItems([g.id, ...g.members])));
		m.addSeparator();
		m.addItem((i) => i.setTitle(g.locked ? "Unlock" : "Lock").setIcon(g.locked ? "unlock" : "lock").onClick(set(() => (g.locked = !g.locked))));
		m.addItem((i) => i.setTitle("Move to board…").setIcon("arrow-right-left|arrow-right").onClick(() => this.pickMoveTarget([g.id])));
		m.showAtMouseEvent(e);
	}

	/** Right-click menu for a bend point on a connector line. */
	protected nodeMenu(e: MouseEvent, c: Connector, index: number) {
		this.selectedConn = c.id;
		const m = new Menu();
		m.addItem((i) => i.setTitle("Remove node").setIcon("trash-2").onClick(() => {
			this.snapshot();
			c.points = (c.points ?? []).filter((_, k) => k !== index);
			if (!c.points.length) delete c.points;
			this.commit();
		}));
		m.addItem((i) => i.setTitle("Reset shape (remove all bends)").setIcon("rotate-ccw").onClick(() => { this.snapshot(); delete c.points; this.commit(); }));
		m.showAtMouseEvent(e);
	}

	/** Ask which board to move items to. */
	pickMoveTarget(ids: string[]) {
		if (!ids.length) { new Notice("Select one or more items first."); return; }
		const others = this.host.store.sorted().filter((b) => b.id !== this.board.id);
		new BoardPickerModal(this.app, others, (b) => {
			if (b === "new") this.host.newBoardThen((nb) => this.moveToBoard(ids, nb));
			else this.moveToBoard(ids, b);
		}).open();
	}
	/** Bring items to the front or send them to the back. */
	protected reorder(ids: string[], front: boolean) {
		this.snapshot();
		const sel = this.board.items.filter((i) => ids.includes(i.id));
		const rest = this.board.items.filter((i) => !ids.includes(i.id));
		this.board.items = front ? [...rest, ...sel] : [...sel, ...rest];
		this.commit();
	}
	/** Ask which picture a post-it should show, offering only what exists (note picture, video thumbnail, clipboard) plus none. */
	async askPicture(id: string, always = false) {
		const it = this.item(id);
		if (!it || it.type !== "postit" || !it.notePath) return;
		const file = this.noteFile(it);
		if (!file) return;
		const [found, clip] = await Promise.all([findNotePictures(this.app, file.path), clipboardImage()]);
		const set = (c: { mode: "note" | "custom" | "none"; src: string | null }) => {
			const cur = this.item(id) as PostIt | undefined;
			if (!cur) return;
			this.snapshot();
			cur.image.mode = c.mode;
			cur.image.src = c.src;
			cur.image.manual = false;
			if (c.src) badImages.delete(c.src);
			this.commit();
		};
		if (!always && !found.image && !found.video && !clip) { set({ mode: "none", src: null }); return; }
		new PictureChoiceModal(this.app, file.basename, found, clip, (s) => this.host.images.src(s), this.host.mediaFolder(), set,
			() => this.changePicture(it)).open();
	}
	/** New post-its take the picture size chosen on the toolbar. */
	protected applyPicFit(p: PostIt) {
		const f = this.host.picFit();
		p.image.fitBy = f.by;
		p.image.fitSize = f.size;
	}
	/** Switching to hand-adjusting: start from where the fitted picture is now. */
	protected startPicAdjust(it: PostIt) {
		if (it.image.manual) return;
		const el = this.itemEls.get(it.id)?.querySelector<HTMLElement>(".ib-pic");
		this.snapshot();
		if (el) {
			const img = el.querySelector("img") ?? el;
			it.image.x = Math.round(el.offsetLeft + (img === el ? 0 : img.offsetLeft));
			it.image.y = Math.round(el.offsetTop + (img === el ? 0 : img.offsetTop));
			it.image.w = Math.max(20, Math.round(img.offsetWidth));
		}
		it.image.manual = true;
		this.host.store.changed(this.board);
	}
	/** Choose a different picture for a post-it. */
	changePicture(it: PostIt) {
		const list = it.notePath ? this.host.images.list(it.notePath) : [];
		new ImageChoiceModal(this.app, list, (s) => this.host.images.src(s), this.host.mediaFolder(), (c) => {
			this.snapshot();
			it.image.mode = c.mode;
			it.image.src = c.src;
			it.image.manual = false;
			this.commit();
		}).open();
	}
	/** Tick or untick one task line. */
	protected toggleLine(it: TaskItem, lineId: string) {
		const l = it.lines.find((x) => x.id === lineId);
		if (!l) return;
		this.snapshot();
		l.done = !l.done;
		this.host.store.changed(this.board);
		if (this.editing === it.id) { this.render(); return; }
		this.render();
	}
	/** Add an empty line at the end of a task list and start typing in it. */
	protected appendTaskLine(it: TaskItem) {
		const nl = { id: uid(), text: "", done: false };
		this.snapshot();
		it.lines.push(nl);
		this.growTask(it);
		this.host.store.changed(this.board);
		this.editing = null;
		this.startEdit(it.id, `line:${nl.id}`);
		this.host.history(this.board.id).undo.pop(); // startEdit snapshotted again; keep one undo step
	}

	/** Right-click menu for empty board space. */
	protected boardMenu(e: MouseEvent) {
		const at = this.toBoard(e.clientX, e.clientY);
		this.selectedConn = null;
		const m = new Menu();
		m.addItem((i) => i.setTitle("Paste here").setIcon("clipboard").setDisabled(!shared.clipboard).onClick(() => this.paste(at)));
		m.addItem((i) => i.setTitle("Select all").setIcon("box-select").onClick(() => this.selectAll()));
		m.addSeparator();
		m.addItem((i) => i.setTitle("Auto-arrange…").setIcon("layout-grid").onClick(() => this.askAutoArrange()));
		m.addItem((i) => i.setTitle("Board background…").setIcon("paint-bucket").onClick(() => this.openBackground()));
		m.addItem((i) => i.setTitle("Grid settings…").setIcon("grid").onClick(() => this.openGrid()));
		m.addItem((i) => i.setTitle(this.board.showNoteLinks ? "Hide note-link lines" : "Show note-link lines").setIcon("waypoints").onClick(() => this.toggleNoteLinks()));
		m.addItem((i) => i.setTitle("Fit all").setIcon("maximize").onClick(() => this.fitAll()));
		m.addSeparator();
		m.addItem((i) => i.setTitle("New board…").setIcon("plus").onClick(() => this.host.newBoardThen((b) => this.host.openBoard(b.id))));
		m.addItem((i) => i.setTitle("Rename board…").setIcon("pencil").onClick(() => this.host.renameBoard(this.board.id)));
		m.showAtMouseEvent(e);
	}
}
