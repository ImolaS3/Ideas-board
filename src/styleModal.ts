/**
 * The Style pop-up: fill, outline, line type, text and pattern for the selected items.
 */
import { App, Modal, Setting } from "obsidian";
import { ItemStyle } from "./types";
import { lineSample, pickColour, pickLineType } from "./modals";
import { lineTypeName } from "./shapes";
import { fontPicker } from "./fontModal";

/** Style settings for one or more selected items. Changes show on the board straight away. */
export class StyleModal extends Modal {
	constructor(app: App, private styles: ItemStyle[], private onChange: () => void, private hasText = true) {
		super(app);
	}
	/** Apply a style change to every selected item and redraw. */
	private set<K extends keyof ItemStyle>(k: K, v: ItemStyle[K]) {
		this.styles.forEach((s) => (s[k] = v));
		this.onChange();
	}
	/** A setting row with a colour button. */
	private colourRow(name: string, key: "fill" | "outline" | "textColor" | "patternColor") {
		const s0 = this.styles[0];
		const row = new Setting(this.contentEl).setName(name);
		const sw = row.controlEl.createDiv({ cls: "ib-swatch" });
		sw.style.background = s0[key];
		row.addButton((b) => b.setButtonText("Choose…").onClick(() => pickColour(s0[key], (hex) => { sw.style.background = hex; this.set(key, hex); }, b.buttonEl)));
	}
	/** Build the pop-up. */
	onOpen() {
		const s0 = this.styles[0];
		this.titleEl.setText(this.styles.length > 1 ? `Style (${this.styles.length} items)` : "Style");
		this.contentEl.addClass("ib-style-modal");
		this.contentEl.createEl("h4", { text: "Fill" });
		this.colourRow("Fill colour", "fill");
		new Setting(this.contentEl).setName("Pattern").addDropdown((d) => d
			.addOption("none", "None").addOption("hatch", "Hatched lines").addOption("cross", "Cross-hatched")
			.addOption("vertical", "Vertical lines").addOption("horizontal", "Horizontal lines")
			.setValue(s0.fillPattern).onChange((v) => this.set("fillPattern", v as ItemStyle["fillPattern"])));
		this.colourRow("Pattern colour", "patternColor");
		new Setting(this.contentEl).setName("Transparency").setDesc("0% = solid, 100% = see-through")
			.addSlider((sl) => sl.setLimits(0, 100, 5).setValue(Math.round((1 - s0.opacity) * 100))
				.onChange((v) => this.set("opacity", 1 - v / 100)));
		this.contentEl.createEl("h4", { text: "Outline" });
		this.colourRow("Outline colour", "outline");
		new Setting(this.contentEl).setName("Thickness").setDesc("In pixels; 0 = no outline")
			.addSlider((sl) => sl.setLimits(0, 12, 1).setValue(s0.outlineWidth).onChange((v) => this.set("outlineWidth", v)));
		const lt = new Setting(this.contentEl).setName("Line type");
		const sample = lt.controlEl.createDiv({ cls: "ib-linetype-current" });
		const showType = () => { sample.empty(); lineSample(sample, s0.outlineType, 2, 110); sample.setAttr("aria-label", lineTypeName(s0.outlineType)); };
		showType();
		lt.addButton((b) => b.setButtonText("Choose…").onClick(() => pickLineType(s0.outlineType, (id) => { this.set("outlineType", id); showType(); }, b.buttonEl)));
		if (this.hasText) {
			this.contentEl.createEl("h4", { text: "Text" });
			this.colourRow("Text colour", "textColor");
			fontPicker(new Setting(this.contentEl).setName("Font"), s0.font, (f) => this.set("font", f));
			new Setting(this.contentEl).setName("Size").addSlider((sl) => sl.setLimits(8, 72, 1).setValue(s0.fontSize).onChange((v) => this.set("fontSize", v)));
			new Setting(this.contentEl).setName("Bold").addToggle((t) => t.setValue(s0.bold).onChange((v) => this.set("bold", v)));
			new Setting(this.contentEl).setName("Italic").addToggle((t) => t.setValue(s0.italic).onChange((v) => this.set("italic", v)));
			new Setting(this.contentEl).setName("Underline").addToggle((t) => t.setValue(s0.underline).onChange((v) => this.set("underline", v)));
			new Setting(this.contentEl).setName("Across").addDropdown((d) => d.addOption("left", "Left").addOption("center", "Centre").addOption("right", "Right")
				.setValue(s0.alignH).onChange((v) => this.set("alignH", v as ItemStyle["alignH"])));
			new Setting(this.contentEl).setName("Up and down").addDropdown((d) => d.addOption("top", "Top").addOption("middle", "Middle").addOption("bottom", "Bottom")
				.setValue(s0.alignV).onChange((v) => this.set("alignV", v as ItemStyle["alignV"])));
		}
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Done").setCta().onClick(() => this.close()));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}
