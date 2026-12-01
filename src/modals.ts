/**
 * Small pop-ups used around the plugin: board picker, text prompt, confirm, colour picker with
 * shared swatches, picture choice, background, grid and web link.
 */
import { App, FuzzySuggestModal, Modal, Platform, Setting, TFile, normalizePath, Menu } from "obsidian";
import { DEFAULT_SETTINGS } from "./types";
import { Board, IMAGE_EXT } from "./types";
import { LINE_TYPES, dashFor, svgEl } from "./shapes";

import { NoteBrowserModal } from "./noteBrowser";
export { NoteBrowserModal as NotePickerModal } from "./noteBrowser";

/** Choose a picture from the vault, with the folder browser. */
export class VaultImagePickerModal {
	constructor(private app: App, private onPick: (f: TFile) => void) {}
	/** Open the folder browser, showing pictures only. */
	open() { new NoteBrowserModal(this.app, this.onPick, { kind: "photo", exts: new Set([...IMAGE_EXT]) }).open(); }
}

type BoardChoice = Board | "new";
/** Search-as-you-type list of boards, plus "New board…". */
export class BoardPickerModal extends FuzzySuggestModal<BoardChoice> {
	constructor(app: App, private boards: Board[], private onPick: (b: BoardChoice) => void, placeholder = "Move to board") {
		super(app);
		this.setPlaceholder(placeholder);
	}
	/** Items to choose from. */
	getItems(): BoardChoice[] {
		return [...this.boards, "new"];
	}
	/** Text shown and searched for each item. */
	getItemText(b: BoardChoice): string {
		return b === "new" ? "+ New board…" : b.name;
	}
	/** Called with the chosen item. */
	onChooseItem(b: BoardChoice) {
		this.onPick(b);
	}
}

/** Asks for one line of text (e.g. a board name). */
export class TextPromptModal extends Modal {
	constructor(app: App, private heading: string, private initial: string, private button: string, private onDone: (v: string) => void) {
		super(app);
	}
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText(this.heading);
		let value = this.initial;
		const submit = () => {
			const v = value.trim();
			if (!v) return;
			this.close();
			this.onDone(v);
		};
		new Setting(this.contentEl).setName("Name").addText((t) => {
			t.setValue(this.initial).onChange((v) => (value = v));
			t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
			window.setTimeout(() => { t.inputEl.focus(); t.inputEl.select(); }, 0);
		});
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => b.setButtonText(this.button).setCta().onClick(submit));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

/** Yes / No question. */
export class ConfirmModal extends Modal {
	constructor(app: App, private heading: string, private message: string, private button: string, private onYes: () => void, private danger = false) {
		super(app);
	}
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText(this.heading);
		this.contentEl.createEl("p", { text: this.message });
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => {
				b.setButtonText(this.button).onClick(() => { this.close(); this.onYes(); });
				if (this.danger) b.setWarning(); else b.setCta();
			});
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

/** Opens the Mac colour picker (via a hidden colour input) and reports the chosen colour. */
/** Where the 12 shared colour swatches are kept (set up by the plugin so they persist in its settings). */
let swatchStore: { get: () => string[]; set: (list: string[]) => void } = {
	get: () => ["#ffffff", "#000000", "#fff7a8", "#ffc8a8", "#ffb3c7", "#d9b8ff", "#a8d8ff", "#b8f0c0", "#e63946", "#f4a261", "#2a9d8f", "#264653"],
	set: () => {},
};
/** Where the 12 shared colour squares are loaded from and saved to. */
export function setSwatchStore(store: typeof swatchStore) { swatchStore = store; }

/**
 * Where the user last pressed the mouse or pen, and in which window. Obsidian can show some things
 * (Settings, pop-out tabs) in a separate window with its own document, so pop-ups must open in the
 * window the user is working in, not always the main one, or that window drops behind the main one.
 */
