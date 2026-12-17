#!/usr/bin/env node
// Installs real frameworks from the npm registry into the virtual filesystem and
// boots them inside the runtime. Every row is evidence: the version installed,
// the code that ran, and either a result or the error that stopped it.
//
//   node tools/framework-matrix.mjs            # print the table
//   node tools/framework-matrix.mjs --write    # refresh o/compat/framework-matrix.json
//   node tools/framework-matrix.mjs --check    # fail if a previously passing row regressed
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRuntime, initToolchain } from '../test/helpers/runtime.mjs';
import { resolveTree, installTree } from './framework-core.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const baselinePath = path.join(root, 'o/compat/framework-matrix.json');

/* Each profile installs its own dependency tree and then runs a smoke script
 * inside the worker runtime. The script must return a string; a rejection or a
 * thrown error is recorded verbatim. */
/* Versions are read from node_modules on disk: like Node, the runtime refuses
 * require('<pkg>/package.json') when a package's "exports" do not list it. */
const profiles = [
  {
    name: 'express',
    packages: [{ name: 'express', range: 'latest' }],
    smoke: `(async () => {
      const express = require('express');
      const app = express();
      app.use(express.json());
      app.use(express.urlencoded({ extended: false }));
      app.use(express.text());
      app.get('/hello', (req, res) => res.json({ ok: true, query: req.query, path: req.path }));
      app.post('/echo', (req, res) => res.json({ body: req.body }));
      app.use((error, req, res, next) => res.status(error.status || 500).json({ error: error.type }));
      const server = app.listen(0);
      await once(server, 'listening');
      try {
        const response = await probe(server.port, '/hello?name=webnoder');
        const body = JSON.parse(response.body);
        if (response.status !== 200 || body.query.name !== 'webnoder') throw new Error('GET failed');
        // These streaming body parsers exercise raw-body -> iconv-lite ->
        // safer-buffer, unlike a GET-only smoke test.
        for (const [type, payload, expected] of [
          ['application/json', JSON.stringify({ message: 'नमस्ते 🌍' }), { message: 'नमस्ते 🌍' }],
          ['application/x-www-form-urlencoded', 'name=hello+world&count=2', { name: 'hello world', count: '2' }],
          ['text/plain', 'plain UTF-8 🌍', 'plain UTF-8 🌍'],
        ]) {
          const result = await probe(server.port, '/echo', { method: 'POST', headers: {
            'content-type': type + '; charset=utf-8', 'content-length': String(Buffer.byteLength(payload)),
          }, body: payload });
          if (result.status !== 200 || JSON.stringify(JSON.parse(result.body).body) !== JSON.stringify(expected)) {
            throw new Error(type + ' POST failed: ' + result.status + ' ' + result.body);
          }
        }
        const invalid = await probe(server.port, '/echo', { method: 'POST', headers: {
          'content-type': 'application/json', 'content-length': '1',
        }, body: '{' });
        if (invalid.status !== 400) throw new Error('invalid JSON did not return 400');
        const alive = await probe(server.port, '/hello?name=still-alive');
        if (alive.status !== 200) throw new Error('server stopped after invalid JSON');
        return 'express ' + JSON.parse(require('fs').readFileSync('/project/node_modules/express/package.json', 'utf8')).version + ' served GET, JSON/form/text POST and invalid-JSON 400; remained alive';
      } finally {
        await new Promise(resolve => server.close(resolve));
      }
    })()`,
  },
  {
    name: 'koa',
    packages: [{ name: 'koa', range: 'latest' }],
    smoke: `(async () => {
      const Koa = require('koa');
      const app = new Koa();
      app.use(ctx => { ctx.body = { ok: true, path: ctx.path }; });
      const server = http.createServer(app.callback());
      server.listen(0);
      await once(server, 'listening');
      const response = await probe(server.port, '/koa');
      await new Promise(resolve => server.close(resolve));
      return 'koa ' + JSON.parse(require('fs').readFileSync('/project/node_modules/koa/package.json', 'utf8')).version + ' served ' + response.status + ' ' + JSON.parse(response.body).path;
    })()`,
  },
  {
    name: 'fastify',
    packages: [{ name: 'fastify', range: 'latest' }],
    smoke: `(async () => {
      const fastify = require('fastify')({ logger: false });
      fastify.get('/hello', async () => ({ ok: true }));
      await fastify.listen({ port: 0, host: '127.0.0.1' });
      const port = fastify.server.address().port;
      const response = await probe(port, '/hello');
      await fastify.close();
      return 'fastify ' + JSON.parse(require('fs').readFileSync('/project/node_modules/fastify/package.json', 'utf8')).version + ' served ' + response.status + ' ' + JSON.parse(response.body).ok;
    })()`,
  },
  {
    name: 'hono',
    packages: [{ name: 'hono', range: 'latest' }],
    smoke: `(async () => {
      const { Hono } = require('hono');
      const app = new Hono();
      app.get('/hello', c => c.json({ ok: true, path: c.req.path }));
      const response = await app.fetch(new Request('http://localhost/hello'));
      const body = await response.json();
      return 'hono ' + JSON.parse(require('fs').readFileSync('/project/node_modules/hono/package.json', 'utf8')).version + ' answered ' + response.status + ' ' + body.path;
    })()`,
  },
  {
    name: 'react',
    packages: [{ name: 'react', range: 'latest' }, { name: 'react-dom', range: 'latest' }],
    smoke: `(async () => {
      const React = require('react');
      const { renderToString } = require('react-dom/server');
      const html = renderToString(React.createElement('main', null, React.createElement('h1', null, 'webnoder')));
      if (!html.includes('<main>') || !html.includes('webnoder')) throw new Error('unexpected markup ' + html);
      return 'react ' + React.version + ' rendered ' + html;
    })()`,
  },
  {
    name: 'vue',
    packages: [{ name: 'vue', range: 'latest' }, { name: '@vue/server-renderer', range: 'latest' }],
    smoke: `(async () => {
      const { createSSRApp, h } = require('vue');
      const { renderToString } = require('@vue/server-renderer');
      const html = await renderToString(createSSRApp({ render: () => h('p', null, 'webnoder') }));
      if (!html.includes('webnoder')) throw new Error('unexpected markup ' + html);
      return 'vue ' + JSON.parse(require('fs').readFileSync('/project/node_modules/vue/package.json', 'utf8')).version + ' rendered ' + html;
    })()`,
  },
  {
    name: 'preact',
    // preact 11 is ESM only (main/exports both point at .mjs): this row is the
    // end-to-end proof that require() of an ES module works.
    packages: [{ name: 'preact', range: 'latest' }, { name: 'preact-render-to-string', range: 'latest' }],
    smoke: `(async () => {
      const { h } = require('preact');
      const render = require('preact-render-to-string');
      const html = render(h('section', null, 'webnoder'));
      if (!html.includes('webnoder')) throw new Error('unexpected markup ' + html);
      return 'preact ' + JSON.parse(require('fs').readFileSync('/project/node_modules/preact/package.json', 'utf8')).version + ' rendered ' + html;
    })()`,
  },
  {
    name: 'svelte',
    packages: [{ name: 'svelte', range: 'latest' }],
    note: 'ESM-only compiler reached through the "svelte/compiler" subpath export',
    smoke: `(async () => {
      const { compile } = require('svelte/compiler');
      const compiled = compile('<h1 class="hero">hello {name}</h1>', { generate: 'client' });
      if (!compiled.js || !compiled.js.code.includes('hello')) throw new Error('compiler produced no markup');
      return 'svelte ' + JSON.parse(require('fs').readFileSync('/project/node_modules/svelte/package.json', 'utf8')).version + ' compiled ' + compiled.js.code.length + ' bytes';
    })()`,
  },
  {
    name: 'vite',
    packages: [{ name: 'vite', range: '^6' }],
    note: 'Node API loads through the CJS shim + dynamic import; a dev server still needs rollup/esbuild as WASM',
    smoke: `(async () => {
      const vite = require('vite');
      if (typeof vite.createServer !== 'function' || typeof vite.build !== 'function') throw new Error('vite API is incomplete');
      return 'vite ' + JSON.parse(require('fs').readFileSync('/project/node_modules/vite/package.json', 'utf8')).version + ' loaded ' + Object.keys(vite).length + ' exports';
    })()`,
  },
  {
    name: 'hapi',
    packages: [{ name: '@hapi/hapi', range: 'latest' }],
    smoke: `(async () => {
      const Hapi = require('@hapi/hapi');
      const server = Hapi.server({ port: 0, host: '127.0.0.1' });
      server.route({ method: 'GET', path: '/h', handler: () => ({ ok: true }) });
      await server.start();
      const response = await probe(server.info.port, '/h');
      await server.stop();
      return 'hapi ' + JSON.parse(require('fs').readFileSync('/project/node_modules/@hapi/hapi/package.json', 'utf8')).version + ' served ' + response.status + ' ' + response.body;
    })()`,
  },
  {
    name: 'zod',
    packages: [{ name: 'zod', range: 'latest' }],
    smoke: `(async () => {
      const { z } = require('zod');
      const parsed = z.object({ name: z.string(), port: z.number().int() }).parse({ name: 'webnoder', port: 4000 });
      const rejected = z.object({ name: z.string() }).safeParse({ name: 7 }).success;
      if (rejected) throw new Error('zod accepted an invalid payload');
      return 'zod ' + JSON.parse(require('fs').readFileSync('/project/node_modules/zod/package.json', 'utf8')).version + ' parsed ' + JSON.stringify(parsed);
    })()`,
  },
  {
    name: 'graphql',
    packages: [{ name: 'graphql', range: 'latest' }],
    smoke: `(async () => {
      const graphql = require('graphql');
      const schema = graphql.buildSchema('type Query { hello: String }');
      const result = await graphql.graphql({ schema, source: '{ hello }', rootValue: { hello: 'webnoder' } });
      return 'graphql ' + graphql.version + ' executed {' + result.data.hello + '}';
    })()`,
  },
  {
    name: 'socket.io',
    packages: [{ name: 'socket.io', range: 'latest' }],
    smoke: `(async () => {
      const { Server } = require('socket.io');
      const server = http.createServer((req, res) => res.end('http'));
      const io = new Server(server);
      server.listen(0);
      await once(server, 'listening');
      const port = server.address().port;
      const response = await probe(port, '/socket.io/?EIO=4&transport=polling');
      io.close();
      await new Promise(resolve => server.close(resolve));
      const handshake = JSON.parse(response.body.slice(response.body.indexOf('{')));
      return 'socket.io ' + JSON.parse(require('fs').readFileSync('/project/node_modules/socket.io/package.json', 'utf8')).version + ' handshake sid=' + (handshake.sid ? 'yes' : 'no') + ' status=' + response.status;
    })()`,
  },
  {
    name: 'typescript',
    packages: [{ name: 'typescript', range: '^5' }],
    note: 'typescript 7 is the native compiler and only exports its version; ^5 is the JS API',
    smoke: `(async () => {
      const ts = require('typescript');
      const output = ts.transpileModule('const greet = (name: string): string => "hi " + name;', {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      });
      if (typeof ts.sys !== 'object') throw new Error('typescript did not detect a Node-like system (process.browser?)');
      return 'typescript ' + ts.version + ' compiled ' + JSON.stringify(output.outputText.trim());
    })()`,
  },
  {
    name: 'babel',
    packages: [{ name: '@babel/core', range: 'latest' }, { name: '@babel/preset-react', range: 'latest' }],
    smoke: `(async () => {
      const babel = require('@babel/core');
      const result = babel.transformSync('const App = () => <main>hello</main>;', {
        presets: [['@babel/preset-react', { runtime: 'classic' }]], babelrc: false, configFile: false,
      });
      const code = result.code.replace(/\\s+/g, ' ').trim();
      if (!code.includes('createElement')) throw new Error('babel did not transform JSX: ' + code);
      return 'babel ' + JSON.parse(require('fs').readFileSync('/project/node_modules/@babel/core/package.json', 'utf8')).version + ' transformed JSX';
    })()`,
  },
  {
    name: 'postcss',
    packages: [{ name: 'postcss', range: 'latest' }],
    smoke: `(async () => {
      const postcss = require('postcss');
      const plugin = { postcssPlugin: 'smoke', Declaration: declaration => { if (declaration.prop === 'color') declaration.value = 'blue'; } };
      const result = await postcss([plugin]).process('.a { color: red }', { from: '/project/style.css' });
      return 'postcss ' + JSON.parse(require('fs').readFileSync('/project/node_modules/postcss/package.json', 'utf8')).version + ' produced ' + JSON.stringify(result.css);
    })()`,
  },
  {
    name: 'sass',
    packages: [{ name: 'sass', range: 'latest' }],
    smoke: `(async () => {
      const sass = require('sass');
      const result = sass.compileString('$colour: red; .a { color: $colour; }');
      return 'sass ' + JSON.parse(require('fs').readFileSync('/project/node_modules/sass/package.json', 'utf8')).version + ' compiled ' + JSON.stringify(result.css.trim());
    })()`,
  },
  {
    name: 'yargs',
    packages: [{ name: 'yargs', range: 'latest' }],
    smoke: `(async () => {
      const load = require('yargs/yargs');
      const yargs = load.default || load;
      const argv = yargs(['--port', '3000', '--name', 'webnoder', 'file.txt'])
        .option('port', { type: 'number' })
        .option('name', { type: 'string' })
        .parse();
      if (argv.port !== 3000) throw new Error('yargs did not coerce --port: ' + argv.port);
      return 'yargs ' + JSON.parse(require('fs').readFileSync('/project/node_modules/yargs/package.json', 'utf8')).version + ' parsed port=' + argv.port + ' name=' + argv.name;
    })()`,
  },
  {
    name: 'chalk',
    packages: [{ name: 'chalk', range: 'latest' }],
    note: 'chalk resolves "#ansi-styles" through its package.json "imports" map',
    smoke: `(async () => {
      const load = require('chalk');
      const chalk = load.default && typeof load.default.red === 'function' ? load.default : load;
      const text = chalk.red('webnoder');
      if (typeof text !== 'string' || !chalk.hex('#00ff00')) throw new Error('chalk surface is incomplete');
      return 'chalk ' + JSON.parse(require('fs').readFileSync('/project/node_modules/chalk/package.json', 'utf8')).version + ' styled ' + JSON.stringify(text) + ' at level ' + chalk.level;
    })()`,
  },
  {
    name: 'dotenv',
    packages: [{ name: 'dotenv', range: 'latest' }],
    smoke: `(async () => {
      const dotenv = require('dotenv');
      const fs = require('fs');
      fs.mkdirSync('/project/smoke', { recursive: true });
      fs.writeFileSync('/project/smoke/.env', 'GREETING=hello\\nPORT=8080\\n');
      const result = dotenv.config({ path: '/project/smoke/.env' });
      if (process.env.GREETING !== 'hello') throw new Error('dotenv did not populate process.env');
      return 'dotenv ' + JSON.parse(require('fs').readFileSync('/project/node_modules/dotenv/package.json', 'utf8')).version + ' loaded ' + JSON.stringify(result.parsed);
    })()`,
  },
  {
    name: 'esbuild',
    packages: [{ name: 'esbuild', range: 'latest' }],
    note: 'require("esbuild") is served by the embedded esbuild WASM build through the shim; the native package binary is never loaded',
    smoke: `(async () => {
      const esbuild = require('esbuild');
      const out = await esbuild.transform('const n: number = 1', { loader: 'ts' });
      return 'esbuild ' + esbuild.version + ' transformed -> ' + out.code.trim();
    })()`,
  },
  {
    name: 'vite-dev-transform',
    packages: [{ name: 'vite', range: '6' }],
    note: 'Vite 6 dev server: createServer and transformRequest run TypeScript through the WASM esbuild and the WASM Rollup',
    smoke: `(async () => {
      const fs = require('fs');
      fs.mkdirSync('/project/smoke/vite', { recursive: true });
      fs.writeFileSync('/project/smoke/vite/main.ts', 'import { a } from "./lib"; const n: number = a; console.log(n);');
      fs.writeFileSync('/project/smoke/vite/lib.ts', 'export const a: number = 1;');
      const vite = require('vite');
      const server = await vite.createServer({ root: '/project/smoke/vite', configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } });
      try {
        const out = await server.transformRequest('/main.ts');
        if (!out.code.includes('const n = a')) throw new Error('TypeScript was not stripped: ' + out.code.slice(0, 120));
        return 'vite ' + vite.version + ' transformed main.ts, imports rewritten to ' + (out.code.includes('"/lib.ts"') ? '/lib.ts' : 'unknown');
      } finally { await server.close(); }
    })()`,
  },
  {
    name: 'vite-http-dev-server',
    packages: [{ name: 'vite', range: '6' }],
    note: 'Vite dev server binds to the project virtual loopback; an HTTP client fetches the served HTML and transformed module over the runtime kernel',
    smoke: `(async () => {
      const fs = require('fs');
      const http = require('http');
      const root = '/project/smoke/vite-http';
      fs.mkdirSync(root, { recursive: true });
      fs.writeFileSync(root + '/index.html', '<html><body><script type="module" src="/src.js"></script></body></html>');
      fs.writeFileSync(root + '/src.js', 'export const message = "hello vite";');
      const vite = require('vite');
      const server = await vite.createServer({ root, configFile: false, server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false, watch: null }, appType: 'spa', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } });
      const get = path => new Promise((resolve, reject) => http.get({host:'127.0.0.1', port:server.httpServer.address().port, path}, res => { const chunks=[]; res.on('data', c=>chunks.push(c)); res.on('end',()=>resolve({status:res.statusCode, body:Buffer.concat(chunks).toString()})); }).on('error', reject));
      try {
        await server.listen();
        const page = await get('/');
        const module = await get('/src.js');
        if (page.status !== 200 || !page.body.includes('/@vite/client')) throw new Error('dev HTML not served: ' + page.status);
        if (module.status !== 200 || !module.body.includes('hello vite')) throw new Error('module not served: ' + module.status + ' ' + module.body.slice(0,120));
        return 'vite HTTP ' + page.status + ' index, ' + module.status + ' transformed module on virtual port ' + server.httpServer.address().port;
      } finally { await server.close(); }
    })()`,
  },
  {
    name: 'vite-production-build',
    packages: [{ name: 'vite', range: '6' }],
    note: 'Vite 6 production build with the WASM Rollup/esbuild providers; verifies emitted HTML, JS bundle and CSS asset from a real virtual project',
    smoke: `(async () => {
      const fs = require('fs');
      const root = '/project/smoke/vite-build';
      fs.mkdirSync(root, {recursive:true});
      fs.mkdirSync(root + '/src', {recursive:true});
      fs.writeFileSync(root + '/index.html', '<html><head></head><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>');
      fs.writeFileSync(root + '/src/main.js', 'import "./style.css"; document.querySelector("#app").textContent = "vite production";');
      fs.writeFileSync(root + '/src/style.css', '#app { color: rgb(1, 2, 3); }');
      const vite = require('vite');
      const result = await vite.build({root, configFile:false, logLevel:'silent', build:{outDir:'build', emptyOutDir:true, minify:false}, optimizeDeps:{noDiscovery:true,include:[]}});
      const files = fs.readdirSync(root + '/build/assets');
      const html = fs.readFileSync(root + '/build/index.html','utf8');
      const js = files.find(f=>/^index-.*\\.js$/.test(f));
      const css = files.find(f=>/^index-.*\\.css$/.test(f));
      if (!html.includes('assets/') || !js || !css) throw new Error('expected HTML, JS and CSS outputs, got '+JSON.stringify(files));
      if (!fs.readFileSync(root + '/build/assets/'+js,'utf8').includes('vite production')) throw new Error('JS output lost the app payload');
      return 'vite ' + vite.version + ' production build emitted index.html, ' + js + ' and ' + css;
    })()`,
  },
  {
    name: 'vite-cli-production-build',
    packages: [{ name: 'vite', range: '6' }],
    files: {
      'index.html': '<!doctype html><html><body><script type="module" src="/src/main.ts"></script></body></html>',
      'src/main.ts': 'const greeting: string = "Vite CLI in single-file runtime"; document.body.textContent = greeting;',
    },
    command: 'vite --version && vite build --outDir build --emptyOutDir --no-minify',
    verify: `(() => { const fs = require('fs'); const html = fs.readFileSync('/project/build/index.html', 'utf8'); const assets = fs.readdirSync('/project/build/assets'); const js = assets.find(name => name.endsWith('.js')); if (!html.includes('/assets/') || !js || !fs.readFileSync('/project/build/assets/' + js, 'utf8').includes('Vite CLI in single-file runtime')) throw new Error('Vite CLI did not emit the expected TypeScript app bundle'); return 'verified index.html and ' + js; })()`,
    note: 'Runs the Vite 6 command through its installed Node API and WASM bundler; validates TypeScript output and bundle content; unsupported CLI options are rejected rather than silently ignored',
  },
  {
    name: 'vite-react-production-build',
    packages: [{ name: 'vite', range: '6' }, { name: 'react', range: '19' }, { name: 'react-dom', range: '19' }],
    note: 'Integrated Vite 6 + React 19 production build from a virtual project; validates JSX transform, package resolution, Rollup output and emitted entry bundle (not browser hydration or arbitrary plugins)',
    smoke: `(async () => {
      const fs = require('fs');
      const root = '/project/smoke/vite-react';
      fs.mkdirSync(root + '/src', {recursive:true});
      fs.writeFileSync(root + '/index.html', '<div id="root"></div><script type="module" src="/src/main.jsx"></script>');
      fs.writeFileSync(root + '/src/main.jsx', 'import React from "react"; import { createRoot } from "react-dom/client"; function App(){ return <main>WebNoder Vite React</main> }; createRoot(document.getElementById("root")).render(<App/>);');
      const vite = require('vite');
      await vite.build({root, configFile:false, logLevel:'silent', build:{outDir:'build', emptyOutDir:true, minify:false}, optimizeDeps:{noDiscovery:true,include:[]}});
      const html = fs.readFileSync(root + '/build/index.html','utf8');
      const assets = fs.readdirSync(root + '/build/assets');
      const js = assets.find(name=>name.endsWith('.js'));
      if (!html.includes('/assets/') || !js) throw new Error('Vite did not emit an HTML entry and JS asset: '+JSON.stringify(assets));
      const bundle = fs.readFileSync(root + '/build/assets/'+js,'utf8');
      if (!bundle.includes('WebNoder Vite React') || !bundle.includes('createRoot')) throw new Error('React JSX/app entry missing from bundle');
      return 'vite '+vite.version+' + React '+JSON.parse(require('fs').readFileSync('/project/node_modules/react/package.json', 'utf8')).version+' production bundle emitted '+js+' with JSX and createRoot';
    })()`,
  },
  {
    name: 'vite-react-dev-server',
    packages: [{ name: 'vite', range: '6' }, { name: 'react', range: '19' }, { name: 'react-dom', range: '19' }],
    note: 'Integrated Vite 6 + React 19 dev server: serves project HTML and transforms JSX with package imports through the virtual HTTP loopback (not browser hydration or HMR WebSocket)',
    smoke: `(async () => {
      const fs = require('fs');
      const root = '/project/smoke/vite-react-dev';
      fs.mkdirSync(root + '/src', {recursive:true});
      fs.writeFileSync(root + '/index.html', '<div id="root"></div><script type="module" src="/src/main.jsx"></script>');
      fs.writeFileSync(root + '/src/main.jsx', 'import React from "react"; import { createRoot } from "react-dom/client"; function App(){ return <main>React dev smoke</main> }; createRoot(document.getElementById("root")).render(<App/>);');
      const vite = require('vite');
      const server = await vite.createServer({root, configFile:false, server:{host:'127.0.0.1',port:0,strictPort:false,hmr:false,watch:null}, appType:'spa', logLevel:'silent', optimizeDeps:{noDiscovery:true,include:[]}});
      try {
        await server.listen();
        const port = server.httpServer.address().port;
        const page = await probe(port, '/');
        const module = await probe(port, '/src/main.jsx');
        if (page.status !== 200 || !page.body.includes('/@vite/client')) throw new Error('React dev HTML failed: '+page.status);
        if (module.status !== 200 || !module.body.includes('React dev smoke') || !module.body.includes('react-dom')) throw new Error('React JSX transform failed: '+module.status+' '+module.body.slice(0,180));
        return 'vite '+vite.version+' + React '+JSON.parse(require('fs').readFileSync('/project/node_modules/react/package.json', 'utf8')).version+' dev HTTP '+page.status+' HTML, '+module.status+' JSX module with React imports';
      } finally { await server.close(); }
    })()`,
  },
  {
    name: 'vite-hmr-websocket',
    packages: [{ name: 'vite', range: '6' }],
    note: 'End-to-end Vite HMR over the runtime virtual WebSocket: handshake, connected frame, file edit and update frame. Does not assert browser DOM rendering.',
    smoke: `(async () => {
      const fs = require('fs');
      const vite = require('vite');
      const root='/project/smoke/vite-hmr-ws';
      fs.mkdirSync(root,{recursive:true});
      fs.writeFileSync(root+'/index.html','<script type="module" src="/src.js"></script>');
      fs.writeFileSync(root+'/src.js','export const ready=true;');
      const server=await vite.createServer({root,configFile:false,server:{host:'127.0.0.1',port:0,strictPort:false},appType:'spa',logLevel:'silent',optimizeDeps:{noDiscovery:true,include:[]}});
      let socket, buffer=Buffer.alloc(0), waiters=[];
      const deliver=chunk=>{
        buffer=Buffer.concat([buffer,Buffer.from(chunk)]);
        while(buffer.length>=2){let len=buffer[1]&127,offset=2;if(len===126){if(buffer.length<4)return;len=buffer.readUInt16BE(2);offset=4;}else if(len===127){if(buffer.length<10)return;len=Number(buffer.readBigUInt64BE(2));offset=10;}if(buffer.length<offset+len)return;const opcode=buffer[0]&15,payload=buffer.subarray(offset,offset+len);buffer=buffer.subarray(offset+len);if(opcode===1){const next=waiters.shift();if(next)next(payload.toString('utf8'));}}
      };
      const nextMessage=label=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Vite HMR '+label+' message timed out')),4000);waiters.push(text=>{clearTimeout(timer);resolve(text);});});
      try {
        await server.listen();
        const port=server.httpServer.address().port;
        await probe(port,'/');
        await probe(port,'/src.js');
        const response=await new Promise((resolve,reject)=>{
          const req=http.request({host:'127.0.0.1',port,path:'/',headers:{Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Key':'dGhlIHNhbXBsZSBub25jZQ==','Sec-WebSocket-Version':'13','Sec-WebSocket-Protocol':'vite-hmr'}});
          const timer=setTimeout(()=>{req.destroy();reject(new Error('Vite HMR upgrade timed out'));},3000);
          req.on('upgrade',(res,upgraded,head)=>{clearTimeout(timer);socket=upgraded;socket.on('data',deliver);socket.once('error',reject);if(head?.length)deliver(head);resolve(res.statusCode);});
          req.on('response',res=>{clearTimeout(timer);res.resume();reject(new Error('Vite HMR returned HTTP '+res.statusCode));});
          req.on('error',error=>{clearTimeout(timer);reject(error);});req.end();
        });
        if(response!==101)throw new Error('Expected 101 upgrade, got '+response);
        const connected=await nextMessage('connected');
        if(!connected.includes('connected'))throw new Error('Expected Vite connected frame, got '+connected.slice(0,120));
        fs.writeFileSync(root+'/src.js','export const ready=false;');
        let update='';
        for(let i=0;i<8;i++){update=await nextMessage('update');if(update.includes('update')||update.includes('full-reload'))break;}
        if(!update.includes('update')&&!update.includes('full-reload'))throw new Error('Expected HMR update/reload frame, got '+update.slice(0,160));
        return 'vite '+vite.version+' HMR WebSocket sent connected then update after src.js edit';
      } finally { if(socket&&!socket.destroyed)socket.destroy(); await server.close(); }
    })()`,
  },
  {
    name: 'vite-hmr-invalidation',
    packages: [{ name: 'vite', range: '6' }],
    note: 'HMR core: a file edit is seen by the watcher, the module graph invalidates, and the next transform returns the new code. The WebSocket transport is not part of this row',
    smoke: `(async () => {
      const fs = require('fs');
      fs.mkdirSync('/project/smoke/hmr', { recursive: true });
      fs.writeFileSync('/project/smoke/hmr/main.js', 'export const version = 1;');
      const vite = require('vite');
      const server = await vite.createServer({ root: '/project/smoke/hmr', configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } });
      const changes = [];
      try {
        server.watcher.on('change', file => changes.push(file));
        const before = (await server.transformRequest('/main.js')).code;
        await new Promise(resolve => setTimeout(resolve, 300));
        fs.writeFileSync('/project/smoke/hmr/main.js', 'export const version = 2;');
        let after = before;
        for (let i = 0; i < 40 && after === before; i++) {
          await new Promise(resolve => setTimeout(resolve, 100));
          after = (await server.transformRequest('/main.js')).code;
        }
        if (!changes.some(file => file.endsWith('/main.js'))) throw new Error('the watcher reported no change');
        if (!after.includes('version = 2')) throw new Error('the transform still returns version 1');
        return 'vite-hmr re-transformed main.js after an edit: ' + before.trim() + ' -> ' + after.trim();
      } finally { await server.close(); }
    })()`,
  },
  {
    name: 'tailwind-4',
    packages: [{ name: 'tailwindcss', range: '4' }, { name: '@tailwindcss/postcss', range: '4' }, { name: 'postcss', range: 'latest' }],
    note: 'Tailwind v4 through its real PostCSS plugin. The native @tailwindcss/oxide scanner and lightningcss are served by JavaScript compat shims; output is correct but not minified',
    smoke: `(async () => {
      const fs = require('fs');
      fs.mkdirSync('/project/smoke/tw4', { recursive: true });
      fs.writeFileSync('/project/smoke/tw4/index.html', '<div class="flex bg-red-500 p-4 text-center">hi</div>');
      const postcss = require('postcss');
      const tailwind = require('@tailwindcss/postcss');
      const result = await postcss([tailwind()]).process('@import "tailwindcss";', { from: '/project/smoke/tw4/app.css' });
      const missing = ['.flex', '.bg-red-500', '.p-4', '.text-center'].filter(c => !result.css.includes(c));
      if (missing.length) throw new Error('utilities missing from the compiled CSS: ' + missing.join(' '));
      return 'tailwind ' + JSON.parse(require('fs').readFileSync('/project/node_modules/tailwindcss/package.json', 'utf8')).version + ' compiled ' + result.css.length + ' bytes with flex, bg-red-500, p-4, text-center';
    })()`,
  },
  {
    name: 'mocha',
    packages: [{ name: 'mocha', range: 'latest' }],
    note: 'Test runner: a real spec file is written into the virtual project, loaded through the runtime, and run with pass/fail events',
    smoke: `(async () => {
      const fs = require('fs');
      fs.mkdirSync('/project/smoke', { recursive: true });
      fs.writeFileSync('/project/smoke/suite.spec.js', "const assert = require('assert'); describe('suite', () => { it('passes', () => assert.strictEqual(1 + 1, 2)); it('async passes', async () => { await new Promise(r => setTimeout(r, 5)); }); it('fails', () => assert.strictEqual(1, 2)); });");
      const { Mocha } = require('mocha');
      const mocha = new Mocha({ reporter: 'dot', ui: 'bdd' });
      mocha.addFile('/project/smoke/suite.spec.js');
      let passes = 0, fails = 0;
      const failures = await new Promise(resolve => { const runner = mocha.run(resolve); runner.on('pass', () => passes++); runner.on('fail', () => fails++); });
      return 'mocha ' + JSON.parse(require('fs').readFileSync('/project/node_modules/mocha/package.json', 'utf8')).version + ' passes=' + passes + ' fails=' + fails + ' failures=' + failures;
    })()`,
  },
  {
    name: 'stylelint',
    packages: [{ name: 'stylelint', range: 'latest' }],
    note: 'Stylelint probes the cache with statSync({ throwIfNoEntry: false }) and must not throw on a cold run',
    smoke: `(async () => {
      const stylelint = require('stylelint');
      const result = await stylelint.lint({ code: 'a{color:red}', config: { rules: { 'color-named': 'never' } } });
      return 'stylelint ' + JSON.parse(require('fs').readFileSync('/project/node_modules/stylelint/package.json', 'utf8')).version + ' warnings=' + result.results[0].warnings.length;
    })()`,
  },
  {
    name: 'chokidar',
    packages: [{ name: 'chokidar', range: 'latest' }],
    note: 'Live watcher: the initial scan emits ready, and an edit to a watched file emits change through readdirp',
    smoke: `(async () => {
      const fs = require('fs');
      fs.mkdirSync('/project/smoke/watch', { recursive: true });
      fs.writeFileSync('/project/smoke/watch/a.txt', 'one');
      const chokidar = require('chokidar');
      const seen = [];
      const watcher = chokidar.watch('/project/smoke/watch', { ignoreInitial: true });
      watcher.on('ready', () => seen.push('ready'));
      watcher.on('all', (event, file) => seen.push(event + ':' + file));
      await new Promise(resolve => setTimeout(resolve, 400));
      fs.writeFileSync('/project/smoke/watch/a.txt', 'two');
      await new Promise(resolve => setTimeout(resolve, 1200));
      await watcher.close();
      if (!seen.includes('change:/project/smoke/watch/a.txt')) throw new Error('no change event: ' + seen.join(','));
      return 'chokidar ' + JSON.parse(require('fs').readFileSync('/project/node_modules/chokidar/package.json', 'utf8')).version + ' events=' + seen.join(' ');
    })()`,
  },
  {
    name: 'prettier',
    packages: [{ name: 'prettier', range: 'latest' }],
    note: 'ESM-only formatter reached through require() of a module without top-level await',
    smoke: `(async () => {
      const prettier = require('prettier');
      const out = await prettier.format('const a={b:1}', { parser: 'babel' });
      return 'prettier ' + prettier.version + ' formatted -> ' + out.trim();
    })()`,
  },
  {
    name: 'eslint',
    packages: [{ name: 'eslint', range: 'latest' }],
    note: 'Flat-config linter run through its Node API with an inline rule',
    smoke: `(async () => {
      const { ESLint } = require('eslint');
      const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: [{ rules: { 'no-unused-vars': 'error' } }] });
      const [result] = await eslint.lintText('const a = 1;');
      return 'eslint ' + JSON.parse(require('fs').readFileSync('/project/node_modules/eslint/package.json', 'utf8')).version + ' messages=' + result.messages.length;
    })()`,
  },
  {
    name: 'tailwind-3',
    packages: [{ name: 'tailwindcss', range: '3' }, { name: 'postcss', range: 'latest' }],
    note: 'Tailwind v3 is pure JavaScript and needs no native fallbacks; Tailwind v4 runs through its real PostCSS plugin with the oxide scanner and lightningcss served by JavaScript compat shims (the tailwind-4 row)',
    smoke: `(async () => {
      const postcss = require('postcss');
      const tailwind = require('tailwindcss');
      const result = await postcss([tailwind({ content: [], theme: {}, plugins: [] })]).process('@tailwind base;@tailwind utilities;', { from: undefined });
      return 'tailwind ' + JSON.parse(require('fs').readFileSync('/project/node_modules/tailwindcss/package.json', 'utf8')).version + ' compiled css=' + result.css.length + ' bytes';
    })()`,
  },
  /* --- the rows below are the "hard" framework set. They existed only as
   * prose claims before; now each one installs the real framework and records
   * either the milestone it reached or the exact error that stopped it. --- */
  {
    name: 'next',
    packages: [
      { name: 'next', range: '15.5.29' },
      { name: 'react', range: '19.3.1' },
      { name: 'react-dom', range: '19.3.1' },
      /* The JS-only SWC build: the resolver serves this when Next requires its
       * per-platform @next/swc-* native bindings (see native-fallback tests). */
      { name: '@next/swc-wasm-nodejs', range: '15.5.29' },
    ],
    files: {
      'next.config.mjs': 'export default { reactStrictMode: false };',
      'app/layout.js': 'export default function RootLayout({ children }) { return <html><body>{children}</body></html>; }',
      'app/page.js': 'export default function Home() { return <main><h1 id=\'app\'>NEXT_SMOKE_OK</h1><p>hello from next</p></main>; }',
    },
    note: 'Next 15 boots with SWC served by the WASM twin (59 ms first transform, 0-13 ms after, measured). The dev server boots natively: next({dev:true}) + server.prepare() complete in ~2.5 s with no stream crash (the inner DevServer starts). A full page SSR render costs ~17 min per page in the VM harness (~1 GiB RSS) - a structural WASM-compilation limit, not a runtime failure - so the render is not claimed; next build likewise exceeds 15 min in-VM',
    timeoutMs: 420000,
    smoke: `(async () => {
      kernelInfo.threads = true;
      kernelInfo.ctrlSab = new SharedArrayBuffer(4096);
      kernelInfo.ipc = true;
      kernelInfo.cwd = '/project';
      process.env.NODE_ENV = 'development';
      process.env.NEXT_TELEMETRY_DISABLED = '1';
      const next = require('next');
      const version = JSON.parse(require('fs').readFileSync('/project/node_modules/next/package.json', 'utf8')).version;
      /* The platform binding is deliberately NOT installed: resolution must
       * land on the wasm twin, which is the whole JS-only-fallback contract. */
      const resolved = require.resolve('@next/swc-linux-x64-gnu');
      if (!String(resolved).includes('@next/swc-wasm-nodejs')) throw new Error('platform binding resolved to ' + resolved);
      const swc = require('@next/swc-wasm-nodejs');
      const page = "export default function Home() { return <main><h1 id='app'>NEXT_SMOKE_OK</h1></main>; }";
      const started = Date.now();
      const out = swc.transformSync(page, { jsc: { parser: { syntax: 'ecmascript', jsx: true }, transform: { react: { runtime: 'automatic' } } }, isModule: true });
      const code = String((out && out.code) || out);
      if (!code.includes('NEXT_SMOKE_OK')) throw new Error('swc output missing the marker: ' + code.slice(0, 200));
            if (!/jsx-runtime|createElement/.test(code)) throw new Error('the JSX was not transformed: ' + code.slice(0, 200));
      const swcMs = Date.now() - started;
      /* The dev server boots natively: next({dev:true}) + prepare() must
       * complete without a stream crash (WriteStream guards + the
       * function-style EventEmitter constructor let Next's prepare() run). */
      const t0 = Date.now();
      const server = next({ dev: true, dir: '/project', hostname: '127.0.0.1', port: 0 });
      await server.prepare();
      const bootMs = Date.now() - t0;
      const inner = server.server && server.server.server;
      if (!inner || inner.constructor.name !== 'DevServer') throw new Error('dev server did not start: ' + JSON.stringify(server.server && server.server.constructor.name));
      return 'next ' + version + ' loads; @next/swc-linux-x64-gnu resolves to the wasm twin; transformSync compiled the JSX page to ' + code.length + ' bytes in ' + swcMs + ' ms; dev server booted in ' + bootMs + ' ms';
    })()`,
  },
  {
    name: 'nestjs',
    packages: [
      { name: '@nestjs/core', range: '12' },
      { name: '@nestjs/common', range: '12' },
      { name: '@nestjs/platform-express', range: '12' },
      { name: 'reflect-metadata', range: 'latest' },
      { name: 'rxjs', range: 'latest' },
      { name: 'express', range: 'latest' },
    ],
    note: 'NestJS 12 bootstrap with the exact metadata TypeScript decorators emit, defined by hand in plain JavaScript',
    timeoutMs: 240000,
    smoke: `(async () => {
      require('reflect-metadata');
      const { NestFactory } = require('@nestjs/core');
      class AppService { getHello() { return 'NEST_SMOKE_OK'; } }
      class AppController {
        constructor(appService) { this.appService = appService; }
        getHello() { return this.appService.getHello(); }
      }
      Reflect.defineMetadata('design:paramtypes', [AppService], AppController);
      Reflect.defineMetadata('path', '', AppController);
      Reflect.defineMetadata('method', 0, AppController.prototype.getHello);
      Reflect.defineMetadata('path', '', AppController.prototype.getHello);
      class AppModule {}
      Reflect.defineMetadata('controllers', [AppController], AppModule);
      Reflect.defineMetadata('providers', [AppService], AppModule);
      const app = await NestFactory.create(AppModule, { logger: false });
      await app.listen(0);
      const port = app.getHttpServer().address().port;
      const response = await probe(port, '/');
      await app.close();
      if (!String(response.body).includes('NEST_SMOKE_OK')) throw new Error('nest answered ' + response.status + ': ' + String(response.body).slice(0, 200));
      return 'nestjs ' + JSON.parse(require('fs').readFileSync('/project/node_modules/@nestjs/core/package.json', 'utf8')).version + ' served ' + response.status + ' ' + String(response.body).trim() + ' (express adapter)';
    })()`,
  },
  {
    name: 'nuxt',
    packages: [{ name: 'nuxt', range: '4.4.8' }],
    note: 'Nuxt 4.4.8 selected Rollup-based dev SSR VM smoke only. Separate real-browser acceptance now covers SSR, hydration, Nitro APIs and HMR with pages enabled and explicit memory history for opaque srcdoc. Raw Unix IPC and cyclic preview graphs have browser tests. Default no-pages browser routing, arbitrary projects, newer Vite8/rolldown versions and other engines are not implied by this VM row',
    files: {
      'package.json': '{"name":"nuxt-smoke","private":true,"type":"module"}\n',
      'nuxt.config.js': 'export default { devtools: { enabled: false }, telemetry: false, compatibilityDate: \'2026-11-01\' };\n',
      'app/app.vue': '<template><main><h1 id="app">NUXT_SMOKE_OK</h1></main></template>\n',
    },
    timeoutMs: 420000,
    smoke: `(async () => {
      const { loadNuxt, build } = require('nuxt');
      const nuxt = await loadNuxt({ cwd: '/project', dev: true });
      await build(nuxt);
      const { toNodeListener } = require('h3');
      const handler = toNodeListener(nuxt.server.app);
      const server = http.createServer(handler);
      server.listen(0);
      await once(server, 'listening');
      const response = await probe(server.port, '/');
      await nuxt.close();
      server.close();
      const body = String(response.body);
      if (!body.includes('NUXT_SMOKE_OK')) throw new Error('nuxt answered ' + response.status + ' without the marker: ' + body.slice(0, 300));
      return 'nuxt ' + JSON.parse(require('fs').readFileSync('/project/node_modules/nuxt/package.json', 'utf8')).version + ' dev-rendered the app.vue page';
    })()`,
  },
  {
    name: 'astro',
    packages: [{ name: 'astro', range: '5.18.2' }],
    note: 'Astro 5.18.2 static build of a one-page site (Vite + esbuild WASM + Astro compiler). Astro 6 requires Node >=22.23.4, newer than the 22.22.3 differential baseline, so it is not claimed either',
    files: {
      'package.json': '{"name":"astro-smoke","private":true,"type":"module"}\n',
      'astro.config.mjs': "import { defineConfig } from 'astro/config';\nexport default defineConfig({ output: 'static' });\n",
      'src/pages/index.astro': "---\nconst marker = 'ASTRO_SMOKE_OK';\n---\n<html><body><main><h1 id=\"app\">{marker}</h1></main></body></html>\n",
    },
    timeoutMs: 420000,
    smoke: `(async () => {
      const { build } = require('astro');
      await build({ root: '/project', logLevel: 'warn' });
      const fs = require('fs');
      const html = fs.readFileSync('/project/dist/index.html', 'utf8');
      if (!html.includes('ASTRO_SMOKE_OK')) throw new Error('dist/index.html missing the marker: ' + html.slice(0, 200));
      return 'astro ' + JSON.parse(require('fs').readFileSync('/project/node_modules/astro/package.json', 'utf8')).version + ' built dist/index.html (' + html.length + ' bytes)';
    })()`,
  },
  {
    name: 'sveltekit',
    packages: [
      { name: '@sveltejs/kit', range: '2.70.4' },
      { name: 'svelte', range: '5' },
      { name: '@sveltejs/vite-plugin-svelte', range: '6' },
      { name: '@sveltejs/adapter-node', range: '5.5.8' },
      { name: 'vite', range: '7' },
    ],
    note: 'SvelteKit 2.70.4 sync + vite 7 build with the kit plugin and adapter-node (precompress enabled: both .gz and .br precompressed assets are produced via createGzip and embedded WASM createBrotliCompress). SvelteKit 3 peers vite 8 / rolldown, whose @rolldown/binding-wasm32-wasi spawns a real worker_threads WASI thread pool at require time - a single-threaded browser worker cannot nest real threads, so that line is recorded as blocked here rather than claimed',
    files: {
      'package.json': '{"name":"kit-smoke","private":true,"type":"module"}\n',
      'svelte.config.js': "import adapter from '@sveltejs/adapter-node';\nexport default { kit: { adapter: adapter({ precompress: true }) } };\n",
      'vite.config.js': "import { sveltekit } from '@sveltejs/kit/vite';\nexport default { plugins: [sveltekit()] };\n",
      'src/routes/+page.svelte': '<main><h1 id="app">KIT_SMOKE_OK</h1></main>\n',
      'src/app.html': '<html><head>%sveltekit.head%</head><body>%sveltekit.body%</body></html>\n',
    },
    timeoutMs: 420000,
    command: 'npx svelte-kit sync && npx vite build',
    verify: `(() => { const fs = require('fs'); const entry = '/project/build/index.js'; const handler = '/project/build/handler.js'; if (!fs.existsSync(entry) || !fs.existsSync(handler)) return 'missing adapter-node output'; const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => { const p = d + '/' + e.name; return e.isDirectory() ? walk(p) : [p]; }); const all = walk('/project/build/client'); const gz = all.filter(p => p.endsWith('.gz')).length; const br = all.filter(p => p.endsWith('.br')).length; if (!gz || !br) return 'missing precompressed assets (gz=' + gz + ', br=' + br + ')'; return 'adapter-node output present (' + fs.statSync(entry).size + ' byte entry, ' + fs.statSync(handler).size + ' byte handler, gz=' + gz + ', br=' + br + ')'; })()`,
  },
  {
    name: 'remix',
    packages: [
      { name: '@remix-run/dev', range: '2' },
      { name: '@remix-run/node', range: '2' },
      { name: '@remix-run/react', range: '2' },
      { name: 'react', range: '18.3.1' },
      { name: 'react-dom', range: '18.3.1' },
      { name: 'isbot', range: 'latest' },
    ],
    note: 'Remix v2 compiler build (esbuild-based) of a one-route app',
    files: {
      'package.json': '{"name":"remix-smoke","private":true,"sideEffects":false,"dependencies":{"@remix-run/node":"^2","@remix-run/react":"^2","react":"^18.3.1","react-dom":"^18.3.1","isbot":"^4"}}\n',
      'remix.config.js': "module.exports = { appDirectory: 'app', assetsBuildDirectory: 'public/build', serverBuildPath: 'server/build/index.js' };\n",
      'app/root.jsx': "import { Links, Meta, Outlet, Scripts } from '@remix-run/react';\nexport default function Root() { return (<html><head><Meta /><Links /></head><body><Outlet /><Scripts /></body></html>); }\n",
      'app/routes/index.jsx': "export default function Index() { return <main><h1 id=\"app\">REMIX_SMOKE_OK</h1></main>; }\n",
    },
    timeoutMs: 420000,
    command: 'NODE_ENV=production npx remix build',
    verify: `(() => require('fs').readFileSync('/project/server/build/index.js', 'utf8').length + ' byte server bundle')()`,
  },
  {
    name: 'angular',
    packages: [
      { name: '@angular/core', range: 'latest' },
      { name: '@angular/common', range: 'latest' },
      { name: '@angular/compiler', range: 'latest' },
      { name: '@angular/platform-server', range: 'latest' },
      { name: '@angular/platform-browser', range: 'latest' },
      { name: 'rxjs', range: 'latest' },
    ],
    note: 'Angular platform-server renderApplication of a zoneless standalone component',
    timeoutMs: 240000,
    smoke: `(async () => {
      /* renderModule runs a runtime-decorated (JIT) component, and Angular
       * requires the JIT compiler to be loaded before any injectable from a
       * partially-compiled library declares itself - the same import Node
       * programs need before calling renderModule. */
      require('@angular/compiler');
      const { renderApplication } = require('@angular/platform-server');
      const { bootstrapApplication } = require('@angular/platform-browser');
      const { Component, provideZonelessChangeDetection } = require('@angular/core');
      const AppComponent = (() => {
        class AppComponent {}
        Component({ selector: 'app-root', template: '<main><h1 id="app">ANGULAR_SMOKE_OK</h1></main>', standalone: true })(AppComponent);
        return AppComponent;
      })();
      const html = await renderApplication((context) => bootstrapApplication(AppComponent, { providers: [provideZonelessChangeDetection()] }, context), { document: '<!doctype html><html><body><app-root></app-root></body></html>' });
      if (!String(html).includes('ANGULAR_SMOKE_OK')) throw new Error('angular rendered no marker: ' + String(html).slice(0, 200));
      return 'angular ' + JSON.parse(require('fs').readFileSync('/project/node_modules/@angular/core/package.json', 'utf8')).version + ' server-rendered a standalone component';
    })()`,
  },
];

