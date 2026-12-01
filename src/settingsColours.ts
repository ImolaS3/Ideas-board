/**
 * The "Colours" and "Group borders" parts of Settings › Ideas Board.
 *
 * For new boards and for new post-its the user chooses a colour scheme:
 *   One colour             – the same colour every time
 *   Colour squares in turn – 10 squares the user sets (double-click one to change it), which can be
 *                            saved as named palettes and loaded again later
 *   Rainbow in turn        – one of the built-in rainbow themes
 * These only affect boards and post-its made from now on. To recolour existing ones, use the
 * "Board colours" and "Post-it colours" buttons on the board toolbar.
 */
import { App, Menu, Setting } from "obsidian";
import { ColourScheme, IdeasBoardSettings, RAINBOWS } from "./types";
import { SchemeKind, singleColour } from "./colours";
import { ConfirmModal, TextPromptModal, lineSample, pickColour, pickLineType, trackPointer } from "./modals";
import { lineTypeName } from "./shapes";

const WORDS: Record<SchemeKind, { title: string; things: string; single: string }> = {
	board: { title: "Colours of new boards", things: "boards", single: "Background colour of new boards" },
	postit: { title: "Colours of new post-its", things: "post-its", single: "Colour of new post-its" },
};

/** A strip of colour blocks, used to show a palette or rainbow theme. */
export function colourStrip(parent: HTMLElement, colours: string[], cls = "ib-strip"): HTMLElement {
	const s = parent.createDiv({ cls });
	for (const c of colours) s.createDiv({ cls: "ib-strip-cell" }).style.background = c;
	return s;
}

/** Draw the colour scheme settings for boards or post-its. `redraw` rebuilds the settings page. */
export function schemeSettings(app: App, c: HTMLElement, s: IdeasBoardSettings, kind: SchemeKind, save: () => void, redraw: () => void) {
	trackPointer(c.ownerDocument); // Settings may be in its own window
	const w = WORDS[kind];
	const sc: ColourScheme = s.schemes[kind];
	new Setting(c).setName(w.title).setHeading();
	new Setting(c).setName("Colour scheme")
		.setDesc(`How new ${w.things} are coloured. This doesn't change ${w.things} you already have: use the "${kind === "board" ? "Board" : "Post-it"} colours" button on the board toolbar for that.`)
		.addDropdown((d) => d
			.addOption("single", "One colour")
			.addOption("swatches", "Colour squares in turn")
			.addOption("rainbow", "Rainbow in turn")
			.setValue(sc.mode)
			.onChange((v) => { sc.mode = v as ColourScheme["mode"]; save(); redraw(); }));

	if (sc.mode === "single") {
		const row = new Setting(c).setName(w.single);
		const sw = row.controlEl.createDiv({ cls: "ib-swatch" });
		sw.style.background = singleColour(s, kind);
		row.addButton((b) => b.setButtonText("Choose…").onClick(() => pickColour(singleColour(s, kind), (hex) => {
			if (kind === "board") s.boardColor = hex; else s.postItColor = hex;
			sw.style.background = hex; save();
		}, b.buttonEl)));
		return;
	}

	if (sc.mode === "swatches") {
		const row = new Setting(c).setName("Colour squares")
			.setDesc(`New ${w.things} take these in turn: along the top row, then along the bottom row. Double-click a square to change it.`);
		const grid = row.controlEl.createDiv({ cls: "ib-scheme-grid" });
		const nextIdx = sc.next % sc.swatches.length;
		sc.swatches.forEach((col, i) => {
			const sq = grid.createDiv({ cls: "ib-scheme-sq" + (i === nextIdx ? " is-next" : ""), attr: { "aria-label": `${col.toUpperCase()}${i === nextIdx ? " (next)" : ""}. Double-click to change.`, "data-index": String(i) } });
			sq.style.background = col;
			const edit = () => pickColour(sc.swatches[i], (hex) => { sc.swatches[i] = hex; sq.style.background = hex; save(); }, sq);
			sq.addEventListener("dblclick", edit);
			sq.addEventListener("contextmenu", (e) => {
				e.preventDefault();
				const m = new Menu();
				m.addItem((it) => it.setTitle("Change colour…").setIcon("palette").onClick(edit));
				m.addItem((it) => it.setTitle("Use this square next").setIcon("arrow-right").onClick(() => { sc.next = i; save(); redraw(); }));
				m.showAtMouseEvent(e);
			});
		});
		// saved palettes
		const pal = new Setting(c).setName("Saved palettes").setDesc("Save these squares to use again, or load a saved set (this replaces the squares above).");
		let chosen = sc.palettes[0]?.name ?? "";
		if (sc.palettes.length) {
			pal.addDropdown((d) => {
				for (const p of sc.palettes) d.addOption(p.name, p.name);
				d.setValue(chosen).onChange((v) => (chosen = v));
			});
			pal.addButton((b) => b.setButtonText("Load").onClick(() => {
				const p = sc.palettes.find((x) => x.name === chosen);
				if (!p) return;
				sc.swatches = [...p.colours].slice(0, 10);
				while (sc.swatches.length < 10) sc.swatches.push("#ffffff");
				save(); redraw();
			}));
			pal.addExtraButton((b) => b.setIcon("trash-2").setTooltip("Delete this palette").onClick(() => {
				new ConfirmModal(app, "Delete palette", `Delete the palette "${chosen}"?`, "Delete", () => {
					sc.palettes = sc.palettes.filter((x) => x.name !== chosen); save(); redraw();
				}).open();
			}));
		}
		pal.addButton((b) => b.setButtonText("Save as palette…").onClick(() => new TextPromptModal(app, "Save palette", "", "Save", (name) => {
			name = name.trim();
			if (!name) return;
			sc.palettes = [...sc.palettes.filter((x) => x.name !== name), { name, colours: [...sc.swatches] }];
			save(); redraw();
		}).open()));
	}

	if (sc.mode === "rainbow") {
		const row = new Setting(c).setName("Rainbow theme").setDesc(`New ${w.things} take the colours in order, starting again after the last one.`);
		row.settingEl.addClass("ib-rainbow-setting");
		const list = c.createDiv({ cls: "ib-rainbow-list" });
		for (const r of RAINBOWS) {
			const opt = list.createDiv({ cls: "ib-rainbow-opt" + (sc.rainbow === r.id ? " is-on" : ""), attr: { "data-theme": r.id, tabindex: "0" } });
			opt.createDiv({ cls: "ib-rainbow-name", text: r.name });
			colourStrip(opt, r.colours);
			const pick = () => { sc.rainbow = r.id; save(); redraw(); };
			opt.addEventListener("click", pick);
			opt.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
		}
	}
	new Setting(c).setName("Start again from the first colour")
		.setDesc(`The next new ${kind === "board" ? "board" : "post-it"} gets the first colour.`)
		.addButton((b) => b.setButtonText("Start again").onClick(() => { sc.next = 0; save(); redraw(); }));
}

