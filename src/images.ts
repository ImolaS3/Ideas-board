/**
 * Finds and caches the first picture in each note, for post-its.
 */
import { App, TFile, getLinkpath } from "obsidian";
import { IMAGE_EXT, youtubeId } from "./types";
/** Picture types Obsidian can display. */
const SHOWABLE = new Set([...IMAGE_EXT].filter((e) => e !== "heic")); // HEIC can't be shown in Obsidian

/** Finds pictures inside notes, and turns vault paths into something an <img> can show. */
export class NoteImages {
	private external = new Map<string, string[]>(); // note path -> http image urls found in the text
	private pending = new Set<string>();

	constructor(private app: App, private onFound: () => void) {}

	/** Forget the cached picture for a note after it changes. */
	invalidate(path: string) {
		this.external.delete(path);
	}

	/** All pictures in a note, in order: vault paths first (embeds, cover properties), then web images. */
	list(notePath: string): string[] {
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) return [];
		const out: string[] = [];
		const cache = this.app.metadataCache.getFileCache(file);
		const fm = cache?.frontmatter ?? {};
		for (const key of ["cover", "image", "banner", "thumbnail"]) {
			const v: unknown = fm[key];
			if (typeof v !== "string" || !v.trim()) continue;
			const s = v.trim();
			if (/^https?:\/\//.test(s)) { out.push(s); continue; }
			const lp = getLinkpath(s.replace(/^!?\[\[|\]\]$/g, "").split("|")[0]);
			const f = this.app.metadataCache.getFirstLinkpathDest(lp, file.path);
			if (f && SHOWABLE.has(f.extension.toLowerCase())) out.push(f.path);
		}
		for (const e of cache?.embeds ?? []) {
			let link = e.link;
			try { link = decodeURIComponent(link); } catch { /* keep */ }
			const f = this.app.metadataCache.getFirstLinkpathDest(getLinkpath(link), file.path);
			if (f && SHOWABLE.has(f.extension.toLowerCase()) && !out.includes(f.path)) out.push(f.path);
		}
		const ext = this.external.get(notePath);
		if (ext) out.push(...ext.filter((u) => !out.includes(u)));
		else this.scan(file);
		return out;
	}

	/** The first picture in a note (cached). */
	first(notePath: string): string | null {
		return this.list(notePath)[0] ?? null;
	}

	/** Read a note and find its first picture. */
	private scan(file: TFile) {
		if (this.pending.has(file.path)) return;
		this.pending.add(file.path);
		this.app.vault.cachedRead(file).then((text) => {
			const urls: string[] = [];
			const re = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)[^)]*\)/g;
			let m: RegExpExecArray | null;
			while ((m = re.exec(text))) if (!youtubeId(m[1])) urls.push(m[1]); // a YouTube link is a video, not a picture
			this.external.set(file.path, urls);
			this.pending.delete(file.path);
			if (urls.length) this.onFound();
		}).catch(() => this.pending.delete(file.path));
	}

	/** A src for <img>: web urls as they are, vault paths through Obsidian. */
	src(pathOrUrl: string): string {
		if (/^(https?:|data:|app:)/.test(pathOrUrl)) return pathOrUrl;
		const f = this.app.vault.getAbstractFileByPath(pathOrUrl);
		return f instanceof TFile ? this.app.vault.getResourcePath(f) : "";
	}
}
