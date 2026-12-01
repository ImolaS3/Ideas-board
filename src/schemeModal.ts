/**
 * "Board colours" and "Post-it colours" (board toolbar): recolour existing boards or post-its
 * with a set of colours.
 *
 * The pop-up offers your 10 colour squares, any saved palettes and the rainbow themes, then lists
 * the boards (or the post-its on this board) with tick boxes. Apply gives the ticked ones the
 * colours in turn, from the top of the list, starting again after the last colour.
 */
import { App, Modal, Setting } from "obsidian";
import { IdeasBoardSettings, RAINBOWS } from "./types";
import { SchemeKind } from "./colours";
import { colourStrip } from "./settingsColours";

export interface ApplyTarget { id: string; name: string; colour: string }

export class ApplySchemeModal extends Modal {
	private choice = 0;
	private ticked = new Set<string>();
	private options: { name: string; colours: string[] }[] = [];
	private listEl!: HTMLElement;

	constructor(app: App, private kind: SchemeKind, private settings: IdeasBoardSettings, private targets: ApplyTarget[],
		private onApply: (colours: Map<string, string>) => void) {
		super(app);
		const sc = settings.schemes[kind];
		this.options = [
			{ name: "My colour squares", colours: sc.swatches },
			...sc.palettes.map((p) => ({ name: `Palette: ${p.name}`, colours: p.colours })),
			...RAINBOWS.map((r) => ({ name: `Rainbow: ${r.name}`, colours: r.colours })),
		];
		// start on the scheme chosen in settings
		if (sc.mode === "rainbow") this.choice = Math.max(0, this.options.findIndex((o) => o.colours === RAINBOWS.find((r) => r.id === sc.rainbow)?.colours));
		targets.forEach((t) => this.ticked.add(t.id));
	}

	/** The colour each ticked target will get. */
	private plan(): Map<string, string> {
		const cols = this.options[this.choice].colours;
		const out = new Map<string, string>();
		let n = 0;
		for (const t of this.targets) if (this.ticked.has(t.id)) out.set(t.id, cols[n++ % cols.length]);
		return out;
	}

	/** Build the pop-up: colour sets, the list with tick boxes, and Apply. */
	onOpen() {
		const things = this.kind === "board" ? "boards" : "post-its";
		this.titleEl.setText(this.kind === "board" ? "Colour boards" : "Colour the post-its on this board");
		const c = this.contentEl;
		c.addClass("ib-apply-modal");
		c.createDiv({ cls: "ib-apply-sec", text: "1. Choose the colours" });
		const sets = c.createDiv({ cls: "ib-apply-schemes" });
		this.options.forEach((o, i) => {
			const opt = sets.createDiv({ cls: "ib-rainbow-opt" + (i === this.choice ? " is-on" : ""), attr: { "data-index": String(i), tabindex: "0" } });
			opt.createDiv({ cls: "ib-rainbow-name", text: o.name });
			colourStrip(opt, o.colours);
			opt.addEventListener("click", () => {
				this.choice = i;
				sets.querySelectorAll(".ib-rainbow-opt").forEach((x) => x.removeClass("is-on"));
				opt.addClass("is-on");
				this.renderList();
			});
		});
		c.createDiv({ cls: "ib-apply-sec", text: `2. Tick the ${things} to colour` });
		const bar = c.createDiv({ cls: "ib-apply-bar" });
		const allLab = bar.createEl("label");
		const all = allLab.createEl("input", { attr: { type: "checkbox", class: "ib-apply-all" } });
		allLab.appendText(" Select all");
		all.checked = this.ticked.size === this.targets.length;
		all.addEventListener("change", () => {
			this.ticked = all.checked ? new Set(this.targets.map((t) => t.id)) : new Set();
			this.renderList();
		});
		this.listEl = c.createDiv({ cls: "ib-apply-list" });
		if (!this.targets.length) this.listEl.createDiv({ cls: "ib-nb-empty", text: `There are no ${things} to colour.` });
		this.renderList(all);
		new Setting(c)
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
			.addButton((b) => b.setButtonText("Apply").setCta().onClick(() => { const p = this.plan(); this.close(); if (p.size) this.onApply(p); }));
	}

	/** The list of boards / post-its, each with its colour now and the colour it will get. */
	private renderList(all?: HTMLInputElement) {
		const l = this.listEl;
		if (!this.targets.length) return;
		l.empty();
		const plan = this.plan();
		for (const t of this.targets) {
			const row = l.createEl("label", { cls: "ib-apply-row" });
			const cb = row.createEl("input", { attr: { type: "checkbox", "data-id": t.id } });
			cb.checked = this.ticked.has(t.id);
			cb.addEventListener("change", () => {
				if (cb.checked) this.ticked.add(t.id); else this.ticked.delete(t.id);
				const a = this.contentEl.querySelector<HTMLInputElement>(".ib-apply-all");
				if (a) a.checked = this.ticked.size === this.targets.length;
				this.renderList();
			});
			row.createDiv({ cls: "ib-swatch", attr: { "aria-label": "Now" } }).style.background = t.colour;
			row.createSpan({ cls: "ib-apply-name", text: t.name });
			const nw = plan.get(t.id);
			if (nw) { row.createSpan({ cls: "ib-apply-new", text: "→" }); row.createDiv({ cls: "ib-swatch", attr: { "aria-label": "New colour" } }).style.background = nw; }
		}
		void all;
	}

	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}
