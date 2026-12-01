/**
 * Typed access to the desktop-only Node and Electron modules the plugin uses. They are loaded only
 * when needed, through the app window, and are missing outside the desktop app.
 */

/** The parts of Node's "fs" used here. */
interface FileSystem {
	readdirSync(dir: string): string[];
	statSync(path: string): { isFile(): boolean; mtimeMs: number };
	readFileSync(path: string): Uint8Array;
}
/** The parts of Node's "path" used here. */
interface Paths {
	join(...parts: string[]): string;
	basename(path: string): string;
}
/** The parts of Electron used here. */
interface Electron {
	clipboard?: { readImage?(): { isEmpty(): boolean; toPNG(): Uint8Array } };
}
/** Loads one of the modules above. */
interface DesktopRequire {
	(id: "fs"): FileSystem;
	(id: "path"): Paths;
	(id: "os"): { homedir(): string };
	(id: "electron"): Electron | undefined;
}

/** The desktop app's module loader, or undefined where there isn't one. */
export function desktopRequire(): DesktopRequire | undefined {
	return (window as unknown as { require?: DesktopRequire }).require;
}

/** An exact copy of some bytes as an ArrayBuffer, which is what Obsidian's vault functions take. */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
	const out = new ArrayBuffer(bytes.byteLength);
	new Uint8Array(out).set(bytes);
	return out;
}
