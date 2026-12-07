# Changelog

## 1.2.0

- **Board groups.** Sort your boards into groups such as Hobbies, House or Car. Each group shows on Home as one stacked tile with a count of its boards. Double-click a group to see just its boards, with a **Home > group** trail at the top to go back.
- Put a board in a group by dragging it onto the group (on Home or in the list on the left), or right-click it and choose **Move to group…**. Boards not in a group stay on Home as before.
- Right-click a group to open it, open all its boards, add a board to it, rename it, change its colour or delete it. Deleting a group keeps its boards.
- **Home toolbar:** New group, New board, Open all (opens every board in the group as tabs), Close all tabs, and a **Find a board** box that finds a board in any group as you type.
- A list of groups and their boards down the left of Home. Click a group to show it, or a board to open it. Hide it with the arrows at its top, and show it again with the first toolbar button.
- Tabs of boards in a group get a stripe in the group's colour.
- A new board joins the group you're in.
- Select several boards on Home at once: Cmd-click (Ctrl-click on Windows) to add or remove one, Shift-click to select a run, drag a box from an empty spot, or Cmd+A for all. Drag any of them, or right-click, to move them all to a group together.

## 1.1.1

- Tidied one line of code so that Obsidian's automatic review passes. No change to how the plugin works.

## 1.1.0

- Auto-arrange now puts the items the X spacing in from the left edge of the board and the Y spacing down from the top, as well as that far apart. This applies to selected items too.
- New setting: **Auto-arrange spacing for new boards** (X and Y, 40 pixels each to start with). Each board remembers the last spacing used on it.
- New settings: **Text on new items**, to choose the font, size, bold, italic, underline and text colour that new post-its, shapes, cards and task lists start with.
- Right-clicking while typing in an item now offers **Font…**, **Bold**, **Italic** and **Underline**.
- New **Font…** item in the right-click menu: change the font, size, bold, italic, underline and text colour of all the selected items at once, or put back the default font from settings.
- The font in the Style pop-up is now chosen from a list (or type any font name with **Other…**), and text can be underlined.

## 1.0.3

- Fixed: a note whose video is a YouTube link with an exclamation mark in front, like `![Video](https://www.youtube.com/watch?v=...)`, now offers the video's thumbnail as the post-it picture, instead of a "first picture" that can't be shown.

## 1.0.2

- Fixed: lines now keep the attachment points you chose when a board is loaded again.
- Tidied the code and styles to follow Obsidian's plugin guidelines.
- Settings can now be found with Obsidian's settings search.
- The command that opens the board is now called **Ideas Board: Open**. Any hotkey you set for it still works.
- Needs Obsidian 1.13.0 or newer. On Obsidian 1.7.2 to 1.12, version 1.0.1 still works.

## 1.0.1

- Needs Obsidian 1.7.2 or newer. Ideas Board now waits for its tab to finish loading before showing a board.

## 1.0.0

First public release.

- Boards in tabs, each saved as one `<Board name>.board.json` file in the vault. Tabs take their board's colour.
- Post-its linked to notes, with a picture from the note, and a `board` property in the note that opens the board.
- Task lists, cards, sketches, photos, videos, audio, PDFs, web link previews and 31 basic shapes.
- Groups: rounded borders round items that resize to fit and move everything inside when dragged.
- Connector lines and arrows: straight, curved or stepped, with labels and bend points.
- 20 line types for outlines, connector lines and group borders.
- Sketch window with pen pressure, basic shapes and undo.
- Colour schemes for new boards and new post-its (one colour, your own colour squares with saved palettes,
  or rainbow themes), plus toolbar buttons to recolour existing boards and post-its.
- Arrange tools: align, space evenly with a chosen gap, same size, auto-arrange, front and back, lock.
- Folder browser for notes, pictures, videos, sound files and PDFs, with favourites and search.
- Undo and redo.