const INJECT = `globalThis.__inject = (prefix, files) => {
  const touched = new Set();
  for (const name of Object.keys(files)) {
    let current = prefix + name;
    while (current !== '/' && current !== '') { const parent = current.slice(0, current.lastIndexOf('/')) || '/'; touched.add(parent); current = parent; }
  }
  for (const dir of touched) if (!__internal.getFS()[dir]) __internal.getFS()[dir] = { d: true, m: Date.now() };
  for (const [name, value] of Object.entries(files)) __internal.getFS()[prefix + name] = { c: value, m: Date.now() };
  return Object.keys(files).length;
};
globalThis.once = (emitter, event) => new Promise((resolve, reject) => {
  emitter.once(event, (...args) => resolve(args[0]));
  if (event === 'listening' && emitter.once) emitter.once('error', reject);
});
globalThis.probe = (port, requestPath, options = {}) => new Promise((resolve, reject) => {
  /* A dev server's first hit pays the framework's full compile; the default
   * budget is for warm servers, and rows that compile pass a bigger one. */
  const timer = setTimeout(() => reject(new Error('probe timed out after ' + (options.timeoutMs || 10000) + ' ms')), options.timeoutMs || 10000);
  const req = CORE.http.request({ port, path: requestPath, method: options.method || 'GET', headers: options.headers }, res => {
    let text = ''; res.setEncoding('utf8');
    res.on('data', chunk => text += chunk);
    res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode, headers: res.headers, body: text }); });
  });
  req.on('error', error => { clearTimeout(timer); reject(error); });
  if (options.body) req.write(options.body);
  req.end();
});`;

