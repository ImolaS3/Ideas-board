/**
 * Adding files and drawings: the "where from?" pop-up for Photo / Video / Audio / PDF, recording with
 * the camera and microphone, link previews, number prompts and the Sketch drawing window.
 */
import { App, Modal, Notice, Platform, Setting, normalizePath, requestUrl } from "obsidian";
import { extsFor } from "./types";
import { FILES_APP, importFromFinder, pickColour } from "./modals";
import { SHAPES, scalePath, shapeIcon } from "./shapes";
import { NoteBrowserModal } from "./noteBrowser";
import type { ShapeKind } from "./types";

type MediaKind = "photo" | "video" | "audio" | "pdf";
const LABEL: Record<MediaKind, string> = { photo: "picture", video: "video", audio: "sound file", pdf: "PDF" };
const ACCEPT: Record<MediaKind, string> = { photo: "image/*", video: "video/*", audio: "audio/*", pdf: "application/pdf" };

/** Save bytes into the vault, picking a free name. Returns the vault path. */
export async function saveToVault(app: App, folder: string, name: string, data: ArrayBuffer): Promise<string> {
	const dir = normalizePath(folder);
	if (!(await app.vault.adapter.exists(dir))) await app.vault.createFolder(dir).catch(() => {});
	name = name.replace(/[\\/:*?"<>|#^\[\]]/g, "-");
	const dot = name.lastIndexOf(".");
	const stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
	let path = normalizePath(`${dir}/${name}`), n = 1;
	while (await app.vault.adapter.exists(path)) path = normalizePath(`${dir}/${stem} ${n++}${ext}`);
	await app.vault.createBinary(path, data);
	return path;
}

/** Date and time for file names, e.g. "2026-11-30 17.02.05". */
function stamp(): string {
	const d = new Date(), p = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

/** Copy the newest matching file from a folder on the computer (for example where Snagit saves) into the vault. */
async function newestRecording(app: App, folder: string, kind: MediaKind, mediaFolder: string): Promise<string | null> {
	const req = (window as any).require;
	if (!req) { new Notice("This only works in the desktop app."); return null; }
	const fs = req("fs"), path = req("path"), os = req("os");
	const dir = folder.replace(/^~(?=\/|$)/, os.homedir());
	let names: string[];
	try { names = fs.readdirSync(dir); } catch { new Notice(`Couldn't open the recordings folder: ${folder}`); return null; }
	const exts = extsFor(kind);
	let best: { p: string; t: number } | null = null;
	for (const n of names) {
		const ext = n.split(".").pop()?.toLowerCase() ?? "";
		if (!exts.has(ext)) continue;
		const p = path.join(dir, n);
		try { const st = fs.statSync(p); if (st.isFile() && (!best || st.mtimeMs > best.t)) best = { p, t: st.mtimeMs }; } catch { /* skip */ }
	}
	if (!best) { new Notice(`No ${LABEL[kind]} files found in ${folder}`); return null; }
	const buf: Uint8Array = fs.readFileSync(best.p);
	const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
	return saveToVault(app, mediaFolder, path.basename(best.p), ab);
}

/** The pop-up that appears when a Photo / Video / Audio / PDF is dropped: where should it come from? */
export class MediaSourceModal extends Modal {
	constructor(app: App, private kind: MediaKind, private mediaFolder: string, private recordingsFolder: string, private onPick: (path: string) => void) {
		super(app);
	}
	/** Build the pop-up. */
	onOpen() {
		const k = this.kind;
		this.titleEl.setText(`Add a ${LABEL[k]}`);
		this.contentEl.addClass("ib-media-modal");
		const btn = (text: string, desc: string, fn: () => void) => {
			const b = this.contentEl.createEl("button", { cls: "ib-media-choice" });
			b.createDiv({ cls: "ib-media-choice-title", text });
			b.createDiv({ cls: "ib-media-choice-desc", text: desc });
			b.addEventListener("click", () => { this.close(); fn(); });
		};
		btn("From your vault…", `A ${LABEL[k]} already in Obsidian`, () => new NoteBrowserModal(this.app, (f) => this.onPick(f.path), { kind: k, exts: extsFor(k) }).open());
		btn(`From ${FILES_APP}…`, `Any ${LABEL[k]} on your computer; a copy goes into ${this.mediaFolder}`, async () => {
			const p = await importFromFinder(this.app, this.mediaFolder, ACCEPT[k]);
			if (p) this.onPick(p);
		});
		if (k !== "pdf") {
			btn("Newest recording", this.recordingsFolder ? `The latest ${LABEL[k]} in ${this.recordingsFolder}` : "Set your recordings folder in Settings › Ideas Board first", async () => {
				if (!this.recordingsFolder) { new Notice("Set your recordings folder first: Settings › Ideas Board › Recordings folder."); return; }
				const p = await newestRecording(this.app, this.recordingsFolder, k, this.mediaFolder);
				if (p) this.onPick(p);
			});
			btn(k === "photo" ? "Take a photo now" : k === "video" ? "Record a video now" : "Record sound now",
				k === "audio" ? "Uses your computer's microphone" : "Uses your computer's camera" + (k === "video" ? " and microphone" : ""),
				() => new RecordModal(this.app, k, this.mediaFolder, this.onPick).open());
		}
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

/** Record video / sound, or take a photo, with the computer's camera and microphone. */
export class RecordModal extends Modal {
	private stream: MediaStream | null = null;
	private rec: MediaRecorder | null = null;
	private chunks: Blob[] = [];
	private timer = 0;
	constructor(app: App, private kind: "photo" | "video" | "audio", private mediaFolder: string, private onSaved: (path: string) => void) {
		super(app);
	}
	/** Build the pop-up. */
	async onOpen() {
		const k = this.kind;
		this.titleEl.setText(k === "photo" ? "Take a photo" : k === "video" ? "Record a video" : "Record sound");
		const c = this.contentEl;
		c.addClass("ib-record-modal");
		const status = c.createDiv({ cls: "ib-record-status", text: "Asking for permission… (macOS may ask you to allow Obsidian to use the camera or microphone)" });
		let video: HTMLVideoElement | null = null;
		if (k !== "audio") { video = c.createEl("video", { cls: "ib-record-preview" }); video.muted = true; video.autoplay = true; video.playsInline = true; }
		const row = c.createDiv({ cls: "ib-record-buttons" });
		try {
			this.stream = await navigator.mediaDevices.getUserMedia({ video: k !== "audio", audio: k !== "photo" });
		} catch (e) {
			status.setText("Couldn't use the camera or microphone. In macOS System Settings › Privacy & Security, allow Obsidian under Camera and Microphone, then try again.");
			return;
		}
		if (video) video.srcObject = this.stream;
		status.setText(k === "photo" ? "Ready." : "Ready. Press Record to start.");
		if (k === "photo") {
			const snap = row.createEl("button", { text: "Take photo", cls: "mod-cta" });
			snap.addEventListener("click", async () => {
				if (!video) return;
				const cv = document.createElement("canvas");
				cv.width = video.videoWidth; cv.height = video.videoHeight;
				cv.getContext("2d")!.drawImage(video, 0, 0);
				const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), "image/jpeg", 0.92));
				const p = await saveToVault(this.app, this.mediaFolder, `Photo ${stamp()}.jpg`, await blob.arrayBuffer());
				this.close();
				this.onSaved(p);
			});
		} else {
			const start = row.createEl("button", { text: "Record", cls: "mod-cta" });
			const stop = row.createEl("button", { text: "Stop and save" });
			stop.disabled = true;
			start.addEventListener("click", () => {
				this.chunks = [];
				const types = k === "video" ? ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"] : ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"];
				const mime = types.find((t) => (window as any).MediaRecorder?.isTypeSupported?.(t)) ?? "";
				this.rec = new MediaRecorder(this.stream!, mime ? { mimeType: mime } : undefined);
				this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
				this.rec.onstop = async () => {
					const type = this.rec!.mimeType || mime || (k === "video" ? "video/webm" : "audio/webm");
					const ext = type.includes("mp4") ? (k === "video" ? "mp4" : "m4a") : "webm";
					const blob = new Blob(this.chunks, { type });
					const p = await saveToVault(this.app, this.mediaFolder, `${k === "video" ? "Video" : "Sound"} ${stamp()}.${ext}`, await blob.arrayBuffer());
					this.close();
					this.onSaved(p);
				};
				this.rec.start(500);
				const t0 = Date.now();
				this.timer = window.setInterval(() => status.setText(`Recording… ${Math.floor((Date.now() - t0) / 1000)} s`), 500);
				start.disabled = true; stop.disabled = false;
			});
			stop.addEventListener("click", () => { window.clearInterval(this.timer); status.setText("Saving…"); this.rec?.stop(); stop.disabled = true; });
		}
		row.createEl("button", { text: "Cancel" }).addEventListener("click", () => { this.rec = null; this.close(); });
	}
	/** Clear the pop-up when it closes. */
	onClose() {
		window.clearInterval(this.timer);
		if (this.rec && this.rec.state === "recording") { this.rec.onstop = null; this.rec.stop(); }
		this.stream?.getTracks().forEach((t) => t.stop());
		this.contentEl.empty();
	}
}

/** Asks for a web address. */
export class UrlModal extends Modal {
	constructor(app: App, private initial: string, private onDone: (url: string) => void) { super(app); }
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText("Web address");
		let v = this.initial;
		const go = () => { if (!v.trim()) return; this.close(); this.onDone(v.trim()); };
		new Setting(this.contentEl).setName("Address").setDesc("For example: www.bbc.co.uk/news")
			.addText((t) => { t.setValue(v).onChange((x) => (v = x)); t.inputEl.addClass("ib-link-input"); t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); }); window.setTimeout(() => t.inputEl.focus(), 0); });
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Cancel").onClick(() => this.close())).addButton((b) => b.setButtonText("Add").setCta().onClick(go));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