let lastPointer: { x: number; y: number; doc: Document } = { x: window.innerWidth / 2, y: window.innerHeight / 2, doc: document };
const tracked = new WeakSet<Document>();
/** Start noting pointer presses in a document (each window has its own). Safe to call repeatedly. */
export function trackPointer(doc: Document) {
	if (tracked.has(doc)) return;
	tracked.add(doc);
	doc.addEventListener("pointerdown", (e) => { lastPointer = { x: e.clientX, y: e.clientY, doc }; }, true);
}
trackPointer(document);
let openPop: HTMLElement | null = null;

/**
 * The document and window a pop-up should open in: the anchor's (the thing that was clicked),
 * else the window the user last pressed in, else Obsidian's active window.
 */
function popHost(anchor?: HTMLElement): { doc: Document; win: Window } {
	const active = (globalThis as any).activeDocument as Document | undefined;
	const doc = anchor?.ownerDocument ?? (lastPointer.doc.defaultView ? lastPointer.doc : active ?? document);
	trackPointer(doc);
	return { doc, win: doc.defaultView ?? window };
}

/**
 * A small colour pop-up: 12 swatches (click to use; right-click to store the current colour in that square),
 * a "current colour" square and "More colours…" for the full Mac colour picker.
 */
export function pickColour(initial: string, onPick: (hex: string) => void, anchor?: HTMLElement) {
	openPop?.remove();
	let current = /^#[0-9a-f]{6}$/i.test(initial) ? initial.toLowerCase() : "#ffffff";
	const { doc, win } = popHost(anchor);
	const pop = doc.body.createDiv({ cls: "ib-colour-pop" });
	openPop = pop;
	const head = pop.createDiv({ cls: "ib-colour-head" });
	const cur = head.createDiv({ cls: "ib-colour-cur", attr: { "aria-label": "Current colour" } });
	const hex = head.createSpan({ cls: "ib-colour-hex" });
	const show = () => { cur.style.background = current; hex.setText(current.toUpperCase()); };
	show();
	const grid = pop.createDiv({ cls: "ib-colour-grid" });
	const draw = () => {
		grid.empty();
		swatchStore.get().forEach((c, i) => {
			const sw = grid.createDiv({ cls: "ib-colour-swatch", attr: { "aria-label": `${c.toUpperCase()}. Click to use. Right-click to put the current colour here.` } });
			sw.style.background = c;
			if (c.toLowerCase() === current) sw.addClass("is-current");
			let timer = 0;
			sw.addEventListener("click", () => {
				current = c.toLowerCase(); show(); onPick(current);
				win.clearTimeout(timer);
				timer = win.setTimeout(close, 280); // wait a moment in case this is a double-click
			});
			sw.addEventListener("dblclick", () => { win.clearTimeout(timer); editSwatch(i); });
			sw.addEventListener("contextmenu", (e) => {
				e.preventDefault(); e.stopPropagation();
				const m = new Menu();
				m.addItem((it) => it.setTitle("Edit colour…").setIcon("palette").onClick(() => editSwatch(i)));
				m.addItem((it) => it.setTitle("Set to current colour").setIcon("pipette").onClick(() => {
					const list = [...swatchStore.get()]; list[i] = current; swatchStore.set(list); draw();
				}));
				m.addItem((it) => it.setTitle("Reset all squares to the starting colours").setIcon("rotate-ccw").onClick(() => {
					swatchStore.set([...DEFAULT_SETTINGS.swatches]); draw();
				}));
				m.showAtMouseEvent(e);
			});
		});
	};
	/** Open the Mac colour picker to change what one square holds; the colour is also used straight away. */
	const editSwatch = (i: number) => {
		const ed = pop.createEl("input", { type: "color", cls: "ib-colour-input" });
		ed.value = swatchStore.get()[i] ?? current;
		const store = (v: string) => {
			const list = [...swatchStore.get()]; list[i] = v.toLowerCase(); swatchStore.set(list);
			current = v.toLowerCase(); show(); onPick(current);
		};
		ed.addEventListener("input", () => { store(ed.value); draw(); });
		ed.addEventListener("change", () => { store(ed.value); draw(); ed.remove(); });
		ed.click();
	};
	(pop as any).editSwatch = editSwatch;
	draw();
	pop.createDiv({ cls: "ib-colour-tip", text: "Double-click a square to change its colour. Right-click for more." });
	const foot = pop.createDiv({ cls: "ib-colour-foot" });
	const input = foot.createEl("input", { type: "color", cls: "ib-colour-input" });
	input.value = current;
	input.addEventListener("input", () => { current = input.value.toLowerCase(); show(); onPick(current); });
	input.addEventListener("change", () => { current = input.value.toLowerCase(); show(); onPick(current); draw(); });
	const more = foot.createEl("button", { text: "More colours…" });
	more.addEventListener("click", () => input.click());
	const done = foot.createEl("button", { text: "Done", cls: "mod-cta" });
	const close = () => {
		pop.remove();
		if (openPop === pop) openPop = null;
		doc.removeEventListener("pointerdown", outside, true);
		doc.removeEventListener("keydown", esc, true);
	};
	done.addEventListener("click", close);
	const outside = (e: PointerEvent) => {
		const t = e.target as HTMLElement;
		if (pop.contains(t) || t.closest?.(".menu")) return;
		close();
	};
	const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
	win.setTimeout(() => { doc.addEventListener("pointerdown", outside, true); doc.addEventListener("keydown", esc, true); }, 0);
	placeNearPointer(pop, win, anchor);
}