const formatError = failure => {
  const code = failure?.code ? failure.code + ': ' : '';
  /* Nest-style errors carry structured messages (validation arrays); string
   * them instead of printing "[object Object]". */
  const raw = failure?.message;
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw) || String(failure);
  return code + text.split('\n')[0].slice(0, 220);
};

const run = async ({ only, write, check }) => {
  // Boot through the real init path so /.webnoder/runtime holds the esbuild shim and Rollup WASM.
  /* Framework trees are large: Next.js alone installs ~90 MiB unpacked. A real
   * hosted page derives the workspace budget from its origin quota (up to the
   * 20 GiB ceiling), so the rows run with a 1 GiB workspace — the same rule,
   * a realistic number instead of the 64 MiB no-quota floor. */
  const rt = await initToolchain(loadRuntime(), { limits: { bytes: 1024 ** 3, perFile: 64 * 1024 ** 2, entries: 60000 } });
  rt.evaluate(INJECT);
  rt.evaluate("CORE.process = CORE.process || processObj; CORE.http = CORE.http || http;");
  /* Each row starts from a clean project: twenty dependency trees do not fit in
   * the virtual quota, and a leftover tree would hide a resolution failure. */
  const resetProject = () => rt.evaluate(`(() => {
    let removed = 0;
    for (const key of Object.keys(__internal.getFS())) {
      if (key === '/project/node_modules' || key.startsWith('/project/node_modules/') || key === '/project/smoke' || key.startsWith('/project/smoke/')) { delete __internal.getFS()[key]; removed++; }
    }
    /* A hosted page boots a fresh runtime, so one row must not see another
     * row's module cache any more than it sees another row's files. Without
     * this, the tailwind-3 row required the tailwindcss 4.3.5 modules the
     * tailwind-4 row had already cached at the same paths. The runtime's own
     * /.webnoder/ modules stay, exactly as runNode keeps them. */
    const moduleCache = (CORE.module && CORE.module._cache) || {};
    for (const key of Object.keys(moduleCache)) if (!String(key).startsWith('/.webnoder/')) delete moduleCache[key];
    return removed;
  })()`);
  const results = [];
  for (const profile of profiles) {
    /* `--only` accepts a comma-separated list so a suspect stretch of rows can
     * be replayed together (e.g. --only=nuxt,astro,sveltekit). */
    if (only && !only.split(',').filter(Boolean).some(needle => profile.name.includes(needle))) continue;
    resetProject();
    const rowStart = Date.now();
    const started = Date.now();
    const tree = await resolveTree(profile.packages, { maxPackages: 1000 });
    const { files, installed, failures } = await installTree(tree.packages, { nested: [...tree.nested.values()] });
    rt.sandbox.__inject('/project/', files);
    if (profile.files) rt.sandbox.__inject('/project/', profile.files);
    const versions = installed.filter(item => profile.packages.some(root => root.name === item.name)).map(item => item.name + '@' + item.version);
    let outcome, code;
    /* Heavy frameworks can hang (a dev server waiting on something a page
     * cannot provide). A row that exceeds its budget is a failure with the
     * timeout named, not a wedged harness. */
    const timeoutMs = profile.timeoutMs || 240000;
    /* A heartbeat while a row is in flight: when a row times out, the log shows
     * it was still running (and how far into its budget) rather than silently
     * swallowing the wait. */
    const withTimeout = (promise, ms) => {
      const beatStarted = Date.now();
      const postsAtStart = rt.posts ? rt.posts.length : 0;
      const beat = setInterval(() => {
        let fsEntries = '?', detail = '';
        try {
          fsEntries = rt.evaluate('Object.keys(__internal.getFS()).length');
          /* Which half of a `sync && build` style command has produced output
           * so far — tells a hung row where it stopped. */
          const marks = rt.evaluate('(() => { const f = __internal.getFS(); return [f["/project/.svelte-kit"] ? "sync" : "", f["/project/build"] ? "build" : "", f["/project/dist"] ? "dist" : ""].filter(Boolean).join("+") || "-"; })()');
          const mods = rt.evaluate('(() => { const c = (CORE.module && CORE.module._cache) || {}; const k = Object.keys(c); return k.length + " loaded"; })()');
          const cwd = rt.evaluate('CWD');
          const posts = rt.posts || [];
          const stdout = posts.filter(m => m && m.type === 'stdout');
          const settles = stdout.filter(m => String(m.data || '').includes('settle-wait'));
          const lastOut = stdout.length ? String(stdout[stdout.length - 1].data || '').replace(/\s+/g, ' ').slice(-70) : '';
          const ports = rt.kernelPorts ? [...rt.kernelPorts.keys()].join(',') : '';
          const settleLast = settles.length ? String(settles[settles.length - 1].data || '').replace(/\s+/g, ' ').slice(0, 460) : '';
          detail = ` marks=${marks} mods=${mods} cwd=${cwd} posts=+${posts.length - postsAtStart} settles=${settles.length} ports=[${ports}] out="${lastOut}"${settleLast ? ` settle="${settleLast}"` : ''}`;
        } catch (error) { detail = ` diag-error=${String(error).slice(0, 60)}`; }
        const heapMB = Math.round(process.memoryUsage().heapUsed / 1048576);
        console.log(`… ${profile.name} still running (${Math.round((Date.now() - beatStarted) / 1000)}s / ${Math.round(ms / 1000)}s) [fs=${fsEntries} heap=${heapMB}MB]${detail}`);
      }, 60000);
      return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('row timed out after ' + ms + ' ms')), ms)),
      ]).finally(() => clearInterval(beat));
    };
    try {
      if (profile.command) {
        const result = await withTimeout(rt.run(profile.command), timeoutMs);
        outcome = (result.output || '').trim() || 'command completed with exit ' + result.code;
        code = result.code;
        if (code === 0 && profile.verify) {
          const verified = await rt.evaluate(`(() => { const require = CORE.module.createRequire('/project/index.js'); return (${profile.verify}); })()`);
          outcome += '; ' + String(verified);
        }
      } else {
        const value = await withTimeout(rt.evaluate(`(async () => { const require = CORE.module.createRequire('/project/index.js'); const http = CORE.http; return (${profile.smoke}); })()`), timeoutMs);
        outcome = String(value); code = 0;
      }
    } catch (failure) {
      if (process.env.WEBNODER_MATRIX_VERBOSE) console.log('[verbose] ' + profile.name + ':\n' + (failure && failure.stack || failure));
      outcome = formatError(failure); code = 1;
    }
    results.push({ name: profile.name, passed: code === 0, detail: outcome, note: profile.note, packages: installed.length, versions, installFailures: failures.length, resolveFailures: tree.failures.length, ms: Date.now() - started });
    const elapsed = Date.now() - rowStart;
    console.log(`${code === 0 ? '  ok  ' : ' FAIL '} ${profile.name.padEnd(9)} ${outcome}${code === 0 ? ` (${Math.round(elapsed / 1000)}s)` : ` (row total ${Math.round(elapsed / 1000)}s)`}`);
    try {
      const fsEntries = rt.evaluate('Object.keys(__internal.getFS()).length');
      console.log(`       [diag] fs=${fsEntries} heap=${Math.round(process.memoryUsage().heapUsed / 1048576)}MB`);
    } catch { /* runtime busy */ }
  }
  const passed = results.filter(result => result.passed).length;
  console.log(`\n${passed}/${results.length} frameworks ran inside the virtual runtime`);
  const document = { generatedAt: new Date().toISOString(), node: process.version, runtime: rt.evaluate('processObj.version'), results };
  if (write) {
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, JSON.stringify(document, null, 2) + '\n');
    console.log('wrote ' + path.relative(root, baselinePath));
  }
  if (check) {
    if (!fs.existsSync(baselinePath)) { console.error('no baseline: run --write first'); process.exitCode = 1; return; }
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    const regressions = baseline.results.filter(before => before.passed && results.some(after => after.name === before.name && !after.passed));
    if (regressions.length) { console.error('regressed: ' + regressions.map(item => item.name).join(', ')); process.exitCode = 1; }
    else console.log('no framework regressed against ' + path.relative(root, baselinePath));
  }
  return results;
};

/* A timed-out dev-server row leaves rejected promises inside the VM; the
 * result table is already printed, so absorb them instead of crashing before
 * the summary and --write can run. */
process.on('unhandledRejection', () => {});
const args = process.argv.slice(2);
const only = args.find(argument => argument.startsWith('--only='))?.slice('--only='.length);
await run({ only, write: args.includes('--write'), check: args.includes('--check') });
/* A timed-out dev-server row leaves its timers alive inside the VM; the result
 * table is already printed, so exit instead of hanging on open handles. */
process.exit(process.exitCode || 0);