/** Fetch a web page's title, site name and preview picture. */
export async function fetchLinkInfo(url: string): Promise<{ title: string; site: string; image: string | null }> {
	const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } })();
	try {
		const r = await requestUrl({ url, throw: false });
		const html = r.text ?? "";
		const meta = (prop: string) => {
			const m = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']`, "i").exec(html)
				?? new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, "i").exec(html);
			return m ? decode(m[1]) : "";
		};
		const title = meta("og:title") || decode((/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "").trim()) || host;
		let image = meta("og:image") || null;
		if (image) { try { image = new URL(image, url).href; } catch { image = null; } }
		return { title, site: meta("og:site_name") || host, image };
	} catch {
		return { title: host, site: host, image: null };
	}
}
/** Turn HTML entities (&amp; etc.) in a page title back into text. */
function decode(s: string): string {
	// DOMParser never runs scripts, so this is safe for text taken from any web page
	return new DOMParser().parseFromString(s, "text/html").documentElement.textContent ?? s;
}

/** Asks for one or more numbers (sizes, gaps). */
export class NumbersModal extends Modal {
	constructor(app: App, private heading: string, private fields: { name: string; value: number; desc?: string }[], private button: string, private onDone: (values: number[]) => void) { super(app); }
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText(this.heading);
		const vals = this.fields.map((f) => f.value);
		const go = () => { if (vals.some((v) => !isFinite(v))) return; this.close(); this.onDone(vals); };
		this.fields.forEach((f, i) => new Setting(this.contentEl).setName(f.name).setDesc(f.desc ?? "In pixels").addText((t) => {
			t.inputEl.type = "number"; t.setValue(String(f.value)).onChange((v) => (vals[i] = Number(v)));
			t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
			if (i === 0) window.setTimeout(() => { t.inputEl.focus(); t.inputEl.select(); }, 0);
		}));
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Cancel").onClick(() => this.close())).addButton((b) => b.setButtonText(this.button).setCta().onClick(go));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

// ---------------------------------------------------------------------------------------------
// Sketch editor
// ---------------------------------------------------------------------------------------------
type Tool = "pencil" | "pen" | "brush" | "marker" | "eraser" | "fill" | "line" | "shape";
/** The drawing tools along the top of the Sketch window. */
const TOOLS: { id: Tool; name: string }[] = [
	{ id: "pencil", name: "Pencil" }, { id: "pen", name: "Pen" }, { id: "brush", name: "Brush" }, { id: "marker", name: "Highlighter" },
	{ id: "eraser", name: "Eraser" }, { id: "fill", name: "Fill" }, { id: "line", name: "Line" },
];
/** How thick a tool's line is, in picture pixels, for a given Size (pen at normal pressure). */
function toolWidth(tool: Tool, size: number): number {
	switch (tool) {
		case "pencil": return Math.max(0.5, size * 0.35);
		case "brush": return size * 2.5;
		case "marker": case "eraser": return size * 3;
		default: return size;
	}
}
const SWATCHES = ["#000000", "#555555", "#ffffff", "#d32f2f", "#f57c00", "#fbc02d", "#388e3c", "#1976d2", "#7b1fa2", "#8d6e63"];

/** A Paint-style drawing area. Works with a pen tablet (pressure changes the line) as well as mouse and trackpad. */
export class SketchModal extends Modal {
	private cv!: HTMLCanvasElement;
	private ctx!: CanvasRenderingContext2D;
	private tool: Tool = "pen";
	private color = "#000000";
	private size = 4;
	private undoStack: ImageData[] = [];
	private drawing = false;
	private last: { x: number; y: number; p: number } | null = null;
	private start: { x: number; y: number } | null = null;
	private before: ImageData | null = null;
	private scale = 2;
	private keyHandler: ((e: KeyboardEvent) => void) | null = null;
	private shapeKind: ShapeKind = "square";
	private shapeFilled = false;
	private viewK = 1; // screen pixels per picture pixel
	private refreshSize: () => void = () => {};

