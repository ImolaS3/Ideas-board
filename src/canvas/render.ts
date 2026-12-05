/**
 * Board canvas, part 2 of 5: rendering.
 *
 * Turns the board's data (items and connectors) into DOM elements. Every item is an absolutely
 * positioned <div> inside the board; borders, shapes and connector lines are drawn with SVG.
 * render() rebuilds everything; reRenderOne() (in input.ts) refreshes a single item while dragging.
 */
import { loadPdfJs, TFile } from "obsidian";
import { BoardItem, CardItem, GroupItem, LinkItem, MediaItem, PostIt, ShapeItem, SketchItem, TaskItem } from "../types";
import { dashFor, scalePath, shapeDef, svgEl } from "../shapes";
import { arrowHead, between, geometry } from "../connectors";
import { icon as setIcon } from "../icon";
import { badImages, pdfThumbs } from "./state";
import { CanvasBase } from "./state";

/** The parts of PDF.js (which Obsidian provides) used to draw a PDF's first page. */
interface PdfPage {
	getViewport(o: { scale: number }): { width: number; height: number };
	render(o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }): { promise: Promise<void> };
}
interface PdfJs {
	getDocument(o: { data: Uint8Array }): { promise: Promise<{ getPage(n: number): Promise<PdfPage> }> };
}

export abstract class CanvasRender extends CanvasBase {
	// ---------- implemented in later parts ----------
	/** Redraw just one item, e.g. while it is being dragged (input.ts). */
	protected abstract reRenderOne(it: BoardItem): void;
	/** Add a new line below a task line when Enter is pressed (actions.ts). */
	protected abstract addTaskLineAfter(lineId: string): void;

	// ---------- rendering ----------
	render() {
		if (this.disposed) return;
		const b = this.board;
		this.boardEl.style.width = b.width + "px";
		this.boardEl.style.height = b.height + "px";
		const bg = b.background;
		this.boardEl.style.backgroundColor = bg.color;
		const layers: string[] = [], sizes: string[] = [], repeats: string[] = [];
		if (b.grid.show) {
			layers.push(`radial-gradient(circle, rgba(0,0,0,0.25) 1.2px, transparent 1.3px)`);
			sizes.push(`${b.grid.size}px ${b.grid.size}px`);
			repeats.push("repeat");
		}
		if (bg.kind === "image" && bg.image) {
			const src = this.host.images.src(bg.image);
			if (src) {
				layers.push(`url("${src}")`);
				sizes.push(bg.mode === "stretch" ? "100% 100%" : "auto");
				repeats.push(bg.mode === "stretch" ? "no-repeat" : "repeat");
			}
		}
		this.boardEl.style.backgroundImage = layers.join(", ");
		this.boardEl.style.backgroundSize = sizes.join(", ");
		this.boardEl.style.backgroundRepeat = repeats.join(", ");
		this.boardEl.style.backgroundPosition = layers.map(() => "0 0").join(", ");
		this.applyTransformOnly();

		this.boardEl.empty();
		this.itemEls.clear();
		this.itemsEl = this.boardEl.createDiv({ cls: "ib-items" });
		// group containers go underneath everything else
		for (const it of b.items) if (it.type === "group") this.itemsEl.appendChild(this.renderItem(it));
		for (const it of b.items) if (it.type !== "group") this.itemsEl.appendChild(this.renderItem(it));
		this.linesSvg = svgEl("svg", { class: "ib-lines", width: b.width, height: b.height }, this.boardEl);
		this.renderLines();
		if (!b.items.length && !b.connectors.length) {
			this.boardEl.createDiv({ cls: "ib-empty-hint", text: "This board is empty. Drag anything you like from the left onto it." });
		}
		this.boardEl.createDiv({ cls: "ib-board-grip", attr: { "aria-label": "Drag to resize the board" } }).dataset.role = "board-grip";
		this.host.selectionChanged();
	}

