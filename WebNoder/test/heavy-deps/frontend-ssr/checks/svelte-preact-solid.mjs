import assert from 'node:assert';
import fs from 'node:fs';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { h as ph } from 'preact';
import { useState as usePState } from 'preact/hooks';
import renderPreact from 'preact-render-to-string';
import { renderToString as renderSolid, ssr, escape } from 'solid-js/web';
import { createSignal } from 'solid-js';
// Svelte 5: compile a component with runes to an SSR module, import it, render it.
const source = `<script>let { name, items = [] } = $props(); let count = $state(items.length); let doubled = $derived(count * 2);</script>\n<h1>Hello {name}!</h1>{#each items as item (item)}<li>{item}</li>{/each}<p>{doubled}</p>\n<style>h1 { color: tomato; }</style>`;
const { js, css } = compile(source, { generate: 'server', filename: 'Hello.svelte', css: 'external' });
fs.writeFileSync('Hello.svelte.mjs', js.code);
const Hello = (await import(new URL('../Hello.svelte.mjs', import.meta.url).href)).default;
const out = render(Hello, { props: { name: 'world', items: ['a', 'b'] } });
assert.match(out.body, /<h1 class="svelte-[a-z0-9]+">Hello world!<\/h1>/);
assert.match(out.body, /<li>a<\/li><!----><li>b<\/li>|<li>a<\/li>.*<li>b<\/li>/);
assert.match(out.body, /<p>4<\/p>/);
assert.match(css.code, /h1\.svelte-[a-z0-9]+\s*\{\s*color: tomato;/);
// Preact SSR with hooks.
function C({ n }) { const [v] = usePState(n * 10); return ph('span', { class: 'c' }, v); }
assert.equal(renderPreact(ph('div', null, ph(C, { n: 4 }))), '<div><span class="c">40</span></div>');
// Solid's server build (selected through the "node" export condition).
const html = renderSolid(() => { const [count] = createSignal(5); return ssr(['<b>', '</b>'], escape(count() + '<')); });
assert.equal(html, '<b>5&lt;</b>');
console.log('PASS svelte-preact-solid');