	constructor(app: App, private width: number, private height: number, private existing: string | null, private onSave: (png: ArrayBuffer) => void) { super(app); }

	/** Build the pop-up. */
	async onOpen() {
		this.modalEl.addClass("ib-sketch-modal-wrap");
		this.titleEl.setText("Sketch");
		const c = this.contentEl;
		c.addClass("ib-sketch-modal");
		const bar = c.createDiv({ cls: "ib-sketch-bar" });
		const toolBtns: HTMLElement[] = [];
		const select = (b: HTMLElement, tool: Tool) => {
			this.tool = tool;
			toolBtns.forEach((x) => x.removeClass("is-on"));
			b.addClass("is-on");
			this.refreshSize();
		};
		for (const t of TOOLS) {
			const b = bar.createEl("button", { text: t.name, cls: "ib-sketch-tool" + (t.id === this.tool ? " is-on" : "") });
			b.addEventListener("click", () => select(b, t.id));
			toolBtns.push(b);
		}
		const bar2 = c.createDiv({ cls: "ib-sketch-bar" });
		const cur = bar2.createDiv({ cls: "ib-swatch ib-sketch-current" });
		cur.style.background = this.color;
		for (const s of SWATCHES) {
			const sw = bar2.createDiv({ cls: "ib-sketch-swatch" });
			sw.style.background = s;
			sw.addEventListener("click", () => { this.color = s; cur.style.background = s; this.refreshSize(); });
		}
		const moreBtn = bar2.createEl("button", { text: "More colours…" });
		moreBtn.addEventListener("click", () => pickColour(this.color, (h) => { this.color = h; cur.style.background = h; this.refreshSize(); }, moreBtn));
		bar2.createSpan({ text: "Size", cls: "ib-sketch-label" });
		const sz = bar2.createEl("input", { cls: "ib-sketch-size", attr: { type: "range", min: "1", max: "60", value: String(this.size) } });
		// a dot drawn at the real thickness of the line, plus the thickness in pixels
		const dotBox = bar2.createDiv({ cls: "ib-sketch-dotbox", attr: { "aria-label": "Line thickness" } });
		const dot = dotBox.createDiv({ cls: "ib-sketch-dot" });
		const pxLabel = bar2.createSpan({ cls: "ib-sketch-px" });
		this.refreshSize = () => {
			const w = toolWidth(this.tool, this.size);
			const onScreen = Math.max(1, w * this.viewK);
			const shown = Math.min(onScreen, 40);
			dot.style.width = dot.style.height = shown + "px";
			dot.style.background = this.tool === "eraser" ? "#ffffff" : this.color;
			dot.style.opacity = this.tool === "marker" ? "0.35" : "1";
			dot.toggleClass("is-clipped", onScreen > 40);
			dotBox.toggleClass("is-off", this.tool === "fill");
			pxLabel.setText(this.tool === "fill" ? "—" : `${w < 10 ? Math.round(w * 10) / 10 : Math.round(w)} px`);
			pxLabel.title = this.tool === "fill" ? "Fill doesn't use the size" : "Line thickness in picture pixels";
		};
		sz.addEventListener("input", () => { this.size = Number(sz.value); this.refreshSize(); });
		bar2.createEl("button", { text: "Undo" }).addEventListener("click", () => this.undo());
		bar2.createEl("button", { text: "Clear" }).addEventListener("click", () => { this.push(); this.ctx.fillStyle = "#ffffff"; this.ctx.fillRect(0, 0, this.cv.width, this.cv.height); });

		const main = c.createDiv({ cls: "ib-sketch-main" });
		// every basic shape, down the side: pick one, then drag on the picture to draw it (hold Shift to keep it in proportion)
		const side = main.createDiv({ cls: "ib-sketch-shapes" });
		side.createDiv({ cls: "ib-sketch-shapes-title", text: "Shapes" });
		const grid = side.createDiv({ cls: "ib-sketch-shapes-grid" });
		for (const def of SHAPES) {
			const b = grid.createEl("button", { cls: "ib-sketch-shape", attr: { "aria-label": def.name, title: def.name + " (drag to draw; Shift keeps it in proportion)", "data-kind": def.kind } });
			b.appendChild(shapeIcon(def.kind));
			b.addEventListener("click", () => { this.shapeKind = def.kind; select(b, "shape"); });
			toolBtns.push(b);
		}
		const fillLab = side.createEl("label", { cls: "ib-sketch-shapes-fill" });
		const fillBox = fillLab.createEl("input", { attr: { type: "checkbox" } });
		fillLab.appendText(" Filled");
		fillBox.addEventListener("change", () => (this.shapeFilled = fillBox.checked));

		const holder = main.createDiv({ cls: "ib-sketch-holder" });
		this.cv = holder.createEl("canvas");
		this.cv.width = Math.round(this.width * this.scale);
		this.cv.height = Math.round(this.height * this.scale);
		const maxW = Math.min(window.innerWidth * 0.85 - 110, 1400), maxH = window.innerHeight * 0.62;
		const k = Math.min(maxW / this.width, maxH / this.height, 3);
		this.viewK = k;
		side.style.maxHeight = Math.max(200, this.height * k + 16) + "px";
		this.refreshSize();
		this.cv.style.width = this.width * k + "px";
		this.cv.style.height = this.height * k + "px";
		this.ctx = this.cv.getContext("2d", { willReadFrequently: true })!;
		this.ctx.fillStyle = "#ffffff";
		this.ctx.fillRect(0, 0, this.cv.width, this.cv.height);
		if (this.existing) {
			await new Promise<void>((res) => {
				const img = new Image();
				const done = () => { if (this.existing?.startsWith("blob:")) URL.revokeObjectURL(this.existing); res(); };
				img.onload = () => { this.ctx.drawImage(img, 0, 0, this.cv.width, this.cv.height); done(); };
				img.onerror = () => done();
				img.src = this.existing!;
			});
		}
		this.cv.addEventListener("pointerdown", (e) => this.down(e));
		this.cv.addEventListener("pointermove", (e) => this.move(e));
		this.cv.addEventListener("pointerup", (e) => this.up(e));
		this.cv.addEventListener("pointercancel", (e) => this.up(e));
		this.cv.addClass("ib-no-touch");
		// Cmd+Z (Mac) / Ctrl+Z (Windows) undoes the last stroke in the sketch
		this.keyHandler = (e: KeyboardEvent) => {
			if (!(Platform.isMacOS ? e.metaKey : e.ctrlKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
			// the sketch window covers everything, and has no text boxes, so Cmd/Ctrl+Z always means "undo the drawing"
			e.preventDefault(); e.stopPropagation(); this.undo();
		};
		window.addEventListener("keydown", this.keyHandler, true);

		const foot = c.createDiv({ cls: "ib-sketch-foot" });
		foot.createSpan({ cls: "ib-sketch-label", text: "Tip: with a tablet pen, pressing harder draws a thicker line (Pen and Brush)." });
		foot.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		foot.createEl("button", { text: "Done", cls: "mod-cta" }).addEventListener("click", () => this.save());
	}

	/** Pointer position in canvas pixels. */
	private pos(e: PointerEvent) {
		const r = this.cv.getBoundingClientRect();
		return { x: ((e.clientX - r.left) / r.width) * this.cv.width, y: ((e.clientY - r.top) / r.height) * this.cv.height };
	}
	/** Pen pressure (0 to 1); mouse and trackpad count as medium. */
	private pressure(e: PointerEvent) {
		return e.pointerType === "pen" ? Math.max(0.05, e.pressure || 0.5) : 0.5;
	}
	/** Remember the drawing before a change, for undo (last 30 steps). */
	private push() {
		this.undoStack.push(this.ctx.getImageData(0, 0, this.cv.width, this.cv.height));
		if (this.undoStack.length > 30) this.undoStack.shift();
	}
	/** Undo the last stroke, shape or fill. */
	private undo() {
		const s = this.undoStack.pop();
		if (s) this.ctx.putImageData(s, 0, 0);
	}
	/** Draw one short piece of line with the current tool. */
	private stroke(from: { x: number; y: number; p: number }, to: { x: number; y: number; p: number }) {
		const ctx = this.ctx, s = this.size * this.scale;
		ctx.save();
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.strokeStyle = this.color;
		let w = s;
		switch (this.tool) {
			case "pencil": w = Math.max(1, s * 0.35); ctx.globalAlpha = 0.85; break;
			case "pen": w = Math.max(1, s * to.p * 2); break;
			case "brush": w = Math.max(1, s * 2.5 * to.p * 2); ctx.globalAlpha = 0.55; ctx.shadowColor = this.color; ctx.shadowBlur = s; break;
			case "marker": w = s * 3; ctx.globalAlpha = 0.25; ctx.lineCap = "square"; break;
			case "eraser": w = s * 3; ctx.strokeStyle = "#ffffff"; break;
		}
		ctx.lineWidth = w;
		ctx.beginPath();
		ctx.moveTo(from.x, from.y);
		ctx.lineTo(to.x, to.y);
		ctx.stroke();
		ctx.restore();
	}
	/** Start a stroke, shape or flood fill. */
	private down(e: PointerEvent) {
		e.preventDefault();
		this.cv.setPointerCapture(e.pointerId);
		const p = this.pos(e);
		this.push();
		if (this.tool === "fill") { this.flood(Math.floor(p.x), Math.floor(p.y)); return; }
		this.drawing = true;
		if (this.tool === "line" || this.tool === "shape") {
			this.start = p;
			this.before = this.ctx.getImageData(0, 0, this.cv.width, this.cv.height);
			return;
		}
		this.last = { ...p, p: this.pressure(e) };
		this.stroke(this.last, this.last);
	}
	/** Continue a stroke, or redraw the shape being dragged out. */
	private move(e: PointerEvent) {
		if (!this.drawing) return;
		const p = this.pos(e);
		if (this.start && this.before) {
			this.ctx.putImageData(this.before, 0, 0);
			const ctx = this.ctx;
			ctx.save();
			ctx.strokeStyle = this.color;
			ctx.lineWidth = Math.max(1, toolWidth(this.tool, this.size) * this.scale);
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			const s = this.start;
			if (this.tool === "line") {
				ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(p.x, p.y); ctx.stroke();
			} else {
				let w = p.x - s.x, h = p.y - s.y;
				if (e.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
				const def = SHAPES.find((d) => d.kind === this.shapeKind) ?? SHAPES[1];
				if (Math.abs(w) >= 1 || Math.abs(h) >= 1) {
					ctx.translate(Math.min(s.x, s.x + w), Math.min(s.y, s.y + h));
					const path = new Path2D(scalePath(def.d, Math.max(1, Math.abs(w)), Math.max(1, Math.abs(h))));
					if (this.shapeFilled && !def.open) { ctx.fillStyle = this.color; ctx.fill(path, def.evenodd ? "evenodd" : "nonzero"); }
					ctx.stroke(path);
				}
			}
			ctx.restore();
			return;
		}
		const events = (e as any).getCoalescedEvents?.() as PointerEvent[] | undefined;
		for (const ev of events && events.length ? events : [e]) {
			const q = { ...this.pos(ev), p: this.pressure(ev) };
			if (this.last) this.stroke(this.last, q);
			this.last = q;
		}
	}
	/** Finish a stroke or shape. */
	private up(_e: PointerEvent) {
		this.drawing = false;
		this.last = null;
		this.start = null;
		this.before = null;
	}
	/** Fill the area of similar colour around (x, y) with the current colour. */
	private flood(x: number, y: number) {
		const { width: W, height: H } = this.cv;
		const img = this.ctx.getImageData(0, 0, W, H);
		const d = img.data;
		const i0 = (y * W + x) * 4;
		const target = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
		const n = parseInt(this.color.slice(1), 16);
		const fill = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
		const same = (i: number) => Math.abs(d[i] - target[0]) < 40 && Math.abs(d[i + 1] - target[1]) < 40 && Math.abs(d[i + 2] - target[2]) < 40 && Math.abs(d[i + 3] - target[3]) < 40;
		if (fill.every((v, k) => Math.abs(v - target[k]) < 3)) return;
		const stack = [x, y];
		const seen = new Uint8Array(W * H);
		while (stack.length) {
			const py = stack.pop()!, px = stack.pop()!;
			if (px < 0 || py < 0 || px >= W || py >= H) continue;
			const idx = py * W + px;
			if (seen[idx]) continue;
			seen[idx] = 1;
			const i = idx * 4;
			if (!same(i)) continue;
			d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = 255;
			stack.push(px + 1, py, px - 1, py, px, py + 1, px, py - 1);
		}
		this.ctx.putImageData(img, 0, 0);
	}
	/** Save the drawing as a PNG and close. */
	private async save() {
		const blob: Blob = await new Promise((r) => this.cv.toBlob((b) => r(b!), "image/png"));
		this.close();
		this.onSave(await blob.arrayBuffer());
	}
	/** Clear the pop-up when it closes. */
	onClose() {
		if (this.keyHandler) window.removeEventListener("keydown", this.keyHandler, true);
		this.keyHandler = null;
		this.contentEl.empty();
	}
}
