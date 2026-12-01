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
import { App, Menu, SettingDefinitionGroup, SettingDefinitionRender } from "obsidian";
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

/** The colour scheme settings for boards or post-its. `redraw` refreshes the settings page. */
export function schemeSettings(app: App, s: IdeasBoardSettings, kind: SchemeKind, save: () => void, redraw: () => void): SettingDefinitionGroup {
	const w = WORDS[kind];
	const sc: ColourScheme = s.schemes[kind];
	const items: SettingDefinitionRender[] = [{
		name: "Colour scheme",
		desc: `How new ${w.things} are coloured. This doesn't change ${w.things} you already have: use the "${kind === "board" ? "Board" : "Post-it"} colours" button on the board toolbar for that.`,
		render: (row) => {
			trackPointer(row.settingEl.ownerDocument); // Settings may be in its own window
			row.addDropdown((d) => d
				.addOption("single", "One colour")
				.addOption("swatches", "Colour squares in turn")
				.addOption("rainbow", "Rainbow in turn")
				.setValue(sc.mode)
				.onChange((v) => { sc.mode = v as ColourScheme["mode"]; save(); redraw(); }));
		},
	}];
	const group: SettingDefinitionGroup = { type: "group", heading: w.title, items };

	if (sc.mode === "single") {
		items.push({
			name: w.single,
			render: (row) => {
				const sw = row.controlEl.createDiv({ cls: "ib-swatch" });
				sw.style.background = singleColour(s, kind);
				row.addButton((b) => b.setButtonText("Choose…").onClick(() => pickColour(singleColour(s, kind), (hex) => {
					if (kind === "board") s.boardColor = hex; else s.postItColor = hex;
					sw.style.background = hex; save();
				}, b.buttonEl)));
			},
		});
		return group;
	}

	if (sc.mode === "swatches") {
		items.push({
			name: "Colour squares",
			desc: `New ${w.things} take these in turn: along the top row, then along the bottom row. Double-click a square to change it.`,
			render: (row) => {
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
			},
		}, {
			name: "Saved palettes",
			desc: "Save these squares to use again, or load a saved set (this replaces the squares above).",
			render: (row) => {
				let chosen = sc.palettes[0]?.name ?? "";
				if (sc.palettes.length) {
					row.addDropdown((d) => {
						for (const p of sc.palettes) d.addOption(p.name, p.name);
						d.setValue(chosen).onChange((v) => (chosen = v));
					});
					row.addButton((b) => b.setButtonText("Load").onClick(() => {
						const p = sc.palettes.find((x) => x.name === chosen);
						if (!p) return;
						sc.swatches = [...p.colours].slice(0, 10);
						while (sc.swatches.length < 10) sc.swatches.push("#ffffff");
						save(); redraw();
					}));
					row.addExtraButton((b) => b.setIcon("trash-2").setTooltip("Delete this palette").onClick(() => {
						new ConfirmModal(app, "Delete palette", `Delete the palette "${chosen}"?`, "Delete", () => {
							sc.palettes = sc.palettes.filter((x) => x.name !== chosen); save(); redraw();
						}).open();
					}));
				}
				row.addButton((b) => b.setButtonText("Save as palette…").onClick(() => new TextPromptModal(app, "Save palette", "", "Save", (name) => {
					name = name.trim();
					if (!name) return;
					sc.palettes = [...sc.palettes.filter((x) => x.name !== name), { name, colours: [...sc.swatches] }];
					save(); redraw();
				}).open()));
			},
		});
	}

	if (sc.mode === "rainbow") {
		items.push({
			name: "Rainbow theme",
			desc: `New ${w.things} take the colours in order, starting again after the last one.`,
			render: (row) => {
				row.settingEl.addClass("ib-rainbow-setting");
				const list = row.settingEl.createDiv({ cls: "ib-rainbow-list" });
				for (const r of RAINBOWS) {
					const opt = list.createDiv({ cls: "ib-rainbow-opt" + (sc.rainbow === r.id ? " is-on" : ""), attr: { "data-theme": r.id, tabindex: "0" } });
					opt.createDiv({ cls: "ib-rainbow-name", text: r.name });
					colourStrip(opt, r.colours);
					const pick = () => { sc.rainbow = r.id; save(); redraw(); };
					opt.addEventListener("click", pick);
					opt.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
				}
				// Obsidian reuses rows when it redraws and only empties their controls, so take the list away ourselves
				return () => { list.remove(); row.settingEl.removeClass("ib-rainbow-setting"); };
			},
		});
	}
	items.push({
		name: "Start again from the first colour",
		desc: `The next new ${kind === "board" ? "board" : "post-it"} gets the first colour.`,
		render: (row) => { row.addButton((b) => b.setButtonText("Start again").onClick(() => { sc.next = 0; save(); redraw(); })); },
	});
	return group;
}

/** Settings for how new group borders look. */
export function groupSettings(s: IdeasBoardSettings, save: () => void): SettingDefinitionGroup {
	const g = s.group;
	const items: SettingDefinitionRender[] = [{
		name: "Line colour",
		render: (row) => {
			trackPointer(row.settingEl.ownerDocument);
			const sw = row.controlEl.createDiv({ cls: "ib-swatch" });
			sw.style.background = g.color;
			row.addButton((b) => b.setButtonText("Choose…").onClick(() => pickColour(g.color, (hex) => { g.color = hex; sw.style.background = hex; save(); }, b.buttonEl)));
		},
	}, {
		name: "Line thickness",
		desc: "In pixels",
		render: (row) => { row.addSlider((sl) => sl.setLimits(1, 12, 1).setValue(g.width).onChange((v) => { g.width = v; save(); })); },
	}, {
		name: "Line type",
		render: (row) => {
			const sample = row.controlEl.createDiv({ cls: "ib-linetype-current" });
			const show = () => { sample.empty(); lineSample(sample, g.type, 2, 110); sample.setAttr("aria-label", lineTypeName(g.type)); };
			show();
			row.addButton((b) => b.setButtonText("Choose…").onClick(() => pickLineType(g.type, (id) => { g.type = id; save(); show(); }, b.buttonEl)));
		},
	}, {
		name: "Padding",
		desc: "Space in pixels between the border and the nearest item, the same on every side",
		render: (row) => { row.addText((t) => { t.inputEl.type = "number"; t.setValue(String(g.padding)).onChange((v) => { const n = Number(v); if (n >= 0 && n <= 400) { g.padding = Math.round(n); save(); } }); }); },
	}, {
		name: "Corner rounding",
		desc: "Radius of the corners in pixels; 0 = square corners",
		render: (row) => { row.addText((t) => { t.inputEl.type = "number"; t.setValue(String(g.radius)).onChange((v) => { const n = Number(v); if (n >= 0 && n <= 400) { g.radius = Math.round(n); save(); } }); }); },
	}];
	return { type: "group", heading: "Group borders", items };
}
