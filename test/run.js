// End-to-end checks: opens test/index.html in headless Chromium and drives the plugin like a user would.
// Usage: node test/run.js [screenshot folder]   (or: npm test)
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || require('path').join(__dirname, 'screenshots');
require('fs').mkdirSync(out, { recursive: true });
(async () => {
  // a second origin that serves a small PNG for any path (stands in for Obsidian's app:// resource URLs)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
  const resSrv = require('http').createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'image/png' }); r.end(png); });
  await new Promise(res => resSrv.listen(0, '127.0.0.1', res));
  const resourceBase = `http://127.0.0.1:${resSrv.address().port}/`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript((b) => { window.resourceBase = b; }, resourceBase);
  await page.goto('file://' + path.resolve(__dirname, 'index.html'));
  await page.waitForFunction(() => window.ready);
  const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
  const sleep = ms => page.waitForTimeout(ms);
  const spread = () => page.evaluate(() => { const c = T.plugin.view().canvas; c.board.items.forEach((it, i) => { it.x = 20 + (i % 3) * 300; it.y = 20 + Math.floor(i / 3) * 280; it.rotation = 0; }); c.commit(); c.fitAll(); });
  const note = p => page.evaluate(p => String(T.app.vault.files.get(p).content), p);

  await page.evaluate(() => T.plugin.ribbon[0]());
  await sleep(100);
  ok(await page.isVisible('.ib-home'), 'Home page shows on first open');
  await page.click('.ib-thumb-new');
  await page.fill('.modal input', 'Lathe projects');
  await page.click('.modal button:has-text("Create")');
  await sleep(200);
  ok(await page.isVisible('.ib-viewport'), 'New board opens in a tab');
  ok(!(await page.textContent('.ib-empty-hint')).includes('Post-it') && (await page.$$('.modal')).length === 0, 'New board is empty, with no post-it or pop-up forced on you');
  ok((await page.textContent('.ib-tab.is-active')).includes('Lathe projects'), 'Active tab shows board name');

  // drag a post-it from the palette
  const vp = await page.$('.ib-viewport'); const vb = await vp.boundingBox();
  await page.dragAndDrop('.ib-pal-tile >> nth=0', '.ib-viewport', { targetPosition: { x: vb.width / 2 - 200, y: vb.height / 2 - 80 } });
  await sleep(100);
  ok(await page.evaluate(() => /NotePicker|NoteBrowser/.test(T.modals.at(-1).constructor.name) && document.body.contains(T.modals.at(-1).modalEl)), 'Dropping a post-it opens the Link to note box');
  await page.evaluate(() => T.modals.at(-1).choose('Ideas/Steam engine'));
  await sleep(300);
  const opts1 = await page.$$eval('.ib-picchoice-title', e => e.map(x => x.textContent));
  ok(opts1.join('|') === 'First picture in the note|No picture', 'After linking, a pop-up offers only the pictures that exist: ' + opts1.join(', '));
  await page.click('.ib-picchoice-opt:has-text("First picture in the note")');
  await sleep(500);
  let n = await note('Ideas/Steam engine.md');
  ok(/^---\nboard: "\[Lathe projects\]\(obsidian:\/\/ideas-board\?vault=Test%20Vault&board=/.test(n), 'Note gets a board property with a link: ' + n.split('\n')[1]);
  ok(await page.isVisible('.ib-postit img'), 'Post-it shows the first picture from the note');

  // drop a note from the file list
  await page.evaluate(([x, y]) => {
    const dt = new DataTransfer(); dt.setData('text/plain', 'obsidian://open?vault=Test%20Vault&file=Ideas%2FBoiler');
    document.querySelector('.ib-viewport').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, [vb.x + vb.width / 2 + 150, vb.y + vb.height / 2 - 80]);
  await sleep(100);
  // paste a link
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.setData('text/plain', '[[Rotary table plate]]');
    document.querySelector('.ib-viewport').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await sleep(700);
  if (await page.$('.ib-picchoice-opt')) await page.click('.ib-picchoice-opt:has-text("First picture in the note")');
  await sleep(200);
  ok(await page.$$eval('.ib-postit', e => e.length) === 3, 'Drop from file list and paste both add post-its (3 now)');
  ok(await page.evaluate(() => T.plugin.view().canvas.board.items.find(i => i.notePath === 'Ideas/Boiler.md').image.mode) === 'none' && !(await page.$('.ib-picchoice-opt')), 'A note with no pictures gets no picture and no pop-up (no bulb icon)');
  ok((await note('Ideas/Boiler.md')).includes('board: '), 'Boiler note got its board property');
  await page.evaluate(() => { T.plugin.view().canvas.fitAll(); });
  await sleep(100);
  await page.screenshot({ path: out + '/01-board.png' });

  // move by dragging
  const items = () => page.evaluate(() => T.plugin.view().canvas.board.items.map(i => ({ id: i.id, x: i.x, y: i.y, w: i.w, h: i.h, r: i.rotation, n: i.notePath })));
  let before = (await items())[0];
  let box = await (await page.$(`.ib-item[data-id="${before.id}"]`)).boundingBox();
  await page.mouse.move(box.x + 60, box.y + 150); await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 190, { steps: 5 }); await page.mouse.up();
  let after = (await items())[0];
  ok(after.x > before.x && after.y > before.y, `Left-drag moves a post-it (${before.x},${before.y} -> ${after.x},${after.y})`);

  // rotate handle click -> 90
  await page.click(`.ib-item[data-id="${before.id}"] .ib-h-rot`);
  ok((await items())[0].r === 90, 'Rotate icon turns 90°');
  await page.keyboard.press('Meta+z');
  ok((await items())[0].r === 0, 'Undo (Cmd+Z) puts it back');
  // resize
  box = await (await page.$(`.ib-item[data-id="${before.id}"] .ib-h-size`)).boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10); await page.mouse.down();
  await page.mouse.move(box.x + 70, box.y + 50, { steps: 5 }); await page.mouse.up();
  after = (await items())[0];
  ok(after.w > before.w && after.h > before.h, `Resize handle grows it (${before.w}x${before.h} -> ${after.w}x${after.h})`);

  // zoom with wheel
  const z0 = await page.evaluate(() => T.plugin.view().canvas.zoom);
  await page.mouse.move(vb.x + 300, vb.y + 300); await page.mouse.wheel(0, -300); await sleep(100);
  const z1 = await page.evaluate(() => T.plugin.view().canvas.zoom);
  ok(z1 > z0, `Scroll wheel zooms in (${z0.toFixed(2)} -> ${z1.toFixed(2)})`);
  ok((await page.inputValue('.ib-st-zoom')) === Math.round(z1 * 100) + '%', 'Status bar shows the zoom');
  // space + drag pans
  const p0 = await page.evaluate(() => [T.plugin.view().canvas.panX, T.plugin.view().canvas.panY]);
  await page.keyboard.down('Space');
  await page.mouse.move(vb.x + 50, vb.y + 50); await page.mouse.down(); await page.mouse.move(vb.x + 150, vb.y + 120, { steps: 4 }); await page.mouse.up();
  await page.keyboard.up('Space');
  const p1 = await page.evaluate(() => [T.plugin.view().canvas.panX, T.plugin.view().canvas.panY]);
  ok(Math.round(p1[0] - p0[0]) === 100 && Math.round(p1[1] - p0[1]) === 70, 'Spacebar + drag pans the board');
  ok((await items())[0].x === after.x, '...and does not move items while panning');
  await page.click('.ib-st-btn:has-text("Fit all")');

  // board size from status bar
  await page.fill('.ib-st-board .ib-st-num >> nth=0', '1200');
  await page.press('.ib-st-board .ib-st-num >> nth=0', 'Enter');
  ok(await page.evaluate(() => T.plugin.view().canvas.board.width) === 1200, 'Typing a width in the status bar resizes the board');

  // snap to grid
  await page.click('.ib-tool[aria-label^="Snap to grid"]');
  ok(await page.evaluate(() => T.plugin.view().canvas.board.grid.snap), 'Snap button turns snapping on');
  await spread();
  before = (await items())[1];
  box = await (await page.$(`.ib-item[data-id="${before.id}"]`)).boundingBox();
  await page.mouse.move(box.x + 60, box.y + 150); await page.mouse.down(); await page.mouse.move(box.x + 97, box.y + 173, { steps: 4 }); await page.mouse.up();
  after = (await items())[1];
  ok(after.x % 20 === 0 && after.y % 20 === 0, `Snapped position lands on the 20px grid (${after.x}, ${after.y})`);
  await page.click('.ib-tool[aria-label="Show grid"]');

  // edit text and link
  await page.evaluate((id) => { const c = T.plugin.view().canvas; c.selected = new Set([id]); c.render(); c.el.focus(); }, before.id);
  await page.keyboard.press('Enter');
  await sleep(50);
  ok(await page.$$eval('.ib-editable', e => e.length) === 2, 'Edit text only edits the title and description, not the link');
  await page.evaluate(() => { const e = document.querySelectorAll('.ib-editable'); e[1].innerText = 'Copper, silver soldered'; });
  await page.keyboard.press('Escape');
  await sleep(50);
  await page.click(`.ib-item[data-id="${before.id}"] .ib-title`, { button: 'right' });
  const mt = await page.evaluate(() => window.lastMenu.items.map(i => i.title));
  ok(mt.includes('Edit text') && mt.includes('Add web link…'), 'Right-click has separate Edit text and Add web link…');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Add web link…').cb());
  await page.fill('.modal input >> nth=0', 'Google');
  await page.fill('.modal input >> nth=1', 'www.google.com');
  await page.click('.modal button:has-text("Save")');
  await sleep(50);
  ok(await page.$eval(`.ib-item[data-id="${before.id}"] .ib-desc`, e => e.textContent) === 'Copper, silver soldered', 'Description saved');
  const lt = await page.textContent(`.ib-item[data-id="${before.id}"] a.ib-link`);
  ok(lt === 'Google', 'Link shows friendly text "Google": ' + lt);
  ok(await page.getAttribute(`.ib-item[data-id="${before.id}"] a.ib-link`, 'href') === 'https://www.google.com', 'Link points to https://www.google.com');

  // double click opens note
  await page.evaluate((id) => { const c = T.plugin.view().canvas; const it = c.board.items.find(i => i.id === id); it.x = 700; it.y = 350; c.commit(); }, before.id);
  await page.dblclick(`.ib-item[data-id="${before.id}"] .ib-title`);
  ok(await page.evaluate(() => T.app.workspace.opened.includes('Ideas/Boiler.md')), 'Double-click opens the note');

  // tabs take their board's background colour, and follow changes
  const tabCol = () => page.evaluate(() => { const id = T.plugin.view().canvas.board.id; const t = document.querySelector(`.ib-tab[data-board="${id}"]`); const cs = getComputedStyle(t); return { bg: cs.backgroundColor, fg: cs.color }; });
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.snapshot(); c.board.background.color = '#ffd27f'; c.commit(); });
  let tc = await tabCol();
  ok(tc.bg === 'rgb(255, 210, 127)' && tc.fg === 'rgb(30, 30, 30)', 'Tab is coloured like its board, with dark text on a light colour: ' + JSON.stringify(tc));
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.snapshot(); c.board.background.color = '#1d3557'; c.commit(); });
  tc = await tabCol();
  ok(tc.bg === 'rgb(29, 53, 87)' && tc.fg === 'rgb(255, 255, 255)', 'Changing the background recolours the tab at once, with white text on a dark colour: ' + JSON.stringify(tc));
  await page.keyboard.press('Meta+z'); await page.keyboard.press('Meta+z'); await sleep(100);
  ok((await tabCol()).bg === await page.evaluate(() => { const h = T.plugin.view().canvas.board.background.color.replace('#',''); return `rgb(${parseInt(h.slice(0,2),16)}, ${parseInt(h.slice(2,4),16)}, ${parseInt(h.slice(4,6),16)})`; }), 'Undo puts the tab colour back too');
  // background image tiled
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.board.background = { kind: 'image', color: '#ccc', image: 'Attachments/cork.svg', mode: 'tile' }; c.commit(); });
  ok((await page.$eval('.ib-board', e => e.style.backgroundImage)).includes('url('), 'Background picture is drawn');

  // second board and drag onto its tab
  await page.click('.ib-tab-new');
  await page.fill('.modal input', 'Woodwork');
  await page.click('.modal button:has-text("Create")');
  await sleep(200);
  const wood = await page.evaluate(() => T.plugin.view().canvas.board.id);
  await page.click('.ib-tab:has-text("Lathe projects")');
  await sleep(100);
  await page.evaluate(() => T.plugin.view().canvas.fitAll());
  const steam = (await items()).find(i => i.n === 'Ideas/Steam engine.md');
  box = await (await page.$(`.ib-item[data-id="${steam.id}"]`)).boundingBox();
  const tab = await (await page.$('.ib-tab:has-text("Woodwork")')).boundingBox();
  await page.mouse.move(box.x + 60, box.y + 150); await page.mouse.down();
  await page.mouse.move(tab.x + 30, tab.y + 10, { steps: 10 });
  ok(await page.$eval('.ib-tab:has-text("Woodwork")', e => e.classList.contains('is-drop-target')), 'Tab lights up when a post-it is dragged over it');
  await page.mouse.up();
  await sleep(800);
  ok(!(await items()).some(i => i.n === 'Ideas/Steam engine.md'), 'Dragging onto a tab removes it from this board');
  n = await note('Ideas/Steam engine.md');
  ok(n.includes('[Woodwork]') && n.includes('board=' + wood), 'Note link now points to Woodwork: ' + n.split('\n')[1]);

  // move via menu back
  await page.click('.ib-tab:has-text("Woodwork")'); await sleep(100);
  // linking a note already on a board asks to move
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addPostItAt(400, 300); });
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.linkNote(c.board.items.at(-1).id, T.app.vault.files.get('Ideas/Boiler.md')); });
  ok(await page.evaluate(() => T.modals.at(-1).titleEl.textContent) === 'Note is on another board', 'Linking a note already on another board asks before moving it');
  await page.click('.modal button:has-text("Move it here")');
  await sleep(800);
  ok(await page.evaluate(() => T.plugin.store.findNote('Ideas/Boiler.md').board.name) === 'Woodwork', 'Note moved to this board');
  ok((await note('Ideas/Boiler.md')).includes('[Woodwork]'), 'Boiler note link updated to Woodwork');

  // rename note in vault
  await page.evaluate(() => T.app.vault.rename(T.app.vault.files.get('Ideas/Boiler.md'), 'Ideas/Copper boiler.md'));
  ok(await page.evaluate(() => !!T.plugin.store.findNote('Ideas/Copper boiler.md')), 'Renaming a note keeps the post-it linked');

  // delete and undo
  const cnt = (await items()).length;
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.selected = new Set([c.board.items[0].id]); c.render(); });
  await page.click('.ib-h-del');
  ok((await items()).length === cnt - 1, 'Bin icon deletes');
  await page.keyboard.press('Meta+z');
  ok((await items()).length === cnt, 'Undo brings it back');

  // right-click menu
  await spread();
  const first = (await items())[0];
  await page.click(`.ib-item[data-id="${first.id}"]`, { button: 'right' });
  const titles = await page.evaluate(() => window.lastMenu.items.map(i => i.title));
  ok(titles.includes('Move to board…') && titles.includes('Change picture…') && titles.includes('Lock'), 'Right-click menu: ' + titles.join(', '));

  // protocol link opens board and item
  await page.click('.ib-tab-home'); await sleep(100);
  await page.evaluate(([b, i]) => T.plugin.protocol['ideas-board']({ board: b, item: i }), [wood, first.id]);
  await sleep(200);
  ok(await page.evaluate(() => T.plugin.view().canvas?.board.name) === 'Woodwork', 'obsidian://ideas-board link opens the right board');
  ok(await page.evaluate((id) => T.plugin.view().canvas.selected.has(id), first.id), '...and selects the post-it');
  await sleep(300);
  await page.screenshot({ path: out + '/02-woodwork.png' });


  // ======== all the other item types ========
  await page.click('.ib-tab-new');
  await page.fill('.modal input', 'Everything');
  await page.click('.modal button:has-text("Create")');
  await sleep(200);
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.setSize(1600, 1000); c.fitAll(); });
  const vb2 = await (await page.$('.ib-viewport')).boundingBox();
  const tiles = await page.$$eval('.ib-pal-tile', ts => ts.map(t => ({ n: t.querySelector('.ib-pal-name').textContent, later: t.classList.contains('is-later'), drag: t.getAttribute('draggable') })));
  ok(tiles.length >= 40 && tiles.every(t => !t.later && t.drag === 'true'), `All ${tiles.length} palette tiles are usable (none greyed out)`);
  const dropKind = (kind, bx, by) => page.evaluate(([k, x, y]) => {
    const c = T.plugin.view().canvas; const r = c.el.getBoundingClientRect();
    const dt = new DataTransfer(); dt.setData('text/x-ideas-board', k);
    c.el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: r.left + c.panX + x * c.zoom, clientY: r.top + c.panY + y * c.zoom, bubbles: true, cancelable: true }));
  }, [kind, bx, by]);
  const all = () => page.evaluate(() => T.plugin.view().canvas.board.items.map(i => JSON.parse(JSON.stringify(i))));
  const closeModals = () => page.evaluate(() => document.querySelectorAll('.modal').forEach(m => m.remove()));

  // shape
  await dropKind('shape:star', 150, 150);
  let it = (await all()).at(-1);
  ok(it.type === 'shape' && it.shape === 'star', 'Dropping a Star from Basic shapes adds a star');
  ok(await page.$(`.ib-item[data-id="${it.id}"] .ib-shape-svg path`) !== null, 'Star is drawn');
  await page.keyboard.press('Escape');
  // task: drop, typing, enter for new line
  await dropKind('task', 450, 150);
  it = (await all()).at(-1);
  ok(it.type === 'task' && await page.$$eval('.ib-item.is-editing .ib-editable', e => e.length) >= 2, 'Dropping a Task starts editing its first line');
  await sleep(50);
  await page.keyboard.type('Buy brass');
  await page.keyboard.press('Enter');
  await sleep(50);
  await page.keyboard.type('Cut stock');
  await page.keyboard.press('Escape');
  await sleep(50);
  it = (await all()).find(i => i.id === it.id);
  ok(it.lines.length === 2 && it.lines[0].text === 'Buy brass' && it.lines[1].text === 'Cut stock', 'Enter adds a new line: ' + it.lines.map(l => l.text).join(' / '));
  await page.click(`.ib-item[data-id="${it.id}"] .ib-task-row >> nth=0 >> .ib-task-check`);
  ok(await page.$eval(`.ib-item[data-id="${it.id}"] .ib-task-row`, e => e.classList.contains('is-done') && getComputedStyle(e.querySelector('.ib-task-text')).textDecorationLine === 'line-through'), 'Ticking a line strikes it through');
  ok((await all()).find(i => i.id === it.id).lines.length === 2, 'Ticked line stays (not deleted)');
  await page.click(`.ib-item[data-id="${it.id}"] .ib-task-row >> nth=0 >> .ib-task-text`, { button: 'right' });
  ok(await page.evaluate(() => window.lastMenu.items.some(i => i.title === 'Delete item')), 'Right-click on a line offers Delete item');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Delete item').cb());
  ok((await all()).find(i => i.id === it.id).lines.map(l => l.text).join() === 'Cut stock', 'Delete item removes just that line');
  const taskId = it.id;
  // card
  await dropKind('card', 750, 150);
  it = (await all()).at(-1);
  await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('ib-editable'));
  await page.keyboard.type('Bandsaw jig');
  await page.keyboard.press('Escape');
  await page.click(`.ib-item[data-id="${it.id}"]`, { button: 'right' });
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Card surface: Square grid, 5 mm').cb());
  it = (await all()).find(i => i.id === it.id);
  ok(it.type === 'card' && it.title === 'Bandsaw jig' && it.surface === 'grid5', 'Card: heading typed and surface set to 5 mm grid: ' + it.title + '/' + it.surface);
  ok(await page.$(`.ib-item[data-id="${it.id}"] .ib-surface-grid5`) !== null, 'Card shows the grid surface');
  const cardId = it.id;
  // photo via vault picker
  await dropKind('photo', 1050, 150);
  ok(await page.evaluate(() => document.body.contains(T.modals.at(-1).modalEl) && T.modals.at(-1).constructor.name.includes('MediaSource')), 'Dropping a Photo opens the "where from" pop-up');
  const choices = await page.$$eval('.modal .ib-media-choice-title', e => e.map(x => x.textContent));
  ok(choices.length >= 2, 'Photo choices: ' + choices.join(', '));
  // "From your vault…" opens the folder browser, pictures only, with thumbnails
  await page.click('.modal .ib-media-choice:has-text("From your vault")');
  await page.waitForSelector('.ib-nb-files');
  ok(await page.evaluate(() => T.modals.at(-1).titleEl.textContent) === 'Choose a picture from your vault', 'Photo vault picker uses the folder browser');
  const firstSide = await page.$eval('.ib-nb-files .ib-nb-side .ib-nb-folder', e => e.getAttribute('aria-label'));
  ok(firstSide === 'All pictures in vault', '"All pictures in vault" is at the top of the folder list: ' + firstSide);
  const picRows = await page.$$eval('.ib-nb-files .ib-nb-note', e => e.map(x => x.dataset.path));
  ok(picRows.length === 3 && picRows.every(p => p.endsWith('.svg')), 'Only pictures are listed (no notes): ' + picRows.join(', '));
  ok(await page.$$eval('.ib-nb-files .ib-nb-thumb img', e => e.length) === 3, 'Each picture has a thumbnail');
  await page.screenshot({ path: out + '/04c-picture-browser.png' });
  await page.fill('.ib-nb-files .ib-nb-search', 'plate');
  await page.click('.ib-nb-files .ib-nb-note[data-path="Attachments/plate.svg"]');
  await sleep(200);
  ok((await all()).at(-1).src === 'Attachments/plate.svg' && await page.$('.ib-photo img.ib-fill-img') !== null, 'Picking a picture puts it on the Photo');
  // video and audio choices include record
  await dropKind('video', 1350, 150);
  const vch = await page.$$eval('.modal .ib-media-choice-title', e => e.map(x => x.textContent));
  ok(vch.some(t => /record/i.test(t)) && vch.some(t => /newest|recording/i.test(t)), 'Video choices include recording: ' + vch.join(', '));
  await page.click('.modal .ib-media-choice:has-text("From your vault")');
  await page.waitForSelector('.ib-nb-files');
  const vrows = await page.$$eval('.ib-nb-files .ib-nb-note', e => e.map(x => x.dataset.path));
  ok(vrows.length === 1 && vrows[0] === 'Attachments/flight.mp4' && await page.$('.ib-nb-files .ib-nb-folder[aria-label="All videos in vault"]') !== null, 'Video vault picker lists only videos, with "All videos in vault": ' + vrows.join(', '));
  await closeModals();
  await dropKind('audio', 150, 450);
  await closeModals();
  await page.evaluate(() => { const c = T.plugin.view().canvas; const it = c.board.items.at(-1); it.src = 'Attachments/clip.mp3'; c.commit(); });
  ok(await page.$('.ib-audio audio') !== null, 'Audio item has a player');
  await dropKind('pdf', 450, 450);
  await closeModals();
  await page.evaluate(() => { const c = T.plugin.view().canvas; const it = c.board.items.at(-1); it.src = 'Attachments/manual.pdf'; c.commit(); });
  await sleep(200);
  ok(await page.$eval('.ib-pdf .ib-pdf-name', e => e.textContent) === 'manual' && await page.$('.ib-pdf img.ib-pdf-page') !== null, 'PDF item shows its first page and name');
  // link preview
  await dropKind('link', 750, 450);
  await page.fill('.modal input', 'example.com');
  await page.keyboard.press('Enter');
  await sleep(300);
  it = (await all()).at(-1);
  ok(it.type === 'link' && it.url === 'https://example.com' && it.title === 'Example page', 'Link preview fetches the page title: ' + it.title);
  // sketch opens drawing pop-up and saves
  await dropKind('sketch', 1050, 450);
  await sleep(100);
  ok(await page.$('.ib-sketch-modal canvas') !== null, 'Dropping a Sketch opens the drawing area');
  const cv = await (await page.$('.ib-sketch-modal canvas')).boundingBox();
  await page.mouse.move(cv.x + 20, cv.y + 20); await page.mouse.down(); await page.mouse.move(cv.x + 120, cv.y + 80, { steps: 8 }); await page.mouse.up();
  // size dot + px, shapes column
  const toolNames = await page.$$eval('.ib-sketch-bar .ib-sketch-tool', bs => bs.map(b => b.textContent));
  ok(!toolNames.includes('Rectangle') && !toolNames.includes('Ellipse') && toolNames.includes('Line'), 'Sketch top bar no longer has Rectangle/Ellipse: ' + toolNames.join(','));
  const nShapes = await page.$$eval('.ib-sketch-shapes .ib-sketch-shape', bs => bs.length);
  ok(nShapes === 31, 'Sketch has all 31 basic shapes in a side column: ' + nShapes);
  const sideBox = await (await page.$('.ib-sketch-shapes')).boundingBox();
  ok(sideBox.x + sideBox.width <= cv.x + 1 && sideBox.height > 200, 'Shapes column sits down the left side of the drawing');
  const readSize = () => page.evaluate(() => ({ px: document.querySelector('.ib-sketch-px').textContent, d: document.querySelector('.ib-sketch-dot').getBoundingClientRect().width }));
  const s4 = await readSize();
  await page.$eval('.ib-sketch-size', el => { el.value = '12'; el.dispatchEvent(new Event('input')); });
  const s12 = await readSize();
  ok(s4.px === '4 px' && s12.px === '12 px' && s12.d > s4.d * 2, `Size shows px and a growing dot: ${s4.px}/${s4.d.toFixed(1)} -> ${s12.px}/${s12.d.toFixed(1)}`);
  await page.click('.ib-sketch-tool:has-text("Highlighter")');
  ok((await readSize()).px === '36 px', 'Dot and px follow the tool (Highlighter is 3x): ' + (await readSize()).px);
  const inkAt = (x, y) => page.evaluate(([x, y]) => { const c = document.querySelector('.ib-sketch-modal canvas'); const r = c.getBoundingClientRect(); const d = c.getContext('2d').getImageData(Math.round((x - r.left) / r.width * c.width), Math.round((y - r.top) / r.height * c.height), 1, 1).data; return d[0] + d[1] + d[2] < 600; }, [x, y]);
  await page.click('.ib-sketch-shape[data-kind="star"]');
  ok(await page.$eval('.ib-sketch-shape[data-kind="star"]', b => b.classList.contains('is-on')), 'Picking a shape highlights it');
  await page.$eval('.ib-sketch-size', el => { el.value = '3'; el.dispatchEvent(new Event('input')); });
  await page.click('.ib-sketch-shapes-fill input');
  const sx = cv.x + 150, sy = cv.y + 120;
  ok(!(await inkAt(sx + 50, sy + 55)), 'Canvas blank where the star will go');
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 100, sy + 100, { steps: 6 }); await page.mouse.up();
  ok(await inkAt(sx + 50, sy + 55) && await inkAt(sx + 50, sy + 1) && !(await inkAt(sx + 3, sy + 97)), 'Dragging draws a filled star in the box (centre and top point inked, corner empty)');
  await page.screenshot({ path: out + '/04b-sketch-shapes.png' });
  await page.click('.ib-sketch-foot button:has-text("Done")');
  await sleep(300);
  it = (await all()).at(-1);
  ok(it.type === 'sketch' && !!it.src && await page.evaluate(p => T.app.vault.files.has(p), it.src), 'Sketch is saved as a picture in the vault: ' + it.src);
  // reopening a saved sketch: the drawing tools must still work
  const sketchId = it.id;
  await page.click(`.ib-item[data-id="${sketchId}"]`, { button: 'right' });
  ok(await page.evaluate(() => window.lastMenu.items.some(i => i.title === 'Edit sketch…')), 'Right-click on a sketch offers "Edit sketch…"');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Edit sketch…').cb());
  await page.waitForSelector('.ib-sketch-modal canvas'); await sleep(300);
  const cv2 = await (await page.$('.ib-sketch-modal canvas')).boundingBox();
  const inkCount = () => page.evaluate(() => { const c = document.querySelector('.ib-sketch-modal canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100 && d[i + 1] < 100) n++; return n; });
  let canRead = true; try { await inkCount(); } catch { canRead = false; }
  ok(canRead, 'Reopened sketch canvas is readable (not tainted by the saved picture)');
  const inkA = canRead ? await inkCount() : -1;
  await page.mouse.move(cv2.x + 30, cv2.y + cv2.height - 30); await page.mouse.down(); await page.mouse.move(cv2.x + 150, cv2.y + cv2.height - 30, { steps: 8 }); await page.mouse.up();
  const inkB = canRead ? await inkCount() : -1;
  ok(inkB > inkA, `Drawing works on a reopened sketch (${inkA} -> ${inkB} dark pixels)`);
  await page.click('.ib-sketch-foot button:has-text("Done")'); await sleep(300);
  ok((await all()).find(i => i.id === sketchId).src === it.src, 'Saving a reopened sketch updates the same file');
  await page.screenshot({ path: out + '/04-sketch.png' });

  // connectors: drag from a link dot of the task onto the card
  await page.evaluate((id) => { const c = T.plugin.view().canvas; c.selected = new Set([id]); c.selectedConn = null; c.render(); }, taskId);
  const dot = await (await page.$(`.ib-item[data-id="${taskId}"] .ib-linkdot-right`)).boundingBox();
  const cardBox = await (await page.$(`.ib-item[data-id="${cardId}"]`)).boundingBox();
  await page.mouse.move(dot.x + 6, dot.y + 6); await page.mouse.down();
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2, { steps: 10 }); await page.mouse.up();
  let conns = await page.evaluate(() => T.plugin.view().canvas.board.connectors);
  ok(conns.length === 1 && conns[0].from.item === taskId && conns[0].to.item === cardId, 'Dragging a dot from one item to another joins them with a line');
  ok(await page.$('.ib-conn .ib-conn-line') !== null, 'The line is drawn');
  // style it: curved, dashed, both arrowheads
  await page.evaluate(() => { const c = T.plugin.view().canvas; const k = c.board.connectors[0]; c.selectedConn = k.id; c.render(); });
  const hit = await page.$('.ib-conn-hit');
  const hb = await hit.boundingBox();
  await page.mouse.click(hb.x + hb.width / 2, hb.y + hb.height / 2, { button: 'right' });
  const cm = await page.evaluate(() => window.lastMenu.items.map(i => i.title));
  ok(cm.includes('Shape: Curved') && cm.some(t => /^Line type: .*…$/.test(t)) && cm.includes('Arrowheads at both ends'), 'Right-click on a line has shape, line type and arrowheads');
  // line type: the picker shows every line type as a sample
  await page.evaluate(() => window.lastMenu.items.find(i => i.title.startsWith('Line type:')).cb());
  ok(await page.$$eval('.ib-linetype-pop .ib-linetype-opt', e => e.length) === 20, 'Line type picker shows 20 line types');
  await page.screenshot({ path: out + '/09b-line-types.png' });
  await page.click('.ib-linetype-pop .ib-linetype-opt[data-type="dashed"]');
  ok(!(await page.$('.ib-linetype-pop')) && await page.evaluate(() => T.plugin.view().canvas.board.connectors[0].line) === 'dashed', 'Picking a line type applies it and closes');
  await page.evaluate(() => { const c = T.plugin.view().canvas; c['connMenu'](new MouseEvent('contextmenu'), c.board.connectors[0]); });
  for (const t of ['Shape: Curved', 'Arrowheads at both ends']) {
    await page.evaluate(() => {}); 
    await page.evaluate((t) => { const c = T.plugin.view().canvas; c.selectedConn = c.board.connectors[0].id; c.connMenu = c.connMenu; }, t);
    await page.evaluate((t) => window.lastMenu.items.find(i => i.title === t).cb(), t);
    await page.evaluate(() => { const c = T.plugin.view().canvas; const e = new MouseEvent('contextmenu'); c['connMenu'](e, c.board.connectors[0]); });
  }
  conns = await page.evaluate(() => T.plugin.view().canvas.board.connectors);
  ok(conns[0].route === 'curved' && conns[0].line === 'dashed' && conns[0].arrows === 'both', 'Line is now curved, dashed, with two arrowheads');
  ok(await page.$$eval('.ib-conn path[fill]:not([fill="none"])', e => e.length) >= 2, 'Both arrowheads are drawn');
  // moving the card keeps the line attached
  await page.evaluate((id) => { const c = T.plugin.view().canvas; const it = c.board.items.find(i => i.id === id); it.y += 200; c.commit(); }, cardId);
  const d1 = await page.getAttribute('.ib-conn-line', 'd');
  ok(/C/.test(d1), 'Line follows the card when it moves (curved path redrawn)');
  // Arrow from palette makes a loose arrow
  await dropKind('arrow', 1300, 800);
  conns = await page.evaluate(() => T.plugin.view().canvas.board.connectors);
  ok(conns.length === 2 && conns[1].arrows === 'end' && !conns[1].from.item, 'Dropping an Arrow adds a loose arrow you can attach');

  // marquee select + align + auto arrange
  await page.keyboard.press('Escape');
  await page.evaluate(() => T.plugin.view().canvas.fitAll());
  const vpb = await (await page.$('.ib-viewport')).boundingBox();
  const bb = await (await page.$('.ib-board')).boundingBox();
  await page.mouse.move(bb.x + 2, bb.y + 2); await page.mouse.down();
  await page.mouse.move(bb.x + bb.width * 0.99, bb.y + bb.height * 0.3, { steps: 6 }); await page.mouse.up();
  const selN = await page.evaluate(() => T.plugin.view().canvas.selected.size);
  ok(selN >= 4, `Dragging a box on the empty board selects the items inside it (${selN})`);
  await page.click('.ib-tool:has-text("Arrange")');
  ok(await page.evaluate(() => window.lastMenu.items.some(i => i.title === 'Align tops')), 'Toolbar Arrange menu has the align options');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Align tops').cb());
  const tops = await page.evaluate(() => { const c = T.plugin.view().canvas; return [...new Set(c.selectedItems().map(i => i.y))]; });
  ok(tops.length === 1, 'Align tops lines them up: y=' + tops.join(','));
  await page.evaluate(() => T.plugin.view().canvas.autoArrange(30, 40));
  const lay = await page.evaluate(() => T.plugin.view().canvas.selectedItems().map(i => ({ x: i.x, y: i.y, w: i.w })).sort((a, b) => a.y - b.y || a.x - b.x));
  ok(lay.length > 1 && lay[1].x - (lay[0].x + lay[0].w) === 30, 'Auto-arrange uses the X spacing you set (30px)');
  ok(Math.min(...lay.map(i => i.x)) === 30 && Math.min(...lay.map(i => i.y)) === 40, 'Auto-arranged selected items move to the X spacing from the left edge and the Y spacing from the top: ' + JSON.stringify(lay[0]));
  await page.evaluate(() => { const c = T.plugin.view().canvas; for (const i of c.selectedItems()) { i.x += 300; i.y += 200; } c.autoArrange(30, 40); });
  const lay3 = await page.evaluate(() => T.plugin.view().canvas.selectedItems().map(i => ({ x: i.x, y: i.y })));
  ok(Math.min(...lay3.map(i => i.x)) === 30 && Math.min(...lay3.map(i => i.y)) === 40, 'Selected items far from the corner are moved up to 30px from the left and 40px from the top: ' + JSON.stringify(lay3[0]));
  await page.evaluate(() => { const c = T.plugin.view().canvas; for (const i of c.selectedItems()) { i.x = 3; i.y = 5; } c.autoArrange(30, 40); });
  const lay2 = await page.evaluate(() => T.plugin.view().canvas.selectedItems().map(i => ({ x: i.x, y: i.y })));
  ok(Math.min(...lay2.map(i => i.x)) === 30 && Math.min(...lay2.map(i => i.y)) === 40, 'Items pushed against the corner are auto-arranged with a 30px left margin and 40px top margin: ' + JSON.stringify(lay2[0]));
  const whole = await page.evaluate(() => { const c = T.plugin.view().canvas; const keep = new Set(c.selected); c.selected.clear(); c.autoArrange(25, 35); const its = c.board.items.filter(i => !i.locked); const r = { x: Math.min(...its.map(i => i.x)), y: Math.min(...its.map(i => i.y)) }; c.undo(); c.selected = keep; return r; });
  ok(whole.x === 25 && whole.y === 35, 'Auto-arranging the whole board leaves the X spacing at the left and the Y spacing at the top: ' + JSON.stringify(whole));
  // same size
  await page.evaluate(() => T.plugin.view().canvas.sameSize('both'));
  const sizes = await page.evaluate(() => [...new Set(T.plugin.view().canvas.selectedItems().map(i => i.w + 'x' + i.h))]);
  ok(sizes.length === 1, 'Make same size: ' + sizes.join());
  await page.evaluate(() => T.plugin.view().canvas.undo());
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.selected.clear(); c.render(); c.fitAll(); });
  await sleep(200);
  await page.screenshot({ path: out + '/05-everything.png' });

  // note-link dotted lines
  await page.click('.ib-tab:has-text("Woodwork")'); await sleep(200);
  await page.evaluate(() => { T.app.metadataCache.resolvedLinks = { 'Ideas/Steam engine.md': { 'Ideas/Copper boiler.md': 1 } }; T.plugin.view().canvas.render(); });
  ok(await page.$$eval('.ib-notelinks line', e => e.length) === 1, 'Note links (on by default) shows a dotted line between Steam engine and Boiler');
  await page.screenshot({ path: out + '/06-notelinks.png' });
  await page.click('.ib-tool:has-text("Note links")');
  ok(await page.$$eval('.ib-notelinks line', e => e.length) === 0, 'The Note links button hides the lines');
  await page.click('.ib-tool:has-text("Note links")');
  ok(await page.$$eval('.ib-notelinks line', e => e.length) === 1, '...and shows them again');
  await page.click('.ib-tab-home'); await sleep(200);
  await page.screenshot({ path: out + '/03-home.png' });
  // rename via thumbnail
  await page.click('.ib-thumb:has-text("Woodwork")', { button: 'right' });
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Rename board…').cb());
  await page.fill('.modal input', 'Woodwork ideas'); await page.click('.modal button:has-text("Rename")'); await sleep(800);
  ok((await note('Ideas/Steam engine.md')).includes('[Woodwork ideas]'), 'Renaming a board updates the link text in its notes');

  // reload plugin from saved files
  await page.evaluate(async () => { await T.plugin.store.flush(); await T.plugin.store.load(); });
  ok(await page.evaluate(() => T.plugin.store.sorted().map(b => b.name + ':' + b.items.length).join(',')) === 'Everything:9,Lathe projects:1,Old board:0,Woodwork ideas:2', 'Boards are saved and load back: ' + await page.evaluate(() => T.plugin.store.sorted().map(b => b.name + ':' + b.items.length).join(',')));

  // ===== picture pop-up with video and a broken web picture =====
  await page.click('.ib-tab:has-text("Everything")'); await sleep(200);
  await page.evaluate(() => { const c = T.plugin.view().canvas; const p = c.addPostItAt(300, 300); c.linkNote(p.id, T.app.vault.files.get('Ideas/Glider.md')); });
  await sleep(500);
  const opts2 = await page.$$eval('.ib-picchoice-title', e => e.map(x => x.textContent));
  ok(opts2.length === 3 && /First picture/.test(opts2[0]) && /video/i.test(opts2[1]) && opts2[2] === 'No picture', 'Note with a picture and a video offers 3 choices: ' + opts2.join(', '));
  await page.screenshot({ path: out + '/09-picture-choice.png' });
  await page.click('.ib-picchoice-opt:has-text("First picture in the note")');
  await sleep(800);
  const gl = await page.evaluate(() => { const c = T.plugin.view().canvas; const it = c.board.items.find(i => i.notePath === 'Ideas/Glider.md'); const el = document.querySelector(`.ib-item[data-id="${it.id}"]`); return { img: !!el.querySelector('.ib-pic img'), hidden: el.querySelector('.ib-pic').classList.contains('ib-hidden') }; });
  ok(!gl.img && gl.hidden, 'A web picture that fails to load is dropped instead of showing a broken image');
  await page.evaluate(() => { const c = T.plugin.view().canvas; const it = c.board.items.find(i => i.notePath === 'Ideas/Glider.md'); c.deleteItems([it.id]); });

  // a note whose only media is a YouTube link written as an embed: ![Youtube](https://www.youtube.com/watch?v=...)
  await page.evaluate(() => { const c = T.plugin.view().canvas; const p = c.addPostItAt(300, 300); c.linkNote(p.id, T.app.vault.files.get('Ideas/Ironing.md')); });
  await sleep(500);
  const opts3 = await page.$$eval('.ib-picchoice-title', e => e.map(x => x.textContent));
  ok(opts3.length === 2 && opts3[0] === 'Video thumbnail (YouTube)' && opts3[1] === 'No picture', 'An embedded YouTube link offers its video thumbnail, not a broken "first picture": ' + opts3.join(', '));
  await page.click('.ib-picchoice-opt:has-text("No picture")');
  await sleep(200);
  ok(await page.evaluate(() => T.plugin.images.first('Ideas/Ironing.md')) === null, 'An embedded YouTube link is not counted as a picture in the note');
  await page.evaluate(() => { const c = T.plugin.view().canvas; const it = c.board.items.find(i => i.notePath === 'Ideas/Ironing.md'); c.deleteItems([it.id]); });

  // ===== choosing where a connector attaches =====
  await page.click('.ib-tab:has-text("Everything")'); await sleep(200);
  await page.evaluate(([a, b]) => { const c = T.plugin.view().canvas; c.board.connectors = []; c.board.items.forEach((o, i) => { o.x = 20 + i * 170; o.y = 820; o.rotation = 0; }); const A = c.item(a), B = c.item(b); A.x = 100; A.y = 100; B.x = 600; B.y = 400; c.selected = new Set([a]); c.commit(); c.fitAll(); }, [taskId, cardId]);
  await sleep(100);
  const bdot = await (await page.$(`.ib-item[data-id="${taskId}"] .ib-linkdot-bottom`)).boundingBox();
  const cb2 = await (await page.$(`.ib-item[data-id="${cardId}"]`)).boundingBox();
  await page.mouse.move(bdot.x + 5, bdot.y + 5); await page.mouse.down();
  await page.mouse.move(cb2.x + 2, cb2.y + cb2.height / 2, { steps: 12 });
  ok(await page.$$eval(`.ib-item[data-id="${cardId}"] .ib-anchor`, e => e.length) === 9 && await page.$(`.ib-item[data-id="${cardId}"] .ib-anchor.is-hot`) !== null, 'While dragging a line over an item, its attachment dots show and the nearest one lights up');
  await page.screenshot({ path: out + '/10-anchors.png' });
  await page.mouse.up();
  let cn = await page.evaluate(() => T.plugin.view().canvas.board.connectors.at(-1));
  ok(cn.from.fx === 0.5 && cn.from.fy === 1 && cn.to.item === cardId && cn.to.fx === 0 && cn.to.fy === 0.5, 'The line leaves from the dot you dragged (bottom middle) and attaches where you let go (left middle)');
  const reread = await page.evaluate(async (id) => { // read the saved file again, as after a restart
    await T.plugin.store.flush();
    const s = new T.plugin.store.constructor(T.app, () => T.plugin.settings);
    await s.load();
    return s.sorted().flatMap(b => b.connectors).find(c => c.id === id);
  }, cn.id);
  ok(reread && reread.from.fx === 0.5 && reread.from.fy === 1 && reread.to.fx === 0 && reread.to.fy === 0.5, 'The chosen attachment points are still there when the board is loaded again: ' + JSON.stringify(reread && [reread.from, reread.to]));
  const pd = await page.evaluate(() => { const c = T.plugin.view().canvas; const k = c.board.connectors.at(-1); const A = c.item(k.from.item), B = c.item(k.to.item); return { a: [A.x + A.w / 2, A.y + A.h], b: [B.x, B.y + B.h / 2], d: document.querySelector('.ib-conn-line').getAttribute('d') }; });
  const nums = pd.d.match(/-?[\d.]+/g).map(Number);
  ok(Math.abs(nums[0] - pd.a[0]) < 1 && Math.abs(nums[1] - pd.a[1]) < 1 && Math.abs(nums.at(-2) - pd.b[0]) < 1 && Math.abs(nums.at(-1) - pd.b[1]) < 1, 'The line is drawn exactly between those two points');
  // drop near the centre = automatic
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.selectedConn = c.board.connectors.at(-1).id; c.selected.clear(); c.render(); });
  const endH = await (await page.$('.ib-conn-end >> nth=1')).boundingBox();
  const cb3 = await (await page.$(`.ib-item[data-id="${cardId}"]`)).boundingBox();
  await page.mouse.move(endH.x + endH.width / 2, endH.y + endH.height / 2); await page.mouse.down();
  await page.mouse.move(cb3.x + cb3.width / 2, cb3.y + cb3.height / 2, { steps: 8 }); await page.mouse.up();
  cn = await page.evaluate(() => T.plugin.view().canvas.board.connectors.at(-1));
    ok(cn.to.item === cardId && cn.to.fx === undefined, 'Letting go in the middle of an item attaches on the best side automatically');
  // ===== editable connectors: bends =====
  const toScreen = (x, y) => page.evaluate(([x, y]) => { const c = T.plugin.view().canvas; const r = c.el.getBoundingClientRect(); return [r.left + c.panX + x * c.zoom, r.top + c.panY + y * c.zoom]; }, [x, y]);
  const cid = await page.evaluate(([a, b]) => { const c = T.plugin.view().canvas; const A = c.item(a), B = c.item(b); A.x = 100; A.y = 100; B.x = 600; B.y = 100; const k = c.board.connectors.at(-1); k.route = 'elbow'; delete k.from.fx; delete k.from.fy; delete k.to.fx; delete k.to.fy; delete k.points; c.board.grid.snap = false; c.selected.clear(); c.selectedConn = k.id; c.commit(); return k.id; }, [taskId, cardId]);
  await sleep(100);
  let dd = await page.getAttribute('.ib-conn-line', 'd');
  ok(new Set(dd.match(/-?[\d.]+/g).filter((_, i) => i % 2 === 1)).size === 1, 'Stepped line between items at the same height starts flat: ' + dd);
  ok(await page.$$eval('.ib-conn-add', e => e.length) === 1, 'A selected line shows a + handle for adding a bend');
  const addB = await (await page.$('.ib-conn-add')).boundingBox();
  const [tx, ty] = await toScreen(390, 400);
  await page.mouse.move(addB.x + addB.width / 2, addB.y + addB.height / 2); await page.mouse.down();
  await page.mouse.move(tx, ty, { steps: 10 }); await page.mouse.up();
  let kc = await page.evaluate((id) => T.plugin.view().canvas.conn(id), cid);
  ok(kc.points?.length === 1 && Math.abs(kc.points[0].x - 390) < 2 && Math.abs(kc.points[0].y - 400) < 2, 'Dragging the + adds a bend where you let go: ' + JSON.stringify(kc.points));
  dd = await page.getAttribute('.ib-conn-line', 'd');
  const ys = dd.match(/-?[\d.]+/g).map(Number).filter((_, i) => i % 2 === 1);
  ok(Math.max(...ys) >= 399 && /^M [\d.]+ [\d.]+( L [\d.]+ [\d.]+)+$/.test(dd), 'The stepped line now steps down through the bend and back up: ' + dd);
  await page.screenshot({ path: out + '/11-stepped.png' });
  // drag the node somewhere else
  const nb = await (await page.$('.ib-conn-node')).boundingBox();
  const [ux, uy] = await toScreen(390, 300);
  await page.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2); await page.mouse.down(); await page.mouse.move(ux, uy, { steps: 8 }); await page.mouse.up();
  kc = await page.evaluate((id) => T.plugin.view().canvas.conn(id), cid);
  ok(Math.abs(kc.points[0].y - 300) < 2, 'Dragging a node moves the bend');
  // double-click the line to add another
  await page.evaluate((id) => { const c = T.plugin.view().canvas; c.addBend(c.conn(id), { x: 500, y: 300 }); }, cid);
  const lineEl = await page.$('.ib-conn-hit');
  const before2 = (await page.evaluate((id) => T.plugin.view().canvas.conn(id).points.length, cid));
  const [hx, hy] = await toScreen(440, 300);
  await page.mouse.dblclick(hx, hy);
  kc = await page.evaluate((id) => T.plugin.view().canvas.conn(id), cid);
  ok(before2 === 2 && kc.points.length === 3 && kc.points[1].x > kc.points[0].x && kc.points[1].x < kc.points[2].x, 'Double-clicking the line adds a node in the right place along it: ' + JSON.stringify(kc.points));
  // right-click a node > Remove node
  const n2 = await (await page.$('.ib-conn-node >> nth=1')).boundingBox();
  await page.mouse.click(n2.x + n2.width / 2, n2.y + n2.height / 2, { button: 'right' });
  ok(await page.evaluate(() => window.lastMenu.items.map(i => i.title).join('|')) === 'Remove node|Reset shape (remove all bends)', 'Right-click a node: Remove node / Reset shape');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Remove node').cb());
  ok(await page.evaluate((id) => T.plugin.view().canvas.conn(id).points.length, cid) === 2, 'Remove node takes that bend out');
  // curved passes smoothly through its nodes
  await page.evaluate((id) => { const c = T.plugin.view().canvas; const k = c.conn(id); k.route = 'curved'; k.points = [{ x: 390, y: 400 }]; c.commit(); }, cid);
  dd = await page.getAttribute('.ib-conn-line', 'd');
  ok(/C/.test(dd) && dd.includes('390.0 400.0'), 'A curved line passes through its node: ' + dd);
  await page.screenshot({ path: out + '/12-curved.png' });
  // moving both items carries the bends with them
  await page.evaluate(([a, b]) => { const c = T.plugin.view().canvas; c.selected = new Set([a, b]); c.selectedConn = null; c.render(); }, [taskId, cardId]);
  const tb2 = await (await page.$(`.ib-item[data-id="${taskId}"]`)).boundingBox();
  await page.mouse.move(tb2.x + 20, tb2.y + tb2.height - 10); await page.mouse.down(); await page.mouse.move(tb2.x + 20 + 50, tb2.y + tb2.height - 10 + 30, { steps: 6 }); await page.mouse.up();
  kc = await page.evaluate((id) => T.plugin.view().canvas.conn(id), cid);
  ok(kc.points[0].x > 400 && kc.points[0].y > 410, 'Moving both items moves the bends between them: ' + JSON.stringify(kc.points));
  // reset from the line menu
  await page.evaluate((id) => { const c = T.plugin.view().canvas; c['connMenu'](new MouseEvent('contextmenu', { clientX: 10, clientY: 10 }), c.conn(id)); }, cid);
  ok(await page.evaluate(() => window.lastMenu.items.some(i => i.title === 'Add a bend here')), 'Line menu offers Add a bend here');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Reset shape (remove all bends)').cb());
  ok(await page.evaluate((id) => !T.plugin.view().canvas.conn(id).points, cid), 'Reset shape removes all bends');
  await page.click('.ib-tab:has-text("Lathe projects")'); await sleep(150);

  // ===== post-it picture fits the top third =====
  await page.click('.ib-tab:has-text("Woodwork")'); await sleep(200);
  const fitInfo = await page.evaluate(() => { const c = T.plugin.view().canvas; const it = c.board.items.find(i => i.notePath === 'Ideas/Steam engine.md'); it.w = 170; it.h = 240; it.image.mode = 'note'; c.commit(); const el = document.querySelector(`.ib-item[data-id="${it.id}"]`); const img = el.querySelector('.ib-pic img').getBoundingClientRect(); const box = el.getBoundingClientRect(); return { id: it.id, ih: img.height / c.zoom, iw: img.width / c.zoom, h: it.h, w: it.w, cx: (img.left + img.width / 2 - box.left) / c.zoom }; });
  await sleep(100);
  ok(fitInfo.ih <= fitInfo.h / 3 + 1 && fitInfo.ih >= fitInfo.h / 3 - 12 && fitInfo.iw <= fitInfo.w && Math.abs(fitInfo.cx - fitInfo.w / 2) < 3, `Post-it picture fits in the top third, centred (${Math.round(fitInfo.iw)}×${Math.round(fitInfo.ih)} on a ${fitInfo.w}×${fitInfo.h} post-it)`);
  await page.click(`.ib-item[data-id="${fitInfo.id}"] .ib-title`, { button: 'right' });
  await page.evaluate(() => window.lastMenu.items.find(i => i.title.startsWith('Adjust picture')).cb());
  const man = await page.evaluate((id) => T.plugin.view().canvas.item(id).image, fitInfo.id);
  ok(man.manual === true && Math.abs(man.w - fitInfo.iw) < 3, 'Adjust picture starts from the fitted size, then you can move/resize it freely');
  await page.click(`.ib-item[data-id="${fitInfo.id}"] .ib-title`, { button: 'right' });
  ok(await page.evaluate(() => window.lastMenu.items.some(i => i.title === 'Fit picture to the top third')), 'Right-click offers Fit picture to the top third to go back');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Fit picture to the top third').cb());
  await page.keyboard.press('Escape');
  await page.screenshot({ path: out + '/13-picture-third.png' });
  await page.click('.ib-tab:has-text("Lathe projects")'); await sleep(150);

  // ===== every item type has delete / rotate / resize handles =====
  await page.click('.ib-tab:has-text("Everything")'); await sleep(200);
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.board.items.forEach((o, i) => { o.x = 60 + (i % 4) * 360; o.y = 60 + Math.floor(i / 4) * 300; o.rotation = 0; }); c.selected.clear(); c.selectedConn = null; c.commit(); c.fitAll(); });
  await sleep(100);
  const handleReport = await page.evaluate(() => {
    const c = T.plugin.view().canvas; const out = {};
    for (const it of c.board.items) {
      c.selected = new Set([it.id]); c.selectedConn = null; c.render();
      const el = document.querySelector(`.ib-item[data-id="${it.id}"]`);
      out[it.type + (it.type === 'shape' ? ':' + it.shape : '')] = ['delete', 'rotate', 'resize'].map(r => { const h = el.querySelector(`[data-role="${r}"]`); if (!h) return 0; const b = h.getBoundingClientRect(); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return h.contains(hit) ? 1 : 0; }).join('');
    }
    return out;
  });
  ok(Object.values(handleReport).every(v => v === '111') && Object.keys(handleReport).length >= 9, 'Every item type shows working delete, rotate and resize handles: ' + JSON.stringify(handleReport));
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.selected = new Set([c.board.items.find(i => i.type === 'video').id]); c.render(); });
  await page.screenshot({ path: out + '/14-handles.png' });
  // rotate and resize a photo with its handles
  const ph = await page.evaluate(() => { const c = T.plugin.view().canvas; const it = c.board.items.find(i => i.type === 'photo'); c.selected = new Set([it.id]); c.render(); return { id: it.id, w: it.w }; });
  await page.click(`.ib-item[data-id="${ph.id}"] .ib-h-rot`);
  const rs = await (await page.$(`.ib-item[data-id="${ph.id}"] .ib-h-size`)).boundingBox();
  await page.mouse.move(rs.x + rs.width / 2, rs.y + rs.height / 2); await page.mouse.down(); await page.mouse.move(rs.x + 60, rs.y + 10, { steps: 5 }); await page.mouse.up();
  const ph2 = await page.evaluate((id) => T.plugin.view().canvas.item(id), ph.id);
  ok(ph2.rotation === 90 && ph2.w !== ph.w, 'A photo can be rotated and resized with its handles');
  // a line has its own delete button
  const nConn = await page.evaluate(() => { const c = T.plugin.view().canvas; c.selected.clear(); c.selectedConn = c.board.connectors[0].id; c.render(); return c.board.connectors.length; });
  await page.click('.ib-conn-del');
  ok(await page.evaluate(() => T.plugin.view().canvas.board.connectors.length) === nConn - 1, 'A selected line or arrow has a bin button that deletes it');
  await page.keyboard.press('Meta+z');
  await page.click('.ib-tab:has-text("Lathe projects")'); await sleep(150);

  // ===== picture size for new post-its (toolbar) =====
  await page.click('.ib-tab:has-text("Lathe projects")'); await sleep(150);
  ok(await page.$('.ib-toolbar .ib-tool-select') !== null && (await page.$eval('.ib-toolbar .ib-tool-num', e => e.style.display)) === 'none', 'Toolbar has a picture-size choice next to New size (⅓ of height by default, no number shown)');
  const imgSize = async (by, size) => {
    await page.selectOption('.ib-toolbar .ib-tool-select', by);
    if (size) { await page.fill('.ib-toolbar .ib-tool-num', String(size)); await page.press('.ib-toolbar .ib-tool-num', 'Enter'); }
    return page.evaluate(() => { const c = T.plugin.view().canvas; const p = c.addPostItAt(600, 300, null); p.notePath = 'Ideas/Rotary table plate.md'; p.w = 200; p.h = 240; c.commit(); const img = document.querySelector(`.ib-item[data-id="${p.id}"] .ib-pic img`).getBoundingClientRect(); const r = { w: Math.round(img.width / c.zoom), h: Math.round(img.height / c.zoom), fit: p.image.fitBy, size: p.image.fitSize }; c.deleteItems([p.id]); return r; });
  };
  let sz = await imgSize('height', 100);
  ok(sz.fit === 'height' && Math.abs(sz.h - 100) <= 1, 'Picture height 100 px: new post-it picture is 100 px tall: ' + JSON.stringify(sz));
  sz = await imgSize('width', 150);
  ok(sz.fit === 'width' && Math.abs(sz.w - 150) <= 1 && Math.abs(sz.h - 90) <= 1, 'Picture width 150 px: new post-it picture is 150 px wide, shape kept: ' + JSON.stringify(sz));
  ok(await page.evaluate(() => JSON.stringify(T.plugin.settings.picFit)) === '{"by":"width","size":150}', 'The picture-size choice is saved');
  await page.screenshot({ path: out + '/16-picsize.png' });
  sz = await imgSize('third');
  ok(sz.fit === 'third' && Math.abs(sz.h - 72) <= 1, 'Back to ⅓ of height works too: ' + JSON.stringify(sz));

  // ===== Link to note: folder browser for a big vault =====
  await page.click('.ib-tab:has-text("Lathe projects")'); await sleep(150);
  // fresh install: no personal folders are starred, a hint shows instead
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('postit', 500, 300); });
  await page.waitForSelector('.ib-notebrowser');
  ok(await page.evaluate(() => T.plugin.settings.noteFolders.favourites.length === 0) && /Click ☆/.test(await page.textContent('.ib-nb-side')), 'New users start with no favourite folders and a hint how to add them');
  await page.click('.ib-notebrowser-wrap .modal-close-button').catch(() => page.evaluate(() => document.querySelectorAll('.ib-notebrowser-wrap').forEach(m => m.remove()))); await sleep(150);
  // existing users keep the favourites they already have
  await page.evaluate(() => { T.plugin.settings.noteFolders.favourites = ['To make', 'Programming', 'To learn']; T.plugin.settings.noteFolders.seeded = true; });
  let t0 = Date.now();
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('postit', 500, 300); });
  await page.waitForSelector('.ib-notebrowser');
  const openMs = Date.now() - t0;
  const favs = await page.$$eval('.ib-nb-side .ib-nb-folder', e => e.map(x => x.getAttribute('aria-label')).slice(0, 3));
  ok(JSON.stringify(favs) === JSON.stringify(['To make', 'Programming', 'To learn']), 'Existing favourite folders are kept: ' + favs.join(', '));
  ok(openMs < 1500, `The Link to note window opens quickly on a ${await page.evaluate(() => window.bigCount)}-note vault (${openMs} ms)`);
  ok(/Showing 300 of \d{4}/.test(await page.textContent('.ib-nb-more')), 'Whole vault shows the first 300 notes and says how many there are');
  await page.click('.ib-nb-side .ib-nb-folder[aria-label="To make"]');
  let names = await page.$$eval('.ib-nb-note', e => e.map(x => x.dataset.path));
  ok(names.length > 0 && names.every(p => p.startsWith('To make/')) && /750 notes|Showing 300 of 750/.test(await page.textContent('.ib-nb-more')), 'Clicking a favourite shows only that folder\'s notes (750)');
  t0 = Date.now();
  await page.fill('.ib-nb-search', 'stirling');
  const searchMs = Date.now() - t0;
  names = await page.$$eval('.ib-nb-note', e => e.map(x => x.dataset.path));
  ok(names.length === 1 && /Stirling engine/.test(names[0]), `Searching only looks inside the chosen folder (${searchMs} ms): ` + names.join());
  await page.fill('.ib-nb-search', '');
  // tree: open Programming > Group 2
  await page.click('.ib-nb-crumb:has-text("Whole vault")');
  ok(await page.$$eval('.ib-nb-tree .ib-nb-folder', e => e.length) >= 9, 'Folder tree lists the top-level folders');
  const prog = await page.$('.ib-nb-tree .ib-nb-folder[aria-label="Programming"] .ib-nb-twisty');
  await prog.click();
  await page.click('.ib-nb-tree .ib-nb-folder[aria-label="Programming/Group 2"]');
  ok((await page.textContent('.ib-nb-crumbs')).replace(/\s+/g, '').includes('Programming›Group2'), 'Opening a subfolder in the tree shows the path at the top');
  names = await page.$$eval('.ib-nb-note', e => e.map(x => x.dataset.path));
  ok(names.length === 50 && names.every(p => p.startsWith('Programming/Group 2/')), 'Subfolder shows its 50 notes');
  await page.click('.ib-nb-star');
  ok(await page.evaluate(() => T.plugin.settings.noteFolders.favourites.includes('Programming/Group 2')), 'The star adds the current folder to favourites (saved)');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await sleep(300);
  const linked = await page.evaluate(() => T.plugin.view().canvas.board.items.at(-1).notePath);
  ok(/^Programming\/Group 2\//.test(linked), 'Arrow keys and Enter pick a note: ' + linked);
  if (await page.$('.ib-picchoice-opt')) await page.click('.ib-picchoice-opt:has-text("No picture")');
  // reopens where you left off
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('postit', 700, 300); });
  await page.waitForSelector('.ib-notebrowser');
  ok((await page.textContent('.ib-nb-crumbs')).includes('Group 2') && await page.$('.ib-nb-side .ib-nb-sec:has-text("Recent folders")') !== null, 'Next time it opens in the last folder used, with recent folders listed');
  await page.screenshot({ path: out + '/15-notebrowser.png' });
  await page.keyboard.press('Escape');
  await page.evaluate(() => { document.querySelectorAll('.modal').forEach(m => m.remove()); const c = T.plugin.view().canvas; c.deleteItems(c.board.items.slice(-2).map(i => i.id)); });

  // Obsidian's floating status bar must not cover ours
  await page.click('.ib-tab:has-text("Lathe projects")'); await sleep(100);
  await page.evaluate(() => { const sb = document.body.createDiv({ cls: 'status-bar' }); Object.assign(sb.style, { position: 'fixed', right: '0px', bottom: '0px', width: '500px', height: '24px', background: 'rgba(200,0,0,0.3)' }); window.dispatchEvent(new Event('resize')); T.plugin.view().selectionChanged(); });
  await sleep(200);
  const pr = await page.evaluate(() => { const lines = [...document.querySelectorAll('.ib-st-line')]; const sb = document.querySelector('.status-bar').getBoundingClientRect(); return lines.map(l => { const r = l.getBoundingClientRect(); const kids = [...l.children]; const right = Math.max(...kids.map(k => k.getBoundingClientRect().right)); const covered = sb.top < r.bottom && sb.bottom > r.top; return { pad: parseInt(l.style.paddingRight), covered, ok: !covered || right <= sb.left || l.scrollWidth > l.clientWidth }; }); });
  ok(pr.length === 2 && pr.every(p => p.ok) && pr.some(p => p.covered && p.pad >= 500) && pr.some(p => !p.covered && p.pad < 20), "Two-line status bar: only the line Obsidian's bar covers leaves room for it " + JSON.stringify(pr));
  // selection details on the top line
  const pid = await page.evaluate(() => { const c = T.plugin.view().canvas; const it = c.board.items[0]; it.style.outlineWidth = 2; it.style.outlineType = 'dashed'; c.selected = new Set([it.id]); c.commit(); return it.id; });
  await sleep(100);
  const topTxt = await page.textContent('.ib-st-sel');
  const vals = await page.$$eval('.ib-st-sel .ib-st-num', e => e.map(x => x.value));
  ok(/Post-it/.test(topTxt) && /Fill/.test(topTxt) && /#FFF7A8/i.test(topTxt) && /2px Dash/.test(topTxt) && /Font/.test(topTxt) && vals.length === 4, 'Top line shows type, W×H, X, Y, fill, line colour, thickness and type: ' + topTxt.replace(/\s+/g, ' ') + ' [' + vals.join(',') + ']');
  await page.fill('.ib-st-sel .ib-st-num >> nth=0', '260'); await page.press('.ib-st-sel .ib-st-num >> nth=0', 'Enter');
  await page.fill('.ib-st-sel .ib-st-num >> nth=2', '100'); await page.press('.ib-st-sel .ib-st-num >> nth=2', 'Enter');
  ok(await page.evaluate((id) => { const it = T.plugin.view().canvas.item(id); return it.w === 260 && it.x === 100; }, pid), 'Typing a width or X in the status bar changes the item');
  await page.screenshot({ path: out + '/07-statusbar.png' });
  // colour swatches
  await page.evaluate(() => T.plugin.view().canvas.openStyle(T.plugin.view().canvas.selectedItems()));
  await page.click('.modal .setting-item[data-name="Fill colour"] button');
  ok(await page.$$eval('.ib-colour-pop .ib-colour-swatch', e => e.length) === 12, 'Colour pop-up shows 12 swatches');
  await page.screenshot({ path: out + '/08-swatches.png' });
  await page.click('.ib-colour-pop .ib-colour-swatch >> nth=6');
  await sleep(350);
  ok(await page.evaluate((id) => T.plugin.view().canvas.item(id).style.fill, pid) === '#a8d8ff' && !(await page.$('.ib-colour-pop')), 'Clicking a swatch applies that colour and closes');
  await page.click('.modal .setting-item[data-name="Outline colour"] button');
  await page.click('.ib-colour-pop .ib-colour-swatch >> nth=0', { button: 'right' });
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Set to current colour').cb());
  ok(await page.evaluate(() => T.plugin.settings.swatches[0]) === await page.evaluate((id) => T.plugin.view().canvas.item(id).style.outline.toLowerCase(), pid) && await page.evaluate(() => T.plugin.data.swatches.length === 12), 'Right-click › Set to current colour stores it in that square, and it is saved');
  // double-click a swatch to set it from the colour picker
  await page.dblclick('.ib-colour-pop .ib-colour-swatch >> nth=11');
  await sleep(350);
  ok(await page.$('.ib-colour-pop input.ib-colour-input:not(.x)') !== null && !!(await page.$('.ib-colour-pop')), 'Double-clicking a swatch opens the colour picker for that square (pop-up stays open)');
  await page.evaluate(() => { const ins = document.querySelectorAll('.ib-colour-pop input[type=color]'); const ed = ins[ins.length - 1]; ed.value = '#123456'; ed.dispatchEvent(new Event('change')); });
  ok(await page.evaluate(() => T.plugin.settings.swatches[11]) === '#123456' && await page.$eval('.ib-colour-pop .ib-colour-swatch >> nth=11', e => e.style.background).then(b => /18, 52, 86/.test(b)), 'Choosing a colour in the picker stores it in that square');
  await page.click('.ib-colour-pop .ib-colour-swatch >> nth=11', { button: 'right' });
  ok(await page.evaluate(() => window.lastMenu.items.some(i => i.title === 'Edit colour…')), 'Right-click on a swatch also offers Edit colour…');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelectorAll('.modal').forEach(m => m.remove()));
  // size of new items
  ok(/New 170×140 px/.test(await page.textContent('.ib-toolbar')), 'Toolbar shows the size for new items (170×140)');
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('shape:square', 600, 400); });
  let sq = await page.evaluate(() => { const it = T.plugin.view().canvas.board.items.at(-1); return it.w + 'x' + it.h; });
  ok(sq === '170x140', 'A new item comes in at 170 × 140: ' + sq);
  await page.click('.ib-tool:has-text("New 170")');
  await page.fill('.modal input >> nth=0', '200'); await page.fill('.modal input >> nth=1', '150');
  await page.click('.modal button:has-text("Save")');
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('shape:diamond', 900, 400); });
  sq = await page.evaluate(() => { const b = T.plugin.view().canvas.board.items; return b.at(-2).w + 'x' + b.at(-2).h + ' then ' + b.at(-1).w + 'x' + b.at(-1).h; });
  ok(sq === '170x140 then 200x150' && /New 200×150 px/.test(await page.textContent('.ib-toolbar')), 'Changing the size from the toolbar affects only new items: ' + sq);
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.deleteItems(c.board.items.slice(-2).map(i => i.id)); });

  // undo / redo by keyboard even when the board has lost focus; neutral wording
  await page.evaluate(() => document.querySelectorAll('.modal').forEach(m => m.remove()));
  const nBefore = (await all()).length;
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('shape:heart', 700, 300); });
  ok((await all()).length === nBefore + 1, 'Added a heart to undo');
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  ok(await page.evaluate(() => !T.plugin.view().canvas.el.contains(document.activeElement)), 'Board does not have keyboard focus (as after a pop-up closes)');
  await page.keyboard.press('Meta+z'); await sleep(100);
  ok((await all()).length === nBefore, 'Cmd+Z undoes even without board focus');
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await page.keyboard.press('Meta+Shift+z'); await sleep(100);
  ok((await all()).length === nBefore + 1 && (await all()).at(-1).shape === 'heart', 'Shift+Cmd+Z redoes it');
  await page.keyboard.press('Meta+z'); await page.keyboard.press('Meta+z'); await sleep(100);
  ok(!(await all()).some(i => i.shape === 'heart'), 'Several undos in a row work');
  await page.keyboard.press('Meta+Shift+z'); await page.keyboard.press('Meta+Shift+z'); await sleep(50);
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.deleteItems(c.board.items.filter(i => i.shape === 'heart').map(i => i.id)); });
  // typing in a status-bar box must not undo the board
  const nNow = (await all()).length;
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('shape:circle', 700, 300); });
  await page.focus('.ib-status input'); await page.keyboard.press('Meta+z'); await sleep(80);
  ok((await all()).length === nNow + 1, 'Cmd+Z inside a text box is left to the text box');
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.deleteItems([c.board.items.at(-1).id]); });
  ok(/Undo \(Cmd\+Z\)/.test(await page.$eval('.ib-toolbar .ib-tool', e => e.getAttribute('aria-label'))), 'Undo button says Cmd+Z on a Mac');
  await dropKind('photo', 1050, 150);
  const pch = await page.$$eval('.modal .ib-media-choice', e => e.map(x => x.textContent));
  ok(pch.some(t => /From Finder…/.test(t) && /on your computer/.test(t)) && !pch.some(t => /your Mac/.test(t)), 'Photo choices say "your computer", not "your Mac": ' + pch.join(' | '));
  await page.evaluate(() => document.querySelectorAll('.modal').forEach(m => m.remove()));
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.deleteItems([c.board.items.at(-1).id]); });
  // sketch: Cmd+Z undoes the last stroke
  await dropKind('sketch', 1050, 450); await sleep(100);
  const scv = await (await page.$('.ib-sketch-modal canvas')).boundingBox();
  const ink = () => page.evaluate(() => { const c = document.querySelector('.ib-sketch-modal canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n; });
  await page.mouse.move(scv.x + 20, scv.y + 20); await page.mouse.down(); await page.mouse.move(scv.x + 120, scv.y + 80, { steps: 6 }); await page.mouse.up();
  const inked = await ink();
  await page.keyboard.press('Meta+z'); await sleep(50);
  ok(inked > 50 && (await ink()) === 0, `Cmd+Z in the sketch undoes the last stroke (${inked} -> ${await ink()})`);
  ok((await all()).length >= 1 && await page.$('.ib-sketch-modal') !== null, 'Sketch Cmd+Z does not undo the board behind it');
  await page.click('.ib-sketch-foot button:has-text("Cancel")');
  await page.evaluate(() => { const c = T.plugin.view().canvas; const l = c.board.items.at(-1); if (l.type === 'sketch') c.deleteItems([l.id]); });

  const tabBgs = await page.$$eval('.ib-tab[data-board]', ts => ts.map(t => getComputedStyle(t).backgroundColor));
  ok(tabBgs.length >= 2 && new Set(tabBgs).size >= 2, 'With several boards open, each tab shows its own board\'s colour: ' + tabBgs.join(' | '));
  await page.screenshot({ path: out + '/20-coloured-tabs.png', clip: { x: 0, y: 0, width: 1000, height: 90 } });
  // board files are named after their boards
  await page.evaluate(() => T.plugin.store.flush());
  const bf = await page.evaluate(() => [...T.app.vault.files.keys()].filter(k => k.startsWith('Ideas Board/') && k.endsWith('.json')).sort());
  ok(JSON.stringify(bf) === JSON.stringify(['Ideas Board/Everything.board.json', 'Ideas Board/Lathe projects.board.json', 'Ideas Board/Old board.board.json', 'Ideas Board/Woodwork ideas.board.json']), 'Board files are named after their boards (old "board-…" files renamed, renamed boards follow): ' + bf.join(', '));
  await page.evaluate(async () => { await T.plugin.store.create('Lathe projects'); await T.plugin.store.flush(); });
  ok(await page.evaluate(() => T.app.vault.files.has('Ideas Board/Lathe projects 2.board.json')), 'Two boards with the same name get "2" added to the file name');
  {
  // ===== group containers =====
  await page.evaluate(async () => { const b = await T.plugin.store.create('Groups test', '#eeeeee'); T.plugin.view().openBoard(b.id); });
  await sleep(200);
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.setZoom(1); c.panX = 20; c.panY = 20; c.render(); });
  const scr = (x, y) => page.evaluate(([x, y]) => { const c = T.plugin.view().canvas; const r = c.el.getBoundingClientRect(); return { x: r.left + c.panX + x * c.zoom, y: r.top + c.panY + y * c.zoom }; }, [x, y]);
  const gitems = () => page.evaluate(() => T.plugin.view().canvas.board.items.map(i => JSON.parse(JSON.stringify(i))));
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('shape:circle', 150, 150); c.addFromPalette('shape:square', 330, 200); c.addFromPalette('task', 700, 400); });
  let its = await gitems();
  const [circ, sq, task] = its;
  await page.evaluate(([a, b]) => { const c = T.plugin.view().canvas; c.selected = new Set([a, b]); c.render(); }, [circ.id, sq.id]);
  await page.dblclick('.ib-pal-tile:has-text("Group")');
  its = await gitems();
  let grp = its.find(i => i.type === 'group');
  const bx = (ids) => { const m = its.filter(i => ids.includes(i.id)); const x1 = Math.min(...m.map(i => i.x)), y1 = Math.min(...m.map(i => i.y)); return { x: x1, y: y1, x2: Math.max(...m.map(i => i.x + i.w)), y2: Math.max(...m.map(i => i.y + i.h)) }; };
  let b0 = bx([circ.id, sq.id]);
  ok(!!grp && grp.members.length === 2 && grp.x === b0.x - 20 && grp.y === b0.y - 20 && grp.x + grp.w === b0.x2 + 20 && grp.y + grp.h === b0.y2 + 20, 'Adding a Group with items selected draws it round them with 20 px padding: ' + JSON.stringify(grp && { x: grp.x, y: grp.y, w: grp.w, h: grp.h }));
  ok(grp.style.outlineWidth === 3 && grp.radius === 18 && grp.items === undefined, 'New group uses the default border (3 px, rounded 18 px)');
  await page.screenshot({ path: out + '/30-group.png' });
  // move a member inside the group: the group follows
  let p1 = await scr(sq.x + sq.w / 2, sq.y + sq.h / 2);
  await page.mouse.move(p1.x, p1.y); await page.mouse.down(); await page.mouse.move(p1.x + 60, p1.y + 40, { steps: 6 }); await page.mouse.up(); await sleep(100);
  its = await gitems(); grp = its.find(i => i.type === 'group'); b0 = bx([circ.id, sq.id]);
  ok(grp.members.length === 2 && grp.x + grp.w === b0.x2 + 20 && grp.y + grp.h === b0.y2 + 20, 'Moving an item inside the group resizes the group to fit');
  // drag the group by its border: everything moves together and keeps its spacing
  const before = Object.fromEntries(its.map(i => [i.id, { x: i.x, y: i.y, w: i.w, h: i.h }]));
  p1 = await scr(grp.x + 1, grp.y + grp.h / 2);
  await page.mouse.click(p1.x, p1.y); await sleep(50);
  ok(await page.evaluate((g) => T.plugin.view().canvas.selected.has(g), grp.id), 'Clicking the group border selects the group');
  await page.mouse.move(p1.x, p1.y); await page.mouse.down(); await page.mouse.move(p1.x + 100, p1.y + 50, { steps: 8 }); await page.mouse.up(); await sleep(100);
  its = await gitems();
  const moved = [grp.id, circ.id, sq.id].map(id => { const a = before[id], b = its.find(i => i.id === id); return [b.x - a.x, b.y - a.y, b.w - a.w, b.h - a.h].join(','); });
  ok(new Set(moved).size === 1 && moved[0] === '100,50,0,0', 'Dragging the group moves it and its items together, same size and spacing: ' + moved.join(' | '));
  grp = its.find(i => i.type === 'group');
  // clicking inside the group (not on the border) doesn't grab it
  p1 = await scr(grp.x + grp.w - 15, grp.y + 12);
  await page.mouse.click(p1.x, p1.y); await sleep(50);
  ok(await page.evaluate(() => T.plugin.view().canvas.selected.size === 0), 'Clicking empty space inside a group behaves like the board (nothing selected)');
  // drag the task into the group: it joins
  const t1 = its.find(i => i.id === task.id);
  p1 = await scr(t1.x + 20, t1.y + 10);
  const tgt = await scr(grp.x + grp.w - 40, grp.y + grp.h - 30);
  await page.mouse.move(p1.x, p1.y); await page.mouse.down(); await page.mouse.move(tgt.x - t1.w / 2 + 20, tgt.y - t1.h / 2 + 10, { steps: 10 });
  ok(await page.$eval(`.ib-item[data-id="${grp.id}"]`, e => e.classList.contains('is-group-target')), 'The group lights up when an item is about to be dropped in it');
  await page.mouse.up(); await sleep(100);
  its = await gitems(); grp = its.find(i => i.type === 'group');
  ok(grp.members.includes(task.id) && grp.members.length === 3, 'Dropping an item inside a group adds it, and the group grows to fit');
  // drag it back out far away: it leaves, group shrinks
  const t2 = its.find(i => i.id === task.id);
  p1 = await scr(t2.x + 20, t2.y + 10);
  await page.mouse.move(p1.x, p1.y); await page.mouse.down(); await page.mouse.move(p1.x + 500, p1.y + 250, { steps: 10 }); await page.mouse.up(); await sleep(100);
  its = await gitems(); grp = its.find(i => i.type === 'group'); b0 = bx([circ.id, sq.id]);
  ok(!grp.members.includes(task.id) && grp.x + grp.w === b0.x2 + 20, 'Dragging an item out of the group removes it, and the group shrinks back');
  // right-click menu on the group
  p1 = await scr(grp.x + 1, grp.y + grp.h / 2);
  await page.mouse.click(p1.x, p1.y, { button: 'right' });
  const gm = await page.evaluate(() => window.lastMenu.items.map(i => i.title));
  ok(['Line colour…', 'Thickness: 5 px', 'Ungroup (remove the border, keep the items)'].every(t => gm.includes(t)) && gm.some(t => t.startsWith('Line type:')) && gm.some(t => t.startsWith('Padding:')) && gm.some(t => t.startsWith('Corner rounding:')), 'Group right-click menu has line colour, type, thickness, padding, corners and ungroup');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Thickness: 5 px').cb());
  await page.mouse.click(p1.x, p1.y, { button: 'right' });
  await page.evaluate(() => window.lastMenu.items.find(i => i.title.startsWith('Line type:')).cb());
  await page.click('.ib-linetype-pop .ib-linetype-opt[data-type="longdashdot"]');
  grp = (await gitems()).find(i => i.type === 'group');
  ok(grp.style.outlineWidth === 5 && grp.style.outlineType === 'longdashdot' && await page.$eval(`.ib-item[data-id="${grp.id}"] .ib-group-line`, e => e.getAttribute('stroke-dasharray') !== ''), 'Border thickness and line type change from the menu');
  await page.mouse.click(p1.x, p1.y, { button: 'right' });
  await page.evaluate(() => window.lastMenu.items.find(i => i.title.startsWith('Padding:')).cb());
  await page.fill('.modal input[type=number]', '40'); await page.click('.modal button:has-text("Apply")'); await sleep(50);
  its = await gitems(); grp = its.find(i => i.type === 'group'); b0 = bx([circ.id, sq.id]);
  ok(grp.padding === 40 && grp.x === b0.x - 40, 'Changing the padding refits the group: ' + grp.padding);
  // undo / delete keeps items
  p1 = await scr(grp.x + 1, grp.y + grp.h / 2);
  await page.mouse.click(p1.x, p1.y);
  await page.keyboard.press('Delete'); await sleep(50);
  its = await gitems();
  ok(!its.some(i => i.type === 'group') && its.some(i => i.id === circ.id) && its.some(i => i.id === sq.id), 'Deleting a group removes just the border; the items stay');
  await page.keyboard.press('Meta+z'); await sleep(50);
  ok((await gitems()).some(i => i.type === 'group' && i.members.length === 2), 'Undo brings the group back with its items');
  // Cmd+G groups the selection; an empty group dropped from the palette collects items
  await page.evaluate((id) => { const c = T.plugin.view().canvas; c.selected = new Set([id]); c.render(); c.el.focus(); }, task.id);
  await page.keyboard.press('Meta+g'); await sleep(50);
  its = await gitems();
  ok(its.filter(i => i.type === 'group').length === 2 && its.some(i => i.type === 'group' && i.members.includes(task.id)), 'Cmd+G puts the selected items in a new group');
  await page.evaluate(() => { const c = T.plugin.view().canvas; c.selected.clear(); c.addFromPalette('group', 900, 150); });
  let eg = (await gitems()).filter(i => i.type === 'group').at(-1);
  eg = (await gitems()).find(i => i.type === 'group' && i.members.length === 0);
  ok(!!eg && eg.w === 320 && eg.h === 220, 'An empty group can be dropped from the palette');
  await page.evaluate(([x, y]) => { const c = T.plugin.view().canvas; c.addFromPalette('shape:star', x, y); }, [eg.x + eg.w / 2, eg.y + eg.h / 2]);
  eg = (await gitems()).find(i => i.id === eg.id);
  ok(eg.members.length === 1, 'A new item dropped inside an empty group joins it');
  // copy / paste a group brings its items
  const nBefore2 = (await gitems()).length;
  await page.evaluate((id) => { const c = T.plugin.view().canvas; c.selected = new Set([id]); c.copy(false); c.paste({ x: 900, y: 600 }); }, eg.id);
  its = await gitems();
  const pg = its.filter(i => i.type === 'group').at(-1);
  ok(its.length === nBefore2 + 2 && pg.members.length === 1 && pg.members[0] !== eg.members[0], 'Copying a group copies the items in it, and the copy holds the copies');
  // right-click colour options on an item
  await page.evaluate((id) => { const c = T.plugin.view().canvas; c.selected = new Set([id]); c.render(); }, circ.id);
  const cc = (await gitems()).find(i => i.id === circ.id);
  p1 = await scr(cc.x + cc.w / 2, cc.y + cc.h / 2);
  await page.mouse.click(p1.x, p1.y, { button: 'right' });
  const im = await page.evaluate(() => window.lastMenu.items.map(i => i.title));
  ok(['Fill colour…', 'Line colour…', 'Text colour…'].every(t => im.includes(t)), 'Right-click on an item offers Fill, Line and Text colour');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Fill colour…').cb());
  await page.click('.ib-colour-pop .ib-colour-swatch >> nth=7'); await sleep(350);
  ok((await gitems()).find(i => i.id === circ.id).style.fill === await page.evaluate(() => T.plugin.settings.swatches[7]), 'Fill colour from the right-click menu is applied');
  // right-click Font… on the selected item
  await page.mouse.click(p1.x, p1.y, { button: 'right' });
  ok(await page.evaluate(() => window.lastMenu.items.some(i => i.title === 'Font…')), 'Right-click on an item with text offers Font…');
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Font…').cb());
  ok(await page.evaluate(() => window.lastModal.titleEl.textContent === 'Font'), 'Font… opens the Font pop-up');
  await page.screenshot({ path: out + '/37-font-popup.png' });
  await page.selectOption('.modal >> select', 'Georgia');
  await page.click('.modal input[type=checkbox] >> nth=0');
  await page.click('.modal input[type=checkbox] >> nth=2');
  await page.evaluate(() => { const r = document.querySelector('.modal input[type=range]'); r.value = '22'; r.dispatchEvent(new Event('input')); });
  let fst = (await gitems()).find(i => i.id === circ.id).style;
  ok(fst.font === 'Georgia' && fst.bold && fst.underline && !fst.italic && fst.fontSize === 22, 'The Font pop-up sets font, size, bold and underline: ' + JSON.stringify([fst.font, fst.fontSize, fst.bold, fst.italic, fst.underline]));
  const deco = await page.evaluate((id) => { const el = document.querySelector(`.ib-item[data-id="${id}"]`); return el ? getComputedStyle(el).textDecorationLine + '|' + getComputedStyle(el).fontFamily : 'missing'; }, circ.id);
  ok(deco.startsWith('underline') && deco.includes('Georgia'), 'Underline and the font show on the board: ' + deco);
  await page.selectOption('.modal >> select', '__other__');
  await page.fill('.modal input.ib-font-other', 'My Font');
  ok((await gitems()).find(i => i.id === circ.id).style.font === 'My Font', 'Other… lets you type any font name');
  await page.click('.modal button:has-text("Use the default font")');
  fst = (await gitems()).find(i => i.id === circ.id).style;
  ok(fst.font === '' && !fst.bold && !fst.underline && fst.fontSize === 14, 'Use the default font puts back the font from settings');
  await page.click('.modal button:has-text("Done")');
  await page.evaluate(() => document.querySelectorAll('.modal').forEach(m => m.remove()));
  // right-click while typing in an item shows the font options
  await page.evaluate((id) => T.plugin.view().canvas.startEdit(id), circ.id); await sleep(100);
  await page.mouse.click(p1.x, p1.y, { button: 'right' });
  const tm = await page.evaluate(() => window.lastMenu.items.map(i => i.title));
  ok(['Font…', 'Bold', 'Italic', 'Underline'].every(t => tm.includes(t)), 'Right-click while editing text offers Font…, Bold, Italic and Underline: ' + tm.join(', '));
  await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Bold').cb());
  ok(await page.evaluate((id) => { const c = T.plugin.view().canvas; return c.item(id).style.bold && !c.editing; }, circ.id), 'Bold from the editing menu makes the text bold');
  await page.evaluate((id) => { const c = T.plugin.view().canvas; c.snapshot(); c.item(id).style.bold = false; c.commit(); }, circ.id);
  await page.screenshot({ path: out + '/31-groups.png' });

    // ===== colour schemes in settings =====
    await page.evaluate(() => { document.querySelectorAll('.modal').forEach(m => m.remove()); const t = T.plugin.settingTab; t.containerEl.className = 'ib-test-settings'; Object.assign(t.containerEl.style, { position: 'fixed', inset: '0', background: '#fff', overflow: 'auto', zIndex: 40, padding: '12px' }); document.body.appendChild(t.containerEl); t.display(); });
    const heads = await page.$$eval('.ib-test-settings .setting-item-heading', e => e.map(x => x.dataset.name));
    ok(['Colours of new boards', 'Colours of new post-its', 'Group borders'].every(h => heads.includes(h)), 'Settings have Colours of new boards, Colours of new post-its and Group borders: ' + heads.join(', '));
    ok(heads.includes('Text on new items'), 'Settings have a Text on new items section');
    const arIn = '.ib-test-settings .setting-item[data-name="Auto-arrange spacing for new boards"] input';
    ok(await page.$$eval(arIn, e => e.map(x => x.value).join()) === '40,40', 'Auto-arrange spacing in settings starts at 40 and 40');
    await page.fill(arIn + ' >> nth=0', '50'); await page.fill(arIn + ' >> nth=1', '60');
    ok(await page.evaluate(() => JSON.stringify(T.plugin.settings.arrange)) === '{"dx":50,"dy":60}', 'Changing the auto-arrange spacing in settings saves it');
    ok(await page.evaluate(() => { const b = T.newBoard('x', T.plugin.settings); return b.arrange.dx === 50 && b.arrange.dy === 60; }), 'New boards take their auto-arrange spacing from settings');
    await page.selectOption('.ib-test-settings .setting-item[data-name="Font"] select', 'Verdana');
    await page.click('.ib-test-settings .setting-item[data-name="Italic"] input');
    ok(await page.$$eval('.ib-test-settings .setting-item[data-name="Text colour"] button', e => e.length) === 1, 'Text on new items has a Text colour choice');
    await page.evaluate(() => { T.plugin.settings.text.textColor = '#aa0000'; });
    ok(await page.evaluate(() => { const st = T.newItem('postit', 0, 0, '#fff').style; return st.font === 'Verdana' && st.italic && !st.bold && st.textColor === '#aa0000'; }), 'New items take the font, style and colour set in settings');
    await page.screenshot({ path: out + '/38-settings-text.png', fullPage: true });
    ok(await page.$eval('.ib-test-settings .ib-font-sample', e => getComputedStyle(e).fontStyle === 'italic' && e.style.fontFamily.includes('Verdana')), 'The settings sample shows the chosen font');
    await page.evaluate(() => { T.plugin.settings.text = { font: '', fontSize: 14, bold: false, italic: false, underline: false, textColor: '#222222' }; T.plugin.settings.arrange = { dx: 40, dy: 40 }; T.plugin.settingTab.display(); });
    const schemeSel = (n) => `.ib-test-settings .setting-item[data-name="Colour scheme"] >> nth=${n} >> select`;
    await page.selectOption(schemeSel(0), 'swatches');
    ok(await page.$$eval('.ib-test-settings .ib-scheme-sq', e => e.length) === 10, 'Choosing "Colour squares in turn" shows 10 colour squares');
    await page.screenshot({ path: out + '/32-settings-squares.png' });
    const sw = await page.evaluate(() => T.plugin.settings.schemes.board.swatches.slice());
    const got = await page.evaluate(() => [T.plugin.nextColour('board'), T.plugin.nextColour('board'), T.plugin.nextColour('board')]);
    ok(JSON.stringify(got) === JSON.stringify(sw.slice(0, 3)), 'New boards take the squares in turn: ' + got.join(', '));
    // a real new board gets the next square
    await page.evaluate(() => { T.plugin.settingTab.containerEl.style.display = 'none'; T.plugin.view().newBoardThen(() => {}); });
    await page.fill('.modal input', 'Colour test'); await page.click('.modal button:has-text("Create")'); await sleep(200);
    ok(await page.evaluate((c) => T.plugin.store.sorted().find(b => b.name === 'Colour test')?.background.color === c, sw[3]), 'Making a board gives it the 4th square colour: ' + sw[3]);
    await page.evaluate(() => { T.plugin.settingTab.containerEl.style.display = ''; T.plugin.settingTab.display(); });
    // save and load a palette
    await page.click('.ib-test-settings button:has-text("Save as palette…")');
    await page.fill('.modal input', 'Spring'); await page.click('.modal button:has-text("Save")'); await sleep(100);
    ok(await page.evaluate(() => T.plugin.settings.schemes.board.palettes.map(p => p.name).join()) === 'Spring', 'Squares can be saved as a named palette');
    await page.evaluate(() => { T.plugin.settings.schemes.board.swatches[0] = '#000000'; T.plugin.settingTab.display(); });
    await page.click('.ib-test-settings button:has-text("Load")'); await sleep(100);
    ok(await page.evaluate((c) => T.plugin.settings.schemes.board.swatches[0] === c, sw[0]), 'Loading a palette puts its colours back in the squares');
    // rainbow themes
    await page.selectOption(schemeSel(0), 'rainbow');
    ok(await page.$$eval('.ib-test-settings .ib-rainbow-opt', e => e.length) >= 8, 'Choosing "Rainbow in turn" shows the rainbow themes');
    await page.click('.ib-test-settings .ib-rainbow-opt[data-theme="ocean"]');
    await page.screenshot({ path: out + '/33-settings-rainbow.png' });
    ok(await page.$$eval('.ib-test-settings .ib-rainbow-list', e => e.length) === 1 && await page.$$eval('.ib-test-settings .ib-rainbow-opt.is-on', e => e.map(x => x.dataset.theme).join()) === 'ocean', 'Redrawing the settings page keeps one list of rainbow themes, with the chosen one marked');
    await page.click('.ib-test-settings button:has-text("Start again") >> nth=0');
    const oc = await page.evaluate(() => [T.plugin.nextColour('board'), T.plugin.nextColour('board')]);
    ok(oc[0] === '#d8f3f0' && oc[1] === '#bfeae6', 'Rainbow theme colours are used in order from the start: ' + oc.join(', '));
    // post-its: rainbow
    await page.selectOption(schemeSel(1), 'rainbow');
    await page.click('.ib-test-settings .ib-rainbow-list >> nth=1 >> .ib-rainbow-opt[data-theme="bold"]');
    ok(await page.evaluate(() => T.plugin.settings.schemes.postit.mode === 'rainbow' && T.plugin.settings.schemes.postit.rainbow === 'bold'), 'Post-its have their own colour scheme');
    // group defaults
    await page.fill('.ib-test-settings .setting-item[data-name="Padding"] input', '30');
    await page.fill('.ib-test-settings .setting-item[data-name="Corner rounding"] input', '6');
    ok(await page.evaluate(() => T.plugin.settings.group.padding === 30 && T.plugin.settings.group.radius === 6), 'Group padding and corner rounding are set in settings');
    await page.evaluate(() => T.plugin.settingTab.containerEl.remove());
    // back to the groups board
    await page.evaluate(() => { const b = T.plugin.store.sorted().find(b => b.name === 'Groups test'); T.plugin.view().openBoard(b.id); }); await sleep(150);
    await page.evaluate(() => { const c = T.plugin.view().canvas; c.selected.clear(); c.addFromPalette('group', 300, 480); });
    const ng = (await gitems()).filter(i => i.type === 'group')[0];
    ok(ng.padding === 30 && ng.radius === 6, 'New groups use the settings');
    // new post-its take the rainbow colours in turn
    await page.evaluate(() => { const c = T.plugin.view().canvas; c.addPostItAt(120, 520); c.addPostItAt(330, 520); c.addPostItAt(540, 520); document.querySelectorAll('.modal').forEach(m => m.remove()); });
    const pf = (await gitems()).filter(i => i.type === 'postit').map(i => i.style.fill);
    ok(JSON.stringify(pf) === JSON.stringify(['#e63946', '#f4a261', '#e9c46a']), 'New post-its take the rainbow colours in turn: ' + pf.join(', '));
    // toolbar: Post-it colours
    await page.click('.ib-toolbar .ib-tool:has-text("Post-it colours")');
    await page.waitForSelector('.ib-apply-modal');
    ok(await page.$$eval('.ib-apply-modal .ib-apply-row', e => e.length) === 3, 'Post-it colours lists the post-its on this board');
    await page.click('.ib-apply-modal .ib-rainbow-opt[data-index="0"]');
    await page.uncheck('.ib-apply-modal .ib-apply-row >> nth=1 >> input');
    await page.screenshot({ path: out + '/34-apply-postits.png' });
    await page.click('.ib-apply-modal button:has-text("Apply")'); await sleep(100);
    const psq = await page.evaluate(() => T.plugin.settings.schemes.postit.swatches);
    const pf2 = (await gitems()).filter(i => i.type === 'postit').map(i => i.style.fill);
    ok(pf2[0] === psq[0] && pf2[1] === '#f4a261' && pf2[2] === psq[1], 'Apply colours the ticked post-its in turn and leaves unticked ones: ' + pf2.join(', '));
    await page.keyboard.press('Meta+z'); await sleep(50);
    ok(JSON.stringify((await gitems()).filter(i => i.type === 'postit').map(i => i.style.fill)) === JSON.stringify(pf), 'Undo puts the post-it colours back');
    // toolbar: Board colours
    await page.click('.ib-toolbar .ib-tool:has-text("Board colours")');
    await page.waitForSelector('.ib-apply-modal');
    const nb = await page.evaluate(() => T.plugin.store.sorted().length);
    ok(await page.$$eval('.ib-apply-modal .ib-apply-row', e => e.length) === nb, 'Board colours lists every board with a tick box');
    await page.uncheck('.ib-apply-modal .ib-apply-all');
    ok(await page.$$eval('.ib-apply-modal .ib-apply-row input', e => e.every(x => !x.checked)), '"Select all" untick clears every box');
    await page.check('.ib-apply-modal .ib-apply-all');
    await page.click('.ib-apply-modal .ib-rainbow-opt:has-text("Rainbow: Bold")');
    await page.click('.ib-apply-modal button:has-text("Apply")'); await sleep(150);
    const bcols = await page.evaluate(() => T.plugin.store.sorted().map(b => b.background.color));
    ok(bcols[0] === '#e63946' && bcols[1] === '#f4a261' && bcols.length === nb, 'Apply colours all the ticked boards in turn: ' + bcols.join(', '));
    const tabc = await page.$$eval('.ib-tab[data-board]', ts => ts.map(t => getComputedStyle(t).backgroundColor));
    ok(tabc.includes('rgb(230, 57, 70)') || tabc.includes('rgb(244, 162, 97)'), 'Board tabs show the new colours');
    await page.screenshot({ path: out + '/35-board-colours.png' });

  }
  {
    // ===== Space evenly uses the gap; Set gap only stores it =====
    await page.evaluate(async () => { const b = await T.plugin.store.create('Spacing test', '#eeeeee'); T.plugin.view().openBoard(b.id); });
    await sleep(200);
    const sitems = () => page.evaluate(() => T.plugin.view().canvas.board.items.map(i => JSON.parse(JSON.stringify(i))));
    await page.evaluate(() => { const c = T.plugin.view().canvas; c.addFromPalette('shape:square', 200, 200); c.addFromPalette('shape:square', 240, 215); });
    let [a, b] = await sitems();
    await page.evaluate(([a, b]) => { const c = T.plugin.view().canvas; c.selected = new Set([a, b]); c.render(); c.addFromPalette('group', 0, 0); }, [a.id, b.id]);
    await page.evaluate(([a, b]) => { const c = T.plugin.view().canvas; c.selected = new Set([a, b]); c.render(); }, [a.id, b.id]);
    await page.click('.ib-tool:has-text("Arrange")');
    const gapItem = await page.evaluate(() => window.lastMenu.items.find(i => i.title.startsWith('Set gap side to side')).title);
    await page.evaluate(() => window.lastMenu.items.find(i => i.title.startsWith('Set gap side to side')).cb());
    await page.fill('.modal input', '15');
    await page.click('.modal button:has-text("Save")'); await sleep(50);
    let s2 = await sitems();
    ok(s2.find(i => i.id === a.id).x === a.x && s2.find(i => i.id === b.id).x === b.x, '"Set gap side to side…" only stores the gap; nothing moves (' + gapItem + ')');
    await page.click('.ib-tool:has-text("Arrange")');
    const evenT = await page.evaluate(() => window.lastMenu.items.find(i => i.title.startsWith('Space evenly side to side')).title);
    ok(evenT.includes('15 px'), 'Space evenly shows the gap it will use: ' + evenT);
    await page.evaluate(() => window.lastMenu.items.find(i => i.title.startsWith('Space evenly side to side')).cb()); await sleep(50);
    s2 = await sitems();
    const A = s2.find(i => i.id === a.id), B = s2.find(i => i.id === b.id), G = s2.find(i => i.type === 'group');
    ok(A.x === a.x && B.x === A.x + A.w + 15, 'Space evenly puts two overlapping items side by side with the 15 px gap: ' + A.x + '+' + A.w + ' → ' + B.x);
    ok(G && G.x + G.w === B.x + B.w + G.padding, 'The group around them grows to fit');
    // with only the group selected, its items are spaced
    await page.evaluate((g) => { const c = T.plugin.view().canvas; c.board.arrange.dy = 10; c.selected = new Set([g]); c.distribute('y'); }, G.id);
    s2 = await sitems();
    const A2 = s2.find(i => i.id === a.id), B2 = s2.find(i => i.id === b.id);
    ok(B2.y === A2.y + A2.h + 10, 'With just a group selected, Space evenly top to bottom spaces the items inside it');
    await page.keyboard.press('Meta+z'); await sleep(50);
    ok((await sitems()).find(i => i.id === b.id).y === B.y, 'Undo puts the spacing back');
  }
  {
    // ===== pop-ups open in the window that was clicked (Settings can be its own window) =====
    await page.evaluate(() => {
      document.querySelectorAll('.ib-colour-pop').forEach(p => p.remove());
      const f = document.createElement('iframe'); f.id = 'ib-second-window';
      Object.assign(f.style, { position: 'fixed', left: '40px', top: '40px', width: '900px', height: '700px', zIndex: 60, background: '#fff' });
      document.body.appendChild(f);
      const d = f.contentDocument; d.open(); d.write('<!doctype html><html><head></head><body></body></html>'); d.close();
      document.querySelectorAll('style, link[rel=stylesheet]').forEach(s => d.head.appendChild(s.cloneNode(true)));
      window.ibPatchWindow(f.contentWindow);
      const t = T.plugin.settingTab; T.plugin.settings.schemes.board.mode = 'swatches';
      t.containerEl.style.display = ''; t.containerEl.style.position = 'static';
      d.body.appendChild(t.containerEl); t.display();
    });
    const fr = page.frameLocator('#ib-second-window');
    await fr.locator('.ib-scheme-sq').first().dblclick();
    await sleep(100);
    const where = await page.evaluate(() => ({ main: document.querySelectorAll('.ib-colour-pop').length, second: document.getElementById('ib-second-window').contentDocument.querySelectorAll('.ib-colour-pop').length }));
    ok(where.second === 1 && where.main === 0, 'Double-clicking a colour square in a separate Settings window opens the colour picker in that window, not the main one: ' + JSON.stringify(where));
    const inView = await page.evaluate(() => { const d = document.getElementById('ib-second-window').contentDocument; const r = d.querySelector('.ib-colour-pop').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= 900 && r.bottom <= 700; });
    ok(inView, 'The colour picker sits fully inside that window');
    await page.screenshot({ path: out + '/36-picker-in-settings-window.png' });
    await fr.locator('.ib-colour-pop .ib-colour-swatch').nth(1).click(); await sleep(400);
    ok(await page.evaluate(() => T.plugin.settings.schemes.board.swatches[0] === '#000000'), 'Picking a colour there changes the square');
    await fr.locator('button:has-text("Choose…")').last().click(); await sleep(100);
    ok(await page.evaluate(() => document.getElementById('ib-second-window').contentDocument.querySelectorAll('.ib-linetype-pop').length === 1 && !document.querySelector('.ib-linetype-pop')), 'The line type picker also opens in the Settings window');
    await page.evaluate(() => { T.plugin.settingTab.containerEl.remove(); document.getElementById('ib-second-window').remove(); });
  }
  // ----- board groups on the Home page -----
  {
    await page.click('.ib-tab-home'); await sleep(150);
    if (await page.$('.ib-crumbs')) { await page.click('.ib-tab-home'); await sleep(150); }
    ok(await page.isVisible('.ib-home-bar') && await page.isVisible('.ib-home-nav'), 'Home has its own toolbar and a list of groups on the left');
    const names = await page.evaluate(() => T.plugin.store.sorted().map(b => b.name));
    await page.click('.ib-home-bar .ib-tool:has-text("New group")');
    await page.fill('.modal input', 'Hobbies'); await page.click('.modal button:has-text("Create")'); await sleep(200);
    ok(await page.isVisible('.ib-group-tile:has-text("Hobbies")'), 'New group makes a group tile on Home');
    ok(await page.textContent('.ib-group-tile .ib-thumb-meta') === '0 boards', 'A new group is empty');
    // drag a board tile onto the group tile
    const dragTo = (from, to) => page.evaluate(([f, t]) => {
      const dt = new DataTransfer(); const a = document.querySelector(f), b = document.querySelector(t);
      a.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      b.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      b.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, [from, to]);
    const first = names[0];
    const firstId = await page.evaluate(n => T.plugin.store.sorted().find(b => b.name === n).id, first);
    await dragTo(`.ib-home .ib-thumb[data-board="${firstId}"]`, '.ib-group-tile'); await sleep(200);
    ok(await page.evaluate(id => T.plugin.settings.boardGroups[0].boards.includes(id), firstId), `Dragging "${first}" onto the group tile puts it in the group`);
    ok(!(await page.$(`.ib-home .ib-thumb[data-board="${firstId}"]`)) && await page.textContent('.ib-group-tile .ib-thumb-meta') === '1 board', '...it leaves the loose boards and the tile says 1 board');
    ok(await page.$$eval('.ib-group-tile .ib-stack-layer', e => e.length) === 1, '...and the tile shows its picture in the stack');
    // right-click Move to group…
    const second = names[1];
    const secondId = await page.evaluate(n => T.plugin.store.sorted().find(b => b.name === n).id, second);
    await page.click(`.ib-home .ib-thumb[data-board="${secondId}"]`, { button: 'right' });
    ok(await page.evaluate(() => window.lastMenu.items.some(i => i.title === 'Move to group…')), 'Right-clicking a board offers Move to group…');
    await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Move to group…').cb());
    ok(await page.evaluate(() => window.lastMenu.items.map(i => i.title).join('|')) === 'Hobbies|Not in a group|New group…', 'Move to group… lists the groups, Not in a group and New group…');
    await page.evaluate(() => window.lastMenu.items[0].cb()); await sleep(200);
    ok(await page.textContent('.ib-group-tile .ib-thumb-meta') === '2 boards', 'Move to group… puts the second board in too (2 boards)');
    ok(await page.$$eval('.ib-nav-board', e => e.map(x => x.textContent)).then(l => l.includes(first) && l.includes(second)), 'The list on the left shows the group with its boards beneath');
    await page.screenshot({ path: out + '/40-home-groups.png' });
    // open the group
    await page.dblclick('.ib-group-tile'); await sleep(200);
    const crumb = (await page.textContent('.ib-crumbs')).replace(/[^A-Za-z]/g, ''); ok(crumb === 'HomeHobbies', 'Double-clicking a group opens its page with a Home > Hobbies breadcrumb');
    ok(await page.$$eval('.ib-home .ib-thumb[data-board]', e => e.length) === 2, '...showing just its 2 boards');
    await page.screenshot({ path: out + '/41-group-page.png' });
    // new board inside a group page joins the group
    await page.click('.ib-home-bar .ib-tool:has-text("New board")');
    await page.fill('.modal input', 'Model steam boat'); await page.click('.modal button:has-text("Create")'); await sleep(300);
    const boatId = await page.evaluate(() => T.plugin.view().canvas.board.id);
    ok(await page.evaluate(id => T.plugin.settings.boardGroups[0].boards.includes(id), boatId), 'A new board made on a group page goes into that group');
    ok(await page.evaluate(() => document.querySelector('.ib-tab.is-active').classList.contains('in-group')), 'Its tab gets the group colour stripe');
    // Home tab goes back to the group page, clicking Home again goes to the top
    await page.click('.ib-tab-home'); await sleep(150);
    ok(await page.isVisible('.ib-crumbs'), 'From a board, the Home tab returns to the group page you were on');
    // close all, then open all in group
    await page.click('.ib-home-bar .ib-tool:has-text("Close all tabs")'); await sleep(150);
    ok(await page.$$eval('.ib-tab[data-board]', e => e.length) === 0, 'Close all tabs closes every board tab');
    await page.click('.ib-home-bar .ib-tool:has-text("Open all in group")'); await sleep(250);
    ok(await page.$$eval('.ib-tab[data-board]', e => e.length) === 3 && await page.isVisible('.ib-viewport'), 'Open all in group opens its 3 boards as tabs');
    await page.click('.ib-tab-home'); await sleep(150);
    await page.click('.ib-tab-home'); await sleep(150);
    ok(!(await page.$('.ib-crumbs')) && await page.isVisible('.ib-group-tile'), 'Clicking Home while on Home goes back to the top');
    // find box
    await page.fill('.ib-find input', 'steam'); await sleep(100);
    ok((await page.textContent('.ib-find-list')).includes('Model steam boat'), 'The find box lists matching boards from any group');
    await page.screenshot({ path: out + '/42-find.png' });
    await page.press('.ib-find input', 'Enter'); await sleep(250);
    ok(await page.evaluate(() => T.plugin.view().canvas?.board.name) === 'Model steam boat', 'Enter opens the board that was found');
    await page.click('.ib-tab-home'); await sleep(150);
    if (await page.$('.ib-crumbs')) { await page.click('.ib-tab-home'); await sleep(150); }
    // hide and show the list
    await page.click('.ib-nav-hide'); await sleep(100);
    ok(!(await page.$('.ib-home-nav')), 'The list of groups can be hidden');
    await page.click('.ib-home-bar .ib-tool >> nth=0'); await sleep(100);
    ok(await page.isVisible('.ib-home-nav'), '...and shown again from the toolbar');
    // drag a board onto Home in the list takes it out of the group
    await dragTo(`.ib-nav-board[data-board="${secondId}"]`, '.ib-nav-home'); await sleep(200);
    ok(await page.evaluate(id => !T.plugin.settings.boardGroups[0].boards.includes(id), secondId), 'Dragging a board onto Home in the list takes it out of the group');
    // settings survive a reload of the plugin settings
    ok(await page.evaluate(() => JSON.stringify(T.plugin.settings.boardGroups.map(g => [g.name, g.boards.length]))) === '[["Hobbies",2]]', 'The group is saved in the settings');
    // delete the group: boards are kept
    const before = await page.evaluate(() => T.plugin.store.boards.size);
    await page.click('.ib-group-tile', { button: 'right' });
    await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'Delete group…').cb());
    await page.click('.modal button:has-text("Delete group")'); await sleep(200);
    ok(await page.evaluate(() => T.plugin.settings.boardGroups.length) === 0 && await page.evaluate(() => T.plugin.store.boards.size) === before && !(await page.$('.ib-group-tile')), 'Deleting a group keeps its boards; they go back onto Home');
    // ----- selecting several boards -----
    await page.click('.ib-home-bar .ib-tool:has-text("New group")');
    await page.fill('.modal input', 'House'); await page.click('.modal button:has-text("Create")'); await sleep(200);
    const tiles = () => page.$$eval('.ib-home .ib-thumb[data-board]', e => e.map(x => x.dataset.board));
    let ids = await tiles();
    await page.click(`.ib-thumb[data-board="${ids[0]}"]`);
    await page.click(`.ib-thumb[data-board="${ids[2]}"]`, { modifiers: ['Shift'] });
    ok(await page.$$eval('.ib-home .ib-thumb.is-selected', e => e.length) === 3, 'Shift-click selects a run of 3 boards');
    ok(await page.isVisible('.ib-sel-info') && (await page.textContent('.ib-sel-count')) === '3 selected', '...and the toolbar says 3 selected');
    await page.click(`.ib-thumb[data-board="${ids[1]}"]`, { modifiers: ['Meta'] });
    ok(await page.$$eval('.ib-home .ib-thumb.is-selected', e => e.length) === 2, 'Cmd-click takes one back out (2 selected)');
    await page.click(`.ib-thumb[data-board="${ids[4]}"]`, { modifiers: ['Meta'] });
    await dragTo(`.ib-thumb[data-board="${ids[0]}"]`, '.ib-group-tile'); await sleep(200);
    ok(await page.evaluate(() => T.plugin.settings.boardGroups[0].boards.length) === 3, 'Dragging one of 3 selected boards onto a group moves all 3');
    ids = await tiles();
    // drag a box from an empty spot across the first two loose boards
    const r0 = await (await page.$(`.ib-thumb[data-board="${ids[0]}"]`)).boundingBox();
    const r1 = await (await page.$(`.ib-thumb[data-board="${ids[1]}"]`)).boundingBox();
    const sec = await (await page.$('.ib-home-section >> nth=1')).boundingBox();
    await page.mouse.move(r0.x + 20, sec.y + sec.height + 2); await page.mouse.down();
    await page.mouse.move(r1.x + 40, r1.y + 40, { steps: 6 });
    ok(await page.isVisible('.ib-marquee'), 'Dragging on an empty part of Home draws a selection box');
    await page.screenshot({ path: out + '/43-marquee.png' });
    await page.mouse.up();
    const boxSel = await page.$$eval('.ib-home .ib-thumb.is-selected', e => e.map(x => x.dataset.board));
    ok(boxSel.length === 2 && boxSel.includes(ids[0]) && boxSel.includes(ids[1]), 'The box selects the boards it touches (2)');
    await page.click(`.ib-thumb[data-board="${ids[0]}"]`, { button: 'right' });
    ok(await page.evaluate(() => window.lastMenu.items.map(i => i.title).join('|')) === 'Open 2 boards|Move 2 boards to group…', 'Right-click on a selection offers Open 2 boards and Move 2 boards to group…');
    await page.evaluate(() => window.lastMenu.items[1].cb());
    await page.evaluate(() => window.lastMenu.items.find(i => i.title === 'House').cb()); await sleep(200);
    ok(await page.evaluate(() => T.plugin.settings.boardGroups[0].boards.length) === 5 && (await page.$$eval('.ib-home .ib-thumb.is-selected', e => e.length)) === 0, 'Move 2 boards to group… moves both (5 in House) and clears the selection');
    await page.click(`.ib-thumb[data-board="${(await tiles())[0]}"]`);
    const sb = await (await page.$('.ib-home-section >> nth=1')).boundingBox();
    await page.mouse.click(sb.x + sb.width - 20, sb.y + sb.height + 4);
    ok(await page.$$eval('.ib-home .ib-thumb.is-selected', e => e.length) === 0, 'Clicking an empty spot clears the selection');
  }
  ok(errors.length === 0, 'No script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  resSrv.close();
})();
