// Minimal stand-in for the Obsidian API, just enough to run the plugin in a browser for testing.
const HP: any = HTMLElement.prototype;
function applyOpts(el: HTMLElement, o: any) {
	if (!o) return el;
	if (typeof o === "string") { el.className = o; return el; }
	if (o.cls) el.className = Array.isArray(o.cls) ? o.cls.join(" ") : o.cls;
	if (o.text !== undefined) el.textContent = o.text;
	if (o.href) (el as any).href = o.href;
	if (o.type) (el as any).type = o.type;
	if (o.attr) for (const k in o.attr) el.setAttribute(k, o.attr[k]);
	return el;
}
HP.createEl = function (tag: string, o?: any) { const e = (this.ownerDocument || document).createElement(tag); applyOpts(e, o); this.appendChild(e); return e; };
HP.createDiv = function (o?: any) { return this.createEl("div", o); };
HP.createSpan = function (o?: any) { return this.createEl("span", o); };
HP.empty = function () { while (this.firstChild) this.removeChild(this.firstChild); };
HP.addClass = function (...c: string[]) { this.classList.add(...c); };
HP.removeClass = function (...c: string[]) { this.classList.remove(...c); };
HP.toggleClass = function (c: string, v: boolean) { this.classList.toggle(c, v); };
HP.hasClass = function (c: string) { return this.classList.contains(c); };
HP.setText = function (t: string) { this.textContent = t; };
HP.setAttr = function (k: string, v: string) { this.setAttribute(k, v); };
HP.getAttr = function (k: string) { return this.getAttribute(k); };
HP.hide = function () { this.style.display = "none"; };
HP.show = function () { this.style.display = ""; };
(window as any).activeDocument = document;
(window as any).createDiv = (o?: any) => applyOpts(document.createElement("div"), o);
(window as any).createEl = (t: string, o?: any) => applyOpts(document.createElement(t), o);
(window as any).createSpan = (o?: any) => applyOpts(document.createElement("span"), o);
HP.appendText = function (t: string) { this.appendChild((this.ownerDocument || document).createTextNode(t)); };
/** Give another window (an iframe standing in for an Obsidian pop-out window) the same element helpers. */
(window as any).ibPatchWindow = (w: any) => { const P = w.HTMLElement.prototype; for (const k of Object.getOwnPropertyNames(HP)) { const d = Object.getOwnPropertyDescriptor(HP, k)!; if (typeof d.value === "function" && !(k in P)) P[k] = d.value; } };

export const Platform = { isMacOS: true, isWin: false };
export function normalizePath(p: string) { return p.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, ""); }
export function getLinkpath(l: string) { return l.split("#")[0].split("|")[0]; }
export function setIcon(el: HTMLElement, name: string) { el.empty?.(); const s = document.createElement("span"); s.className = "icon"; s.dataset.icon = name; s.textContent = "◆"; el.appendChild(s); }
export const notices: string[] = [];
export async function loadPdfJs() {
	const page = { getViewport: ({ scale }: any) => ({ width: 200 * scale, height: 260 * scale }), render: ({ canvasContext: c, viewport: v }: any) => { c.fillStyle = "#fff"; c.fillRect(0, 0, v.width, v.height); c.fillStyle = "#335"; c.fillRect(20, 20, v.width - 40, 30); return { promise: Promise.resolve() }; } };
	return { getDocument: () => ({ promise: Promise.resolve({ getPage: async () => page }) }) };
}
export async function requestUrl(_o: any) { return { text: '<html><head><meta property="og:title" content="Example page"><meta property="og:site_name" content="Example"></head></html>' }; }
export class Notice { constructor(m: string) { notices.push(m); console.log("NOTICE:", m); } }

export class TAbstractFile { path = ""; name = ""; }
export class TFile extends TAbstractFile {
	basename: string; extension: string; content: string | ArrayBuffer;
	constructor(path: string, content: any) { super(); this.path = path; this.content = content; this.name = path.split("/").pop()!; const i = this.name.lastIndexOf("."); this.basename = this.name.slice(0, i); this.extension = this.name.slice(i + 1); }
}

