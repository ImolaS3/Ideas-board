# Ideas Board

A graphical interface plugin for [Obsidian](https://obsidian.md) to create virtual corkboards to visually
organise notes, and much more. Put your notes on a board as post-its, add pictures, shapes, sketches, task lists
and cards, and join them with lines and arrows. It is made for collections of ideas, projects and things to try,
where you want to see everything at a glance rather than scroll through lists.

Desktop only (macOS, Windows and Linux).

## See it in action

Six short silent walkthroughs, about 12 minutes in all. Watch them in order,
or jump to the one you need.

### 1. Setting your defaults (1 min 49 s)
Open the plugin's settings and choose the size of new boards and new items,
the grid spacing, and how new boards and post-its are coloured: one colour,
colour squares in turn, or a rainbow theme. Group border styles are set here too.

https://github.com/user-attachments/assets/f2239bf2-25fc-42ce-8472-ea3bd7103ae7

### 2. Your first board (2 min 45 s)
Pick a board background, set the size of new items, drop notes onto the board
as post-its with their pictures, then restyle a post-it's fill, outline and text.

https://github.com/user-attachments/assets/08ff4a99-0c3b-48cf-8533-c5d4d6052aa9

### 3. Groups and connectors (2 min 20 s)
Put post-its in a group with a dashed border, choose which picture a post-it
shows, and link post-its with connectors: straight, curved or stepped, with
your choice of thickness and arrowheads.

https://github.com/user-attachments/assets/4fd8175d-dfa8-4f05-8ea4-3bd892f7c341

### 4. Videos, cards, tasks and tabs (2 min 37 s)
Add a video from your vault, a task list and a text card, open a second board
in its own tab, link a post-it to a note, and move items from one board to another.

https://github.com/user-attachments/assets/adf63f5e-c127-4478-be54-02f96ed5f3c1

### 5. Sketches and the grid (2 min 48 s)
Draw a sketch with pens, brushes, highlighter and ready-made shapes, place it
on the board, snap items to the grid, and change a group's border from its menu.

https://github.com/user-attachments/assets/e561e525-094b-49b8-a74d-7e570c8ddfce

### 6. The home page (39 s)
See all your boards at a glance, open one with a double-click, and start a new board.

https://github.com/user-attachments/assets/7dbe6239-63b3-4f7d-8bfa-d9aad8ca6d6e

## What you can do

- **Post-its linked to notes.** Drag notes from the file explorer onto a board, or drop a post-it and pick a
  note. A post-it shows the note's first picture (or a frame from its video, or a picture from the clipboard).
  Double-click to open the note. Dotted lines can show which notes link to each other.
- **Lots of item types.** Post-it, task list, card (lined, squared or dotted), sketch, photo, video, audio,
  PDF, web link preview, and 31 basic shapes.
- **Groups.** Draw a rounded border round some items (select them, then add a Group, or press Cmd/Ctrl+G).
  The border keeps a set padding and resizes itself as items move in, out or around. Drag the border to move
  everything inside together.
- **Connector lines and arrows.** Straight, curved or stepped, with labels, arrow heads, chosen attachment
  points, and bend points you can drag, add and remove.
- **Sketch window.** Pencil, pen, brush, highlighter, eraser, fill, line and every basic shape. Pen pressure
  works with graphics tablets.
- **Many boards in tabs.** Each board is a single `<Board name>.board.json` file in your vault, so it syncs and
  backs up with everything else.
- **Styling.** Fill, outline, 20 line types, text, patterns, 12 shared colour swatches, board backgrounds and
  grid. Right-click any item for fill, line and text colour.
- **Colour schemes.** New boards and new post-its can take one colour, your own 10 colour squares in turn (save
  and load them as palettes), or a rainbow theme. The toolbar's **Board colours** and **Post-it colours**
  buttons recolour existing boards or post-its in one go. Board tabs take their board's colour.
- **Arrange tools.** Align, space evenly with a gap you choose, same size, tidy into a grid, bring to front / send to back, lock.
- **Big vaults.** Choosing a note, picture, video, sound file or PDF uses a folder browser with favourite and
  recent folders and search inside a folder, so it stays fast with thousands of files.
- **Undo and redo.** Cmd+Z / Shift+Cmd+Z on a Mac, Ctrl+Z / Ctrl+Y on Windows and Linux.

## Installing

Until the plugin is in the Community plugins list:

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release, and put them in a new
   folder called `ideas-board`.
2. In Obsidian, open **Settings › Community plugins** and click the folder icon next to "Installed plugins".
   This opens your vault's `.obsidian/plugins` folder.
3. Copy the `ideas-board` folder into it.
4. Back in **Settings › Community plugins**, click the refresh icon and turn on **Ideas Board**.

Open a board with the sticky-note icon in the left ribbon, or the command **Ideas Board: Open Ideas Board**.

## Where things are saved

| What | Where | Setting |
| --- | --- | --- |
| Boards | `Ideas Board/<Board name>.board.json` | Boards folder |
| Pictures, sketches, recordings and files added from your computer | `Ideas Board/Media/` | Media folder |
| Which board a note is on | a `board` property in the note | — |
| Settings, colour schemes and palettes, favourite folders, colour swatches | the plugin's `data.json` | — |

## Privacy, internet use and files outside your vault

Ideas Board has no accounts, adverts, tracking or telemetry. Your boards stay in your vault.

**Internet use.** It goes online only to show pictures and previews that you or your notes point to:

- **Link previews:** when you add a link preview or change its address, it opens that web address to read the page's
  title, site name and preview picture. The picture is then loaded from that website whenever the board is shown.
- **Web pictures, videos and other files:** if a note or board item uses a web address for one, it is loaded
  from that website.
- **YouTube:** if a note contains a YouTube video, the picture chooser gets the video's thumbnail from
  `img.youtube.com` (Google). If you pick it, it is saved in your Media folder.

**Files outside your vault.** These are read only when you ask, and are copied into your Media folder:

- A file you pick from your computer, or drop or paste onto a board.
- **Newest recording:** if you fill in the **Recordings folder** setting (for example, where your screen
  recorder saves), it looks in that folder for the newest matching file. It is blank by default.

**Clipboard.** The clipboard is read when you paste onto a board, and when you link a note to a post-it or
choose a post-it's picture, so that a copied picture can be offered as one of the choices. It is written to
when you copy or cut board items.

**Camera and microphone** are used only when you choose to take a photo, or record video or sound.

## User guide

See the [illustrated user guide](USER-GUIDE.md).

## Building from source

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm run build        # type-checks, then writes dist/main.js
```

Copy `dist/main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/ideas-board/`.

### Tests

The tests run the plugin in a headless Chromium page with a small stand-in for the Obsidian API
(`test/shim.ts`), a sample vault (`test/harness.ts`), and about 215 checks (`test/run.js`).

```bash
npm install --no-save playwright
npx playwright install chromium
npm test             # screenshots go to test/screenshots/
```

## How the code is organised

| File | What it does |
| --- | --- |
| `src/main.ts` | Plugin entry point: settings, commands, file menu, settings tab |
| `src/view.ts` | The Ideas Board tab: board tabs, toolbar, palette, status bar, home page |
| `src/canvas/state.ts` | Board canvas part 1: state, zoom and pan, undo history, helpers |
| `src/canvas/render.ts` | Part 2: drawing items and connector lines |
| `src/canvas/actions.ts` | Part 3: editing and everything that changes the board |
| `src/canvas/menus.ts` | Part 4: right-click menus, post-it pictures, task lines |
| `src/canvas/input.ts` | Part 5: mouse, pen, keyboard and drag-and-drop (exports `BoardCanvas`) |
| `src/canvas/groups.ts` | Group borders: membership and fitting round their items |
| `src/canvas/dialogs.ts` | Small pop-ups used only by the canvas |
| `src/types.ts` | Board, item, connector and settings types |
| `src/store.ts` | Loading and saving board files |
| `src/connectors.ts` | Connector line geometry |
| `src/shapes.ts` | The basic shapes as stretchable SVG paths |
| `src/noteBrowser.ts` | Folder browser for choosing notes and files |
| `src/pictures.ts`, `src/images.ts` | Finding and choosing post-it pictures |
| `src/media.ts` | Adding files, recording, link previews and the Sketch window |
| `src/modals.ts`, `src/styleModal.ts` | Other pop-ups, colour picker and swatches, line type picker, Style |
| `src/colours.ts`, `src/settingsColours.ts` | Colour schemes for new boards and post-its, and their settings |
| `src/schemeModal.ts` | The "Board colours" and "Post-it colours" pop-up |
| `styles.css` | All styling, using Obsidian's theme variables so light and dark themes work |

## Releasing

Set the new version in `manifest.json` and `package.json`, add it to `versions.json` (with the lowest
Obsidian version it needs) and to `CHANGELOG.md`. Then push a tag that is exactly the version number,
for example `1.0.0` (no `v`). The workflow in `.github/workflows/release.yml` builds the plugin and makes a
draft GitHub release with `main.js`, `manifest.json` and `styles.css` attached, which is what Obsidian's
Community plugins list downloads.

## Licence

MIT. See [LICENSE](LICENSE).


https://github.com/user-attachments/assets/7dbe6239-63b3-4f7d-8bfa-d9aad8ca6d6e



https://github.com/user-attachments/assets/e561e525-094b-49b8-a74d-7e570c8ddfce



https://github.com/user-attachments/assets/adf63f5e-c127-4478-be54-02f96ed5f3c1



https://github.com/user-attachments/assets/4fd8175d-dfa8-4f05-8ea4-3bd892f7c341



https://github.com/user-attachments/assets/08ff4a99-0c3b-48cf-8533-c5d4d6052aa9



https://github.com/user-attachments/assets/f2239bf2-25fc-42ce-8472-ea3bd7103ae7

# Ideas Board

A graphical interface plugin for [Obsidian](https://obsidian.md) to create virtual corkboards to visually
organise notes, and much more. Put your notes on a board as post-its, add pictures, shapes, sketches, task lists
and cards, and join them with lines and arrows. It is made for collections of ideas, projects and things to try,
where you want to see everything at a glance rather than scroll through lists.

Desktop only (macOS, Windows and Linux).

## What you can do

- **Post-its linked to notes.** Drag notes from the file explorer onto a board, or drop a post-it and pick a
  note. A post-it shows the note's first picture (or a frame from its video, or a picture from the clipboard).
  Double-click to open the note. Dotted lines can show which notes link to each other.
- **Lots of item types.** Post-it, task list, card (lined, squared or dotted), sketch, photo, video, audio,
  PDF, web link preview, and 31 basic shapes.
- **Groups.** Draw a rounded border round some items (select them, then add a Group, or press Cmd/Ctrl+G).
  The border keeps a set padding and resizes itself as items move in, out or around. Drag the border to move
  everything inside together.
- **Connector lines and arrows.** Straight, curved or stepped, with labels, arrow heads, chosen attachment
  points, and bend points you can drag, add and remove.
- **Sketch window.** Pencil, pen, brush, highlighter, eraser, fill, line and every basic shape. Pen pressure
  works with graphics tablets.
- **Many boards in tabs.** Each board is a single `<Board name>.board.json` file in your vault, so it syncs and
  backs up with everything else.
- **Styling.** Fill, outline, 20 line types, text, patterns, 12 shared colour swatches, board backgrounds and
  grid. Right-click any item for fill, line and text colour.
- **Colour schemes.** New boards and new post-its can take one colour, your own 10 colour squares in turn (save
  and load them as palettes), or a rainbow theme. The toolbar's **Board colours** and **Post-it colours**
  buttons recolour existing boards or post-its in one go. Board tabs take their board's colour.
- **Arrange tools.** Align, space evenly with a gap you choose, same size, tidy into a grid, bring to front / send to back, lock.
- **Big vaults.** Choosing a note, picture, video, sound file or PDF uses a folder browser with favourite and
  recent folders and search inside a folder, so it stays fast with thousands of files.
- **Undo and redo.** Cmd+Z / Shift+Cmd+Z on a Mac, Ctrl+Z / Ctrl+Y on Windows and Linux.

## Installing

Until the plugin is in the Community plugins list:

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release, and put them in a new
   folder called `ideas-board`.
2. In Obsidian, open **Settings › Community plugins** and click the folder icon next to "Installed plugins".
   This opens your vault's `.obsidian/plugins` folder.
3. Copy the `ideas-board` folder into it.
4. Back in **Settings › Community plugins**, click the refresh icon and turn on **Ideas Board**.

Open a board with the sticky-note icon in the left ribbon, or the command **Ideas Board: Open Ideas Board**.

## Where things are saved

| What | Where | Setting |
| --- | --- | --- |
| Boards | `Ideas Board/<Board name>.board.json` | Boards folder |
| Pictures, sketches, recordings and files added from your computer | `Ideas Board/Media/` | Media folder |
| Which board a note is on | a `board` property in the note | — |
| Settings, colour schemes and palettes, favourite folders, colour swatches | the plugin's `data.json` | — |

## Privacy, internet use and files outside your vault

Ideas Board has no accounts, adverts, tracking or telemetry. Your boards stay in your vault.

**Internet use.** It goes online only to show pictures and previews that you or your notes point to:

- **Link previews:** when you add a link preview or change its address, it opens that web address to read the page's
  title, site name and preview picture. The picture is then loaded from that website whenever the board is shown.
- **Web pictures, videos and other files:** if a note or board item uses a web address for one, it is loaded
  from that website.
- **YouTube:** if a note contains a YouTube video, the picture chooser gets the video's thumbnail from
  `img.youtube.com` (Google). If you pick it, it is saved in your Media folder.

**Files outside your vault.** These are read only when you ask, and are copied into your Media folder:

- A file you pick from your computer, or drop or paste onto a board.
- **Newest recording:** if you fill in the **Recordings folder** setting (for example, where your screen
  recorder saves), it looks in that folder for the newest matching file. It is blank by default.

**Clipboard.** The clipboard is read when you paste onto a board, and when you link a note to a post-it or
choose a post-it's picture, so that a copied picture can be offered as one of the choices. It is written to
when you copy or cut board items.

**Camera and microphone** are used only when you choose to take a photo, or record video or sound.

## User guide

See the [illustrated user guide](USER-GUIDE.md).

## Building from source

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm run build        # type-checks, then writes dist/main.js
```

Copy `dist/main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/ideas-board/`.

### Tests

The tests run the plugin in a headless Chromium page with a small stand-in for the Obsidian API
(`test/shim.ts`), a sample vault (`test/harness.ts`), and about 215 checks (`test/run.js`).

```bash
npm install --no-save playwright
npx playwright install chromium
npm test             # screenshots go to test/screenshots/
```

## How the code is organised

| File | What it does |
| --- | --- |
| `src/main.ts` | Plugin entry point: settings, commands, file menu, settings tab |
| `src/view.ts` | The Ideas Board tab: board tabs, toolbar, palette, status bar, home page |
| `src/canvas/state.ts` | Board canvas part 1: state, zoom and pan, undo history, helpers |
| `src/canvas/render.ts` | Part 2: drawing items and connector lines |
| `src/canvas/actions.ts` | Part 3: editing and everything that changes the board |
| `src/canvas/menus.ts` | Part 4: right-click menus, post-it pictures, task lines |
| `src/canvas/input.ts` | Part 5: mouse, pen, keyboard and drag-and-drop (exports `BoardCanvas`) |
| `src/canvas/groups.ts` | Group borders: membership and fitting round their items |
| `src/canvas/dialogs.ts` | Small pop-ups used only by the canvas |
| `src/types.ts` | Board, item, connector and settings types |
| `src/store.ts` | Loading and saving board files |
| `src/connectors.ts` | Connector line geometry |
| `src/shapes.ts` | The basic shapes as stretchable SVG paths |
| `src/noteBrowser.ts` | Folder browser for choosing notes and files |
| `src/pictures.ts`, `src/images.ts` | Finding and choosing post-it pictures |
| `src/media.ts` | Adding files, recording, link previews and the Sketch window |
| `src/modals.ts`, `src/styleModal.ts` | Other pop-ups, colour picker and swatches, line type picker, Style |
| `src/colours.ts`, `src/settingsColours.ts` | Colour schemes for new boards and post-its, and their settings |
| `src/schemeModal.ts` | The "Board colours" and "Post-it colours" pop-up |
| `styles.css` | All styling, using Obsidian's theme variables so light and dark themes work |

## Releasing

Set the new version in `manifest.json` and `package.json`, add it to `versions.json` (with the lowest
Obsidian version it needs) and to `CHANGELOG.md`. Then push a tag that is exactly the version number,
for example `1.0.0` (no `v`). The workflow in `.github/workflows/release.yml` builds the plugin and makes a
draft GitHub release with `main.js`, `manifest.json` and `styles.css` attached, which is what Obsidian's
Community plugins list downloads.

## Licence

MIT. See [LICENSE](LICENSE).