/**
 * Keep a pop-up next to where the user last clicked (or just below `anchor` if the last click was
 * in another window), fully inside its window.
 */
function placeNearPointer(pop: HTMLElement, win: Window = window, anchor?: HTMLElement) {
	const r = pop.getBoundingClientRect();
	let pt = { x: lastPointer.x, y: lastPointer.y };
	if (lastPointer.doc !== pop.ownerDocument) {
		const a = anchor?.getBoundingClientRect();
		pt = a ? { x: a.left + a.width / 2, y: a.bottom } : { x: win.innerWidth / 2, y: win.innerHeight / 3 };
	}
	const x = Math.min(win.innerWidth - r.width - 8, Math.max(8, pt.x - r.width / 2));
	const y = pt.y + 14 + r.height > win.innerHeight ? Math.max(8, pt.y - r.height - 14) : pt.y + 14;
	pop.style.left = x + "px";
	pop.style.top = y + "px";
}

/** A small drawing of a line type, used in the line type picker and on "Line type" buttons. */
export function lineSample(parent: HTMLElement, type: string, width = 2, length = 120): SVGSVGElement {
	const svg = svgEl("svg", { width: length, height: 12, viewBox: `0 0 ${length} 12`, class: "ib-line-sample" });
	svgEl("line", { x1: 4, y1: 6, x2: length - 4, y2: 6, stroke: "currentColor", "stroke-width": width, "stroke-linecap": "round", "stroke-dasharray": dashFor(type, width) }, svg);
	parent.appendChild(svg);
	return svg;
}

/**
 * Pop-up with every line type drawn as a sample, in two columns. Clicking one picks it and closes.
 * Used for item outlines, connector lines and group borders.
 */
export function pickLineType(current: string, onPick: (id: string) => void, anchor?: HTMLElement) {
	openPop?.remove();
	const { doc, win } = popHost(anchor);
	const pop = doc.body.createDiv({ cls: "ib-colour-pop ib-linetype-pop" });
	openPop = pop;
	pop.createDiv({ cls: "ib-linetype-title", text: "Line type" });
	const grid = pop.createDiv({ cls: "ib-linetype-grid" });
	for (const t of LINE_TYPES) {
		const b = grid.createDiv({ cls: "ib-linetype-opt" + (t.id === (current || "solid") ? " is-current" : ""), attr: { "aria-label": t.name, "data-type": t.id } });
		lineSample(b, t.id, 2, 104);
		b.addEventListener("click", () => { onPick(t.id); close(); });
	}
	const close = () => {
		pop.remove();
		if (openPop === pop) openPop = null;
		doc.removeEventListener("pointerdown", outside, true);
		doc.removeEventListener("keydown", esc, true);
	};
	const outside = (e: PointerEvent) => { if (!pop.contains(e.target as Node)) close(); };
	const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
	win.setTimeout(() => { doc.addEventListener("pointerdown", outside, true); doc.addEventListener("keydown", esc, true); }, 0);
	placeNearPointer(pop, win, anchor);
}

