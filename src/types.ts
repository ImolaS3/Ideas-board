/**
 * Data types for boards, items, connectors and settings, plus helpers that create new ones.
 * Boards are plain JSON, so everything here must stay serialisable.
 */
/** A line type id from LINE_TYPES in shapes.ts ("solid", "dotted", "dashed", "longdash"…). */
export type LineType = string;
export type AlignH = "left" | "center" | "right";
export type AlignV = "top" | "middle" | "bottom";
export type FillPattern = "none" | "hatch" | "cross" | "vertical" | "horizontal";

/** How an item looks: fill, outline, text and pattern. */
export interface ItemStyle {
	fill: string;
	fillPattern: FillPattern;
	patternColor: string;
	outline: string;
	outlineWidth: number;
	outlineType: LineType;
	opacity: number; // 0..1, for the fill
	font: string;
	fontSize: number;
	bold: boolean;
	italic: boolean;
	underline: boolean;
	textColor: string;
	alignH: AlignH;
	alignV: AlignV;
}

/** Fields every item has: id, type, position, size, rotation, style, lock. */
interface Base {
	id: string;
	x: number;
	y: number;
	w: number;
	h: number;
	rotation: number;
	style: ItemStyle;
	locked: boolean;
}

/** The picture on a post-it: from its note, chosen by hand, or none, plus position/fit. */
export interface PostItImage {
	/** "note" = first image in the linked note, "custom" = path/url chosen by the user, "none" = no picture */
	mode: "note" | "custom" | "none";
	src: string | null;
	x: number;
	y: number;
	w: number;
	/** true once you've moved or resized the picture yourself; otherwise it fits the top third of the post-it */
	manual?: boolean;
	/** How the picture is sized when not adjusted by hand: a third of the post-it's height (default), or a set height / width in pixels */
	fitBy?: "third" | "height" | "width";
	fitSize?: number;
}

/** A post-it, usually linked to a note. */
export interface PostIt extends Base {
	type: "postit";
	notePath: string | null;
	title: string;
	description: string;
	linkText: string;
	linkUrl: string;
	image: PostItImage;
}

/** Names of the basic shapes (see shapes.ts). */
export type ShapeKind =
	| "circle" | "square" | "rounded" | "diamond" | "triangle" | "pentagon" | "hexagon" | "octagon" | "heart"
	| "arrow-right" | "arrow-left" | "arrow-up" | "arrow-down" | "arrow-leftright" | "arrow-updown"
	| "cloud" | "star" | "cross" | "callout" | "line" | "oblique" | "ring" | "frame" | "house" | "sparkle"
	| "page" | "shield" | "seal" | "sun" | "bulb" | "drop";

/** A basic shape with optional text. */
export interface ShapeItem extends Base { type: "shape"; shape: ShapeKind; text: string }
/** One line of a task list. */
export interface TaskLine { id: string; text: string; done: boolean }
/** A task list. */
export interface TaskItem extends Base { type: "task"; title: string; lines: TaskLine[] }
export type CardSurface = "blank" | "ruled" | "dots" | "grid5" | "grid10";
/** A card with a heading and a ruled / squared / dotted surface. */
export interface CardItem extends Base { type: "card"; title: string; body: string; surface: CardSurface }
/** A drawing made in the Sketch window, saved as a PNG in the vault. */
export interface SketchItem extends Base { type: "sketch"; src: string | null }
/** A photo, video, sound file or PDF from the vault. */
export interface MediaItem extends Base { type: "photo" | "video" | "audio" | "pdf"; src: string | null; fit: "contain" | "cover"; caption: string }
/** A web page preview. */
export interface LinkItem extends Base { type: "link"; url: string; title: string; site: string; image: string | null }

/**
 * A group container: a rounded border drawn around other items. It sizes itself to fit its members
 * plus `padding` on every side, and moving it moves its members with it.
 * Its border uses style.outline (colour), style.outlineWidth and style.outlineType.
 */
export interface GroupItem extends Base { type: "group"; members: string[]; padding: number; radius: number }

export type BoardItem = PostIt | ShapeItem | TaskItem | CardItem | SketchItem | MediaItem | LinkItem | GroupItem;
export type ItemType = BoardItem["type"];

