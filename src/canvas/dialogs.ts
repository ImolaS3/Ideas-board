/** Small pop-ups used only by the board canvas. */
import { App, Modal, Setting } from "obsidian";
import { ShapeKind } from "../types";
import { shapeIcon, SHAPES } from "../shapes";

/** Asks for the text label shown on a connector line. */
export class LabelModal extends Modal {
	constructor(app: App, private value: string, private onDone: (v: string) => void) { super(app); }
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText("Line label");
		let v = this.value;
		const go = () => { this.close(); this.onDone(v.trim()); };
		new Setting(this.contentEl).setName("Label").setDesc("Leave empty for no label").addText((t) => {
			t.setValue(v).onChange((x) => (v = x));
			t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
			window.setTimeout(() => t.inputEl.focus(), 0);
		});
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Cancel").onClick(() => this.close())).addButton((b) => b.setButtonText("Save").setCta().onClick(go));
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}

/** Grid of all basic shapes, used by "Change shape…". */
export class ShapePickerModal extends Modal {
	constructor(app: App, private onPick: (k: ShapeKind) => void) { super(app); }
	/** Build the pop-up. */
	onOpen() {
		this.titleEl.setText("Change shape");
		const grid = this.contentEl.createDiv({ cls: "ib-shape-pick" });
		for (const s of SHAPES) {
			const b = grid.createDiv({ cls: "ib-pal-tile", attr: { "aria-label": s.name } });
			b.createDiv({ cls: "ib-pal-icon" }).appendChild(shapeIcon(s.kind));
			b.createDiv({ cls: "ib-pal-name", text: s.name });
			b.addEventListener("click", () => { this.close(); this.onPick(s.kind); });
		}
	}
	/** Clear the pop-up when it closes. */
	onClose() { this.contentEl.empty(); }
}
