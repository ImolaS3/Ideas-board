/**
 * Fonts: the "Text on new items" part of Settings › Ideas Board, and the Font pop-up that the
 * right-click menu opens to change the font, size, bold, italic and underline of selected items.
 */
import { App, Modal, Setting, SettingDefinitionRender } from "obsidian";
import { FONTS, ItemStyle, TextDefaults, currentTextDefaults } from "./types";
import { pickColour, trackPointer } from "./modals";

/** The font fields that the settings and the pop-up both change. */
type FontFields = Pick<ItemStyle, "font" | "fontSize" | "bold" | "italic" | "underline" | "textColor">;

const OTHER = "__other__";

/**
 * Add a font list to a setting row: Obsidian's normal font, the usual fonts, and "Other…", which
 * shows a box to type any installed font's name.
 */
export function fontPicker(row: Setting, value: string, set: (font: string) => void) {
	let typed: HTMLInputElement | null = null;
	const known = value === "" || FONTS.includes(value);
	row.addDropdown((d) => {
		d.addOption("", "Obsidian's normal font");
		for (const f of FONTS) d.addOption(f, f);
		d.addOption(OTHER, "Other…");
		d.setValue(known ? value : OTHER).onChange((v) => {
			typed?.toggleClass("ib-hidden", v !== OTHER);
			if (v === OTHER) { typed?.focus(); if (typed?.value.trim()) set(typed.value.trim()); }
			else set(v);
		});
	});
	row.addText((t) => {
		typed = t.inputEl;
		t.inputEl.addClass("ib-font-other");
		t.inputEl.toggleClass("ib-hidden", known);
		t.setPlaceholder("Font name").setValue(known ? "" : value).onChange((v) => { if (v.trim()) set(v.trim()); });
	});
}

/** Show the font fields on a sample line of text. */
function showSample(el: HTMLElement, f: FontFields) {
	el.style.fontFamily = f.font ? `"${f.font}", var(--font-interface)` : "var(--font-interface)";
	el.style.fontSize = Math.min(f.fontSize, 40) + "px";
	el.style.fontWeight = f.bold ? "700" : "400";
	el.style.fontStyle = f.italic ? "italic" : "normal";
	el.style.textDecoration = f.underline ? "underline" : "none";
	el.style.color = f.textColor;
}

/** The rows of the "Text on new items" settings group. */
export function fontControls(t: TextDefaults, save: () => void): SettingDefinitionRender[] {
	let sample: HTMLElement | null = null;
	const changed = () => { if (sample) showSample(sample, t); save(); };
	const toggle = (name: string, key: "bold" | "italic" | "underline"): SettingDefinitionRender => ({
		name, render: (row) => { row.addToggle((tg) => tg.setValue(t[key]).onChange((v) => { t[key] = v; changed(); })); },
	});
	return [{
		name: "Font",
		desc: "Used for the text on post-its, shapes, cards and task lists you add from now on. To change existing items, select them, right-click and choose Font….",
		render: (row) => { fontPicker(row, t.font, (f) => { t.font = f; changed(); }); },
	}, {
		name: "Size",
		desc: "In pixels",
		render: (row) => { row.addSlider((sl) => sl.setLimits(8, 72, 1).setValue(t.fontSize).onChange((v) => { t.fontSize = v; changed(); })); },
	},
	toggle("Bold", "bold"), toggle("Italic", "italic"), toggle("Underline", "underline"),
	{
		name: "Text colour",
		render: (row) => {
			trackPointer(row.settingEl.ownerDocument); // Settings may be in its own window
			const sw = row.controlEl.createDiv({ cls: "ib-swatch" });
			sw.style.background = t.textColor;
			row.addButton((b) => b.setButtonText("Choose…").onClick(() => pickColour(t.textColor, (hex) => { t.textColor = hex; sw.style.background = hex; changed(); }, b.buttonEl)));
		},
	},
	{
		name: "Sample",
		render: (row) => {
			sample = row.controlEl.createDiv({ cls: "ib-font-sample", text: "Ideas Board" });
			showSample(sample, t);
		},
	}];
}

/** The Font pop-up: font, size, style and colour of the text on the selected items. */
export class FontModal extends Modal {
	constructor(app: App, private styles: ItemStyle[], private onChange: () => void) {
		super(app);
	}
	private sample: HTMLElement | null = null;
	/** Apply a change to every selected item and redraw. */
	private set<K extends keyof ItemStyle>(k: K, v: ItemStyle[K]) {
		this.styles.forEach((s) => (s[k] = v));
		if (this.sample) showSample(this.sample, this.styles[0]);
		this.onChange();
	}
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText(this.styles.length > 1 ? `Font (${this.styles.length} items)` : "Font");
		this.contentEl.addClass("ib-style-modal");
		this.build();
	}
	/** Fill in the rows from the first selected item. */
	private build() {
		const el = this.contentEl;
		el.empty();
		const s0 = this.styles[0];
		fontPicker(new Setting(el).setName("Font"), s0.font, (f) => this.set("font", f));
		new Setting(el).setName("Size").setDesc("In pixels")
			.addSlider((sl) => sl.setLimits(8, 72, 1).setValue(s0.fontSize).onChange((v) => this.set("fontSize", v)));
		new Setting(el).setName("Bold").addToggle((t) => t.setValue(s0.bold).onChange((v) => this.set("bold", v)));
		new Setting(el).setName("Italic").addToggle((t) => t.setValue(s0.italic).onChange((v) => this.set("italic", v)));
		new Setting(el).setName("Underline").addToggle((t) => t.setValue(s0.underline).onChange((v) => this.set("underline", v)));
		const colour = new Setting(el).setName("Text colour");
		const sw = colour.controlEl.createDiv({ cls: "ib-swatch" });
		sw.style.background = s0.textColor;
		colour.addButton((b) => b.setButtonText("Choose…").onClick(() => pickColour(s0.textColor, (hex) => { sw.style.background = hex; this.set("textColor", hex); }, b.buttonEl)));
		this.sample = new Setting(el).setName("Sample").controlEl.createDiv({ cls: "ib-font-sample", text: "Ideas Board" });
		showSample(this.sample, s0);
		new Setting(el)
			.addButton((b) => b.setButtonText("Use the default font").setTooltip("The font, size, style and colour set in Settings › Ideas Board").onClick(() => {
				const d = currentTextDefaults();
				this.styles.forEach((s) => { s.font = d.font; s.fontSize = d.fontSize; s.bold = d.bold; s.italic = d.italic; s.underline = d.underline; s.textColor = d.textColor; });
				this.onChange();
				this.build();
			}))
			.addButton((b) => b.setButtonText("Done").setCta().onClick(() => this.close()));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}