/** Settings for how new group borders look. */
export function groupSettings(c: HTMLElement, s: IdeasBoardSettings, save: () => void) {
	const g = s.group;
	trackPointer(c.ownerDocument);
	new Setting(c).setName("Group borders").setHeading();
	const col = new Setting(c).setName("Line colour");
	const sw = col.controlEl.createDiv({ cls: "ib-swatch" });
	sw.style.background = g.color;
	col.addButton((b) => b.setButtonText("Choose…").onClick(() => pickColour(g.color, (hex) => { g.color = hex; sw.style.background = hex; save(); }, b.buttonEl)));
	new Setting(c).setName("Line thickness").setDesc("In pixels")
		.addSlider((sl) => sl.setLimits(1, 12, 1).setValue(g.width).setDynamicTooltip().onChange((v) => { g.width = v; save(); }));
	const lt = new Setting(c).setName("Line type");
	const sample = lt.controlEl.createDiv({ cls: "ib-linetype-current" });
	const show = () => { sample.empty(); lineSample(sample, g.type, 2, 110); sample.setAttr("aria-label", lineTypeName(g.type)); };
	show();
	lt.addButton((b) => b.setButtonText("Choose…").onClick(() => pickLineType(g.type, (id) => { g.type = id; save(); show(); }, b.buttonEl)));
	new Setting(c).setName("Padding").setDesc("Space in pixels between the border and the nearest item, the same on every side")
		.addText((t) => { t.inputEl.type = "number"; t.setValue(String(g.padding)).onChange((v) => { const n = Number(v); if (n >= 0 && n <= 400) { g.padding = Math.round(n); save(); } }); });
	new Setting(c).setName("Corner rounding").setDesc("Radius of the corners in pixels; 0 = square corners")
		.addText((t) => { t.inputEl.type = "number"; t.setValue(String(g.radius)).onChange((v) => { const n = Number(v); if (n >= 0 && n <= 400) { g.radius = Math.round(n); save(); } }); });
}
