/**
 * Choosing the picture for a post-it after it is linked to a note: the note's first picture,
 * a frame from the note's video (or its YouTube thumbnail), a picture on the clipboard, or none.
 */
import { App, Modal, TFile, getLinkpath, requestUrl } from "obsidian";
import { IMAGE_EXT, VIDEO_EXT, youtubeId } from "./types";
import { desktopRequire, toArrayBuffer } from "./desktop";
import { saveToVault } from "./media";
import { FILES_APP } from "./modals";

/** What a note offers as a post-it picture. */
export interface NotePictures {
	image: string | null; // vault path or web url of the first picture, top of the note first
	images: string[]; // every picture, in order (used when the first one can't be shown)
	video: { kind: "file"; path: string } | { kind: "youtube"; id: string; url: string } | null;
}

/** Picture types Obsidian can display. */
const SHOWABLE = new Set([...IMAGE_EXT].filter((e) => e !== "heic")); // Obsidian can't display HEIC

/** Read a note from top to bottom and find its first picture and first video (vault file or YouTube link). */
export async function findNotePictures(app: App, notePath: string): Promise<NotePictures> {
	const out: NotePictures = { image: null, images: [], video: null };
	const file = app.vault.getAbstractFileByPath(notePath);
	if (!(file instanceof TFile)) return out;
	const fm = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
	for (const key of ["cover", "image", "banner", "thumbnail"]) {
		const v: unknown = fm[key];
		if (typeof v !== "string" || !v.trim()) continue;
		if (/^https?:\/\//.test(v.trim())) { out.images.push(v.trim()); continue; }
		const f = app.metadataCache.getFirstLinkpathDest(getLinkpath(v.trim().replace(/^!?\[\[|\]\]$/g, "").split("|")[0]), file.path);
		if (f && SHOWABLE.has(f.extension.toLowerCase())) out.images.push(f.path);
	}
	let text = "";
	try { text = await app.vault.cachedRead(file); } catch { /* ignore */ }
	// every embed / image / video / YouTube link, in the order they appear in the note
	const re = /!\[\[([^\]]+)\]\]|!\[[^\]]*\]\(([^)]+)\)|(https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?[^\s)\]]*v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})[^\s)\]]*)/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(text))) {
		if (m[3]) { if (!out.video) out.video = { kind: "youtube", id: m[4], url: m[3] }; continue; }
		let target = (m[1] ?? m[2] ?? "").trim();
		if (m[2]) target = target.replace(/^<|>$/g, "").split(/\s+"/)[0];
		if (/^https?:\/\//.test(target)) {
			// an embedded YouTube link, like ![Video](https://www.youtube.com/watch?v=...), is a video, not a picture
			const yt = youtubeId(target);
			if (yt) { if (!out.video) out.video = { kind: "youtube", id: yt, url: target }; continue; }
			const ext = target.split(/[?#]/)[0].split(".").pop()?.toLowerCase() ?? "";
			if (VIDEO_EXT.has(ext)) { if (!out.video) out.video = { kind: "file", path: target }; }
			else out.images.push(target);
			continue;
		}
		try { target = decodeURIComponent(target); } catch { /* keep as is */ }
		const f = app.metadataCache.getFirstLinkpathDest(getLinkpath(target.split("|")[0]), file.path);
		if (!f) continue;
		const ext = f.extension.toLowerCase();
		if (SHOWABLE.has(ext)) out.images.push(f.path);
		else if (!out.video && VIDEO_EXT.has(ext)) out.video = { kind: "file", path: f.path };
	}
	out.images = [...new Set(out.images)];
	out.image = out.images[0] ?? null;
	return out;
}

/** A picture copied to the clipboard (for example with Cmd+Ctrl+Shift+4, or Copy Image), as PNG bytes. */
export async function clipboardImage(): Promise<ArrayBuffer | null> {
	try {
		const img = desktopRequire()?.("electron")?.clipboard?.readImage?.();
		if (img && !img.isEmpty()) return toArrayBuffer(img.toPNG());
	} catch { /* fall through */ }
	try {
		for (const it of await navigator.clipboard.read()) {
			const type = it.types.find((t) => t.startsWith("image/"));
			if (type) return await (await it.getType(type)).arrayBuffer();
		}
	} catch { /* no permission or nothing there */ }
	return null;
}

/** Grab a frame about a second into a video and return it as PNG bytes. */
export function videoFrame(src: string): Promise<ArrayBuffer | null> {
	return new Promise((resolve) => {
		const v = createEl("video");
		v.muted = true; v.preload = "auto"; v.crossOrigin = "anonymous"; v.src = src;
		const done = (r: ArrayBuffer | null) => { window.clearTimeout(timer); v.removeAttribute("src"); v.load(); resolve(r); };
		const timer = window.setTimeout(() => done(null), 15000);
		v.addEventListener("error", () => done(null));
		v.addEventListener("loadeddata", () => { v.currentTime = Math.min(1, (v.duration || 2) / 10); });
		v.addEventListener("seeked", () => {
			try {
				const cv = createEl("canvas");
				const k = Math.min(1, 640 / (v.videoWidth || 640));
				cv.width = Math.max(1, Math.round((v.videoWidth || 640) * k));
				cv.height = Math.max(1, Math.round((v.videoHeight || 360) * k));
				cv.getContext("2d")!.drawImage(v, 0, 0, cv.width, cv.height);
				cv.toBlob((b) => {
					if (b) b.arrayBuffer().then(done, () => done(null));
					else done(null);
				}, "image/png");
			} catch { done(null); }
		}, { once: true });
	});
}

/** A temporary URL for PNG bytes, for previews. */
function pngUrl(data: ArrayBuffer): string {
	return URL.createObjectURL(new Blob([data], { type: "image/png" }));
}

export type PictureChoice = { mode: "note" | "custom" | "none"; src: string | null };

/**
 * Pop-up shown after a post-it is linked to a note: offers only the pictures that exist
 * (first picture in the note, a frame from the note's first video, a picture on the clipboard) plus "No picture".
 */
export class PictureChoiceModal extends Modal {
	private urls: string[] = [];
	constructor(app: App, private noteName: string, private found: NotePictures, private clip: ArrayBuffer | null,
		private resolveSrc: (s: string) => string, private mediaFolder: string,
		private onPick: (c: PictureChoice) => void, private onMore: (() => void) | null) { super(app); }

	/** Build the choices; previews load in the background. */
	onOpen() {
		this.titleEl.setText("Picture for this post-it");
		const c = this.contentEl;
		c.addClass("ib-picchoice");
		c.createDiv({ cls: "ib-modal-sub", text: `Choose the picture to show on "${this.noteName}".` });
		const row = c.createDiv({ cls: "ib-picchoice-row" });
		const option = (title: string, fill: (box: HTMLElement) => void, pick: () => void | Promise<void>) => {
			const o = row.createDiv({ cls: "ib-picchoice-opt", attr: { tabindex: "0" } });
			fill(o.createDiv({ cls: "ib-picchoice-pic" }));
			o.createDiv({ cls: "ib-picchoice-title", text: title });
			const go = async () => { o.addClass("is-busy"); await pick(); this.close(); };
			o.addEventListener("click", () => { void go(); });
			o.addEventListener("keydown", (e) => { if (e.key === "Enter") void go(); });
			return o;
		};
		/** Show the first of `srcs` that loads. Returns the one that worked through onOk. */
		const img = (box: HTMLElement, src: string | string[], onOk?: (s: string) => void) => {
			const list = Array.isArray(src) ? [...src] : [src];
			const next = () => {
				const s = list.shift();
				if (!s) { box.empty(); box.createDiv({ cls: "ib-picchoice-none", text: "Can't show a preview" }); return; }
				box.empty();
				const i = box.createEl("img", { attr: { src: Array.isArray(src) ? this.resolveSrc(s) : s } });
				i.addEventListener("load", () => onOk?.(s));
				i.addEventListener("error", next);
			};
			next();
		};
		const f = this.found;
		let firstGood: string | null = null;
		if (f.image) option("First picture in the note", (b) => img(b, f.images, (s) => (firstGood = s)),
			// the note's first picture is broken: use the first one that shows instead
			() => this.onPick(firstGood && firstGood !== f.image ? { mode: "custom", src: firstGood } : { mode: "note", src: null }));
		if (f.video) {
			const v = f.video;
			let frame: ArrayBuffer | null = null;
			const opt = option(v.kind === "youtube" ? "Video thumbnail (YouTube)" : "Frame from the note's video", (b) => {
				if (v.kind === "youtube") { img(b, `https://img.youtube.com/vi/${v.id}/hqdefault.jpg`); return; }
				b.createDiv({ cls: "ib-picchoice-none", text: "Making a thumbnail…" });
				const src = /^https?:/.test(v.path) ? v.path : this.resolveSrc(v.path);
				void videoFrame(src).then((data) => {
					b.empty();
					frame = data;
					if (data) { const u = pngUrl(data); this.urls.push(u); img(b, u); }
					else b.createDiv({ cls: "ib-picchoice-none", text: "Couldn't read this video" });
				});
			}, async () => {
				if (v.kind === "youtube") {
					const url = `https://img.youtube.com/vi/${v.id}/hqdefault.jpg`;
					try {
						const r = await requestUrl({ url });
						const p = await saveToVault(this.app, this.mediaFolder, `YouTube ${v.id}.jpg`, r.arrayBuffer);
						this.onPick({ mode: "custom", src: p });
					} catch { this.onPick({ mode: "custom", src: url }); }
					return;
				}
				if (!frame) frame = await videoFrame(/^https?:/.test(v.path) ? v.path : this.resolveSrc(v.path));
				if (!frame) return;
				const name = (v.path.split("/").pop() ?? "video").replace(/\.[^.]+$/, "");
				this.onPick({ mode: "custom", src: await saveToVault(this.app, this.mediaFolder, `${name} thumbnail.png`, frame) });
			});
			void opt;
		}
		if (this.clip) {
			const u = pngUrl(this.clip); this.urls.push(u);
			option("Picture on the clipboard", (b) => img(b, u), async () => {
				this.onPick({ mode: "custom", src: await saveToVault(this.app, this.mediaFolder, `Clipboard ${Date.now()}.png`, this.clip!) });
			});
		}
		option("No picture", (b) => b.createDiv({ cls: "ib-picchoice-none", text: "None" }), () => this.onPick({ mode: "none", src: null }));
		if (this.onMore) {
			const more = c.createDiv({ cls: "ib-picchoice-more" });
			const a = more.createEl("a", { text: `More choices: any picture in the note, from your vault or from ${FILES_APP}…` });
			a.addEventListener("click", () => { this.close(); this.onMore!(); });
		}
	}
	/** Release preview URLs. */
	onClose() { this.urls.forEach((u) => URL.revokeObjectURL(u)); this.contentEl.empty(); }
}