class Events { private h: Record<string, Function[]> = {}; on(n: string, f: Function) { (this.h[n] ||= []).push(f); return { n, f }; } trigger(n: string, ...a: any[]) { (this.h[n] || []).forEach((f) => f(...a)); } }

function parseFm(text: string): any { const m = /^---\n([\s\S]*?)\n---/.exec(text); if (!m) return {}; const o: any = {}; for (const l of m[1].split("\n")) { const i = l.indexOf(":"); if (i > 0) o[l.slice(0, i).trim()] = JSON.parse(l.slice(i + 1).trim()); } return o; }
function writeFm(text: string, fm: any) { const body = text.replace(/^---\n[\s\S]*?\n---\n?/, ""); const keys = Object.keys(fm); if (!keys.length) return body; return "---\n" + keys.map((k) => `${k}: ${JSON.stringify(fm[k])}`).join("\n") + "\n---\n" + body; }

export class Vault extends Events {
	files = new Map<string, TFile>();
	getName() { return "Test Vault"; }
	add(path: string, content: any) { const f = new TFile(path, content); this.files.set(path, f); return f; }
	getAbstractFileByPath(p: string) { return this.files.get(p) ?? null; }
	getMarkdownFiles() { return [...this.files.values()].filter((f) => f.extension === "md"); }
	getFiles() { return [...this.files.values()]; }
	async cachedRead(f: TFile) { return String(f.content); }
	// Binary files (PNG sketches) are served from another origin, like Obsidian's app:// URLs, so a canvas
	// that draws them becomes "tainted" exactly as it does in the real app.
	getResourcePath(f: TFile) {
		if (f.content instanceof ArrayBuffer && (window as any).resourceBase) return (window as any).resourceBase + encodeURIComponent(f.path);
		return "data:image/svg+xml," + encodeURIComponent(String(f.content));
	}
	async createFolder() {}
	async createBinary(p: string, d: ArrayBuffer) { return this.add(p, d); }
	async modifyBinary(f: TFile, d: ArrayBuffer) { f.content = d; }
	async readBinary(f: TFile) { return f.content instanceof ArrayBuffer ? f.content.slice(0) : new TextEncoder().encode(String(f.content)).buffer; }
	async rename(f: TFile, np: string) { const old = f.path; this.files.delete(old); const nf = new TFile(np, f.content); Object.assign(f, nf); this.files.set(np, f); this.trigger("rename", f, old); }
	adapter = {
		exists: async (p: string) => [...this.files.keys()].some((k) => k === p || k.startsWith(p + "/")),
		list: async (p: string) => ({ files: [...this.files.keys()].filter((k) => k.startsWith(p + "/")), folders: [] }),
		read: async (p: string) => String(this.files.get(p)!.content),
		write: async (p: string, d: string) => { const f = this.files.get(p); if (f) f.content = d; else this.add(p, d); },
		remove: async (p: string) => { this.files.delete(p); },
		rename: async (a: string, b: string) => { const f = this.files.get(a); if (!f) throw new Error("no " + a); this.files.delete(a); f.path = b; this.files.set(b, f); },
	};
}
export class MetadataCache extends Events {
	resolvedLinks: Record<string, Record<string, number>> = {};
	constructor(private vault: Vault) { super(); }
	getFileCache(f: TFile) {
		const t = String(f.content);
		const embeds: any[] = [];
		const re = /!\[\[([^\]]+)\]\]/g; let m; while ((m = re.exec(t))) embeds.push({ link: m[1] });
		return { frontmatter: parseFm(t), embeds };
	}
	getFirstLinkpathDest(lp: string, _src: string) {
		for (const f of this.vault.files.values()) if (f.path === lp || f.name === lp || f.basename === lp || f.path === lp + ".md") return f;
		return null;
	}
}
export class WorkspaceLeaf { view: any = null; container: HTMLElement; constructor(public ws: any) { this.container = document.getElementById("app")!; }
	async setViewState(s: any) { const v = this.ws.factories[s.type](this); this.view = v; this.container.appendChild(v.contentEl); await v.onOpen(); }
	async openFile(f: TFile) { this.ws.opened.push(f.path); } }
