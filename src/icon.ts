/**
 * Icon helper.
 */
import { setIcon } from "obsidian";

/** setIcon with fallbacks ("a|b|c"), in case an icon name differs between Obsidian versions. */
export function icon(el: HTMLElement, names: string) {
	for (const n of names.split("|")) {
		el.empty();
		setIcon(el, n);
		if (el.querySelector("svg") || el.querySelector(".icon")) return;
	}
}
