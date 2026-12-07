# Ideas Board for Obsidian: User Guide

![A board with post-its, a task list, a PDF, a video, a group and connector lines](images/cover.png)

Ideas Board turns your Obsidian notes into a corkboard. Each note becomes a post-it with its picture, and you can lay post-its out beside task lists, index cards, photos, videos, sketches and shapes, join them with lines and arrows, and gather related items into groups. It is made for collections of ideas, projects and things to try, where you want to see everything at a glance instead of scrolling through lists.

This guide covers Ideas Board 1.2.

**Contents**

1. [Getting started](#1-getting-started)
2. [A tour of the window](#2-a-tour-of-the-window)
3. [Post-its: your notes on the board](#3-post-its-your-notes-on-the-board)
4. [Other things you can add](#4-other-things-you-can-add)
5. [Lines and arrows](#5-lines-and-arrows)
6. [Groups](#6-groups)
7. [The Sketch window](#7-the-sketch-window)
8. [Colours, style and arranging](#8-colours-style-and-arranging)
9. [Moving around a board](#9-moving-around-a-board)
10. [Settings and where things are saved](#10-settings-and-where-things-are-saved)
11. [Keyboard and mouse reference](#11-keyboard-and-mouse-reference)

---

## 1. Getting started

### Install the plugin

Ideas Board works in Obsidian on the desktop (macOS, Windows and Linux).

**From the Community plugins list:** open **Settings › Community plugins**, turn off **Restricted mode** if it is on, click **Browse**, search for **Ideas Board**, then click **Install** and **Enable**.

**By hand:** download `main.js`, `manifest.json` and `styles.css` from the latest release and put them in a new folder called `ideas-board`. Copy that folder into your vault's `.obsidian/plugins` folder (in **Settings › Community plugins**, the folder icon beside **Installed plugins** opens it). Click the refresh icon and turn **Ideas Board** on.

### Open Ideas Board

Click the **sticky-note icon** in the left ribbon, or open the command palette (**Cmd+P** on a Mac, **Ctrl+P** on Windows and Linux) and run **Ideas Board: Open**. Ideas Board opens in a single Obsidian tab, with its own tabs inside for your boards.

### The Home tab

The first time you open it you see the **Home** tab. Every board appears here as a thumbnail, with the number of items on it. Once you have groups, they appear first, as stacked tiles, with the boards that are not in a group underneath.

![The Home tab, with its toolbar, the list of groups on the left, two groups and a board not in a group](images/home.png)

- **Double-click** a thumbnail to open that board in its own tab.
- **Right-click** a thumbnail to open, rename or delete the board.
- Click **New board**, type a name and click **Create**.

<img src="images/new-board.png" alt="The New board dialog" width="360">

### Groups of boards

When you have many boards, sort them into groups such as *Hobbies*, *House* or *Car*.

- Click **New group** in the Home toolbar, type a name and click **Create**. The group appears as one stacked tile, with the number of boards in it.
- To put a board in a group, drag its thumbnail onto the group, or right-click it and choose **Move to group…**. A board is in one group at most; boards in no group stay on Home.

<img src="images/move-to-group.png" alt="Move to group… lists your groups" width="360">

- **Double-click** a group to see just its boards. Click **Home** in the trail at the top to go back, or drop a board on it to take the board out of the group.

![A group's page, with the Home > Hobbies trail at the top](images/group-page.png)

- **Right-click** a group to open all its boards at once, make a new board in it, rename it, change its colour or delete it. Deleting a group keeps its boards.
- To move several boards at once, select them first: **Cmd-click** (Ctrl-click on Windows) adds or removes a board, **Shift-click** selects every board between two you click, dragging a box from an empty spot selects the boards it touches, and **Cmd+A** selects them all. Then drag any of them onto a group, or right-click and choose **Move to group…**. The toolbar shows how many are selected.
- A new board joins the group you are in. Tabs of boards in a group have a stripe in the group's colour.

The Home toolbar also has **Open all** (opens every board on the page as tabs), **Close all tabs**, and a **Find a board** box: type part of a board's name to find it in any group, then click it or press Enter.

<img src="images/find-board.png" alt="Finding a board by typing part of its name" width="440">

The list down the left of Home shows each group with its boards. Click a group to show it, click a board to open it, or drag a board onto a group. Click the arrows at the top of the list to hide it, and the first toolbar button to show it again.

### Board tabs

Each open board has a tab, coloured to match the board's background. Click **+** to make a new board, click **×** to close a tab (the board itself is kept), and drag tabs to reorder them. Right-click a tab to rename the board or open another one.

<img src="images/tabs-menu.png" alt="Board tabs, with the right-click menu for a tab" width="520">

---

## 2. A tour of the window

![The parts of the Ideas Board window](images/overview-annotated.png)

| | Part | What it does |
| --- | --- | --- |
| **1** | **Board tabs** | Home, plus one tab for each open board. |
| **2** | **Toolbar** | Undo and redo, style, arrange, note links, colours, grid, and sizes for new items. |
| **3** | **Palette** | Everything you can add. Drag a tile onto the board, or double-click it to drop it in the next free space. Click a heading to fold that section away. |
| **4** | **The board** | Your corkboard. Drag the small square at its bottom-right corner to make it bigger or smaller. |
| **5** | **Status bar** | Details of what you have selected (size, position, colours), plus zoom, board size, name, background and grid. |

### The toolbar

<img src="images/toolbar.png" alt="The toolbar" width="560">

From left to right: **Undo**, **Redo**, **Style** of the selected items, **Rotate 90°**, **Move to another board**, **Delete**, **Arrange** (align, space out, same size, auto-arrange), **Note links** (dotted lines between linked notes), **Board colours** and **Post-it colours** (recolour several at once, see section 8), **Snap** to grid, show **Grid**, **Grid settings**, the **size of new items**, the **picture size on new post-its**, **Board background** and **Fit all**. Hover over any button to see what it does.

---

## 3. Post-its: your notes on the board

A post-it is linked to one Obsidian note. It shows the note's name and a picture from the note, and double-clicking it opens the note.

### Add a post-it

There are three ways:

- **Drag a note from Obsidian's file explorer** onto the board. You can drag several at once.
- **Drag the Post-it tile** from the palette onto the board. A **Link to note** window opens so you can pick the note.
- **Paste** a note link (such as `[[Birdhouse]]`) onto the board.

The **Link to note** window is built for large vaults. Pick a folder on the left (your **favourite** and **recent** folders are at the top), then type part of a note's name to narrow the list. Notes that are already on a board say so on the right.

![The Link to note window](images/note-browser.png)

If the note contains pictures, you are asked which one to show. You can choose any picture in the note, one from your vault or your computer, or none.

<img src="images/picture-choice.png" alt="Choosing the picture for a post-it" width="560">

> **One note, one board.** A note can be on only one board at a time. If you add a note that is already on another board, Ideas Board offers to move it.

New post-its take their colour from the scheme set in **Settings** (one colour, your colour squares in turn, or a rainbow). See section 10.

### Work with a post-it

Click a post-it to select it. Handles appear around it:

<img src="images/postit-selected.png" alt="A selected post-it with its handles" width="300">

- **Drag the post-it** to move it, or drag the **bottom-right handle** to resize it.
- Drag the **top-right handle** to rotate it. The red **bin** deletes it.
- Drag one of the four **blue dots** onto another item to draw a line between them.
- **Double-click** to open the note. Press **Enter** to edit the post-it's title and description.

Right-click a post-it for everything else, including **Change picture**, **Adjust picture** (drag it to move, drag its corner to resize), **Add web link**, **Fill colour**, **Line colour** and **Text colour**, **Font…**, **Put in a group**, **Lock**, **Bring to front** and **Move to board**. Every kind of item has the same colour choices on its right-click menu.

<img src="images/postit-menu.png" alt="The right-click menu for a post-it" width="380">

### The link back from your note

When you put a note on a board, Ideas Board adds a **board** property to the note. Click it to jump straight to the board with that post-it centred. You can also right-click a note in the file explorer and choose **Show on Ideas Board** or **Add to Ideas Board**, or use the commands **Show this note on its board** and **Add this note to a board**.

![A note with its board property](images/note-property.png)

### See which notes link to each other

Turn on **Note links** in the toolbar to draw a dotted line between any two post-its whose notes link to each other. These lines update by themselves as you edit your notes.

<img src="images/note-links.png" alt="A dotted note-link line between two post-its" width="420">

---

## 4. Other things you can add

Everything in the palette can be dragged onto a board.

| Item | What it is |
| --- | --- |
| **Task** | A tick list. Press **Enter** for a new line. Ticked lines are struck through; right-click to delete them. |
| **Card** | An index card with a heading, for writing on. |
| **Sketch** | A drawing you make in the Sketch window (see section 7). |
| **Photo, Video, Audio, PDF** | A file from your vault or your computer, or a photo, video or sound recorded there and then. Files from your computer are copied into your vault. |
| **Link preview** | A web page shown with its title and picture. |
| **Connector, Arrow** | A line, or a line with an arrowhead (see section 5). |
| **Group** | A border that holds several items together (see section 6). |

When you add a photo, video, sound file or PDF, you choose where it comes from: a file already in your vault, a file on your computer (Finder on a Mac, File Explorer on Windows), the newest file in your recordings folder, or a new recording made with your computer's camera or microphone.

<img src="images/media-source.png" alt="Choosing where a picture comes from" width="400">

Cards come in five surfaces. Right-click a card to change it.

![Card surfaces: blank, ruled, dots, 5 mm and 10 mm squares](images/cards.png)

Photos, videos, sound files, PDFs, link previews and sketches look like this. Videos and sound play right on the board, and a PDF shows its first page. Double-click any of them to open it.

![A photo, a video, a sound file, a link preview, a PDF and an empty sketch](images/media.png)

### Basic shapes

The **Basic shapes** section of the palette has 31 shapes. Every shape can hold text and be stretched to any size.

![All 31 basic shapes](images/shapes.png)

> **Tip:** Drop pictures and other files straight onto a board from your computer or from Obsidian's file explorer, or paste a web address to make a link preview.

---

## 5. Lines and arrows

To join two items, select one and drag one of its **blue dots** onto the other. You can also drag a **Connector** or **Arrow** from the palette and then drag each of its ends onto an item. Lines stay attached when you move the items.

Click a line to select it. Drag its round ends to reattach them, drag the middle handles to add bends, and drag a bend to reshape the line. Double-click a line to add a bend where you clicked.

<img src="images/connector-selected.png" alt="A selected line with its handles and label" width="560">

Right-click a line to change its shape (straight, curved or stepped), line type, thickness, colour and arrowheads, or to add a label.

<img src="images/connector-menu.png" alt="The right-click menu for a line" width="260">

**Line type…** opens a choice of 20 line types, from solid to dashes, dots and mixed patterns. The same choice appears wherever you can set a line type: lines, outlines in the Style window, and group borders.

<img src="images/line-types.png" alt="The 20 line types" width="300">

---

## 6. Groups

A group is a border drawn around several items so they stay together. It is handy for collecting everything about one project, as the kite post-it, video, link and note are here.

![A selected group with a long-dash border](images/group-selected.png)

### Make a group

- Select some items and press **Cmd+G** (**Ctrl+G** on Windows and Linux), or double-click the **Group** tile in the palette.
- Or right-click an item and choose **Put in a group**.
- Or drop a **Group** tile on an empty part of the board, then drag items into it.

The border keeps an even space around its items (20 px unless you change it) and resizes by itself as you move items in, out or around inside it.

### Work with a group

Drag the border to move the group. Everything inside moves with it, keeping its size and spacing. To take one item out, drag it outside the border or right-click it and choose **Take out of its group**.

Right-click the border to change its line colour, line type and thickness, the padding and corner rounding, or to shade the inside with a colour. **Ungroup** removes the border and keeps the items. **Delete the group and everything in it** removes both.

<img src="images/group-menu.png" alt="The right-click menu for a group" width="250">

New groups use the border style set in **Settings › Group borders** (see section 10).

---

## 7. The Sketch window

Drag a **Sketch** tile onto the board, or double-click an existing sketch (or right-click it and choose **Edit sketch…**), to open the Sketch window. Choose a tool along the top (**Pencil**, **Pen**, **Brush**, **Highlighter**, **Eraser**, **Fill** or **Line**), a colour and a size, or pick a shape from the list on the left and drag it out. With a graphics tablet, pressing harder draws a thicker line with the Pen and Brush. **Cmd+Z** (**Ctrl+Z**) undoes your last 30 steps. Click **Done** to place the drawing on the board. It is saved as a picture in your vault.

![The Sketch window](images/sketch.png)

---

## 8. Colours, style and arranging

### Quick colours

Right-click any item and choose **Fill colour…**, **Line colour…** or **Text colour…** to change just that one thing. If several items are selected, they all change.

### Font

Select one or more items, right-click and choose **Font…** to change the font, size, bold, italic, underline and text colour of all of them at once. The **Sample** line shows how the text will look, and the board changes as you go. Pick a font from the list, or choose **Other…** and type the name of any font installed on your computer. **Use the default font** puts back the font set in **Settings** (see section 10).

<img src="images/font-popup.png" alt="The Font window" width="360">

While you are typing in a post-it, shape, card or task list, right-click to get **Font…**, **Bold**, **Italic** and **Underline** straight away. They change all the text in that item, and what you have typed is kept. **Finish editing** stops typing.

<img src="images/text-menu.png" alt="Right-clicking while typing" width="160">

### Style

Select one or more items and click **Style** in the toolbar (or right-click › **Style…**). You can set the fill colour and pattern, transparency, outline colour, thickness and line type, and the text colour, font, size, bold, italic, underline and alignment.

<img src="images/style.png" alt="The Style window" width="340">

Every colour picker shares the same **12 colour swatches**. Right-click a swatch to save the current colour into it.

### Recolour many at once

**Post-it colours** in the toolbar recolours the post-its on the current board in one go, and **Board colours** does the same for your boards (and their tabs). Choose a set of colours at the top: your own colour squares, a saved palette, or one of eight rainbows. Then tick the items to change, or **Select all**. The arrows show each item's colour now and the colour it will get. Click **Apply**.

<img src="images/postit-colours.png" alt="Recolouring the post-its on a board" width="420">

### Board background and grid

Click **Board background** in the toolbar to choose a colour, or a picture that is tiled or stretched. **Grid settings** sets the grid spacing; **Grid** shows it, and **Snap** makes items line up with it as you move and resize them.

### Arrange

Select several items (drag a box around them, or Shift-click), then click **Arrange** to line them up, make them the same size, or tidy them into a neat grid with **Auto-arrange**.

**Auto-arrange** asks for the X spacing (side to side) and Y spacing (top to bottom), then lays the items out in rows from the top-left corner of the board: the X spacing in from the left edge and between items, and the Y spacing down from the top and between rows. If two or more items are selected, only those are arranged (they move to the top-left corner too); otherwise everything on the board that isn't locked is. Each board remembers the spacing you used last; new boards start with the spacing set in **Settings**.

**Space evenly side to side** and **Space evenly top to bottom** put the items in a row or column with the gap shown in the menu, keeping their order. The first item stays where it is. Use **Set gap side to side…** or **Set gap top to bottom…** to change the gap first. If you select only a group, its items are spaced and the group resizes to fit.

<img src="images/arrange-menu.png" alt="The Arrange menu" width="260">

To move items to another board, drag them onto that board's tab, or use **Move to board** in the toolbar or right-click menu.

---

## 9. Moving around a board

- **Zoom:** scroll the mouse wheel, pinch on a trackpad, or use the **−** / **+** buttons in the status bar. **Fit all** shows the whole board, **100%** shows it full size, and you can type a zoom percentage.
- **Pan:** hold the **Space bar** and drag, or drag with the middle mouse button.
- **Select:** click an item, Shift-click to add more, or drag a box around several on an empty part of the board.

The status bar shows details of whatever is selected. Click the fill, outline or font to change them, or type a new size or position and press **Enter**.

![The status bar with a post-it selected](images/statusbar.png)

---

## 10. Settings and where things are saved

Open **Settings › Ideas Board**. The first settings choose where files go and the sizes for new boards and items:

<img src="images/settings.png" alt="Folders and sizes" width="400">

Below those, **Auto-arrange spacing for new boards** sets the X and Y spacing that new boards start with (40 pixels each to begin with), and **Text on new items** sets the font, size, bold, italic, underline and text colour of the post-its, shapes, cards and task lists you add from now on. To change items already on a board, use **Font…** (see section 8).

<img src="images/settings-text.png" alt="Auto-arrange spacing and the font for new items" width="460">

### Where things are saved

Everything is kept as ordinary files in your vault, so it syncs and backs up with your notes.

| What | Where |
| --- | --- |
| Boards | `Ideas Board/<Board name>.board.json` (one file per board) |
| Pictures, sketches, recordings and files added from your computer | `Ideas Board/Media/` |
| Which board a note is on | A `board` property in the note |
| Settings (including the font for new items), favourite folders, colour squares and palettes | The plugin's own `data.json` |

### Colours of new boards and post-its

Each has a **Colour scheme**:

- **One colour:** every new board or post-it gets the same colour.
- **Colour squares in turn:** new ones take your ten colour squares in order. Double-click a square to change it, or right-click it and choose **Use this square next**. **Save as palette…** keeps the current squares so you can **Load** them again later.
- **Rainbow in turn:** new ones step through a rainbow theme: Spectrum, Sunrise, Ocean, Meadow, Berry, Autumn, Soft pastels or Bold.

**Start again** makes the next one take the first colour. These settings only affect new boards and post-its. To recolour ones you already have, use **Board colours** or **Post-it colours** in the toolbar.

<img src="images/settings-colours.png" alt="Colour schemes for new boards (colour squares) and new post-its (rainbow)" width="460">

### Group borders

The line colour, thickness, line type, padding and corner rounding for new groups.

<img src="images/settings-groups.png" alt="Default group borders" width="400">

---

## 11. Keyboard and mouse reference

On Windows and Linux, use **Ctrl** where a Mac uses **Cmd**.

| Action | Mac | Windows and Linux |
| --- | --- | --- |
| Undo | Cmd+Z | Ctrl+Z |
| Redo | Shift+Cmd+Z | Ctrl+Y |
| Select all | Cmd+A | Ctrl+A |
| Copy, cut, paste | Cmd+C, Cmd+X, Cmd+V | Ctrl+C, Ctrl+X, Ctrl+V |
| Duplicate | Cmd+D | Ctrl+D |
| Group the selected items | Cmd+G | Ctrl+G |
| Zoom in, out, 100% | Cmd+=, Cmd+−, Cmd+0 | Ctrl+=, Ctrl+−, Ctrl+0 |
| Delete selected | Delete or Backspace | Delete or Backspace |
| Edit the selected item's text | Enter | Enter |
| Nudge selected items | Arrow keys (Shift for 10 px) | Arrow keys (Shift for 10 px) |
| Deselect | Esc | Esc |
| Pan | Space + drag, or middle-drag | Space + drag, or middle-drag |
| Open a post-it's note, or any item | Double-click | Double-click |
| More options | Right-click | Right-click |
| Font, bold, italic or underline while typing | Right-click | Right-click |