export class Workspace extends Events {
	containerEl = document.body;
	/** The tests always work in the board's tab. Tabs opened for notes have no view here, so they are passed over. */
	getActiveViewOfType(c: any) { return this.leaves.map((l) => l.view).find((v) => v instanceof c) ?? null; }
	factories: Record<string, (l: WorkspaceLeaf) => any> = {}; leaves: WorkspaceLeaf[] = []; opened: string[] = []; active: TFile | null = null;
	getLeavesOfType(t: string) { return this.leaves.filter((l) => l.view?.getViewType() === t); }
	getLeaf(_: any) { const l = new WorkspaceLeaf(this); this.leaves.push(l); return l; }
	revealLeaf() {} onLayoutReady(f: Function) { f(); } getActiveFile() { return this.active; }
}
export class App {
	vault = new Vault(); metadataCache = new MetadataCache(this.vault); workspace = new Workspace();
	fileManager = { processFrontMatter: async (f: TFile, fn: (fm: any) => void) => { const fm = parseFm(String(f.content)); fn(fm); f.content = writeFm(String(f.content), fm); } };
}
export class Component { register() {} registerEvent() {} registerDomEvent(el: any, n: string, f: any, o?: any) { el.addEventListener(n, f, o); } }
export class ItemView extends Component { contentEl = document.createElement("div"); app: App; constructor(public leaf: WorkspaceLeaf) { super(); this.app = (leaf.ws as any).app; this.contentEl.className = "view-content"; } }
export class Plugin extends Component {
	data: any = null; ribbon: any[] = []; commands: any[] = []; protocol: Record<string, Function> = {};
	constructor(public app: App, public manifest: any) { super(); }
	registerView(t: string, f: any) { this.app.workspace.factories[t] = f; (this.app.workspace as any).app = this.app; }
	addRibbonIcon(_i: string, _t: string, f: Function) { this.ribbon.push(f); }
	addSettingTab(t: any) { (this as any).settingTab = t; } addCommand(c: any) { this.commands.push(c); }
	registerObsidianProtocolHandler(a: string, f: Function) { this.protocol[a] = f; }
	async loadData() { return this.data; } async saveData(d: any) { this.data = JSON.parse(JSON.stringify(d)); }
}
/**
 * Settings drawn from getSettingDefinitions(). As in Obsidian, update() reuses the row of a setting that has
 * the same name in the same group: it runs the row's clean-up function and empties its controls, nothing else.
 */
export class PluginSettingTab {
	containerEl = document.createElement("div");
	private rows = new Map<string, { row: Setting; cleanup?: () => void }>();
	constructor(public app: App, _p: any) {}
	getSettingDefinitions(): any[] { return []; }
	display() { this.update(); }
	update() {
		const old = this.rows, els: HTMLElement[] = [];
		this.rows = new Map();
		const draw = (def: any, group: string) => {
			const key = group + "/" + def.name;
			if (this.rows.has(key)) throw new Error("two settings share the name " + key);
			let r = old.get(key);
			if (r) { r.cleanup?.(); r.row.controlEl.empty(); old.delete(key); }
			else { r = { row: new Setting(this.containerEl) }; r.row.setName(def.name); }
			r.cleanup = def.render?.(r.row) || undefined;
			this.rows.set(key, r);
			els.push(r.row.settingEl);
		};
		for (const def of this.getSettingDefinitions()) {
			if (def.type !== "group") { draw(def, ""); continue; }
			els.push(new Setting(this.containerEl).setName(def.heading).setHeading().settingEl);
			for (const d of def.items) draw(d, def.heading);
		}
		for (const r of old.values()) r.cleanup?.();
		this.containerEl.replaceChildren(...els);
	}
}

