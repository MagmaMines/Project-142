/* IDE accessibility acceptance: axe-core (WCAG 2.2 A/AA rules) in every IDE state
 * plus real-keyboard checks of the patterns the IDE implements (tree, tabs,
 * window splitters, combobox palette, modal dialogs, live announcements).
 *
 *   LD_LIBRARY_PATH=/tmp/chromium-libs/lib node test/browser/ide-accessibility-e2e.cjs
 *
 * One documented exclusion: `.CodeMirror-scroll` (scrollable-region-focusable).
 * CodeMirror 5 keeps its keyboard input in a textarea outside that scroller;
 * keyboard users scroll it by moving the caret. The IDE pins inputStyle
 * 'textarea' for mobile IME reliability, so this is accepted, not hidden.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launchBrowser, waitForIdeReady, browserName } = require('./helpers/launch.cjs');

const ACCEPTED = [{ rule: 'scrollable-region-focusable', target: '.CodeMirror-scroll' }];
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

(async () => {
  // The deployment configuration (netlify.toml headers + coi-sw.js): the page is
  // cross-origin isolated from the first load, so the service worker's one-time
  // isolation reload never lands in the middle of an audit (WebKit, CI 49551914985).
  const { createServer } = await import('../../tools/serve-static.mjs');
  const server = createServer();
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => console.error('[IDE page]', error.message));
    await page.addInitScript(() => { try { localStorage.setItem('webnoder-welcome-v1', '1'); } catch {} });
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    await waitForIdeReady(page, 90000);
    await page.waitForFunction(() => !document.querySelector('#run').disabled);
    assert.equal(await page.evaluate(() => window.crossOriginIsolated), true, 'served with the deployment isolation headers');

    // ---- axe in every state -------------------------------------------------
    const failures = [];
    async function audit(label) {
      // evaluate() is not subject to the page CSP, unlike an injected <script>.
      if (!(await page.evaluate(() => typeof window.axe === 'object'))) await page.evaluate(axeSource);
      const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations'] })).violations
        .map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => ({ target: n.target.join(' '), html: n.html.slice(0, 140), summary: n.failureSummary })) })));
      for (const violation of violations) for (const node of violation.nodes) {
        if (ACCEPTED.some(a => a.rule === violation.id && node.target.includes(a.target))) continue;
        failures.push(label + ': ' + violation.id + ' (' + violation.impact + ') ' + node.target + '\n    ' + node.html + '\n    ' + String(node.summary).split('\n').slice(0, 2).join(' '));
      }
    }
    await audit('workspace');

    // ---- Tree: roving tabindex, arrows, Home/End, collapse/expand, Enter ------
    const tabbableRows = await page.locator('#tree [role=treeitem][tabindex="0"]').count();
    assert.equal(tabbableRows, 1, 'exactly one tree item is in the Tab order (roving tabindex)');
    await page.locator('#tree [role=treeitem][tabindex="0"]').focus();
    const focusedPath = () => page.evaluate(() => document.activeElement && document.activeElement.dataset && document.activeElement.dataset.path);
    await page.keyboard.press('Home'); const first = await focusedPath();
    await page.keyboard.press('ArrowDown'); const second = await focusedPath();
    assert.ok(first && second && first !== second, 'ArrowDown moves between tree items');
    await page.keyboard.press('End'); const last = await focusedPath();
    await page.keyboard.press('Home'); assert.equal(await focusedPath(), first, 'Home returns to the first tree item');
    assert.notEqual(last, first, 'End moves to the last tree item');
    const folder = await page.evaluate(() => { const row = document.querySelector('#tree [role=treeitem][aria-expanded="true"]'); return row && row.dataset.path; });
    if (folder) {
      await page.locator(`#tree [data-path="${folder}"]`).focus();
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator(`#tree [data-path="${folder}"]`).getAttribute('aria-expanded'), 'false', 'ArrowLeft collapses an open folder');
      assert.equal(await focusedPath(), folder, 'focus stays on the folder after it re-renders');
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator(`#tree [data-path="${folder}"]`).getAttribute('aria-expanded'), 'true', 'ArrowRight expands it again');
    }
    const fileRow = await page.evaluate(() => { const row = [...document.querySelectorAll('#tree [role=treeitem]')].find(r => !r.hasAttribute('aria-expanded') && r.getAttribute('aria-selected') === 'false'); return row && row.dataset.path; });
    assert.ok(fileRow, 'workspace has an unopened file to open from the keyboard');
    await page.locator(`#tree [data-path="${fileRow}"]`).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(name => document.querySelector('#tabs [role=tab][aria-selected=true]')?.textContent === name, fileRow.split('/').pop());
    console.log('PASS: tree — roving tabindex, arrows, Home/End, collapse/expand, Enter opens');

    // ---- Tabs: APG tabs pattern -------------------------------------------
    const selectedTab = () => page.evaluate(() => { const t = document.querySelector('#tabs [role=tab][aria-selected=true]'); return { name: t && t.textContent, focused: document.activeElement === t, panel: document.querySelector('#editorHost').getAttribute('aria-labelledby') === (t && t.id) }; });
    await page.locator('#tabs [role=tab][aria-selected=true]').focus();
    const tabCount = await page.locator('#tabs [role=tab]').count();
    assert.ok(tabCount >= 2, 'at least two tabs are open');
    const before = await selectedTab();
    await page.keyboard.press('ArrowRight');
    const after = await selectedTab();
    assert.ok(after.name !== before.name && after.focused && after.panel, 'ArrowRight selects and focuses the next tab; the panel is labelled by it');
    await page.keyboard.press('Home'); assert.ok((await selectedTab()).focused, 'Home keeps focus in the tab list');
    await page.keyboard.press('Delete');
    await page.waitForFunction(count => document.querySelectorAll('#tabs [role=tab]').length === count - 1, tabCount);
    assert.ok((await selectedTab()).focused, 'Delete closes the tab and focus moves to the newly selected tab');
    assert.equal(await page.locator('#tabs [role=tab] button, #tabs [role=tab] [tabindex]').count(), 0, 'no interactive content nested inside a tab');
    console.log('PASS: tabs — arrows, Home, Delete closes, tabpanel labelling, no nested controls');

    // ---- Window splitters ----------------------------------------------------
    const vertical = page.locator('#verticalResizer');
    await vertical.focus();
    await page.keyboard.press('Home'); assert.equal(await vertical.getAttribute('aria-valuenow'), '30');
    await page.keyboard.press('End'); assert.equal(await vertical.getAttribute('aria-valuenow'), '75');
    await page.keyboard.press('ArrowLeft'); assert.equal(await vertical.getAttribute('aria-valuenow'), '72');
    const horizontal = page.locator('#horizontalResizer');
    await horizontal.focus(); await page.keyboard.press('Home');
    assert.equal(await horizontal.getAttribute('aria-valuenow'), '75');
    await page.keyboard.press('ArrowUp'); assert.equal(await horizontal.getAttribute('aria-valuenow'), '95');
    assert.match(await horizontal.getAttribute('aria-valuetext'), /^95 pixels$/);
    for (const id of ['verticalResizer', 'horizontalResizer']) {
      const controls = await page.locator('#' + id).getAttribute('aria-controls');
      assert.equal(await page.locator('#' + controls).count(), 1, id + ' controls an existing pane');
    }
    console.log('PASS: splitters — value attributes track arrows/Home/End and controlled panes exist');

    // ---- Palette: combobox + listbox --------------------------------------
    await page.locator('#help').focus();
    await page.keyboard.press(browserName() === 'webkit' && process.platform === 'darwin' ? 'Meta+p' : 'Control+p');
    await page.waitForFunction(() => document.querySelector('#palette').open && document.activeElement.id === 'paletteInput');
    const active0 = await page.locator('#paletteInput').getAttribute('aria-activedescendant');
    await page.keyboard.press('ArrowDown');
    const active1 = await page.locator('#paletteInput').getAttribute('aria-activedescendant');
    assert.ok(active0 && active1 && active0 !== active1, 'ArrowDown moves aria-activedescendant');
    assert.equal(await page.locator('#' + active1).getAttribute('aria-selected'), 'true', 'the active option is selected');
    await audit('palette');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#palette').open);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'help', 'focus returns to the control that was focused before the palette');
    console.log('PASS: palette — combobox/listbox with aria-activedescendant, Escape returns focus');

    // ---- Dialogs: every palette command -----------------------------------
    for (const command of ['Processes', 'Create file', 'New project from template', 'Import project', 'Export project', 'Editor settings', 'NPM & modules', 'Hosting & release', 'Help & compatibility']) {
      await page.locator('#help').focus();
      await page.keyboard.press('Control+p');
      await page.waitForFunction(() => document.querySelector('#palette').open);
      await page.keyboard.type(command);
      const picked = await page.evaluate(name => { const rows = [...document.querySelectorAll('#paletteResults [role=option]')]; const index = rows.findIndex(r => r.querySelector('small')?.textContent === 'Command' && r.textContent.startsWith(name)); return index; }, command);
      assert.ok(picked >= 0, command + ' is offered by the palette');
      for (let i = 0; i < picked; i++) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => { const d = [...document.querySelectorAll('dialog[open]')].find(node => node.id !== 'palette'); return d && d.contains(document.activeElement); }, null, { timeout: 10000 })
        .catch(() => { throw new Error(command + ': focus did not move into the dialog'); });
      const labelled = await page.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')].find(node => node.id !== 'palette'); const id = d.getAttribute('aria-labelledby'); return id && (document.getElementById(id) || {}).textContent; });
      assert.ok(labelled, command + ': dialog is labelled by its heading');
      await audit('dialog ' + command);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    }
    console.log('PASS: dialogs — 9 commands open labelled modal dialogs with focus inside; Escape closes');

    // ---- Visible focus indicator (WCAG 2.4.7) --------------------------------
    const missingFocus = await page.evaluate(() => {
      const scope = document.querySelectorAll('.topbar button, .topbar select, .activity-bar button, #explorer button:not([tabindex="-1"]), #explorer input, #tree [role=treeitem][tabindex="0"], #tabs [role=tab][tabindex="0"], [role=separator], .panel-heading button, #previewForm input, #previewForm button, .terminal-heading button, .statusbar button');
      const missing = [];
      for (const node of scope) {
        if (!node.getClientRects().length || node.disabled || node.closest('[hidden]')) continue;
        node.focus();
        if (document.activeElement !== node) continue;
        // The indicator may be drawn on the control or, for inline fields, on a :focus-within wrapper.
        const shows = element => { const style = getComputedStyle(element); return (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || (style.boxShadow && style.boxShadow !== 'none'); };
        const style = getComputedStyle(node);
        const visible = shows(node) || (node.parentElement && shows(node.parentElement)) || (node.parentElement && node.parentElement.parentElement && shows(node.parentElement.parentElement));
        if (!visible) missing.push((node.id ? '#' + node.id : node.className || node.tagName) + ' outline=' + style.outlineStyle);
      }
      return missing;
    });
    assert.deepEqual(missingFocus, [], 'every keyboard-focusable control shows a focus indicator');
    console.log('PASS: focus indicator visible on every focusable control');

    // ---- Terminal screen reader mode (Editor settings) ------------------
    await page.locator('#settings').click();
    const readerToggle = page.getByLabel('Terminal screen reader mode');
    await readerToggle.check();
    await page.waitForFunction(() => document.querySelector('#terminalHost .xterm-accessibility-tree') !== null);
    assert.equal(await page.locator('#terminalHost .xterm-accessibility-tree [role=listitem]').count() > 0, true, 'xterm exposes terminal rows to assistive technology');
    await readerToggle.uncheck();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    console.log('PASS: terminal screen reader mode toggles xterm\'s accessible output mirror');

    // ---- Live announcements ----------------------------------------------
    assert.equal(await page.locator('#srAnnouncer[role=status][aria-live=polite]').count(), 1, 'a polite live region exists');
    await page.locator('#run').click();
    await page.waitForFunction(() => /Command complete|Exited with code|Installed/.test(document.querySelector('#srAnnouncer').textContent) || WebNoder.status().ports.length > 0, null, { timeout: 90000 });
    await audit('running');

    // ---- Small screens ------------------------------------------------------
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await audit('mobile');

    assert.deepEqual(failures, [], 'axe violations:\n  ' + failures.join('\n  '));
    console.log('PASS: axe-core WCAG 2.2 A/AA + best-practice — workspace, palette, 9 dialogs, running, mobile (1 documented exclusion)');
  } finally {
    await browser?.close().catch(() => {});
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
