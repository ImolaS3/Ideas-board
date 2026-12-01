/**
 * Board canvas, part 5 of 5: input.
 *
 * Wires up all events on the viewport: wheel zoom and scroll, keyboard shortcuts, paste,
 * drag-and-drop from the palette / file explorer / other apps, and the pointer state machine
 * (pan, move, resize, rotate, marquee select, picture adjust, connector ends and bend points).
 * This file exports the finished BoardCanvas class.
 */
import { Notice, Platform, TFile } from "obsidian";
import { BoardItem, LinkItem, newConnector, newItem, PostIt } from "../types";
import { fetchLinkInfo, saveToVault } from "../media";
import { CLIP_MARK, MIN_H, MIN_W, shared } from "./state";
import { CanvasMenus } from "./menus";
import { Rect, groupAtPoint, groupsOf, isGroup, regroup } from "./groups";

/** The complete board canvas used by the Ideas Board view. */
export class BoardCanvas extends CanvasMenus {
	// ---------- events ----------
	protected bind() {
		const el = this.el;
		el.addEventListener("wheel", (e) => {
			if (this.editing && (e.target as HTMLElement).closest(".ib-editable")) return;
			e.preventDefault();
			const k = e.ctrlKey ? 0.01 : 0.0018;
			this.setZoom(this.zoom * Math.exp(-e.deltaY * k), e.clientX, e.clientY);
		}, { passive: false });

		el.addEventListener("pointerdown", (e) => this.onDown(e));
		el.addEventListener("pointermove", (e) => this.onMove(e));
		el.addEventListener("pointerup", (e) => this.onUp(e));
		el.addEventListener("pointercancel", (e) => this.onUp(e));

		el.addEventListener("dblclick", (e) => {
			const t = el.ownerDocument.elementFromPoint(e.clientX, e.clientY) ?? (e.target as HTMLElement);
			const dc = this.conn(t.closest<HTMLElement>("[data-conn]")?.dataset.conn);
			if (dc && !t.closest("[data-role]")) { e.preventDefault(); this.addBend(dc, this.toBoard(e.clientX, e.clientY)); return; }
			if (t.closest(".ib-editable") || t.closest("[data-role]") || t.closest("video, audio")) return;
			const iel = t.closest<HTMLElement>(".ib-item");
			const it = iel ? this.item(iel.dataset.id) : undefined;
			if (!it) return;
			e.preventDefault();
			if (it.type === "task") {
				const row = t.closest<HTMLElement>("[data-line]");
				this.startEdit(it.id, row ? `line:${row.dataset.line}` : undefined);
			} else this.openItem(it);
		});

		el.addEventListener("contextmenu", (e) => {
			e.preventDefault();
			const t = e.target as HTMLElement;
			const c = this.conn(t.closest<HTMLElement>("[data-conn]")?.dataset.conn);
			const nodeEl = t.closest<HTMLElement>('[data-role="connnode"]');
			if (c && nodeEl) return this.nodeMenu(e, c, Number(nodeEl.dataset.index));
			if (c) return this.connMenu(e, c);
			const iel = t.closest<HTMLElement>(".ib-item");
			const it = iel ? this.item(iel.dataset.id) : undefined;
			if (it) this.itemMenu(e, it, t.closest<HTMLElement>("[data-line]")?.dataset.line);
			else this.boardMenu(e);
		});

		el.addEventListener("keydown", (e) => this.onKey(e));
		el.addEventListener("keyup", (e) => { if (e.code === "Space") { this.spaceDown = false; el.removeClass("is-space"); } });
		el.addEventListener("blur", () => { this.spaceDown = false; el.removeClass("is-space"); });

		el.addEventListener("paste", (e) => {
			if (this.editing) return;
			const text = e.clipboardData?.getData("text/plain") ?? "";
			e.preventDefault();
			if (text.startsWith(CLIP_MARK) && shared.clipboard) return this.paste();
			const r = el.getBoundingClientRect();
			const c = this.toBoard(r.left + r.width / 2, r.top + r.height / 2);
			const files = this.resolveFiles(text);
			const notes = files.filter((f) => f.extension === "md");
			if (notes.length) return this.addNotes(notes, c.x, c.y);
			if (files.length) return this.addMediaFiles(files.map((f) => f.path), c.x, c.y);
			if (/^(https?:\/\/|www\.)\S+$/.test(text.trim())) {
				this.snapshot();
				const it = newItem("link", c.x, c.y, this.host.postItColor(), undefined, this.host.newItemSize()) as LinkItem;
				it.url = this.fixUrl(text.trim());
				this.board.items.push(it);
				this.selected = new Set([it.id]);
				this.commit();
				void fetchLinkInfo(it.url).then((info) => { Object.assign(it, info); this.commit(); });
				return;
			}
			if (shared.clipboard && !text.trim()) this.paste();
			else if (text.trim()) new Notice(`Couldn't find a note called "${text.trim().slice(0, 60)}".`);
		});
		el.addEventListener("copy", (e) => { if (this.editing || !this.selected.size) return; e.preventDefault(); this.copy(false); });
		el.addEventListener("cut", (e) => { if (this.editing || !this.selected.size) return; e.preventDefault(); this.copy(true); });

		el.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; el.addClass("is-dropping"); });
		el.addEventListener("dragleave", () => el.removeClass("is-dropping"));
		const drop = async (e: DragEvent) => {
			e.preventDefault();
			e.stopPropagation();
			el.removeClass("is-dropping");
			const at = this.toBoard(e.clientX, e.clientY);
			const kind = e.dataTransfer?.getData("text/x-ideas-board");
			if (kind) { this.addFromPalette(kind, at.x, at.y); return; }
			const osFiles = Array.from(e.dataTransfer?.files ?? []);
			if (osFiles.length) {
				const paths: string[] = [];
				for (const f of osFiles) paths.push(await saveToVault(this.app, this.host.mediaFolder(), f.name, await f.arrayBuffer()));
				this.addMediaFiles(paths, at.x, at.y);
				return;
			}
			const all: TFile[] = [];
			// what Obsidian's file explorer is dragging (not part of its public API, so it may be missing)
			const dm = (this.app as unknown as { dragManager?: { draggable?: { type?: string; file?: unknown; files?: unknown[] } | null } }).dragManager?.draggable;
			if (dm?.type === "file" && dm.file instanceof TFile) all.push(dm.file);
			if (dm?.type === "files" && Array.isArray(dm.files)) { for (const f of dm.files) if (f instanceof TFile) all.push(f); }
			if (!all.length) all.push(...this.resolveFiles(e.dataTransfer?.getData("text/plain") ?? ""));
			const notes = all.filter((f) => f.extension === "md"), other = all.filter((f) => f.extension !== "md");
			if (notes.length) this.addNotes(notes, at.x, at.y);
			if (other.length) this.addMediaFiles(other.map((f) => f.path), at.x + notes.length * 30, at.y);
		};
		el.addEventListener("drop", (e) => { void drop(e); });
	}

	/** Notes named in dropped text (links, paths or obsidian:// URLs). */
	resolveNotes(text: string): TFile[] {
		return this.resolveFiles(text).filter((f) => f.extension === "md");
	}
	/** Turn pasted / dropped text (a path, [[link]] or obsidian:// url, one per line) into vault files. */
	resolveFiles(text: string): TFile[] {
		const out: TFile[] = [];
		for (let line of text.split(/\r?\n/)) {
			line = line.trim();
			if (!line) continue;
			let target = line;
			const uri = /^obsidian:\/\/open\?(.*)$/.exec(line);
			if (uri) { const p = new URLSearchParams(uri[1]); target = p.get("file") ?? p.get("path") ?? ""; }
			const wl = /^!?\[\[([^\]|#]+)/.exec(target);
			if (wl) target = wl[1];
			const md = /^!?\[[^\]]*\]\(([^)]+)\)$/.exec(target);
			if (md) { try { target = decodeURIComponent(md[1]); } catch { target = md[1]; } }
			target = target.replace(/^\/+/, "");
			let f = this.app.vault.getAbstractFileByPath(target) ?? this.app.vault.getAbstractFileByPath(target + ".md");
			if (!(f instanceof TFile)) f = this.app.metadataCache.getFirstLinkpathDest(target.replace(/\.md$/, ""), "");
			if (f instanceof TFile && !out.includes(f)) out.push(f);
		}
		return out;
	}

	/** Keyboard shortcuts while the board has focus. */
	protected onKey(e: KeyboardEvent) {
		if (this.editing) return;
		const mod = Platform.isMacOS ? e.metaKey : e.ctrlKey;
		if (e.code === "Space") {
			e.preventDefault();
			if (!this.spaceDown) { this.spaceDown = true; this.el.addClass("is-space"); }
			return;
		}
		const ids = [...this.selected];
		const k = e.key.toLowerCase();
		if (mod && k === "z") { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); }
		else if (mod && k === "y") { e.preventDefault(); this.redo(); }
		else if (mod && k === "a") { e.preventDefault(); this.selectAll(); }
		else if (mod && k === "c") { e.preventDefault(); this.copy(false); }
		else if (mod && k === "x") { e.preventDefault(); this.copy(true); }
		else if (mod && k === "d") { e.preventDefault(); this.duplicate(); }
		else if (mod && k === "g") { e.preventDefault(); this.groupSelection(); }
		else if (mod && (k === "=" || k === "+")) { e.preventDefault(); this.setZoom(this.zoom * 1.2); }
		else if (mod && k === "-") { e.preventDefault(); this.setZoom(this.zoom / 1.2); }
		else if (mod && k === "0") { e.preventDefault(); this.setZoom(1); }
		else if (e.key === "Backspace" || e.key === "Delete") {
			if (this.selectedConn) { e.preventDefault(); this.deleteConnector(this.selectedConn); }
			else if (ids.length) { e.preventDefault(); this.deleteItems(ids); }
		}
		else if (e.key === "Enter" && ids.length === 1) { e.preventDefault(); this.startEdit(ids[0]); }
		else if (e.key === "Escape") { this.picEditing = null; this.selected.clear(); this.selectedConn = null; this.render(); }
		else if (e.key.startsWith("Arrow") && ids.length) {
			e.preventDefault();
			const step = e.shiftKey ? 10 : 1;
			this.snapshot();
			for (const it of this.selectedItems()) {
				if (it.locked) continue;
				if (e.key === "ArrowLeft") it.x -= step;
				if (e.key === "ArrowRight") it.x += step;
				if (e.key === "ArrowUp") it.y -= step;
				if (e.key === "ArrowDown") it.y += step;
				this.clampItem(it);
			}
			this.commit();
		}
	}

	/** Pointer pressed: decide what is being dragged (item, handle, line end, empty space…). */
	protected onDown(e: PointerEvent) {
		const t = e.target as HTMLElement;
		if (t.closest(".ib-editable")) return;
		const role = t.closest<HTMLElement>("[data-role]")?.dataset.role;
		if (this.editing) {
			const inSame = t.closest<HTMLElement>(".ib-item")?.dataset.id === this.editing;
			if (!(inSame && role === "check")) {
				if (inSame) return;
				this.finishEdit();
			}
		}
		this.el.focus({ preventScroll: true });
		if (e.button === 2) return;
		if (this.spaceDown || e.button === 1) {
			e.preventDefault();
			this.drag = { kind: "pan", sx: e.clientX, sy: e.clientY, px: this.panX, py: this.panY };
			this.el.setPointerCapture(e.pointerId);
			this.el.addClass("is-panning");
			return;
		}
		if (e.button !== 0) return;

		if (role === "board-grip") {
			const sx = e.clientX, sy = e.clientY, w0 = this.board.width, h0 = this.board.height;
			this.snapshot();
			const mv = (ev: PointerEvent) => {
				this.board.width = Math.max(200, Math.round(w0 + (ev.clientX - sx) / this.zoom));
				this.board.height = Math.max(200, Math.round(h0 + (ev.clientY - sy) / this.zoom));
				this.boardEl.style.width = this.board.width + "px";
				this.boardEl.style.height = this.board.height + "px";
				this.host.selectionChanged();
			};
			const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); this.board.items.forEach((i) => this.clampItem(i)); this.commit(); };
			window.addEventListener("pointermove", mv);
			window.addEventListener("pointerup", up);
			e.preventDefault();
			return;
		}

		// lines
		const connId = t.closest<HTMLElement>("[data-conn]")?.dataset.conn;
		if (role === "connend" && connId) {
			e.preventDefault();
			this.el.setPointerCapture(e.pointerId);
			this.drag = { kind: "connend", conn: connId, end: t.dataset.end as "from" | "to", sx: e.clientX, sy: e.clientY, moved: false };
			return;
		}
		if (role === "conndelete" && connId) { e.preventDefault(); this.deleteConnector(connId); return; }
		if ((role === "connnode" || role === "connadd") && connId) {
			e.preventDefault();
			const c = this.conn(connId)!;
			const roleEl = t.closest<HTMLElement>("[data-role]")!;
			let index = Number(roleEl.dataset.index);
			if (role === "connadd") {
				this.snapshot();
				const p = this.toBoard(e.clientX, e.clientY);
				c.points = [...(c.points ?? [])];
				c.points.splice(index, 0, { x: Math.round(p.x), y: Math.round(p.y) });
				this.renderLines();
			}
			this.el.setPointerCapture(e.pointerId);
			this.drag = { kind: "connnode", conn: connId, index, sx: e.clientX, sy: e.clientY, moved: role === "connadd" };
			return;
		}
		if (connId) {
			e.preventDefault();
			this.selectedConn = connId;
			this.selected.clear();
			this.render();
			return;
		}

		const iel = t.closest<HTMLElement>(".ib-item");
		const it = iel ? this.item(iel.dataset.id) : undefined;
		if (!it) {
			// empty board: draw a selection box
			this.picEditing = null;
			this.selectedConn = null;
			const b = this.toBoard(e.clientX, e.clientY);
			const base = e.shiftKey ? new Set(this.selected) : new Set<string>();
			if (!e.shiftKey) this.selected.clear();
			this.render();
			this.el.setPointerCapture(e.pointerId);
			this.drag = { kind: "marquee", sx: e.clientX, sy: e.clientY, bx: b.x, by: b.y, base, moved: false };
			return;
		}
		// let video / audio controls work once the item is selected
		if (t.closest("video, audio") && this.selected.has(it.id)) return;
		if (role === "check" && it.type === "task") {
			e.preventDefault();
			const row = t.closest<HTMLElement>("[data-line]");
			if (row) { if (this.editing === it.id) this.readEdits(); this.toggleLine(it, row.dataset.line!); }
			return;
		}
		if (role === "task-add" && it.type === "task") { e.preventDefault(); this.appendTaskLine(it); return; }
		e.preventDefault();
		this.el.setPointerCapture(e.pointerId);
		this.selectedConn = null;

		if (role === "delete") { this.deleteItems([it.id]); this.drag = null; return; }
		if (role === "resize") { this.drag = { kind: "resize", id: it.id, sx: e.clientX, sy: e.clientY, w: it.w, h: it.h, moved: false }; return; }
		if (role === "rotate") {
			const c = this.centreOnScreen(it);
			this.drag = { kind: "rotate", id: it.id, sx: e.clientX, sy: e.clientY, r0: it.rotation, a0: Math.atan2(e.clientY - c.y, e.clientX - c.x), moved: false };
			return;
		}
		if (role === "linkdot") {
			this.snapshot();
			const p = this.toBoard(e.clientX, e.clientY);
			// the line leaves from the side whose dot you dragged
			const side = ["top", "right", "bottom", "left"].find((sd) => t.classList.contains(`ib-linkdot-${sd}`)) ?? "right";
			const sides: Record<string, [number, number]> = { top: [0.5, 0], right: [1, 0.5], bottom: [0.5, 1], left: [0, 0.5] };
			const f = sides[side];
			const c = newConnector({ item: it.id, x: Math.round(p.x), y: Math.round(p.y), fx: f[0], fy: f[1] }, { item: null, x: Math.round(p.x), y: Math.round(p.y) }, "end");
			this.board.connectors.push(c);
			this.selectedConn = c.id;
			this.selected.clear();
			this.render();
			this.drag = { kind: "connend", conn: c.id, end: "to", sx: e.clientX, sy: e.clientY, moved: true };
			return;
		}
		if (this.picEditing === it.id && it.type === "postit") {
			if (role === "pic-size") { this.drag = { kind: "picsize", id: it.id, sx: e.clientX, sy: e.clientY, w: it.image.w, moved: false }; return; }
			if (t.closest(".ib-pic")) { this.drag = { kind: "pic", id: it.id, sx: e.clientX, sy: e.clientY, x: it.image.x, y: it.image.y, moved: false }; return; }
		}
		if (this.picEditing && this.picEditing !== it.id) this.picEditing = null;

		if (e.shiftKey) {
			if (this.selected.has(it.id)) this.selected.delete(it.id); else this.selected.add(it.id);
			this.render();
			return;
		}
		if (!this.selected.has(it.id)) { this.selected = new Set([it.id]); this.render(); }
		const start = new Map<string, { x: number; y: number }>();
		for (const s of this.selectedItems()) if (!s.locked) start.set(s.id, { x: s.x, y: s.y });
		// moving a group moves everything in it, keeping the same spacing
		const carried = new Set<string>();
		for (const g of this.selectedItems()) if (isGroup(g) && start.has(g.id))
			for (const m of g.members) { const mi = this.item(m); if (mi && !start.has(m)) { start.set(m, { x: mi.x, y: mi.y }); carried.add(m); } }
		const groups = new Map<string, Rect>();
		for (const g of groupsOf(this.board)) groups.set(g.id, { x: g.x, y: g.y, w: g.w, h: g.h });
		this.drag = { kind: "move", sx: e.clientX, sy: e.clientY, start, moved: false, lead: it.id, groups, carried };
	}

	/** Screen position of an item's centre (used for rotating). */
	protected centreOnScreen(it: BoardItem) {
		const r = this.el.getBoundingClientRect();
		return { x: r.left + this.panX + (it.x + it.w / 2) * this.zoom, y: r.top + this.panY + (it.y + it.h / 2) * this.zoom };
	}

	/** Pointer moved: update whatever is being dragged. */
	protected onMove(e: PointerEvent) {
		const d = this.drag;
		if (!d) return;
		if (d.kind === "pan") {
			this.panX = d.px + (e.clientX - d.sx);
			this.panY = d.py + (e.clientY - d.sy);
			this.applyTransformOnly();
			return;
		}
		const dxs = e.clientX - d.sx, dys = e.clientY - d.sy;
		if (!d.moved) {
			if (Math.abs(dxs) + Math.abs(dys) < 3) return;
			d.moved = true;
			if (d.kind !== "marquee") this.snapshot();
		}
		const dx = dxs / this.zoom, dy = dys / this.zoom;
		if (d.kind === "marquee") {
			const p = this.toBoard(e.clientX, e.clientY);
			const x1 = Math.min(d.bx, p.x), y1 = Math.min(d.by, p.y), x2 = Math.max(d.bx, p.x), y2 = Math.max(d.by, p.y);
			if (!this.marqueeEl) this.marqueeEl = this.boardEl.createDiv({ cls: "ib-marquee" });
			Object.assign(this.marqueeEl.style, { left: x1 + "px", top: y1 + "px", width: x2 - x1 + "px", height: y2 - y1 + "px" });
			const hit = new Set(d.base);
			for (const it of this.board.items) {
				// a group is only picked up when the box goes all the way round it
				if (it.type === "group") { if (it.x >= x1 && it.x + it.w <= x2 && it.y >= y1 && it.y + it.h <= y2) hit.add(it.id); continue; }
				if (it.x < x2 && it.x + it.w > x1 && it.y < y2 && it.y + it.h > y1) hit.add(it.id);
			}
			this.selected = hit;
			for (const [id, el] of this.itemEls) el.toggleClass("is-selected", hit.has(id));
			this.host.selectionChanged();
			return;
		}
		if (d.kind === "move") {
			const lead = this.item(d.lead)!;
			const ls = d.start.get(d.lead) ?? { x: lead.x, y: lead.y };
			let nx = this.snap(ls.x + dx) - ls.x, ny = this.snap(ls.y + dy) - ls.y;
			if (d.carried?.size) {
				// a moving group and its items move as one block, stopping at the board edge together
				let minX = -Infinity, maxX = Infinity, minY = -Infinity, maxY = Infinity;
				for (const [id, s] of d.start) {
					const it = this.item(id); if (!it) continue;
					minX = Math.max(minX, -s.x); maxX = Math.min(maxX, this.board.width - it.w - s.x);
					minY = Math.max(minY, -s.y); maxY = Math.min(maxY, this.board.height - it.h - s.y);
				}
				nx = Math.max(minX, Math.min(maxX, nx)); ny = Math.max(minY, Math.min(maxY, ny));
			}
			if (!d.bends) {
				d.bends = new Map();
				for (const c of this.board.connectors)
					if (c.points?.length && c.from.item && c.to.item && d.start.has(c.from.item) && d.start.has(c.to.item)) d.bends.set(c.id, c.points.map((p) => ({ ...p })));
			}
			for (const [cid, pts] of d.bends) { const c = this.conn(cid); if (c) c.points = pts.map((p) => ({ x: p.x + nx, y: p.y + ny })); }
			for (const [id, s] of d.start) {
				const it = this.item(id);
				if (!it) continue;
				it.x = s.x + nx; it.y = s.y + ny;
				this.clampItem(it);
				const el = this.itemEls.get(id);
				if (el) { this.position(el, it); el.addClass("is-dragging"); }
			}
			this.renderLines();
			this.host.highlightTab(this.otherTab(e));
			// show which group the item will land in
			if (d.groups?.size) {
				const moving = new Set([...d.start.keys()].filter((id) => isGroup(this.item(id))));
				const target = isGroup(lead) ? null : groupAtPoint(this.board, lead.x + lead.w / 2, lead.y + lead.h / 2, d.groups, moving);
				d.dropGroup = target?.id ?? null;
				for (const g of groupsOf(this.board)) this.itemEls.get(g.id)?.toggleClass("is-group-target", g.id === d.dropGroup);
			}
		} else if (d.kind === "resize") {
			const it = this.item(d.id)!;
			const a = (-it.rotation * Math.PI) / 180;
			const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
			it.w = Math.max(MIN_W, this.snap(d.w + lx));
			it.h = Math.max(MIN_H, this.snap(d.h + ly));
			if (e.shiftKey) { const k = Math.max(it.w / d.w, it.h / d.h); it.w = Math.round(d.w * k); it.h = Math.round(d.h * k); }
			it.w = Math.min(it.w, this.board.width - it.x);
			it.h = Math.min(it.h, this.board.height - it.y);
			if (it.type === "postit" && it.image.w > it.w) it.image.w = it.w;
			this.reRenderOne(it);
			this.renderLines();
		} else if (d.kind === "rotate") {
			const it = this.item(d.id)!;
			const c = this.centreOnScreen(it);
			let deg = d.r0 + ((Math.atan2(e.clientY - c.y, e.clientX - c.x) - d.a0) * 180) / Math.PI;
			if (e.shiftKey) deg = Math.round(deg / 15) * 15;
			it.rotation = Math.round(((deg % 360) + 360) % 360);
			const el = this.itemEls.get(it.id);
			if (el) this.position(el, it);
		} else if (d.kind === "pic") {
			const it = this.item(d.id) as PostIt;
			it.image.x = Math.round(Math.max(-it.image.w + 20, Math.min(it.w - 20, d.x + dx)));
			it.image.y = Math.round(Math.max(-20, Math.min(it.h - 20, d.y + dy)));
			this.reRenderOne(it);
		} else if (d.kind === "picsize") {
			const it = this.item(d.id) as PostIt;
			it.image.w = Math.round(Math.max(20, Math.min(it.w * 2, d.w + dx)));
			this.reRenderOne(it);
		} else if (d.kind === "connnode") {
			const c = this.conn(d.conn);
			if (!c?.points?.[d.index]) return;
			const p = this.toBoard(e.clientX, e.clientY);
			c.points[d.index] = { x: this.snap(p.x), y: this.snap(p.y) };
			this.renderLines();
		} else if (d.kind === "connend") {
			const c = this.conn(d.conn);
			if (!c) return;
			const p = this.toBoard(e.clientX, e.clientY);
			const other = d.end === "from" ? c.to : c.from;
			c[d.end] = { item: null, x: Math.round(p.x), y: Math.round(p.y) };
			const target = this.itemAt(p, other.item)?.id ?? null;
			if (target !== this.hoverTarget) {
				if (this.hoverTarget) { const old = this.itemEls.get(this.hoverTarget); old?.removeClass("is-link-target"); old?.querySelector(".ib-anchors")?.remove(); }
				if (target) this.showAnchors(target);
				this.hoverTarget = target;
			}
			if (target) {
				// show the line going to the spot it will attach to, and light up that spot
				const it = this.item(target)!;
				const a = this.anchorFor(it, p);
				this.itemEls.get(target)?.querySelectorAll<HTMLElement>(".ib-anchor").forEach((dot) =>
					dot.toggleClass("is-hot", a.fx === undefined ? dot.dataset.auto === "1" : Number(dot.dataset.fx) === a.fx && Number(dot.dataset.fy) === a.fy));
				c[d.end] = { item: target, x: Math.round(p.x), y: Math.round(p.y), ...a };
			}
			this.renderLines();
		}
		this.host.selectionChanged();
	}

	/** The board tab under the pointer, if the user is dragging items onto another tab. */
	protected otherTab(e: PointerEvent): string | null {
		const id = this.host.tabAt(e.clientX, e.clientY);
		return id && id !== this.board.id ? id : null;
	}
	/** Redraw a single item in place. */
	protected reRenderOne(it: BoardItem) {
		const old = this.itemEls.get(it.id);
		const fresh = this.renderItem(it);
		if (old && old.parentElement) old.replaceWith(fresh); else this.itemsEl.appendChild(fresh);
	}

	protected static ANCHORS: [number, number][] = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
	/** Dots showing where a line can attach: corners and the middle of each side, plus the centre for "best side automatically". */
	protected showAnchors(id: string) {
		const el = this.itemEls.get(id);
		if (!el) return;
		el.addClass("is-link-target");
		el.querySelector(".ib-anchors")?.remove();
		const box = el.createDiv({ cls: "ib-anchors" });
		for (const [fx, fy] of BoardCanvas.ANCHORS) {
			const d = box.createDiv({ cls: "ib-anchor" });
			d.style.left = fx * 100 + "%"; d.style.top = fy * 100 + "%";
			d.dataset.fx = String(fx); d.dataset.fy = String(fy);
		}
		const auto = box.createDiv({ cls: "ib-anchor ib-anchor-auto", attr: { "aria-label": "Let go here to attach on the best side automatically" } });
		auto.dataset.auto = "1";
	}
	/** Where on an item a line dropped at p attaches: near the centre = automatic, near a dot = that dot, otherwise the nearest edge. */
	protected anchorFor(it: BoardItem, p: { x: number; y: number }): { fx?: number; fy?: number } {
		const cl = (v: number) => Math.max(0, Math.min(1, v));
		const rx = cl((p.x - it.x) / it.w), ry = cl((p.y - it.y) / it.h);
		if (rx > 0.3 && rx < 0.7 && ry > 0.3 && ry < 0.7) return {};
		let best: [number, number] = [0.5, 0], bd = Infinity;
		for (const [fx, fy] of BoardCanvas.ANCHORS) {
			const dd = Math.hypot((fx - rx) * it.w, (fy - ry) * it.h);
			if (dd < bd) { bd = dd; best = [fx, fy]; }
		}
		if (bd <= Math.max(14, 18 / this.zoom)) return { fx: best[0], fy: best[1] };
		const dist = [rx, 1 - rx, ry, 1 - ry];
		const k = dist.indexOf(Math.min(...dist));
		const r = (v: number) => Math.round(v * 1000) / 1000;
		return k === 0 ? { fx: 0, fy: r(ry) } : k === 1 ? { fx: 1, fy: r(ry) } : k === 2 ? { fx: r(rx), fy: 0 } : { fx: r(rx), fy: 1 };
	}

	/** Pointer released: finish the drag (drop on a tab, connect a line, select…). */
	protected onUp(e: PointerEvent) {
		const d = this.drag;
		this.drag = null;
		this.el.removeClass("is-panning");
		if (this.el.hasPointerCapture(e.pointerId)) this.el.releasePointerCapture(e.pointerId);
		if (!d) return;
		if (d.kind === "pan") { this.applyTransform(); return; }
		if (d.kind === "marquee") { this.marqueeEl?.remove(); this.marqueeEl = null; this.render(); return; }
		if (d.kind === "rotate" && !d.moved) { this.rotate([d.id]); return; }
		if (d.kind === "connend") {
			const c = this.conn(d.conn);
			if (c && this.hoverTarget) {
				const it = this.item(this.hoverTarget)!;
				const p = this.toBoard(e.clientX, e.clientY);
				c[d.end] = { item: this.hoverTarget, x: Math.round(p.x), y: Math.round(p.y), ...this.anchorFor(it, p) };
			}
			if (this.hoverTarget) { const el = this.itemEls.get(this.hoverTarget); el?.removeClass("is-link-target"); el?.querySelector(".ib-anchors")?.remove(); }
			this.hoverTarget = null;
			// a line pulled from an item but let go almost straight away is removed
			if (c && c.from.item && !c.to.item) {
				const it = this.item(c.from.item);
				if (it && c.to.x >= it.x - 4 && c.to.x <= it.x + it.w + 4 && c.to.y >= it.y - 4 && c.to.y <= it.y + it.h + 4) {
					this.board.connectors = this.board.connectors.filter((x) => x.id !== c.id);
					this.host.history(this.board.id).undo.pop();
					this.selectedConn = null;
					this.selected = new Set([it.id]);
				}
			}
			if (!d.moved) { this.render(); return; }
			this.commit();
			return;
		}
		if (!d.moved) return;
		if (d.kind === "move") {
			this.host.highlightTab(null);
			const target = this.otherTab(e);
			if (target) {
				for (const [id, s] of d.start) { const it = this.item(id); if (it) { it.x = s.x; it.y = s.y; } }
				const b = this.host.store.get(target);
				if (b) { this.host.history(this.board.id).undo.pop(); this.moveToBoard([...d.start.keys()], b); return; }
			}
			// items dropped inside a group join it; items dragged out of their group leave it.
			// Group boxes are taken from before the drag; a moving group's box is where it is now.
			if (d.groups) {
				const moving = new Set([...d.start.keys()].filter((id) => isGroup(this.item(id))));
				const rects = new Map(d.groups);
				for (const id of moving) { const g = this.item(id)!; rects.set(id, { x: g.x, y: g.y, w: g.w, h: g.h }); }
				regroup(this.board, [...d.start.keys()].filter((id) => !d.carried?.has(id)), rects);
			}
		}
		this.commit();
	}
}