export const menus: any[] = [];
class MenuItem { title = ""; disabled = false; cb: Function | null = null; setTitle(t: string) { this.title = t; return this; } setIcon() { return this; } setDisabled(d: boolean) { this.disabled = d; return this; } checked = false; setChecked(c: boolean) { this.checked = c; return this; } onClick(f: Function) { this.cb = f; return this; } }
export class Menu { items: MenuItem[] = []; addItem(f: (i: MenuItem) => void) { const i = new MenuItem(); f(i); this.items.push(i); return this; } addSeparator() { return this; } showAtMouseEvent() { menus.push(this); (window as any).lastMenu = this; return this; } }

export const modals: any[] = [];
export class Modal { contentEl = document.createElement("div"); titleEl = document.createElement("div"); modalEl = document.createElement("div"); constructor(public app: App) {}
	open() { this.modalEl.className = "modal"; this.modalEl.append(this.titleEl, this.contentEl); document.body.appendChild(this.modalEl); modals.push(this); (window as any).lastModal = this; (this as any).onOpen?.(); }
	close() { this.modalEl.remove(); (this as any).onClose?.(); } }
export class FuzzySuggestModal<T> extends Modal { setPlaceholder(p: string) { this.titleEl.textContent = p; }
	choose(text: string) { const it = (this as any).getItems().find((i: T) => (this as any).getItemText(i) === text); if (!it) throw new Error("no item " + text); this.close(); (this as any).onChooseItem(it); } }

class Comp { inputEl: any; constructor(tag: string, parent: HTMLElement) { this.inputEl = parent.createEl(tag); } }
export class Setting { settingEl: HTMLElement; controlEl: HTMLElement; constructor(c: HTMLElement) { this.settingEl = c.createDiv({ cls: "setting-item" }); this.controlEl = this.settingEl.createDiv({ cls: "setting-item-control" }); }
	setName(n: string) { this.settingEl.dataset.name = n; this.settingEl.prepend(n); return this; } setDesc() { return this; }
	setHeading() { this.settingEl.addClass("setting-item-heading"); return this; }
	addExtraButton(f: any) { const b: any = { extraSettingsEl: this.controlEl.createEl("button", { cls: "extra" }) }; b.setIcon = () => b; b.setTooltip = (t: string) => { b.extraSettingsEl.setAttr("aria-label", t); return b; }; b.onClick = (cb: any) => { b.extraSettingsEl.addEventListener("click", cb); return b; }; f(b); return this; }
	addText(f: any) { const c: any = new Comp("input", this.controlEl); c.setValue = (v: string) => { c.inputEl.value = v; return c; }; c.setPlaceholder = () => c; c.onChange = (cb: any) => { c.inputEl.addEventListener("input", () => cb(c.inputEl.value)); return c; }; f(c); return this; }
	addButton(f: any) { const b: any = { buttonEl: this.controlEl.createEl("button") }; b.setButtonText = (t: string) => { b.buttonEl.textContent = t; return b; }; b.setCta = () => b; b.setTooltip = () => b; b.setDestructive = () => b; b.onClick = (cb: any) => { b.buttonEl.addEventListener("click", cb); return b; }; f(b); return this; }
	addToggle(f: any) { const c: any = new Comp("input", this.controlEl); c.inputEl.type = "checkbox"; c.setValue = (v: boolean) => { c.inputEl.checked = v; return c; }; c.onChange = (cb: any) => { c.inputEl.addEventListener("change", () => cb(c.inputEl.checked)); return c; }; f(c); return this; }
	addDropdown(f: any) { const c: any = new Comp("select", this.controlEl); c.addOption = (v: string, t: string) => { c.inputEl.createEl("option", { text: t, attr: { value: v } }); return c; }; c.setValue = (v: string) => { c.inputEl.value = v; return c; }; c.onChange = (cb: any) => { c.inputEl.addEventListener("change", () => cb(c.inputEl.value)); return c; }; f(c); return this; }
	addSlider(f: any) { const c: any = new Comp("input", this.controlEl); c.inputEl.type = "range"; c.setLimits = () => c; c.setDynamicTooltip = () => c; c.setValue = (v: number) => { c.inputEl.value = v; return c; }; c.onChange = (cb: any) => { c.inputEl.addEventListener("input", () => cb(Number(c.inputEl.value))); return c; }; f(c); return this; }
}
