// Sample vault for the tests: a few notes and pictures, an old-style board file, and about 6,000 notes in folders.
import { App, menus, modals, notices } from "./shim";
import Plugin from "../src/main";
import { newBoard, newItem } from "../src/types";
const pic = (c: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="${c}"/><circle cx="100" cy="60" r="40" fill="#fff8"/></svg>`;
const app = new App();
app.vault.add("Ideas/Steam engine.md", "# Steam engine\n![[engine.svg]]\nLinks to [[Boiler]]");
app.vault.add("Ideas/Boiler.md", "---\ndescription: \"Copper boiler\"\n---\n# Boiler");
app.vault.add("Ideas/Rotary table plate.md", "Fixture plate\n![[plate.svg]]");
app.vault.add("Attachments/engine.svg", pic("#a0522d"));
app.vault.add("Attachments/plate.svg", pic("#4682b4"));
app.vault.add("Attachments/cork.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="#c8a165"/><circle cx="15" cy="20" r="3" fill="#a07a45"/><circle cx="40" cy="45" r="4" fill="#b08850"/></svg>`);
app.metadataCache.resolvedLinks = { "Ideas/Steam engine.md": { "Ideas/Boiler.md": 1 } };
app.vault.add("Attachments/clip.mp3", "x");
app.vault.add("Attachments/flight.mp4", "x");
app.vault.add("Ideas/Glider.md", "# Glider\nSee ![](https://bad.invalid/photo.png)\n![[flight.mp4]]\nhttps://www.youtube.com/watch?v=abcdefghijk");
app.vault.add("Ideas/Ironing.md", "# Ironing\n![Youtube](https://www.youtube.com/watch?v=zqJxxJwK8To)\nTest print");
app.vault.add("Attachments/manual.pdf", "x");
app.vault.add("Ideas Board/board-oldid123.json", JSON.stringify({ version: 1, id: "oldid123", name: "Old board", created: 1, width: 900, height: 600, items: [] }));
// a big vault: about 6,000 notes in folders and subfolders
{
	const tops = ["To make", "Programming", "To learn", "Archive", "Reference", "Journal", "Photography", "Electronics"];
	let n = 0;
	for (const t of tops) for (let a = 0; a < 15; a++) for (let b = 0; b < 50; b++) {
		app.vault.add(`${t}/Group ${a}/Note ${t} ${a}-${b}${t === "To make" && a === 3 && b === 7 ? " Stirling engine" : ""}.md`, "x");
		n++;
	}
	(window as any).bigCount = n;
}
const plugin = new (Plugin as any)(app, { id: "ideas-board" });
(window as any).T = { app, plugin, menus, modals, notices, newBoard, newItem };
plugin.onload().then(() => { (window as any).ready = true; });