/** One end of a connector: attached to an item (optionally at a fixed point on it) or free. */
export interface ConnEnd {
	item: string | null; // attached item id, or null for a free end
	x: number; // free end position (also remembered for attached ends)
	y: number;
	/** Where on the item the line attaches, as a fraction of its width / height (0 to 1). Missing = pick the best side automatically. */
	fx?: number;
	fy?: number;
}
/** A line or arrow between items or points. */
export interface Connector {
	id: string;
	from: ConnEnd;
	to: ConnEnd;
	route: "straight" | "curved" | "elbow";
	/** Nodes the line passes through, in board pixels (from the start end to the finish end). */
	points?: { x: number; y: number }[];
	color: string;
	width: number;
	line: LineType;
	arrows: "none" | "end" | "start" | "both";
	label: string;
}

/** Board background colour, picture or texture. */
export interface BoardBackground {
	kind: "color" | "image";
	color: string;
	image: string | null;
	mode: "tile" | "stretch";
}

/** One board: its items, connectors, size, background and grid. Saved as "<name>.board.json". */
export interface Board {
	version: 1;
	id: string;
	name: string;
	created: number;
	width: number;
	height: number;
	background: BoardBackground;
	grid: { size: number; snap: boolean; show: boolean };
	arrange: { dx: number; dy: number };
	showNoteLinks: boolean;
	items: BoardItem[];
	connectors: Connector[];
}

/** Plugin settings, saved in the plugin's data.json. */
export interface IdeasBoardSettings {
	boardsFolder: string;
	mediaFolder: string;
	recordingsFolder: string; // a folder on the Mac (outside the vault) where Snagit/Camtasia save
	defaultWidth: number;
	defaultHeight: number;
	defaultGrid: number;
	postItColor: string;
	swatches: string[];
	newItemSize: { w: number; h: number };
	picFit: { by: "third" | "height" | "width"; size: number };
	noteFolders: { favourites: string[]; recent: string[]; last: string; subfolders: boolean; seeded?: boolean };
	/** Same folder memory, kept separately for pictures, videos, sound files and PDFs. */
	fileFolders: Record<string, { favourites: string[]; recent: string[]; last: string; subfolders: boolean }>;
	openTabs: string[];
	activeTab: string | null;
	/** Groups of boards on the Home page (one level; a board is in at most one group). */
	boardGroups: BoardGroup[];
	/** The group whose page the Home tab shows, or null for the top of Home. */
	homeGroup: string | null;
	/** Show the list of groups down the left of the Home page. */
	homeNav: boolean;
	/** Background colour of new boards when the board colour scheme is "One colour". */
	boardColor: string;
	/** How new boards and new post-its get their colours (see ColourScheme). */
	schemes: { board: ColourScheme; postit: ColourScheme };
	/** Starting look of new group containers. */
	group: { color: string; width: number; type: LineType; padding: number; radius: number };
	/** Auto-arrange and "Space evenly" gaps for new boards, in pixels. */
	arrange: { dx: number; dy: number };
	/** Starting font for text on new items. */
	text: TextDefaults;
}

/** A group of boards on the Home page, e.g. "Hobbies". `boards` holds board ids in no particular order. */
export interface BoardGroup { id: string; name: string; color: string; boards: string[] }

/** Colours given to new board groups in turn. */
export const GROUP_COLOURS = ["#e07a5f", "#3d85c6", "#6aa84f", "#e69138", "#8e7cc3", "#c27ba0", "#45818e", "#bf9000"];

/** Tidy board groups read from a settings file: drop anything malformed and keep each board in one group only. */
export function normaliseBoardGroups(raw: unknown): BoardGroup[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	const out: BoardGroup[] = [];
	for (const g of raw as Partial<BoardGroup>[]) {
		if (!g || typeof g.id !== "string" || typeof g.name !== "string" || seen.has(g.id)) continue;
		seen.add(g.id);
		const boards = (Array.isArray(g.boards) ? g.boards : []).filter((b): b is string => typeof b === "string" && !out.some((o) => o.boards.includes(b)));
		out.push({ id: g.id, name: g.name, color: typeof g.color === "string" && /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : GROUP_COLOURS[out.length % GROUP_COLOURS.length], boards: [...new Set(boards)] });
	}
	return out;
}

/** The font, size and style that new items start with. A blank font means Obsidian's normal font. */
export interface TextDefaults { font: string; fontSize: number; bold: boolean; italic: boolean; underline: boolean; textColor: string }

/**
 * How new items of one kind (boards or post-its) are coloured:
 *  - "single":   always the one colour (boardColor / postItColor)
 *  - "swatches": the next of the 10 colour squares each time, cycling round
 *  - "rainbow":  the next colour of a rainbow theme each time, cycling round
 * `next` counts how many have been coloured, so the cycle carries on after a restart.
 */
export interface ColourScheme {
	mode: "single" | "swatches" | "rainbow";
	swatches: string[];
	palettes: { name: string; colours: string[] }[];
	rainbow: string;
	next: number;
}