	/** Turn "#rrggbb" plus an opacity into an rgba() colour. */
	protected hexA(hex: string, a: number): string {
		const m = /^#?([0-9a-f]{6})$/i.exec(hex);
		if (!m) return hex;
		const n = parseInt(m[1], 16);
		return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
	}
	/** CSS background for an item's fill pattern (lines, grid, dots…). */
	protected patternCss(p: string, c: string): string {
		const l = `${c} 0 1.5px, transparent 1.5px 9px`;
		switch (p) {
			case "hatch": return `repeating-linear-gradient(45deg, ${l})`;
			case "cross": return `repeating-linear-gradient(45deg, ${l}), repeating-linear-gradient(-45deg, ${l})`;
			case "vertical": return `repeating-linear-gradient(90deg, ${l})`;
			case "horizontal": return `repeating-linear-gradient(0deg, ${l})`;
			default: return "";
		}
	}

	/** Shared look for box-shaped items: fill, pattern, outline (drawn as SVG so dot-dash works). */
	protected decorateBox(el: HTMLElement, it: BoardItem, radius = 3) {
		const s = it.style;
		el.style.backgroundColor = this.hexA(s.fill, s.opacity);
		const pat = this.patternCss(s.fillPattern, s.patternColor);
		if (pat) el.style.backgroundImage = pat;
		el.style.borderRadius = radius + "px";
		if (s.outlineWidth > 0) {
			const svg = svgEl("svg", { class: "ib-border", width: it.w, height: it.h }, el);
			const sw = s.outlineWidth;
			svgEl("rect", {
				x: sw / 2, y: sw / 2, width: Math.max(0, it.w - sw), height: Math.max(0, it.h - sw), rx: radius,
				fill: "none", stroke: s.outline, "stroke-width": sw, "stroke-dasharray": dashFor(s.outlineType, sw), "stroke-linecap": "round",
			}, svg);
		}
	}
	/** Apply an item's font, size, colour and alignment. */
	protected textStyle(el: HTMLElement, it: BoardItem) {
		const s = it.style;
		el.style.color = s.textColor;
		el.style.fontSize = s.fontSize + "px";
		if (s.font) el.style.fontFamily = `"${s.font}", var(--font-interface)`;
		el.style.fontWeight = s.bold ? "700" : "400";
		el.style.fontStyle = s.italic ? "italic" : "normal";
		el.style.textDecoration = s.underline ? "underline" : "";
	}
	/** The text area of an item, styled with its text settings. */
	protected textBox(parent: HTMLElement, it: BoardItem): HTMLElement {
		const text = parent.createDiv({ cls: "ib-text" });
		text.style.textAlign = it.style.alignH;
		text.style.justifyContent = it.style.alignV === "top" ? "flex-start" : it.style.alignV === "middle" ? "center" : "flex-end";
		return text;
	}
	/** A piece of text that becomes editable in place while the item is being edited. */
	protected editable(parent: HTMLElement, cls: string, field: string, value: string, placeholder: string, multiline = false): HTMLElement {
		const e = parent.createDiv({ cls: `${cls} ib-editable`, attr: { contenteditable: "true", "data-placeholder": placeholder } });
		e.dataset.field = field;
		e.setText(value);
		e.addEventListener("keydown", (ev) => {
			ev.stopPropagation();
			if (ev.key === "Escape" || (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey))) { ev.preventDefault(); this.finishEdit(); return; }
			if (ev.key === "Enter" && !multiline) {
				ev.preventDefault();
				if (field.startsWith("line:")) this.addTaskLineAfter(field.slice(5));
			}
		});
		return e;
	}

	/** Create the element for one item, using the renderer for its type. */
	protected renderItem(it: BoardItem): HTMLElement {
		const el = createDiv({ cls: `ib-item ib-${it.type}` });
		el.dataset.id = it.id;
		this.itemEls.set(it.id, el);
		this.position(el, it);
		this.textStyle(el, it);
		if (this.selected.has(it.id)) el.addClass("is-selected");
		if (it.locked) el.addClass("is-locked");
		if (this.hoverTarget === it.id) el.addClass("is-link-target");
		const editing = this.editing === it.id;
		if (editing) el.addClass("is-editing");
		switch (it.type) {
			case "postit": this.renderPostIt(el, it, editing); break;
			case "shape": this.renderShape(el, it, editing); break;
			case "task": this.renderTask(el, it, editing); break;
			case "card": this.renderCard(el, it, editing); break;
			case "sketch": this.renderSketch(el, it); break;
			case "link": this.renderLink(el, it, editing); break;
			case "group": this.renderGroup(el, it); break;
			default: this.renderMedia(el, it, editing);
		}
		if (editing) {
			window.setTimeout(() => {
				const want = this.editFocus ? el.querySelector<HTMLElement>(`[data-field="${this.editFocus}"]`) : null;
				const t = want ?? el.querySelector<HTMLElement>(".ib-editable");
				if (!t) return;
				t.focus();
				const r = el.ownerDocument.createRange();
				r.selectNodeContents(t);
				if (want) r.collapse(false);
				const sel = el.ownerDocument.getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
			}, 0);
		}
		if (this.selected.has(it.id) && !editing && !it.locked) {
			const del = el.createDiv({ cls: "ib-handle ib-h-del", attr: { "aria-label": "Delete" } });
			setIcon(del, "trash-2"); del.dataset.role = "delete";
			if (it.type === "group") del.setAttr("aria-label", "Remove the group border (the items stay)");
			if (it.type !== "group") {
				const rot = el.createDiv({ cls: "ib-handle ib-h-rot", attr: { "aria-label": "Rotate 90° (click) or drag to turn" } });
				setIcon(rot, "rotate-cw"); rot.dataset.role = "rotate";
			}
			// a group with items in it sizes itself, so it only gets a resize handle while empty
			if (it.type !== "group" || !it.members.length) {
				const rs = el.createDiv({ cls: "ib-handle ib-h-size", attr: { "aria-label": "Drag to resize" } });
				setIcon(rs, "move-diagonal-2|maximize-2"); rs.dataset.role = "resize";
			}
			if (this.selected.size === 1 && it.type !== "group") {
				for (const side of ["top", "right", "bottom", "left"]) {
					const d = el.createDiv({ cls: `ib-linkdot ib-linkdot-${side}`, attr: { "aria-label": "Drag to draw a line to another item" } });
					d.dataset.role = "linkdot";
				}
			}
		}
		return el;
	}

	/**
	 * Group container: a rounded border. Only the border itself (and a wide invisible strip along it)
	 * can be clicked, so the empty space inside still works like the board: you can click, drag-select
	 * or drop things there.
	 */
	protected renderGroup(el: HTMLElement, it: GroupItem) {
		const s = it.style, sw = Math.max(0, s.outlineWidth);
		const r = Math.max(0, Math.min(it.radius, it.w / 2, it.h / 2));
		const svg = svgEl("svg", { class: "ib-group-svg", width: it.w, height: it.h }, el);
		const box = { x: sw / 2, y: sw / 2, width: Math.max(0, it.w - sw), height: Math.max(0, it.h - sw), rx: r };
		if (s.opacity > 0) svgEl("rect", { ...box, fill: s.fill, "fill-opacity": s.opacity, stroke: "none", class: "ib-group-fill" }, svg);
		if (sw > 0) svgEl("rect", { ...box, fill: "none", stroke: s.outline, "stroke-width": sw, "stroke-dasharray": dashFor(s.outlineType, sw), "stroke-linecap": "round", class: "ib-group-line" }, svg);
		svgEl("rect", { ...box, fill: "none", stroke: "transparent", "stroke-width": Math.max(14, sw + 10), class: "ib-group-hit" }, svg);
	}

	/** Post-it: title, note link, optional picture, and a link to its note. */
	protected renderPostIt(el: HTMLElement, it: PostIt, editing: boolean) {
		this.decorateBox(el, it);
		const file = this.noteFile(it);
		let src: string | null = null;
		if (it.image.mode === "custom" && it.image.src && !badImages.has(it.image.src)) src = it.image.src;
		else if (it.image.mode === "note" && it.notePath) src = this.host.images.list(it.notePath).find((s) => !badImages.has(s)) ?? null;
		const pic = el.createDiv({ cls: "ib-pic" });
		if (it.image.manual) {
			pic.style.left = it.image.x + "px";
			pic.style.top = it.image.y + "px";
			pic.style.width = it.image.w + "px";
		} else {
			// keep the picture's shape, centred at the top: a third of the height, or a set height / width
			pic.addClass("ib-pic-top");
			const by = it.image.fitBy ?? "third", v = it.image.fitSize ?? 80;
			if (by === "width") {
				const w = Math.max(20, Math.min(v, it.w - 16));
				pic.addClass("ib-pic-fitw");
				pic.style.width = w + "px";
				pic.style.left = Math.round((it.w - w) / 2) + "px";
			} else {
				pic.addClass("ib-pic-fit");
				pic.style.height = Math.max(20, by === "height" ? Math.min(v, it.h - 16) : Math.round(it.h / 3) - 8) + "px";
			}
		}
		const url = src ? this.host.images.src(src) : "";
		if (src && url) {
			const img = pic.createEl("img", { attr: { src: url, draggable: "false" } });
			// a picture that can't be shown (dead web link, unsupported file) is skipped: the next one in the note is tried, or none
			img.addEventListener("error", () => { badImages.add(src); const cur = this.item(it.id); if (cur) this.reRenderOne(cur); });
		} else pic.addClass("ib-hidden");
		if (this.picEditing === it.id) { pic.addClass("is-adjusting"); pic.createDiv({ cls: "ib-pic-grip" }).dataset.role = "pic-size"; }

		const text = this.textBox(el, it);
		const title = it.title || (file ? file.basename : it.notePath ? it.notePath.split("/").pop()!.replace(/\.md$/, "") : "");
		if (editing) {
			this.editable(text, "ib-title", "title", it.title || title, "Title");
			this.editable(text, "ib-desc", "desc", it.description, "Description", true);
			if (it.linkUrl) text.createDiv({ cls: "ib-link", text: it.linkText || it.linkUrl });
			return;
		}
		if (title) text.createDiv({ cls: "ib-title", text: title });
		if (it.description) text.createDiv({ cls: "ib-desc", text: it.description });
		else if (file) {
			const fm: Record<string, unknown> = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
			const d = [fm.description, fm.summary].find((v): v is string => typeof v === "string" && !!v.trim());
			if (d) text.createDiv({ cls: "ib-desc ib-desc-note", text: d });
		}
		if (it.linkUrl) this.webLink(text, it.linkText || it.linkUrl, it.linkUrl);
		if (!it.notePath) text.createDiv({ cls: "ib-unlinked", text: "Not linked to a note yet (right-click › Link to note…)" });
		else if (!file) text.createDiv({ cls: "ib-unlinked", text: "Note not found: it may have been deleted" });
	}
	/** A clickable web link inside an item. */
	protected webLink(parent: HTMLElement, text: string, url: string) {
		const a = parent.createEl("a", { cls: "ib-link", text, href: url });
		a.setAttr("aria-label", url);
		a.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); window.open(url); });
		a.addEventListener("pointerdown", (e) => e.stopPropagation());
	}

	/** Basic shape: the SVG outline plus optional text in the middle. */
	protected renderShape(el: HTMLElement, it: ShapeItem, editing: boolean) {
		const s = it.style, def = shapeDef(it.shape);
		const sw = Math.max(s.outlineWidth, def.open ? 1 : 0);
		const pad = sw + 2;
		const svg = svgEl("svg", { class: "ib-shape-svg", width: it.w + pad * 2, height: it.h + pad * 2, viewBox: `${-pad} ${-pad} ${it.w + pad * 2} ${it.h + pad * 2}` }, el);
		svg.style.left = -pad + "px";
		svg.style.top = -pad + "px";
		const d = scalePath(def.d, it.w, it.h);
		const rule = def.evenodd ? "evenodd" : "nonzero";
		if (!def.open) {
			svgEl("path", { d, fill: s.fill, "fill-opacity": s.opacity, "fill-rule": rule }, svg);
			if (s.fillPattern !== "none") {
				const pid = `ibp-${it.id}`;
				const defs = svgEl("defs", {}, svg);
				const rot = s.fillPattern === "vertical" ? 0 : s.fillPattern === "horizontal" ? 90 : 45;
				const pat = svgEl("pattern", { id: pid, patternUnits: "userSpaceOnUse", width: 9, height: 9, patternTransform: `rotate(${rot})` }, defs);
				svgEl("line", { x1: 0, y1: 0, x2: 0, y2: 9, stroke: s.patternColor, "stroke-width": 1.5 }, pat);
				if (s.fillPattern === "cross") svgEl("line", { x1: 0, y1: 0, x2: 9, y2: 0, stroke: s.patternColor, "stroke-width": 1.5 }, pat);
				svgEl("path", { d, fill: `url(#${pid})`, "fill-rule": rule }, svg);
			}
		}
		if (sw > 0) {
			svgEl("path", { d, fill: "none", stroke: s.outline, "stroke-width": sw, "stroke-dasharray": dashFor(s.outlineType, sw), "stroke-linejoin": "round", "stroke-linecap": "round", "fill-rule": rule }, svg);
		}
		if (def.open) {
			// a wide invisible line so thin shapes are easy to click
			svgEl("path", { d, fill: "none", stroke: "transparent", "stroke-width": 14, class: "ib-shape-hit" }, svg);
		}
		const text = this.textBox(el, it);
		text.addClass("ib-shape-text");
		if (editing) this.editable(text, "ib-desc", "text", it.text, "Type here", true);
		else if (it.text) text.createDiv({ cls: "ib-desc", text: it.text });
	}

	/** Task list: a tick box and text for every line. */
	protected renderTask(el: HTMLElement, it: TaskItem, editing: boolean) {
		this.decorateBox(el, it, 6);
		const box = el.createDiv({ cls: "ib-task-body" });
		box.style.textAlign = it.style.alignH;
		if (editing) this.editable(box, "ib-task-title", "title", it.title, "Title");
		else box.createDiv({ cls: "ib-task-title", text: it.title || "Tasks" });
		const list = box.createDiv({ cls: "ib-task-list" });
		for (const line of it.lines) {
			const row = list.createDiv({ cls: "ib-task-row" + (line.done ? " is-done" : "") });
			row.dataset.line = line.id;
			const cb = row.createDiv({ cls: "ib-task-check", attr: { "aria-label": line.done ? "Mark as not done" : "Tick off" } });
			cb.dataset.role = "check";
			if (line.done) setIcon(cb, "check");
			if (editing) this.editable(row, "ib-task-text", `line:${line.id}`, line.text, "New item");
			else row.createDiv({ cls: "ib-task-text", text: line.text || " " });
		}
		if (!editing) list.createDiv({ cls: "ib-task-add", text: "+ Add item" }).dataset.role = "task-add";
	}

	/** Card: a heading over a lined, squared or dotted surface. */
	protected renderCard(el: HTMLElement, it: CardItem, editing: boolean) {
		this.decorateBox(el, it, 2);
		const surf = el.createDiv({ cls: `ib-card-surface ib-surface-${it.surface}` });
		surf.style.textAlign = it.style.alignH;
		if (editing) {
			this.editable(surf, "ib-card-title", "title", it.title, "Heading");
			this.editable(surf, "ib-card-body", "body", it.body, "Write here", true);
		} else {
			surf.createDiv({ cls: "ib-card-title", text: it.title || " " });
			surf.createDiv({ cls: "ib-card-body", text: it.body });
		}
	}

	/** Sketch: the saved drawing, or a hint to double-click and draw. */
	protected renderSketch(el: HTMLElement, it: SketchItem) {
		this.decorateBox(el, it);
		const f = it.src ? this.app.vault.getAbstractFileByPath(it.src) : null;
		const body = el.createDiv({ cls: "ib-media-body" });
		if (f instanceof TFile) {
			body.createEl("img", { cls: "ib-fill-img", attr: { src: this.app.vault.getResourcePath(f), draggable: "false" } });
		} else {
			const p = body.createDiv({ cls: "ib-placeholder" });
			setIcon(p.createDiv(), "pen-tool|pencil");
			p.createDiv({ text: "Double-click to draw" });
		}
	}

	/** Link preview: page picture, title and site name. */
	protected renderLink(el: HTMLElement, it: LinkItem, editing: boolean) {
		this.decorateBox(el, it, 8);
		if (!it.url) {
			const p = el.createDiv({ cls: "ib-placeholder" });
			setIcon(p.createDiv(), "globe");
			p.createDiv({ text: "Double-click to add a web address" });
			return;
		}
		const row = el.createDiv({ cls: "ib-linkcard" });
		if (it.image) row.createEl("img", { cls: "ib-linkcard-img", attr: { src: it.image, draggable: "false" } });
		else setIcon(row.createDiv({ cls: "ib-linkcard-icon" }), "globe");
		const t = row.createDiv({ cls: "ib-linkcard-text" });
		if (editing) this.editable(t, "ib-linkcard-title", "title", it.title, "Title");
		else t.createDiv({ cls: "ib-linkcard-title", text: it.title || it.url });
		t.createDiv({ cls: "ib-linkcard-site", text: it.site });
		this.webLink(t, "Open", it.url);
	}

	/** Photo, video, audio or PDF: shows the file from the vault. */
	protected renderMedia(el: HTMLElement, it: MediaItem, editing: boolean) {
		this.decorateBox(el, it);
		const words = { photo: "a picture", video: "a video", audio: "a sound file", pdf: "a PDF" }[it.type];
		const icons = { photo: "image", video: "clapperboard|video", audio: "music", pdf: "file-text" }[it.type];
		const body = el.createDiv({ cls: "ib-media-body" });
		const f = it.src ? this.app.vault.getAbstractFileByPath(it.src) : null;
		if (!(f instanceof TFile)) {
			const p = body.createDiv({ cls: "ib-placeholder" });
			setIcon(p.createDiv(), icons);
			p.createDiv({ text: it.src ? `File not found: ${it.src}` : `Double-click to add ${words}` });
		} else {
			const src = this.app.vault.getResourcePath(f);
			if (it.type === "photo") {
				body.createEl("img", { cls: "ib-fill-img", attr: { src, draggable: "false" } }).style.objectFit = it.fit;
			} else if (it.type === "video") {
				body.createEl("video", { cls: "ib-fill-img", attr: { src, controls: "", preload: "metadata" } }).style.objectFit = it.fit;
			} else if (it.type === "audio") {
				const head = body.createDiv({ cls: "ib-audio-head" });
				setIcon(head.createDiv({ cls: "ib-audio-icon" }), "music");
				head.createDiv({ cls: "ib-audio-name", text: f.basename });
				body.createEl("audio", { attr: { src, controls: "", preload: "metadata" } });
			} else {
				const thumb = pdfThumbs.get(f.path + f.stat?.mtime);
				if (thumb) body.createEl("img", { cls: "ib-fill-img ib-pdf-page", attr: { src: thumb, draggable: "false" } });
				else {
					const p = body.createDiv({ cls: "ib-placeholder" });
					setIcon(p.createDiv(), "file-text");
					void this.makePdfThumb(f, it.id);
				}
				body.createDiv({ cls: "ib-pdf-name", text: f.basename });
			}
		}
		if (editing) this.editable(el.createDiv({ cls: "ib-caption" }), "ib-desc", "caption", it.caption, "Caption", true);
		else if (it.caption) el.createDiv({ cls: "ib-caption", text: it.caption });
	}

	/** Draw the first page of a PDF into a picture (once per file). */
	protected async makePdfThumb(f: TFile, itemId: string) {
		const key = f.path + f.stat?.mtime;
		if (pdfThumbs.has(key)) return;
		pdfThumbs.set(key, "");
		try {
			const pdfjs = (await loadPdfJs()) as PdfJs;
			const data = await this.app.vault.readBinary(f);
			const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
			const page = await doc.getPage(1);
			const vp = page.getViewport({ scale: 1 });
			const v2 = page.getViewport({ scale: 400 / vp.width });
			const cv = createEl("canvas");
			cv.width = v2.width; cv.height = v2.height;
			await page.render({ canvasContext: cv.getContext("2d")!, viewport: v2 }).promise;
			pdfThumbs.set(key, cv.toDataURL("image/png"));
			const it = this.item(itemId);
			if (it) this.reRenderOne(it);
		} catch (e) {
			console.error("Ideas Board: PDF preview failed", e);
		}
	}

	/** Place and rotate an item's element at its board position. */
	protected position(el: HTMLElement, it: BoardItem) {
		el.style.left = it.x + "px";
		el.style.top = it.y + "px";
		el.style.width = it.w + "px";
		el.style.height = it.h + "px";
		el.style.transform = it.rotation ? `rotate(${it.rotation}deg)` : "";
	}

	// ---------- lines ----------
	protected renderLines() {
		const svg = this.linesSvg;
		while (svg.firstChild) svg.removeChild(svg.firstChild);
		const b = this.board;
		if (b.showNoteLinks) {
			const links = this.app.metadataCache.resolvedLinks ?? {};
			const posts = b.items.filter((i): i is PostIt => i.type === "postit" && !!i.notePath);
			const g = svgEl("g", { class: "ib-notelinks" }, svg);
			for (let i = 0; i < posts.length; i++) for (let j = i + 1; j < posts.length; j++) {
				const a = posts[i], c = posts[j];
				if (links[a.notePath!]?.[c.notePath!] || links[c.notePath!]?.[a.notePath!]) {
					const seg = between(a, c);
					svgEl("line", { x1: seg.a.x, y1: seg.a.y, x2: seg.b.x, y2: seg.b.y }, g);
				}
			}
		}
		for (const c of b.connectors) {
			const geo = geometry(b, c);
			const g = svgEl("g", { class: "ib-conn" + (this.selectedConn === c.id ? " is-selected" : "") }, svg);
			g.dataset.conn = c.id;
			svgEl("path", { d: geo.d, class: "ib-conn-hit" }, g);
			svgEl("path", { d: geo.d, fill: "none", stroke: c.color, "stroke-width": c.width, "stroke-dasharray": dashFor(c.line, c.width), "stroke-linecap": "round", "stroke-linejoin": "round", class: "ib-conn-line" }, g);
			if (c.arrows === "end" || c.arrows === "both") svgEl("path", { d: arrowHead(geo.b, geo.dirB, c.width), fill: c.color }, g);
			if (c.arrows === "start" || c.arrows === "both") svgEl("path", { d: arrowHead(geo.a, geo.dirA, c.width), fill: c.color }, g);
			if (c.label) {
				const t = svgEl("text", { x: geo.mid.x, y: geo.mid.y, class: "ib-conn-label", "text-anchor": "middle", "dominant-baseline": "central", fill: c.color }, g);
				t.textContent = c.label;
			}
			if (this.selectedConn === c.id) {
				// "+" between neighbouring points: drag one to add a bend there
				const ctrl = [geo.a, ...(c.points ?? []), geo.b];
				for (let i = 0; i < ctrl.length - 1; i++) {
					const mx = (ctrl[i].x + ctrl[i + 1].x) / 2, my = (ctrl[i].y + ctrl[i + 1].y) / 2;
					if (Math.hypot(ctrl[i + 1].x - ctrl[i].x, ctrl[i + 1].y - ctrl[i].y) < 30) continue;
					const add = svgEl("g", { class: "ib-conn-add", transform: `translate(${mx.toFixed(1)} ${my.toFixed(1)})` }, g);
					add.dataset.role = "connadd";
					add.dataset.index = String(i);
					svgEl("circle", { r: 7 }, add);
					svgEl("path", { d: "M -4 0 L 4 0 M 0 -4 L 0 4" }, add);
				}
				// bin button just beside the middle of the line
				const del = svgEl("g", { class: "ib-conn-del", transform: `translate(${(geo.mid.x + 16).toFixed(1)} ${(geo.mid.y - 16).toFixed(1)})` }, g);
				del.dataset.role = "conndelete";
				svgEl("circle", { r: 9 }, del);
				svgEl("path", { d: "M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5" }, del);
				(c.points ?? []).forEach((p, i) => {
					const n = svgEl("rect", { x: p.x - 6, y: p.y - 6, width: 12, height: 12, rx: 2, class: "ib-conn-node" }, g);
					n.dataset.role = "connnode";
					n.dataset.index = String(i);
				});
				for (const [end, p] of [["from", geo.a], ["to", geo.b]] as const) {
					const h = svgEl("circle", { cx: p.x, cy: p.y, r: 7, class: "ib-conn-end" + (c[end].item ? " is-attached" : "") }, g);
					h.dataset.role = "connend";
					h.dataset.end = end;
				}
			}
		}
	}
}
