import assert from 'node:assert';
import { PassThrough, Writable } from 'node:stream';
import React, { Suspense, createContext, useContext, useState, use } from 'react';
import { renderToString, renderToPipeableStream, renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider, createStaticHandler, createStaticRouter, StaticRouterProvider, Link, Outlet, useLoaderData } from 'react-router';
import { QueryClient, QueryClientProvider, useQuery, dehydrate } from '@tanstack/react-query';
import { create } from 'zustand';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import { Provider, useSelector } from 'react-redux';
const h = React.createElement;
const Theme = createContext('light');
function Counter({ start }) { const [n] = useState(start); const theme = useContext(Theme); return h('b', { 'data-theme': theme }, `n=${n}`); }
assert.equal(renderToString(h(Theme.Provider, { value: 'dark' }, h(Counter, { start: 3 }))), '<b data-theme="dark">n=3</b>');
// Streaming SSR with Suspense: shell first, then the resolved boundary.
let resolveData; const dataPromise = new Promise(r => { resolveData = r; });
function Slow() { const v = use(dataPromise); return h('p', null, 'loaded ' + v); }
const app = h('main', null, h('h1', null, 'Shell'), h(Suspense, { fallback: h('i', null, 'loading…') }, h(Slow)));
const html = await new Promise((resolve, reject) => {
  let out = '';
  const sink = new Writable({ write(c, e, cb) { out += c; cb(); } });
  sink.on('finish', () => resolve(out));
  const { pipe } = renderToPipeableStream(app, { onShellReady() { pipe(sink); setTimeout(() => resolveData(42), 20); }, onError: reject });
});
assert.match(html, /<h1>Shell<\/h1>/); assert.match(html, /loading…/); assert.match(html, /loaded (<!-- -->)?42/);
// react-router data APIs on the server.
const routes = [{ path: '/', element: h('div', null, h(Outlet)), children: [{ path: 'users/:id', loader: ({ params }) => ({ name: 'user-' + params.id }), Component() { const d = useLoaderData(); return h('span', null, d.name); } }] }];
const handler = createStaticHandler(routes);
const context = await handler.query(new Request('http://localhost/users/7'));
const router = createStaticRouter(handler.dataRoutes, context);
assert.match(renderToString(h(StaticRouterProvider, { router, context })), /<span>user-7<\/span>/);
// react-query prefetch + dehydrate, zustand, redux toolkit.
const qc = new QueryClient();
await qc.prefetchQuery({ queryKey: ['todo', 1], queryFn: async () => ({ id: 1, title: 'ship' }) });
function Todo() { const { data } = useQuery({ queryKey: ['todo', 1], queryFn: () => null }); return h('u', null, data.title); }
assert.equal(renderToString(h(QueryClientProvider, { client: qc }, h(Todo))), '<u>ship</u>');
assert.equal(dehydrate(qc).queries[0].state.data.title, 'ship');
const useBear = create(set => ({ bears: 2, add: () => set(s => ({ bears: s.bears + 1 })) }));
useBear.getState().add(); assert.equal(useBear.getState().bears, 3);
const slice = createSlice({ name: 'c', initialState: { v: 1 }, reducers: { inc: s => { s.v++; } } });
const store = configureStore({ reducer: { c: slice.reducer } }); store.dispatch(slice.actions.inc());
function V() { return h('s', null, useSelector(s => s.c.v)); }
assert.equal(renderToStaticMarkup(h(Provider, { store }, h(V))), '<s>2</s>');
console.log('PASS react-ssr');