/** Settings for a new install. */
export const DEFAULT_SETTINGS: IdeasBoardSettings = {
	boardsFolder: "Ideas Board",
	mediaFolder: "Ideas Board/Media",
	recordingsFolder: "",
	defaultWidth: 900,
	defaultHeight: 600,
	defaultGrid: 20,
	postItColor: "#fff7a8",
	swatches: ["#ffffff", "#000000", "#fff7a8", "#ffc8a8", "#ffb3c7", "#d9b8ff", "#a8d8ff", "#b8f0c0", "#e63946", "#f4a261", "#2a9d8f", "#264653"],
	newItemSize: { w: 170, h: 140 },
	picFit: { by: "third", size: 80 },
	noteFolders: { favourites: [], recent: [], last: "", subfolders: true },
	fileFolders: {},
	openTabs: [],
	activeTab: null,
	boardGroups: [],
	homeGroup: null,
	homeNav: true,
	boardColor: "#c9e9f6",
	schemes: {
		board: { mode: "single", swatches: ["#c9e9f6", "#d7f0d2", "#fff3c4", "#ffd9c2", "#f9d0dc", "#e3d7f7", "#cde4f7", "#d4efe9", "#efe6d8", "#e4e4e4"], palettes: [], rainbow: "spectrum", next: 0 },
		postit: { mode: "single", swatches: ["#fff7a8", "#ffc8a8", "#ffb3c7", "#d9b8ff", "#a8d8ff", "#b8f0c0", "#ffe08a", "#ffd1a8", "#c9f2ef", "#e8e8e8"], palettes: [], rainbow: "spectrum", next: 0 },
	},
	group: { color: "#555555", width: 3, type: "solid", padding: 20, radius: 18 },
	arrange: { dx: 40, dy: 40 },
	text: { font: "", fontSize: 14, bold: false, italic: false, underline: false, textColor: "#222222" },
};

/**
 * Fonts offered in the font lists. Most come with macOS or Windows; a font that isn't installed
 * falls back to Obsidian's normal font. "Other…" lets you type any font name.
 */
export const FONTS = [
	"Arial", "Avenir Next", "Baskerville", "Bradley Hand", "Calibri", "Chalkboard SE", "Comic Sans MS", "Courier New",
	"Futura", "Georgia", "Gill Sans", "Helvetica Neue", "Marker Felt", "Menlo", "Noteworthy", "Optima", "Palatino",
	"Segoe Print", "Segoe UI", "Times New Roman", "Trebuchet MS", "Verdana",
];

let textDefaults: () => TextDefaults = () => DEFAULT_SETTINGS.text;
/** Tell new items where to find the default font settings (the plugin passes its settings). */
export function setTextDefaults(get: () => TextDefaults) { textDefaults = get; }
/** The font, size and style that new items start with now. */
export function currentTextDefaults(): TextDefaults { return textDefaults(); }

/**
 * Rainbow themes for colouring new boards and post-its in turn. Each is a run of colours that
 * blend from one to the next; new items take them in order, starting again after the last.
 */
export const RAINBOWS: { id: string; name: string; colours: string[] }[] = [
	{ id: "spectrum", name: "Spectrum", colours: ["#ffb3ba", "#ffcfa8", "#ffe9a3", "#f3f7a6", "#c9f2b0", "#b0eccf", "#aee3f0", "#b3cdf7", "#c9bdf7", "#e7bdf2"] },
	{ id: "sunrise", name: "Sunrise", colours: ["#fde2a7", "#fcd39a", "#fbc08f", "#f9ad8a", "#f69a8c", "#f08a95", "#e47fa3", "#d27bb3", "#bb7ec2", "#a284cc"] },
	{ id: "ocean", name: "Ocean", colours: ["#d8f3f0", "#bfeae6", "#a6e0dd", "#8fd3d6", "#7fc3d1", "#76b1cc", "#739ec6", "#748bbf", "#7a79b6", "#8169ab"] },
	{ id: "meadow", name: "Meadow", colours: ["#f4f7c6", "#e5f2b8", "#d3ecaa", "#bfe49f", "#a9db99", "#93d197", "#80c69a", "#71baa0", "#68ada6", "#649faa"] },
	{ id: "berry", name: "Berry", colours: ["#fde0ea", "#f9cbe0", "#f2b6d8", "#e8a3d3", "#db93d0", "#c987cd", "#b47fca", "#9d79c5", "#8775bf", "#7373b6"] },
	{ id: "autumn", name: "Autumn", colours: ["#f6e3b4", "#f0d199", "#e9bd80", "#e0a76c", "#d6915e", "#c97c56", "#b86a52", "#a65c52", "#935255", "#804b59"] },
	{ id: "pastel", name: "Soft pastels", colours: ["#fbe4e4", "#fbeedd", "#fbf6dc", "#e9f6dd", "#dcf4ea", "#dceff7", "#dfe5fa", "#e9e1fa", "#f4e0f7", "#f0f0f0"] },
	{ id: "bold", name: "Bold", colours: ["#e63946", "#f4a261", "#e9c46a", "#8ab17d", "#2a9d8f", "#3a86ff", "#4361ee", "#7209b7", "#b5179e", "#6c757d"] },
];

