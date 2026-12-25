import assert from 'node:assert';
import { createSSRApp, h, ref, computed, defineComponent, Suspense, defineAsyncComponent } from 'vue';
import { renderToString, renderToNodeStream, pipeToNodeWritable } from 'vue/server-renderer';
import { createRouter, createMemoryHistory, RouterView } from 'vue-router';
import { createPinia, defineStore } from 'pinia';
import { parse, compileTemplate, compileScript } from 'vue/compiler-sfc';
const useCart = defineStore('cart', { state: () => ({ items: [2, 3] }), getters: { total: s => s.items.reduce((a, b) => a + b, 0) } });
const Home = defineComponent({ setup() { const cart = useCart(); const n = ref(1); const dbl = computed(() => n.value * 2); return () => h('p', `home ${dbl.value} total=${cart.total}`); } });
const Async = defineAsyncComponent(() => new Promise(r => setTimeout(() => r({ render: () => h('em', 'async ok') }), 10)));
const app = createSSRApp({ render: () => h('div', [h(RouterView), h(Suspense, null, { default: () => h(Async) })]) });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: Home }] });
app.use(createPinia()); app.use(router);
await router.push('/'); await router.isReady();
const html = await renderToString(app);
assert.equal(html, '<div><p>home 2 total=5</p><em>async ok</em></div>');
// The template compiler path a .vue file takes (SFC -> render function -> SSR).
const sfc = parse(`<template><ul><li v-for="i in items" :key="i" :class="{ odd: i % 2 }">{{ i }}</li></ul></template>\n<script setup>\nconst items = [1, 2, 3]\n</script>`).descriptor;
const script = compileScript(sfc, { id: 'x', inlineTemplate: true, templateOptions: { ssr: false } });
assert.match(script.content, /_renderList|renderList/);
const tpl = compileTemplate({ source: '<b>{{ msg }}</b>', id: 'y', filename: 'y.vue', ssr: true });
assert.match(tpl.code, /ssrInterpolate/);
// Streaming renderer through Node streams.
const chunks = [];
await new Promise((resolve, reject) => {
  const stream = renderToNodeStream(createSSRApp({ render: () => h('section', Array.from({ length: 50 }, (_, i) => h('i', i))) }));
  stream.on('data', c => chunks.push(String(c))); stream.on('end', resolve); stream.on('error', reject);
});
assert.match(chunks.join(''), /^<section><i>0<\/i>.*<i>49<\/i><\/section>$/);
console.log('PASS vue-ssr');
