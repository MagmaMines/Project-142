// Static accessibility invariants of the IDE markup and styles. The behaviour
// (keyboard patterns, axe-core in every state) is verified in real engines by
// test/browser/ide-accessibility-e2e.cjs; this file catches regressions in
// `npm test` without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../o/site/index.html', import.meta.url), 'utf8');
const bodyStart = html.indexOf('<body data-view="editor">');
const markup = html.slice(bodyStart, html.indexOf('<script', bodyStart));
const cssStart = html.indexOf('<style>:root{--bg:'); // the IDE stylesheet (earlier <style> blocks are vendor CSS)
const css = html.slice(cssStart, html.indexOf('</style>', cssStart));
const ids = new Set([...markup.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const tag = id => { const m = markup.match(new RegExp('<[a-z]+[^>]*\\bid="' + id + '"[^>]*>')); assert.ok(m, '#' + id + ' exists'); return m[0]; };
const attr = (element, name) => { const m = element.match(new RegExp('\\s' + name + '="([^"]*)"')); return m ? m[1] : null; };

test('IDE markup: one h1, no placeholder links, landmarks present', () => {
  assert.ok(bodyStart > 0 && markup.length > 1000);
  assert.equal((markup.match(/<h1[\s>]/g) || []).length, 1, 'exactly one h1');
  assert.doesNotMatch(markup, /href="#"/, 'no href="#" links');
  for (const landmark of ['<header', '<main', '<footer', '<nav', '<aside']) assert.ok(markup.includes(landmark), landmark + ' landmark');
});

test('IDE markup: every button and form control has an accessible name', () => {
  for (const [element, inner] of [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(m => [m[1], m[2]])) {
    const text = inner.replace(/<[^>]+>/g, '').trim();
    assert.ok(text || /aria-label(ledby)?="[^"]+"/.test(element), 'button has a name: ' + element.slice(0, 80));
  }
  for (const control of markup.match(/<(input|select|textarea)\b[^>]*>/g)) {
    if (/type="(hidden|file)"/.test(control)) continue;
    const id = attr(control, 'id');
    assert.ok(/aria-label(ledby)?="[^"]+"/.test(control) || (id && markup.includes('for="' + id + '"')), 'control is labelled: ' + control.slice(0, 80));
  }
});

test('IDE markup: window splitters expose value range and the pane they control', () => {
  for (const id of ['verticalResizer', 'horizontalResizer']) {
    const element = tag(id);
    assert.equal(attr(element, 'role'), 'separator');
    assert.equal(attr(element, 'tabindex'), '0');
    for (const name of ['aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'aria-label', 'aria-orientation']) assert.ok(attr(element, name), id + ' ' + name);
    assert.ok(ids.has(attr(element, 'aria-controls')), id + ' aria-controls points at an existing pane');
  }
});

test('IDE markup: palette is a combobox that owns its listbox; dialogs are named', () => {
  const input = tag('paletteInput');
  assert.equal(attr(input, 'role'), 'combobox');
  assert.equal(attr(input, 'aria-controls'), 'paletteResults');
  assert.equal(attr(tag('paletteResults'), 'role'), 'listbox');
  assert.ok(attr(tag('palette'), 'aria-label'), 'palette dialog has a name');
  assert.doesNotMatch(markup, /<dialog id="modal"/, 'the unused shared #modal is gone (dialog() builds labelled dialogs)');
  assert.match(html, /node\.setAttribute\('aria-labelledby', titleId\)/, 'generated dialogs are labelled by their heading');
});

test('IDE markup: status changes are announced through a polite live region', () => {
  const announcer = tag('srAnnouncer');
  assert.equal(attr(announcer, 'role'), 'status');
  assert.equal(attr(announcer, 'aria-live'), 'polite');
  for (const message of ["announce('Runtime ready.')", "announce('Runtime error.", "announce($('#commandStatus').textContent"]) assert.ok(html.includes(message), message);
});

test('IDE script: tree, tabs and splitters implement the APG keyboard patterns', () => {
  assert.match(html, /function treeKeydown\(event\)/);
  for (const key of ["'ArrowDown'", "'ArrowUp'", "'ArrowLeft'", "'ArrowRight'", "'Home'", "'End'", "'ContextMenu'"]) assert.ok(html.slice(html.indexOf('function treeKeydown'), html.indexOf('function treeKeydown') + 3000).includes(key), 'tree handles ' + key);
  assert.match(html, /name\.setAttribute\('role', 'tab'\)/, 'the tab role is on the focusable button, not a wrapper with nested controls');
  assert.match(html, /tab\.setAttribute\('role', 'presentation'\)/);
  assert.match(html, /event\.key === 'Delete'\) \{ event\.preventDefault\(\); closeFile\(path\)/, 'Delete closes the focused tab');
  assert.match(html, /\['ArrowLeft', 'ArrowRight', 'Home', 'End'\]\.includes\(event\.key\)/, 'vertical splitter Home/End');
  assert.match(html, /\['ArrowUp', 'ArrowDown', 'Home', 'End'\]\.includes\(event\.key\)/, 'horizontal splitter Home/End');
  assert.match(html, /input\.setAttribute\('aria-activedescendant', 'palette-option-' \+ paletteIndex\)/);
});

test('IDE styles: focus, forced colors, reduced motion and terminal contrast', () => {
  assert.ok(cssStart > 0, 'IDE stylesheet found');
  assert.match(css, /button:focus-visible,a:focus-visible,\[tabindex\]:focus-visible/);
  assert.match(css, /\.file-filter:focus-within,\.preview-address:focus-within\{/, 'inline fields show focus on their wrapper');
  assert.match(css, /@media\(forced-colors:active\)\{/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{/);
  assert.match(css, /#terminalHost \.xterm-rows \.xterm-dim\{color:#[0-9a-f]{6}\}/, 'dim terminal text is raised above xterm\'s 50% alpha');
  assert.match(html, /minimumContrastRatio: 4\.5/, 'xterm enforces 4.5:1 for coloured output');
});