/** The computer's file app: Finder on a Mac, File Explorer on Windows. */
export const FILES_APP = Platform.isMacOS ? "Finder" : Platform.isWin ? "File Explorer" : "your files";

/** Lets the user pick a file in Finder / File Explorer and copies it into the vault. Resolves to the new vault path. */
export function importFromFinder(app: App, folder: string, accept: string): Promise<string | null> {
	return new Promise((resolve) => {
		const input = document.body.createEl("input", { type: "file", cls: "ib-file-input" });
		input.accept = accept;
		input.addEventListener("change", async () => {
			const file = input.files?.[0];
			input.remove();
			if (!file) return resolve(null);
			const dir = normalizePath(folder);
			if (!(await app.vault.adapter.exists(dir))) await app.vault.createFolder(dir).catch(() => {});
			let name = file.name.replace(/[\\/:*?"<>|#^\[\]]/g, "-");
			let path = normalizePath(`${dir}/${name}`);
			let n = 1;
			while (await app.vault.adapter.exists(path)) {
				const dot = name.lastIndexOf(".");
				path = normalizePath(`${dir}/${dot > 0 ? name.slice(0, dot) : name} ${n++}${dot > 0 ? name.slice(dot) : ""}`);
			}
			await app.vault.createBinary(path, await file.arrayBuffer());
			resolve(path);
		});
		input.click();
	});
}

/** "Change picture…": pictures in the note, from the vault, from Finder/File Explorer, or none. */
export class ImageChoiceModal extends Modal {
	constructor(app: App, private noteImages: string[], private resolveSrc: (src: string) => string,
		private mediaFolder: string, private onPick: (choice: { mode: "note" | "custom" | "none"; src: string | null }) => void) {
		super(app);
	}
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText("Change picture");
		const c = this.contentEl;
		c.addClass("ib-image-modal");
		if (this.noteImages.length) {
			c.createEl("div", { cls: "ib-modal-sub", text: "Pictures in this note (click one)" });
			const grid = c.createDiv({ cls: "ib-image-grid" });
			this.noteImages.forEach((src, i) => {
				const cell = grid.createDiv({ cls: "ib-image-cell" });
				cell.createEl("img", { attr: { src: this.resolveSrc(src) } });
				cell.addEventListener("click", () => {
					this.close();
					this.onPick(i === 0 ? { mode: "note", src: null } : { mode: "custom", src });
				});
			});
		} else {
			c.createEl("div", { cls: "ib-modal-sub", text: "This note has no pictures in it." });
		}
		new Setting(c)
			.addButton((b) => b.setButtonText("From vault…").onClick(() => {
				this.close();
				new VaultImagePickerModal(this.app, (f) => this.onPick({ mode: "custom", src: f.path })).open();
			}))
			.addButton((b) => b.setButtonText(`From ${FILES_APP}…`).onClick(async () => {
				this.close();
				const p = await importFromFinder(this.app, this.mediaFolder, "image/*");
				if (p) this.onPick({ mode: "custom", src: p });
			}))
			.addButton((b) => b.setButtonText("No picture").onClick(() => { this.close(); this.onPick({ mode: "none", src: null }); }));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

/** Board background: colour, picture, or a cork / paper texture. */
export class BackgroundModal extends Modal {
	constructor(app: App, private board: Board, private mediaFolder: string, private onChange: () => void) {
		super(app);
	}
	/** Build the pop-up. */
	onOpen() { this.render(); }
	/** Redraw the pop-up after a change. */
	private render() {
		const c = this.contentEl;
		c.empty();
		this.titleEl.setText("Board background");
		const bg = this.board.background;
		new Setting(c).setName("Use").addDropdown((d) => d.addOption("color", "A colour").addOption("image", "A picture")
			.setValue(bg.kind).onChange((v) => { bg.kind = v as any; this.onChange(); this.render(); }));
		if (bg.kind === "color") {
			const s = new Setting(c).setName("Colour");
			const sw = s.controlEl.createDiv({ cls: "ib-swatch" });
			sw.style.background = bg.color;
			s.addButton((b) => b.setButtonText("Choose colour…").onClick(() => pickColour(bg.color, (hex) => {
				bg.color = hex; sw.style.background = hex; this.onChange();
			}, b.buttonEl)));
		} else {
			new Setting(c).setName("Picture").setDesc(bg.image ?? "None chosen yet")
				.addButton((b) => b.setButtonText("From vault…").onClick(() => {
					new VaultImagePickerModal(this.app, (f) => { bg.image = f.path; this.onChange(); this.render(); }).open();
				}))
				.addButton((b) => b.setButtonText(`From ${FILES_APP}…`).onClick(async () => {
					const p = await importFromFinder(this.app, this.mediaFolder, "image/*");
					if (p) { bg.image = p; this.onChange(); this.render(); }
				}));
			new Setting(c).setName("Fit").addDropdown((d) => d.addOption("tile", "Tile").addOption("stretch", "Stretch to fit")
				.setValue(bg.mode).onChange((v) => { bg.mode = v as any; this.onChange(); }));
		}
		new Setting(c).addButton((b) => b.setButtonText("Done").setCta().onClick(() => this.close()));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

/** Grid size, visibility and snapping. */
export class GridModal extends Modal {
	constructor(app: App, private board: Board, private onChange: () => void) {
		super(app);
	}
	/** Build the pop-up. */
	onOpen() {
		const g = this.board.grid;
		this.titleEl.setText("Grid settings");
		new Setting(this.contentEl).setName("Grid spacing").setDesc("In pixels")
			.addText((t) => {
				t.inputEl.type = "number";
				t.setValue(String(g.size)).onChange((v) => {
					const n = Math.round(Number(v));
					if (n >= 4 && n <= 400) { g.size = n; this.onChange(); }
				});
			});
		new Setting(this.contentEl).setName("Show the grid on the board").addToggle((t) => t.setValue(g.show).onChange((v) => { g.show = v; this.onChange(); }));
		new Setting(this.contentEl).setName("Snap to grid").setDesc("Items line up with the grid when you move or resize them")
			.addToggle((t) => t.setValue(g.snap).onChange((v) => { g.snap = v; this.onChange(); }));
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Done").setCta().onClick(() => this.close()));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

/** Asks for a web link and the text to show for it. */
export class LinkModal extends Modal {
	constructor(app: App, private text: string, private url: string, private onDone: (text: string, url: string) => void) {
		super(app);
	}
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText(this.url ? "Edit web link" : "Add web link");
		let text = this.text, url = this.url;
		const save = () => { this.close(); this.onDone(text, url); };
		const enter = (el: HTMLInputElement) => el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });
		new Setting(this.contentEl).setName("Text to show").setDesc("For example: Google")
			.addText((t) => { t.setPlaceholder("Google").setValue(text).onChange((v) => (text = v)); enter(t.inputEl); window.setTimeout(() => t.inputEl.focus(), 0); });
		new Setting(this.contentEl).setName("Web address").setDesc("For example: www.google.com")
			.addText((t) => { t.setPlaceholder("www.google.com").setValue(url).onChange((v) => (url = v)); enter(t.inputEl); });
		const row = new Setting(this.contentEl);
		if (this.url) row.addButton((b) => b.setButtonText("Remove link").setWarning().onClick(() => { this.close(); this.onDone("", ""); }));
		row.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => b.setButtonText("Save").setCta().onClick(save));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}