export const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "heic"]);
export const VIDEO_EXT = new Set(["mp4", "mov", "webm", "m4v", "mkv", "ogv"]);
export const AUDIO_EXT = new Set(["mp3", "m4a", "wav", "ogg", "flac", "aac", "webm"]);
export const PDF_EXT = new Set(["pdf"]);
/** File extensions accepted for each media item type. */
export function extsFor(type: "photo" | "video" | "audio" | "pdf"): Set<string> {
	return type === "photo" ? IMAGE_EXT : type === "video" ? VIDEO_EXT : type === "audio" ? AUDIO_EXT : PDF_EXT;
}

/** A short unique id. */
export function uid(): string {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Style for a new item. */
export function defaultStyle(fill: string, outline = "#b8a94a"): ItemStyle {
	const t = textDefaults();
	return {
		fill, fillPattern: "none", patternColor: "#555555",
		outline, outlineWidth: 1, outlineType: "solid", opacity: 1,
		font: t.font, fontSize: t.fontSize, bold: t.bold, italic: t.italic, underline: t.underline, textColor: t.textColor,
		alignH: "center", alignV: "bottom",
	};
}

/** Common fields for a new item. */
function base(x: number, y: number, w: number, h: number, style: ItemStyle) {
	return { id: uid(), x, y, w, h, rotation: 0, style, locked: false };
}

/** A new post-it. */
export function newPostIt(x: number, y: number, fill: string, size?: { w: number; h: number }): PostIt {
	const w = size?.w ?? 220, h = size?.h ?? 200;
	return {
		...base(x, y, w, h, defaultStyle(fill)), type: "postit",
		notePath: null, title: "", description: "", linkText: "", linkUrl: "",
		image: { mode: "note", src: null, x: 10, y: 10, w: w - 20 },
	};
}

/** A new item of any type, centred on (cx, cy). */
export function newItem(type: ItemType, cx: number, cy: number, postItFill: string, shape: ShapeKind = "square", size?: { w: number; h: number }): BoardItem {
	let it: BoardItem;
	switch (type) {
		case "postit": it = newPostIt(0, 0, postItFill); break;
		case "shape": {
			const s = defaultStyle("#ffffff", "#333333");
			s.outlineWidth = 2; s.alignV = "middle";
			const line = shape === "line" || shape === "oblique";
			it = { ...base(0, 0, 140, line ? 140 : 120, s), type: "shape", shape, text: "" };
			if (shape === "circle" || shape === "ring" || shape === "seal" || shape === "sun" || shape === "star" || shape === "sparkle") { it.w = 130; it.h = 130; }
			break;
		}
		case "task": {
			const s = defaultStyle("#ffffff", "#9aa0a6");
			s.alignH = "left"; s.alignV = "top";
			it = { ...base(0, 0, 240, 200, s), type: "task", title: "Tasks", lines: [{ id: uid(), text: "", done: false }] };
			break;
		}
		case "card": {
			const s = defaultStyle("#fdf6ec", "#c9c0b3");
			s.alignH = "left"; s.alignV = "top";
			it = { ...base(0, 0, 300, 190, s), type: "card", title: "", body: "", surface: "ruled" };
			break;
		}
		case "sketch": {
			const s = defaultStyle("#ffffff", "#9aa0a6");
			it = { ...base(0, 0, 300, 220, s), type: "sketch", src: null };
			break;
		}
		case "group": {
			const s = defaultStyle("#ffffff", "#555555");
			s.outlineWidth = 3; s.opacity = 0;
			it = { ...base(0, 0, 320, 220, s), type: "group", members: [], padding: 20, radius: 18 };
			break;
		}
		case "link": {
			const s = defaultStyle("#ffffff", "#9aa0a6");
			s.alignH = "left"; s.alignV = "top";
			it = { ...base(0, 0, 260, 110, s), type: "link", url: "", title: "", site: "", image: null };
			break;
		}
		default: {
			const s = defaultStyle("#ffffff", "#9aa0a6");
			const size = type === "audio" ? [280, 110] : type === "pdf" ? [200, 260] : type === "video" ? [320, 220] : [260, 200];
			it = { ...base(0, 0, size[0], size[1], s), type, src: null, fit: "contain", caption: "" };
		}
	}
	if (size && size.w > 0 && size.h > 0) {
		const round = it.type === "shape" && ["circle", "ring", "seal", "sun", "star", "sparkle"].includes(it.shape);
		it.w = round ? Math.min(size.w, size.h) : size.w;
		it.h = round ? Math.min(size.w, size.h) : size.h;
		if (it.type === "postit") it.image.w = Math.max(20, it.w - 20);
	}
	it.x = Math.round(cx - it.w / 2);
	it.y = Math.round(cy - it.h / 2);
	return it;
}

/** A new connector between two ends. */
export function newConnector(from: ConnEnd, to: ConnEnd, arrows: Connector["arrows"] = "end"): Connector {
	return { id: uid(), from, to, route: "straight", color: "#333333", width: 2, line: "solid", arrows, label: "" };
}

/** A new, empty board. */
export function newBoard(name: string, s: IdeasBoardSettings, colour?: string): Board {
	return {
		version: 1, id: uid(), name, created: Date.now(),
		width: s.defaultWidth, height: s.defaultHeight,
		background: { kind: "color", color: colour ?? s.boardColor ?? "#c9e9f6", image: null, mode: "tile" },
		grid: { size: s.defaultGrid, snap: false, show: false },
		arrange: { ...(s.arrange ?? DEFAULT_SETTINGS.arrange) },
		showNoteLinks: true,
		items: [], connectors: [],
	};
}

const TYPES = new Set(["postit", "shape", "task", "card", "sketch", "photo", "video", "audio", "pdf", "link", "group"]);

/** A deep copy of plain data (board items, connectors, undo states). */
export function clone<T>(v: T): T {
	return JSON.parse(JSON.stringify(v)) as T;
}

/** Fill in anything missing from an older or hand-edited board file. */
export function normaliseBoard(b: Partial<Board>, s: IdeasBoardSettings): Board {
	const fresh = newBoard(b.name ?? "Untitled", s);
	const out: Board = { ...fresh, ...b };
	out.background = { ...fresh.background, ...b.background };
	out.grid = { ...fresh.grid, ...b.grid };
	out.arrange = { ...fresh.arrange, ...b.arrange };
	if (typeof out.showNoteLinks !== "boolean") out.showNoteLinks = true;
	out.items = Array.isArray(b.items) ? b.items.filter((i) => i && TYPES.has(i.type)).map((i) => {
		const d = newItem(i.type, 0, 0, s.postItColor, i.type === "shape" ? i.shape : undefined);
		// items saved before underline existed weren't underlined, whatever the new-item default is
		const savedUnderline = (i.style as Partial<ItemStyle> | undefined)?.underline;
		const underline = typeof savedUnderline === "boolean" ? savedUnderline : false;
		const merged: BoardItem = { ...d, ...i, style: { ...d.style, ...i.style, underline } };
		if (merged.type === "postit" && d.type === "postit") merged.image = { ...d.image, ...merged.image };
		if (merged.type === "task" && !("lines" in i && Array.isArray(i.lines))) merged.lines = [];
		if (merged.type === "group" && !("members" in i && Array.isArray(i.members))) merged.members = [];
		return merged;
	}) : [];
	const ids = new Set(out.items.map((i) => i.id));
	out.connectors = Array.isArray(b.connectors) ? b.connectors.filter((c) => c && c.from && c.to).map((c) => {
		const d = newConnector({ item: null, x: 0, y: 0 }, { item: null, x: 0, y: 0 });
		const fix = (e: ConnEnd): ConnEnd => {
			const end: ConnEnd = { item: e.item && ids.has(e.item) ? e.item : null, x: Number(e.x) || 0, y: Number(e.y) || 0 };
			// keep the chosen attachment point while the item it is on still exists
			if (end.item && Number.isFinite(e.fx) && Number.isFinite(e.fy)) { end.fx = e.fx; end.fy = e.fy; }
			return end;
		};
		return { ...d, ...c, from: fix(c.from), to: fix(c.to) };
	}) : [];
	return out;
}

/** The video id of a YouTube watch / shorts / embed / youtu.be link, or null if it isn't one. */
export function youtubeId(url: string): string | null {
	const m = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?[^\s)\]]*v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(url);
	return m ? m[1] : null;
}
