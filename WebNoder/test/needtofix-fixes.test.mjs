/* Regression tests for the fixes recorded in Needtofix.md. Each test names the
 * finding (NTF-nnn) it guards; the finding's entry says what was wrong. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMemorySessionStore } from '../o/embed/sso.mjs';

const indexHtml = () => fs.readFileSync(new URL('../o/site/index.html', import.meta.url), 'utf8');

test('NTF-139: a flood of sign-in transactions cannot evict a signed-in session', async () => {
  const store = createMemorySessionStore({ maxEntries: 1000, maxPendingLogins: 50 });
  await store.set('sess:alice', { user: 'alice' }, 3600);
  for (let i = 0; i < 1000; i++) await store.set('tx:' + i, { nonce: i }, 600);
  assert.deepEqual(await store.get('sess:alice'), { user: 'alice' });
  assert.equal(await store.get('tx:0'), null, 'oldest pending login was evicted');
  assert.deepEqual(await store.get('tx:999'), { nonce: 999 });
  assert.ok(store.size <= 51);
});

test('NTF-137: the same-origin service-worker preview tab is limited to loopback hosts', () => {
  const page = indexHtml();
  const body = /function canUseSwCrossTab\(\) \{([^]*?)\n  \}/.exec(page);
  assert.ok(body, 'canUseSwCrossTab exists');
  assert.match(body[1], /isLoopbackHost\(\)\s*&&\s*sameOriginPreviewOptIn\(\)\s*&&/);
  assert.match(page, /function swPreviewEnabled\(\) \{[^}]*return canUseSwCrossTab\(\);/);
});

import nodeCrypto from 'node:crypto';
import { loadRuntime } from './helpers/runtime.mjs';

async function runNodeScript(rt, name, source) {
  rt.FS['/project/' + name] = { c: source, m: Date.now() };
  return rt.run('node ' + name);
}

test('NTF-173: the fallback crypto.subtle AES-GCM is real AES-GCM (IV, AAD, tag)', async () => {
  const rt = loadRuntime({ keep: true, globals: { crypto: { getRandomValues: a => nodeCrypto.getRandomValues(a), randomUUID: () => nodeCrypto.randomUUID() } } });
  const c = nodeCrypto.createCipheriv('aes-128-gcm', Buffer.alloc(16, 3), Buffer.alloc(12, 7));
  c.setAAD(Buffer.from('aad'));
  const expected = Buffer.concat([c.update('hello world'), c.final(), c.getAuthTag()]).toString('hex');
  const r = await runNodeScript(rt, 'gcm-ntf173.js', `(async () => {
    const s = globalThis.crypto.subtle;
    const k = await s.importKey('raw', Buffer.alloc(16, 3), 'AES-GCM', true, ['encrypt', 'decrypt']);
    const ct = Buffer.from(await s.encrypt({ name: 'AES-GCM', iv: Buffer.alloc(12, 7), additionalData: Buffer.from('aad') }, k, Buffer.from('hello world')));
    const other = Buffer.from(await s.encrypt({ name: 'AES-GCM', iv: Buffer.alloc(12, 9) }, k, Buffer.from('hello world')));
    const back = Buffer.from(await s.decrypt({ name: 'AES-GCM', iv: Buffer.alloc(12, 7), additionalData: Buffer.from('aad') }, k, ct)).toString();
    ct[0] ^= 1;
    let tamper = 'accepted';
    try { await s.decrypt({ name: 'AES-GCM', iv: Buffer.alloc(12, 7), additionalData: Buffer.from('aad') }, k, ct); } catch (e) { tamper = e.name; }
    console.log(JSON.stringify({ hex: Buffer.from(ct.map((b, i) => i === 0 ? b ^ 1 : b)).toString('hex'), ivMatters: !other.subarray(0, 11).equals(ct.subarray(1, 11)) || other[0] !== (ct[0] ^ 1), back, tamper }));
  })();`);
  const result = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(result.hex, expected, 'matches OpenSSL byte for byte');
  assert.equal(result.ivMatters, true);
  assert.equal(result.back, 'hello world');
  assert.equal(result.tamper, 'OperationError');
});

test('NTF-174: setEncoding gives each stream its own decoder for its encoding', async () => {
  const rt = loadRuntime();
  const r = await runNodeScript(rt, 'enc-ntf174.js', `
    const { Readable } = require('stream');
    const mk = enc => { const r = new Readable({ read() {} }); r.setEncoding(enc); return r; };
    const out = {};
    const collect = (name, r) => { out[name] = ''; r.on('data', d => out[name] += d); };
    const b = mk('base64'); collect('b64', b); b.push(Buffer.from('ab')); b.push(Buffer.from('cd')); b.push(null);
    const h = mk('hex'); collect('hex', h); h.push(Buffer.from([0xde, 0xad])); h.push(null);
    const r1 = mk('utf8'), r2 = mk('utf8'); collect('r1', r1); collect('r2', r2);
    const e = Buffer.from('€'), y = Buffer.from('¥');
    r1.push(e.subarray(0, 1)); r2.push(y.subarray(0, 1)); r1.push(e.subarray(1)); r2.push(y.subarray(1)); r1.push(null); r2.push(null);
    const l = mk('latin1'); collect('latin1', l); l.push(Buffer.from([0xe9])); l.push(null);
    setTimeout(() => console.log(JSON.stringify(out)), 20);`);
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').pop()), { b64: 'YWJjZA==', hex: 'dead', r1: '€', r2: '¥', latin1: 'é' });
});

test('NTF-200: ECDH rejects public keys that are not on the curve', async () => {
  const rt = loadRuntime();
  const r = await runNodeScript(rt, 'ecdh-ntf200.js', `
    const crypto = require('crypto');
    const a = crypto.createECDH('prime256v1'); a.generateKeys();
    const b = crypto.createECDH('prime256v1'); b.generateKeys();
    const bad = Buffer.from(b.getPublicKey()); bad[bad.length - 1] ^= 1;
    let code = 'accepted';
    try { a.computeSecret(bad); } catch (e) { code = e.code; }
    console.log(code, a.computeSecret(b.getPublicKey()).equals(b.computeSecret(a.getPublicKey())));`);
  assert.equal(r.stdout.trim(), 'ERR_CRYPTO_ECDH_INVALID_PUBLIC_KEY true');
});

test('NTF-201: long writes and bursts of lines reach the terminal complete', async () => {
  const rt = loadRuntime();
  const r = await runNodeScript(rt, 'out-ntf201.js', `process.stdout.write('x'.repeat(300000) + '\\n'); for (let i = 0; i < 3000; i++) console.log('line ' + i);`);
  const lines = r.stdout.split('\n');
  assert.equal(lines[0].length, 300000);
  assert.equal(lines.length, 3002);
  assert.equal(lines[3000], 'line 2999');
  assert.doesNotMatch(r.stderr, /throttled|truncated/);
});

test('NTF-202: find honours -name, -type, -maxdepth and expressions; xargs rm only removes matches', async () => {
  const rt = loadRuntime();
  await rt.run('rm -rf /project/ntf202 && mkdir -p /project/ntf202/a/b && cd /project/ntf202 && touch keep.js x.tmp a/y.tmp a/b/z.tmp a/k.txt');
  assert.equal((await rt.run('cd /project/ntf202 && find . -name "*.tmp"')).stdout, './a/b/z.tmp\n./a/y.tmp\n./x.tmp\n');
  assert.equal((await rt.run('cd /project/ntf202 && find . -type d')).stdout, '.\n./a\n./a/b\n');
  assert.equal((await rt.run('cd /project/ntf202 && find . -maxdepth 1 -type f')).stdout, './keep.js\n./x.tmp\n');
  assert.equal((await rt.run('cd /project/ntf202 && find . \\( -name "*.js" -o -name "*.txt" \\)')).stdout, './a/k.txt\n./keep.js\n');
  assert.equal((await rt.run('cd /project/ntf202 && find . -name "*.txt" -exec echo found {} \\;')).stdout, 'found ./a/k.txt\n');
  await assert.rejects(rt.run('cd /project/ntf202 && find . -bogus'), /unknown predicate/);
  await rt.run('cd /project/ntf202 && find . -name "*.tmp" | xargs rm');
  assert.equal((await rt.run('cd /project/ntf202 && find . -type f')).stdout, './a/k.txt\n./keep.js\n');
  await rt.run('rm -rf /project/ntf202');
});

test('NTF-203/204/205: parameter expansion, env, head/tail, wc, xargs, comments and arithmetic', async () => {
  const rt = loadRuntime();
  const out = async line => (await rt.run(line)).stdout;
  assert.equal(await out('unset NTF_X; echo "${NTF_X:-def}" ${NTF_X:=set} $NTF_X'), 'def set set\n');
  assert.equal(await out('NTF_V=archive.tar.gz; echo ${NTF_V%.gz} ${NTF_V%%.*} ${NTF_V#*.} ${NTF_V##*.} ${#NTF_V}'), 'archive.tar archive tar.gz gz 14\n');
  assert.equal(await out('echo ${NTF_UNSET_PORT:-5173} ${NTF_UNSET_PORT:-a b}'), '5173 a b\n');
  const guarded = await rt.run('echo ${NTF_NEVER_SET:?needed}; echo continued');
  assert.equal(guarded.stdout, '');
  assert.match(guarded.stderr, /NTF_NEVER_SET: needed/);
  assert.equal(await out("env NTF_ENV=production sh -c 'echo $NTF_ENV'"), 'production\n');
  assert.equal(await out('echo "[$NTF_ENV]"'), '[]\n', 'env does not leak into the shell');
  assert.equal(await out("printf '1\\n2\\n3\\n4\\n' | tail -n +2"), '2\n3\n4\n');
  assert.equal(await out("printf '1\\n2\\n3\\n4\\n' | head -n -2"), '1\n2\n');
  assert.equal((await out("printf 'no newline' | wc -l")).trim(), '0');
  assert.equal(await out("echo 'a b' | xargs -I{} echo '<{}>'"), '<a b>\n');
  assert.equal(await out("printf 'a\\0b c\\0' | xargs -0 -n1 echo"), 'a\nb c\n');
  assert.equal(await out('echo ok # trailing comment'), 'ok\n');
  assert.equal(await out('echo a; # c ; echo b'), 'a\n');
  assert.equal(await out('echo $(( 1 ? 5 : 6 )) $((0x10)) $((010)) $((2**10))'), '5 16 8 1024\n');
  assert.equal(await out('for i in 1 2 3; do echo $i; done | tac'), '3\n2\n1\n');
  assert.equal(await out("printf 'a\\nb\\n' | paste -sd, -"), 'a,b\n');
});

test('NTF-135: the worker never treats arbitrary page-origin URLs as registry URLs', () => {
  const rt = loadRuntime();
  rt.evaluate(`networkPolicy.registries = { default: 'https://ide.example/npm/', scopes: {}, relay: ['https://ide.example/npm/'], lock: false, pageOrigin: 'https://ide.example' };`);
  const base = url => rt.evaluate(`registryBaseFor(${JSON.stringify(url)})`);
  assert.equal(base('https://ide.example/npm/react'), 'https://ide.example/npm/');
  assert.equal(base('https://ide.example/account'), null);
  assert.equal(base('https://ide.example/npm/../account'), null, 'dot segments are resolved before the prefix check');
  rt.evaluate(`networkPolicy.registries = { default: 'https://art.corp/api/npm/', scopes: {}, relay: [], lock: false, pageOrigin: 'https://ide.example' };`);
  assert.equal(base('https://art.corp/files/x.tgz'), 'https://art.corp/api/npm/', 'third-party registries still serve tarballs from their origin');
});

test('NTF-132: process.version carries the WebNoder marker as semver build metadata', () => {
  const rt = loadRuntime();
  const version = rt.evaluate('processObj.version');
  assert.match(version, /^v\d+\.\d+\.\d+\+webnoder$/);
  assert.equal(rt.evaluate('processObj.versions.node'), version.slice(1).split('+')[0]);
});

test('NTF-138: webnoder/kernel exposes the named API for import and require', async () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const entry = pkg.exports['./kernel'];
  assert.equal(entry.import, './o/embed/kernel.mjs');
  assert.equal(entry.require, './o/embed/kernel.cjs');
  assert.ok(pkg.files.includes('o/embed/kernel.cjs'));
});

test('NTF-009: hosted responses forbid third-party framing and enable HSTS', () => {
  const headers = fs.readFileSync(new URL('../o/site/_headers', import.meta.url), 'utf8');
  assert.match(headers, /Content-Security-Policy: frame-ancestors 'self'/);
  assert.match(headers, /X-Frame-Options: SAMEORIGIN/);
  assert.match(headers, /Strict-Transport-Security: max-age=\d{8,}/);
});

test('NTF-017: the kernel boot deadline defaults to two minutes, not ten', () => {
  const source = fs.readFileSync(new URL('../o/embed/webnoder-kernel-api.template.js', import.meta.url), 'utf8');
  assert.match(source, /: 120000;\n\s+this\._files/);
});

test('NTF-093: kernel backups use a budget large enough for files the runtime accepts', async () => {
  const vm = await import('node:vm');
  const context = { crypto: globalThis.crypto, TextEncoder, console };
  context.globalThis = context;
  vm.runInNewContext(fs.readFileSync(new URL('../o/embed/workspace-store.js', import.meta.url), 'utf8'), context);
  const store = context.WebNoderWorkspaceStore;
  const files = { '/project': { d: true }, '/project/data.bin': { c: 'x'.repeat(20 * 1024 * 1024) } };
  await assert.rejects(store.createBackup(files), error => error.code === 'ERR_WORKSPACE_LIMIT' && /16 MiB/.test(error.message), 'default budget is unchanged');
  const backup = await store.createBackup(files, { limits: 'max' });
  assert.equal((await store.validateBackup(backup, { limits: 'max' })).checksum, backup.checksum);
  await assert.rejects(store.validateBackup(backup), /16 MiB/);
  assert.equal(store.backupLimits.max.bytes, 384 * 1024 * 1024);
  const template = fs.readFileSync(new URL('../o/embed/webnoder-kernel-api.template.js', import.meta.url), 'utf8');
  assert.match(template, /createBackup\(snapshot\.files, \{ limits: 'max' \}\)/);
  assert.match(template, /validateBackup\(backup, \{ limits: 'max' \}\)/);
});

test('NTF-205: word splitting, "$@", tilde, let, +=, trap and test expressions follow POSIX/bash', async () => {
  const rt = loadRuntime();
  const out = async line => (await rt.run(line)).stdout;
  assert.equal(await out(`f() { printf '[%s]' "$@"; echo; }; f a "b c" d`), '[a][b c][d]\n');
  assert.equal(await out(`f() { printf '[%s]' "$@"; echo; }; f`), '[]\n', 'a bare "$@" with no parameters yields no field');
  assert.equal(await out(`NTF_WS="a b"; printf '[%s]' $NTF_WS; echo`), '[a][b]\n');
  assert.equal(await out(`NTF_WS="a b"; printf '[%s]' "$NTF_WS"; echo`), '[a b]\n');
  assert.equal(await out(`NTF_EMPTY=; printf '[%s]' $NTF_EMPTY x; echo`), '[x]\n');
  assert.equal(await out(`NTF_SRC="a b"; NTF_DST=$NTF_SRC; printf '[%s]' "$NTF_DST"; echo`), '[a b]\n', 'assignments are not split');
  assert.equal(await out("sh -c 'HOME=/home/u; echo ~/x ~'"), '/home/u/x /home/u\n');
  assert.equal(await out('NTF_N=5; NTF_N+=1; echo $NTF_N'), '51\n');
  assert.equal(await out('let NTF_L=3+4; echo $NTF_L'), '7\n');
  assert.equal(await out(`sh -c "trap 'echo trapped' EXIT; echo body"`), 'body\ntrapped\n');
  assert.equal(await out('[ "a" = "a" -a "b" = "b" ] && echo and'), 'and\n');
  assert.equal(await out('[ "a" = "b" -o \\( 1 -lt 2 \\) ] && echo or'), 'or\n');
  assert.equal(await out('[[ abc == a* ]] && echo glob; [[ abc == "a*" ]] || echo literal'), 'glob\nliteral\n');
  assert.equal(await out('[ 1 -eq x ]; echo $?'), '2\n', 'a non-integer is an error, not false');
  assert.equal(await out("printf '%b|%q\\n' 'x\\ty' 'a b'"), 'x\ty|a\\ b\n');
  assert.equal(await out('date -u -d @86400 +%F'), '1970-01-02\n');
  assert.equal(await out('cat /dev/null; echo $?'), '0\n');
});

test('NTF-204: sed, grep, sort, cut and coreutils flags behave like GNU', async () => {
  const rt = loadRuntime();
  const out = async line => (await rt.run(line)).stdout;
  const input = "printf 'one\\ntwo\\nthree\\nfour\\nfive\\n'";
  assert.equal(await out(`${input} | sed -n 2p`), 'two\n');
  assert.equal(await out(`${input} | sed '2,4d'`), 'one\nfive\n');
  assert.equal(await out(`${input} | sed -n '/two/,/four/p'`), 'two\nthree\nfour\n');
  assert.equal(await out(`${input} | sed ':a;N;$!ba;s/\\n/,/g'`), 'one,two,three,four,five\n');
  assert.equal(await out(`${input} | sed '1!G;h;$!d'`), 'five\nfour\nthree\ntwo\none\n');
  assert.equal(await out(`printf 'a b\\n' | sed 's/\\(a\\) \\(b\\)/\\2 \\1/'`), 'b a\n');
  assert.equal(await out(`${input} | sed 2q`), 'one\ntwo\n');
  assert.equal(await out('echo abc | grep -o b'), 'b\n');
  assert.equal(await out(`${input} | grep -A1 two`), 'two\nthree\n');
  assert.equal(await out(`${input} | grep -C1 -e two -e five`), 'one\ntwo\nthree\nfour\nfive\n', 'adjacent context groups merge');
  assert.equal(await out("printf '1\\n2\\n3\\n4\\n5\\n6\\n7\\n8\\n9\\n' | grep -C1 -e 2 -e 8"), '1\n2\n3\n--\n7\n8\n9\n');
  assert.equal(await out(`${input} | grep -m1 -n o`), '1:one\n');
  assert.equal(await out("printf 'x,2\\ny,1\\nz,3\\n' | sort -t, -k2"), 'y,1\nx,2\nz,3\n');
  assert.equal(await out("printf 'b 2\\na 10\\nc 1\\n' | sort -k2,2nr"), 'a 10\nb 2\nc 1\n');
  assert.equal(await out("printf '1.10\\n1.9\\n1.2\\n' | sort -V"), '1.2\n1.9\n1.10\n');
  assert.equal(await out("printf 'abcdef\\n' | cut -c2,4-"), 'bdef\n');
  assert.equal(await out('yes | head -2'), 'y\ny\n');
  const bad = await rt.run('cp --nope a b; echo "status $?"');
  assert.equal(bad.stdout, 'status 1\n');
  assert.match(bad.stderr, /unrecognized option '--nope'/);
  assert.equal(await out('ls /ntf-missing 2>/dev/null; echo $?'), '2\n');
  await rt.run('mkdir -p /project/ntf204 && touch /project/ntf204/a /project/ntf204/b');
  assert.equal(await out('ls /project/ntf204 | wc -l'), '2\n', 'piped ls prints one name per line');
  await rt.run('rm -rf /project/ntf204');
});

test('NTF-041: AsyncLocalStorage keeps concurrent contexts isolated across async boundaries', async () => {
  const rt = loadRuntime();
  rt.FS['/project/ntf041.js'] = { m: Date.now(), c: `
const { AsyncLocalStorage, AsyncResource } = require('async_hooks');
const fs = require('fs');
const als = new AsyncLocalStorage();
const seen = [];
const mark = (what, id) => seen.push(what + ':' + id + '=' + als.getStore());
async function* gen() { yield 1; await new Promise(r => setTimeout(r, 1)); yield 2; }
async function handler(id, delay) {
  await new Promise(r => setTimeout(r, delay)); mark('await', id);
  try { await Promise.reject(new Error(id)); } catch { mark('catch', id); } finally { mark('finally', id); }
  for await (const v of gen()) mark('for-await' + v, id);
  await new Promise(r => setTimeout(() => { mark('timer', id); r(); }, 1));
  await new Promise(r => setImmediate(() => { mark('immediate', id); r(); }));
  await new Promise(r => process.nextTick(() => { mark('tick', id); r(); }));
  await new Promise(r => fs.readFile(__filename, () => { mark('fs', id); r(); }));
  mark('bound', id + '>' + AsyncResource.bind(() => als.getStore())());
}
Promise.all([als.run('A', () => handler('A', 6)), als.run('B', () => handler('B', 1))]).then(() => {
  mark('outside', '-');
  const bad = seen.filter(e => { const [k, v] = e.split('='); return !k.endsWith(':-') && !k.endsWith(':' + v) && !k.includes('>' + v); });
  console.log(seen.length + ' ' + (bad.join(',') || 'ok') + ' ' + seen.find(e => e.startsWith('outside')));
});
` };
  const { stdout } = await rt.run('node /project/ntf041.js');
  assert.equal(stdout, '21 ok outside:-=undefined\n');
});

test('NTF-041: the await rewrite keeps stack columns, identifiers named await and microtask order', async () => {
  const rt = loadRuntime();
  rt.FS['/project/ntf041b.js'] = { m: Date.now(), c: [
    'const o = { await: 1 }; const order = [];',
    'async function f() { await null; const v = await Promise.resolve(o.await); throw new Error("at " + v); }',
    'async function a() { order.push("a1"); await null; order.push("a2"); await null; order.push("a3"); }',
    'Promise.resolve().then(() => order.push("p1")).then(() => order.push("p2")).then(() => order.push("p3"));',
    'a(); f().catch(e => console.log(e.stack.split("\\n")[1].trim(), order.join(" ")));',
  ].join('\n') };
  const { stdout } = await rt.run('node /project/ntf041b.js');
  // Column 82 (`new Error`) is the position in the file itself, as Node reports it, not in the rewritten code.
  assert.equal(stdout, 'at f (/project/ntf041b.js:2:82) a1 p1 a2 p2 a3 p3\n');
});

import { buildSbom, validateSbom, licenseEntry, purlFor } from '../tools/sbom.mjs';

test('NTF-016: the SBOM lists every shipped third-party component, deterministically', () => {
  const inventory = JSON.parse(fs.readFileSync(new URL('../third_party/components.json', import.meta.url), 'utf8'));
  const a = buildSbom(), b = buildSbom();
  assert.deepEqual(a, b, 'same tree, same SBOM (no wall-clock data)');
  assert.deepEqual(validateSbom(a), []);
  assert.equal(a.metadata.timestamp, undefined);
  assert.equal(buildSbom({ timestamp: '2026-01-01T00:00:00Z' }).metadata.timestamp, '2026-01-01T00:00:00Z');
  for (const c of inventory.components) {
    const entry = a.components.find(x => x['bom-ref'] === 'component:' + c.id);
    assert.ok(entry, c.id);
    assert.equal(entry.version, c.version);
  }
  const wasm = a.components.find(x => x['bom-ref'] === 'component:brotli-wasm');
  assert.equal(wasm.hashes[0].content, inventory.components.find(c => c.id === 'brotli-wasm').binaries[0].sha256);
  assert.ok(wasm.components.some(x => x.purl === 'pkg:cargo/brotli@5.0.0'));
  assert.deepEqual(licenseEntry('MIT'), [{ license: { id: 'MIT' } }]);
  assert.deepEqual(licenseEntry('MIT AND Zlib'), [{ expression: 'MIT AND Zlib' }]);
  assert.equal(purlFor({ source: 'https://www.npmjs.com/package/@xterm/xterm/v/5.5.0' }), 'pkg:npm/%40xterm/xterm@5.5.0');
  assert.equal(purlFor({ source: 'https://github.com/golang/go/blob/go1.23.12/LICENSE' }), 'pkg:github/golang/go@go1.23.12');
});

test('NTF-016: release candidates get Sigstore-signed provenance and SBOM attestations', () => {
  const workflow = fs.readFileSync(new URL('../../.github/workflows/release-candidate.yml', import.meta.url), 'utf8');
  assert.match(workflow, /permissions:\n\s+contents: read\n\s+id-token: write\n\s+attestations: write/);
  const attests = [...workflow.matchAll(/uses: actions\/attest@v\d+\n\s+with:\n((?:\s{10}.+\n)+)/g)].map(m => m[1]);
  assert.equal(attests.length, 2, 'provenance and SBOM attestations');
  for (const block of attests) assert.match(block, /subject-checksums: WebNoder\/dist\/webnoder-candidate\/SHA256SUMS/);
  assert.ok(attests.some(block => /sbom-path: WebNoder\/dist\/webnoder-candidate\/webnoder\.cdx\.json/.test(block)));
  assert.ok(attests.some(block => !/sbom-path|predicate/.test(block)), 'one attestation is plain SLSA build provenance');
  assert.match(workflow, /SOURCE_DATE_EPOCH="\$\(git log -1 --format=%ct\)"/);
  assert.match(workflow, /sha256sum --check --strict SHA256SUMS/);
});

test('NTF-034: same-origin preview is opt-in per browser and enforced where the IDE answers the service worker', () => {
  const page = indexHtml();
  // The flag is origin localStorage, never workspace settings (an imported workspace must not enable it).
  assert.match(page, /function sameOriginPreviewOptIn\(\) \{\s*try \{ return localStorage\.getItem\(SAME_ORIGIN_PREVIEW_KEY\) === 'on'; \}/);
  assert.doesNotMatch(page, /settings\.sameOriginPreview/);
  // The relay refuses project output unless same-origin preview is allowed.
  const relay = /if \(data\.type !== 'webnoder-sw-http'\) return;([^]*?)Promise\.resolve\(\)\.then\(\(\) => virtualFetch/.exec(page);
  assert.ok(relay, 'service-worker relay handler exists');
  assert.match(relay[1], /if \(!canUseSwCrossTab\(\)\) \{\s*reply\.postMessage\(\{ status: 403/);
  // The opt-in checkbox exists only on loopback hosts, with the warning.
  assert.match(page, /if \(isLoopbackHost\(\)\) \{\s*const originRow = make\('label', 'settings-row'\)/);
  assert.match(page, /can read every workspace stored in this browser/);
});

test('NTF-022/023: the deployment publishes an RFC 9116 security.txt pointing at private vulnerability reporting', async () => {
  const { publishedFiles } = await import('../tools/stage-site.mjs');
  assert.ok(publishedFiles.includes('.well-known/security.txt'), 'security.txt is part of the published allowlist');
  const text = fs.readFileSync(new URL('../o/site/.well-known/security.txt', import.meta.url), 'utf8');
  const fields = text.split('\n').filter(line => line && !line.startsWith('#')).map(line => line.split(/:\s(.+)/));
  for (const [name] of fields) assert.match(name, /^(Contact|Expires|Policy|Preferred-Languages|Canonical|Encryption|Acknowledgments|Hiring)$/, 'known RFC 9116 field ' + name);
  const contacts = fields.filter(([name]) => name === 'Contact').map(([, value]) => value);
  assert.equal(contacts[0], 'https://github.com/MagmaMines/Project-142/security/advisories/new');
  const expires = fields.filter(([name]) => name === 'Expires');
  assert.equal(expires.length, 1, 'exactly one Expires field');
  const when = Date.parse(expires[0][1]);
  // This fails on purpose once the file is stale: refresh Expires (at most a year ahead) and redeploy.
  assert.ok(when > Date.now(), 'security.txt has expired; refresh its Expires date');
  assert.ok(when - Date.now() < 366 * 864e5, 'RFC 9116 recommends Expires less than a year ahead');
  const policy = fs.readFileSync(new URL('../SECURITY.md', import.meta.url), 'utf8');
  assert.match(policy, /security\/advisories\/new/);
  assert.match(fs.readFileSync(new URL('../../.github/SECURITY.md', import.meta.url), 'utf8'), /WebNoder\/SECURITY\.md/);
});

test('NTF-206: package "exports" resolve like Node 22 (key order, null and specific patterns, traversal, .mts/.cts)', async () => {
  const { initToolchain } = await import('./helpers/runtime.mjs');
  // A private runtime: init resets the file system of the shared cached one.
  const rt = await initToolchain(loadRuntime({ keep: true }));
  const json = value => JSON.stringify(value);
  const files = {
    'node_modules/ord/package.json': json({ name: 'ord', exports: { default: './d.js', node: './n.js' } }),
    'node_modules/ord/d.js': "module.exports = 'd';", 'node_modules/ord/n.js': "module.exports = 'n';",
    'node_modules/brw/package.json': json({ name: 'brw', exports: { browser: './b.js', node: './n.js', default: './d.js' } }),
    'node_modules/brw/b.js': "module.exports = 'b';", 'node_modules/brw/n.js': "module.exports = 'n';", 'node_modules/brw/d.js': "module.exports = 'd';",
    'node_modules/pat/package.json': json({ name: 'pat', exports: { './*': './*.js', './internal/*': null, './features/*.js': './feat/*.js' } }),
    'node_modules/pat/a.js': "module.exports = 'pat-a';", 'node_modules/pat/internal/x.js': "module.exports = 'leak';",
    'node_modules/pat/feat/f.js': "module.exports = 'feat-f';",
    'node_modules/trav/package.json': json({ name: 'trav', exports: { './*': './dist/*' } }),
    'node_modules/trav/dist/ok.js': "module.exports = 'trav-ok';", 'node_modules/trav/secret.js': "module.exports = 'leak';",
    'node_modules/hid/package.json': json({ name: 'hid', exports: { '.': './i.js' } }),
    'node_modules/hid/i.js': "module.exports = 'hid';", 'node_modules/hid/deep.js': "module.exports = 'leak';",
    'node_modules/imp/package.json': json({ name: 'imp', exports: { import: './e.mjs' } }),
    'node_modules/imp/e.mjs': "export default 'esm-only';",
    'm206/package.json': json({ name: 'm206' }),
    'm206/m.mts': "const v: string = 'mts-esm'; export default v;",
    'c206/package.json': json({ name: 'c206', type: 'module' }),
    'c206/c.cts': "const v: string = 'cts-cjs'; module.exports = v;",
    'c206/t.ts': "const v: string = 'ts-in-module'; export default v;",
    'p206.cjs': `const out = {};
for (const s of ['ord', 'brw', 'pat/a', 'pat/internal/x', 'pat/features/f.js', 'trav/ok.js', 'trav/../secret.js', 'hid', 'hid/deep.js']) {
  try { out[s] = require(s); } catch (e) { out[s] = e.code; }
}
out.cts = require('./c206/c.cts');
console.log(JSON.stringify(out));`,
    'p206.mjs': "import imp from 'imp'; import t from './c206/t.ts'; const m = await import('./m206/m.mts'); console.log(JSON.stringify({ imp, mts: m.default, t }));",
  };
  rt.evaluate(`(() => { const fs = CORE.module.createRequire('/project/index.js')('fs'); const files = ${JSON.stringify(files)};
    for (const [f, c] of Object.entries(files)) { const t = '/project/' + f; fs.mkdirSync(t.slice(0, t.lastIndexOf('/')), { recursive: true }); fs.writeFileSync(t, c); } })()`);
  // Expected values are Node 22.22.3's output for the same tree.
  assert.deepEqual(JSON.parse((await rt.run('cd /project && node p206.cjs')).stdout), {
    ord: 'd', brw: 'n', 'pat/a': 'pat-a', 'pat/internal/x': 'ERR_PACKAGE_PATH_NOT_EXPORTED', 'pat/features/f.js': 'feat-f',
    'trav/ok.js': 'trav-ok', 'trav/../secret.js': 'ERR_INVALID_MODULE_SPECIFIER', hid: 'hid', 'hid/deep.js': 'ERR_PACKAGE_PATH_NOT_EXPORTED', cts: 'cts-cjs',
  });
  assert.deepEqual(JSON.parse((await rt.run('cd /project && node p206.mjs')).stdout), { imp: 'esm-only', mts: 'mts-esm', t: 'ts-in-module' });
});

test('NTF-048: the IDE warns before a Next.js production build (direct or through a package script)', async () => {
  const vm = await import('node:vm');
  const source = /\n  function nextBuildMemoryNotice\(command\) \{[^]*?\n  \}\n/.exec(indexHtml());
  assert.ok(source, 'nextBuildMemoryNotice exists');
  const scripts = { build: 'next build', dev: 'next dev', 'build:css': 'tailwindcss -o out.css' };
  const sandbox = { state: { files: { '/project/package.json': { c: JSON.stringify({ scripts }) } } } };
  vm.runInNewContext(source[0] + '\nthis.notice = nextBuildMemoryNotice;', sandbox);
  for (const command of ['npx next build', 'next build --debug', 'npm run build', 'pnpm build', 'yarn build', 'cd app && next build'])
    assert.match(sandbox.notice(command), /3\.5 GB/, command);
  for (const command of ['npm run dev', 'npm run build:css', 'next dev', 'npm install next', 'echo nextbuild'])
    assert.equal(sandbox.notice(command), '', command);
  assert.match(indexHtml(), /const memoryNotice = nextBuildMemoryNotice\(command\); if \(memoryNotice\) term\.writeln/);
});

test('NTF-061: the browser launcher can run the suites in branded Chrome/Edge, and CI does', async () => {
  const { createRequire } = await import('node:module');
  const { browserChannel } = createRequire(import.meta.url)('./browser/helpers/launch.cjs');
  assert.equal(browserChannel({}), '');
  assert.equal(browserChannel({ WEBNODER_BROWSER_CHANNEL: 'chrome' }), 'chrome');
  assert.equal(browserChannel({ WEBNODER_BROWSER_CHANNEL: 'msedge-beta' }), 'msedge-beta');
  assert.throws(() => browserChannel({ WEBNODER_BROWSER: 'firefox', WEBNODER_BROWSER_CHANNEL: 'chrome' }), /chromium only/);
  assert.throws(() => browserChannel({ WEBNODER_BROWSER_CHANNEL: 'opera' }), /must be chrome or msedge/);
  const workflow = fs.readFileSync(new URL('../../.github/workflows/runtime-verify.yml', import.meta.url), 'utf8');
  const job = workflow.slice(workflow.indexOf('\n  branded-browsers:'));
  for (const entry of ['channel: chrome', 'channel: msedge', 'os: macos-latest, browser: webkit']) assert.ok(job.includes(entry), entry);
  assert.match(job, /WEBNODER_BROWSER_CHANNEL: \$\{\{ matrix\.channel \}\}/);
});

test('NTF-077: run("node server.js") resolves after the entry runs while the server keeps serving', async () => {
  const rt = loadRuntime({ keep: true });
  rt.FS['/project/srv077.js'] = { c: "require('http').createServer((q, s) => s.end('hi077')).listen(3077, () => console.log('listening'));", m: Date.now() };
  const first = await Promise.race([rt.run('node /project/srv077.js'), new Promise(resolve => setTimeout(() => resolve('pending'), 10000))]);
  assert.notEqual(first, 'pending', 'the foreground server command resolved');
  assert.equal(first.code, 0);
  const second = await rt.run(`node -e "require('http').get('http://localhost:3077/', r => { let b = ''; r.on('data', d => b += d); r.on('end', () => console.log(b)); })"`);
  assert.equal(second.stdout, 'hi077\n', 'the server is still serving');
});

test('NTF-046: static build output is previewable with `npx serve <dir>` (there is no `webnoder build`)', async () => {
  const rt = loadRuntime({ keep: true });
  await rt.run('mkdir -p /project/dist046 && echo "<h1>built046</h1>" > /project/dist046/index.html');
  assert.equal((await rt.run('cd /project && npx serve dist046 --port 5046 &')).code, 0);
  const got = await rt.run(`node -e "require('http').get('http://localhost:5046/', r => { let b = ''; r.on('data', d => b += d); r.on('end', () => console.log(r.statusCode, b.trim())); })"`);
  assert.equal(got.stdout, '200 <h1>built046</h1>\n');
  const report = fs.readFileSync(new URL('../FRAMEWORK_COMPATIBILITY_REPORT.md', import.meta.url), 'utf8');
  assert.doesNotMatch(report, /`webnoder build` output/);
});

test('NTF-224: a failed net.connect emits exactly one error (ENOTSUP, ECONNREFUSED, ENOENT)', async () => {
  const rt = loadRuntime({ keep: true });
  rt.FS['/project/e224.js'] = { c: `
const net = require('net'); const counts = {};
for (const [name, socket] of [['external', net.connect(80, 'example.com')], ['refused', net.connect(4999, '127.0.0.1')], ['unix', net.connect('/project/nope224.sock')]])
  socket.on('error', e => { counts[name] = (counts[name] || []).concat(e.code); });
setTimeout(() => { console.log(JSON.stringify(counts)); process.exit(0); }, 500);`, m: Date.now() };
  assert.deepEqual(JSON.parse((await rt.run('node /project/e224.js')).stdout), { external: ['ENOTSUP'], refused: ['ECONNREFUSED'], unix: ['ENOENT'] });
});

test('NTF-174 follow-up: a pull stream fed one byte at a time with setEncoding does not stall mid-character', async () => {
  const rt = loadRuntime({ keep: true });
  const { Readable } = rt.CORE.stream;
  const bytes = Buffer.from('a€b😀');
  let index = 0;
  const stream = new Readable({ read() { this.push(index < bytes.length ? Buffer.from([bytes[index++]]) : null); } });
  stream.setEncoding('utf8');
  let text = '';
  const result = await new Promise(resolve => {
    const timer = setTimeout(() => resolve('stalled after ' + JSON.stringify(text)), 2000);
    stream.on('data', chunk => { text += chunk; }).on('end', () => { clearTimeout(timer); resolve(text); });
  });
  assert.equal(result, 'a€b😀');
});

import { execFileSync } from 'node:child_process';
import os from 'node:os';
import nodePath from 'node:path';

test('NTF-223: process.nextTick runs before queued promise jobs, in the same order as Node', async () => {
  const rt = loadRuntime({ keep: true });
  const ordering = `const out = []; const log = s => out.push(s);
Promise.resolve().then(() => log('p')); queueMicrotask(() => log('q')); process.nextTick(() => log('t'));
process.nextTick(() => { log('t2'); process.nextTick(() => log('t3')); Promise.resolve().then(() => log('p3')); });
process.nextTick((a, b) => log('args:' + a + b), 1, 2);
setTimeout(() => {
  Promise.resolve().then(() => log('tp')); process.nextTick(() => log('tt'));
  setTimeout(() => { log('T3'); process.nextTick(() => { log('T3t'); setTimeout(() => console.log(out.join(' ')), 0); }); }, 0);
}, 0);
setTimeout(() => { log('T2'); process.nextTick(() => log('T2t')); Promise.resolve().then(() => log('T2p')); }, 0);
`; // printed after the last event, not after a fixed delay, so a loaded machine cannot cut it short
  const scratch = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'ntf223-'));
  const cases = [
    ['ticks.cjs', ordering],
    ['ticks.mjs', ordering],  // ES module evaluation is a promise job: promises first, as in Node
    ['context.cjs', `const { AsyncLocalStorage } = require('async_hooks'); const als = new AsyncLocalStorage();
als.run('a', () => process.nextTick(() => console.log('tick store', als.getStore())));
Promise.resolve().then(() => console.log('promise store', als.getStore()));`],
    ['badarg.cjs', `try { process.nextTick(1); } catch (e) { console.log(e.code + ': ' + e.message); }`],
  ];
  for (const [name, source] of cases) {
    fs.writeFileSync(nodePath.join(scratch, name), source);
    const expected = execFileSync(process.execPath, [nodePath.join(scratch, name)], { encoding: 'utf8' });
    const got = await runNodeScript(rt, name, source);
    assert.equal(got.stdout, expected, name);
  }
  const evalCode = "Promise.resolve().then(() => console.log('p')); process.nextTick(() => console.log('t')); 5";
  for (const flag of ['-e', '-p']) {
    const expected = execFileSync(process.execPath, [flag, evalCode], { encoding: 'utf8' });
    assert.equal((await rt.run('node ' + flag + ' "' + evalCode + '"')).stdout, expected, 'node ' + flag);
  }
  fs.rmSync(scratch, { recursive: true, force: true });
});

/* Runs each script in the runtime and in this Node, and compares stdout. */
async function sameAsNode(rt, prefix, cases) {
  const scratch = fs.mkdtempSync(nodePath.join(os.tmpdir(), prefix));
  try {
    for (const [name, source] of cases) {
      fs.writeFileSync(nodePath.join(scratch, name), source);
      const expected = execFileSync(process.execPath, [nodePath.join(scratch, name)], { encoding: 'utf8' });
      const got = await runNodeScript(rt, name, source);
      assert.equal(got.stdout, expected, name);
    }
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

test('NTF-180: a stream that fails during for await is caught once and the program keeps running', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNode(rt, 'ntf180-', [
    ['boom.cjs', `const { Readable } = require('stream');
(async () => {
  const r = new Readable({ read() { this.destroy(new Error('boom')); } });
  try { for await (const c of r) {} } catch (e) { console.log('caught', e.message); }
  setTimeout(() => console.log('still alive'), 20);
})();`],
    ['premature.cjs', `const { Readable } = require('stream');
(async () => {
  const r = new Readable({ read() { this.destroy(); } });
  try { for await (const c of r) {} console.log('no throw'); } catch (e) { console.log('caught', e.code); }
})();`],
    ['late.cjs', `const { Readable } = require('stream');
(async () => {
  let n = 0; const got = [];
  const r = new Readable({ read() { if (n++ < 2) this.push('x' + n); else this.destroy(new Error('late')); } });
  try { for await (const c of r) got.push(String(c)); } catch (e) { console.log(got[0], 'caught', e.message); }
  setTimeout(() => console.log('alive'), 20);
})();`],
  ]);
});

test('NTF-184: the WebAssembly compile cache key covers every byte', () => {
  const rt = loadRuntime();
  const keys = JSON.parse(rt.evaluate(`(() => {
    const a = new Uint8Array(100000); for (let i = 0; i < a.length; i++) a[i] = i * 7 & 255;
    const b = a.slice(); b[1] ^= 1; b[50001] ^= 1;      // the audit's collision
    const c = a.slice(); c[99999] ^= 0x80;               // last byte, unaligned tail
    const backing = new Uint8Array(100001); backing.set(a, 1);
    const unaligned = backing.subarray(1);               // same bytes, unaligned view
    return JSON.stringify([__wasmCacheKey(a), __wasmCacheKey(b), __wasmCacheKey(c), __wasmCacheKey(unaligned), __wasmCacheKey(a.slice())]);
  })()`));
  const [a, b, c, unaligned, copy] = keys;
  assert.notEqual(a, b, 'bytes the old sampler skipped change the key');
  assert.notEqual(a, c, 'the last byte changes the key');
  assert.equal(a, unaligned, 'the key depends on the bytes, not on alignment');
  assert.equal(a, copy, 'equal bytes give the same key');
});

test('NTF-186: the built-in typescript fallback is synchronous, versioned honestly and keys its cache on the whole source', async () => {
  const rt = loadRuntime({ keep: true });
  const got = await runNodeScript(rt, 'ts186.cjs', `const ts = require('typescript');
const a = ts.transpile('let a: Array<number> = [1]; const f = <T,>(x: T): T => x; console.log(f(a[0]));');
console.log(typeof a);
eval(a);
const m = ts.transpileModule('const n: number = 2', { compilerOptions: { module: 1 } });
console.log(Object.keys(m).join(','), Array.isArray(m.diagnostics), m.outputText.trim());
console.log(ts.transpile('let count: number = 1 + 1').trim(), '|', ts.transpile('let count: number = 1 + 2').trim());
try { ts.transpile('const x = <div/>', {}, 'a.tsx'); } catch (e) { console.log('tsx', e.code); }
try { ts.transpileModule('const x = <div/>', { compilerOptions: { jsx: 'react' } }); } catch (e) { console.log('jsx option', e.code); }
console.log(ts.version, typeof ts.compile, typeof ts.transpileAsync, ts.isWebNoderFallback);`);
  assert.deepEqual(got.stdout.trim().split('\n'), [
    'string',
    '1',
    'outputText,diagnostics,sourceMapText true const n         = 2',
    'let count         = 1 + 1 | let count         = 1 + 2',
    'tsx ERR_WEBNODER_TYPESCRIPT_FALLBACK',
    'jsx option ERR_WEBNODER_TYPESCRIPT_FALLBACK',
    '0.0.0-webnoder-fallback undefined function true',
  ]);
  const key = JSON.parse(rt.evaluate(`JSON.stringify([__tsCacheKey('a + 1', {}), __tsCacheKey('a + 2', {})])`));
  assert.notEqual(key[0], key[1]);
  /* tsconfig.json is found next to the file and in parent directories. */
  rt.evaluate(`(() => { const fs = CORE.module.createRequire('/project/index.js')('fs'); fs.mkdirSync('/project/src/deep', { recursive: true });
    fs.writeFileSync('/project/tsconfig.json', JSON.stringify({ compilerOptions: { jsx: 'react-jsx', jsxImportSource: 'preact' } })); })()`);
  assert.deepEqual(JSON.parse(rt.evaluate(`JSON.stringify(__readTsconfig('/project/src/deep/a.tsx'))`)), { jsxFactory: null, jsxFragmentFactory: null, jsxImportSource: 'preact', jsx: 'react-jsx' });
});

test('NTF-186: the fallback erases TypeScript into JavaScript that behaves like tsc output', async () => {
  const ts = (await import('typescript')).default;
  const rt = loadRuntime();
  const run = code => { const out = []; try { new Function('console', code)({ log: (...a) => out.push(a.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')) }); } catch (e) { out.push('threw ' + e.name); } return out.join('|'); };
  /* Every construct the character-level stripper got wrong, plus runtime
   * constructs (enums, namespaces, parameter properties, decorators). */
  const programs = [
    'const f = <T,>(x: T): T => x; console.log(f(1), f<string>("s"))',
    'const m = new Map<string, number>(); m.set("a", 1); console.log(m.get("a"))',
    'interface B<T> { v: T } class A<T> implements B<T> { v!: T; constructor(public w: T) {} } console.log(new A(3).w)',
    'const pick = (c: boolean) => c ? <T,>(v: T) => v : null; console.log(pick(true)!(5), pick(false))',
    'let x: any = 4; console.log(<number>x + 1, (x as number) * 2, x! - 1)',
    'const v: unknown = 2; console.log(`${v as number}`)',
    'abstract class Q { abstract run(): void; protected readonly k?: number; g() { return 7 } } class R extends Q { run() {} } console.log(new R().g())',
    'function over(a: string): string;\nfunction over(a: number): number;\nfunction over(a: any) { return a }\nconsole.log(over(1), over("s"))',
    'declare const g: number; type T = { a: string }; let n: T | null = null; console.log(n)',
    'let cb: (a: number) => void = a => console.log(a * 3); cb(2)',
    'enum E { A, B = 5, C } enum S { X = "x" } console.log(E.A, E.C, E[5], S.X)',
    'namespace N { export let c = 0; export function inc() { c++ } } N.inc(); N.inc(); console.log(N.c)',
    'class H { accessor a: number = 1 } const h = new H(); h.a = 4; console.log(h.a)',
    'let s = 1\ntype U = number\n;[1, 2].forEach(i => console.log(i + s))',
    'function sealed(c: any) { c.tagged = true } @sealed class G { @((t: any, k: string) => { t[k + "Seen"] = 1 }) m() {} } console.log((G as any).tagged, (G.prototype as any).mSeen)',
    'const r = /<a>/.test("<a>") as boolean; console.log(r, 3 < 4, 4 > 3)',
  ];
  for (const src of programs) {
    const ours = rt.evaluate('stripTypes(' + JSON.stringify(src) + ')');
    assert.equal(ours.split('\n').length, src.split('\n').length, 'line numbers are kept: ' + src);
    const reference = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, experimentalDecorators: true } }).outputText;
    assert.equal(run(ours), run(reference), src + '\n=> ' + ours);
  }
  /* Columns stay where they were, so stack traces point at the source. */
  assert.equal(rt.evaluate(`stripTypes('let a: number = 1, b = 2;')`), 'let a         = 1, b = 2;');
  /* Type-only imports and exports leave nothing behind. */
  assert.equal(rt.evaluate(`stripTypes("import type { A } from './a';\\nexport type { A };\\nimport { type B, c } from './b';\\nconsole.log(c);")`).replace(/\s+/g, ' ').trim(), 'import { c } from \'./b\'; console.log(c);');
  /* What cannot be erased faithfully fails loudly with the fallback code. */
  const err = JSON.parse(rt.evaluate(`(() => { try { stripTypes('const X = @d class {}'); return 'no error'; } catch (e) { return JSON.stringify([e.name, e.code]); } })()`));
  assert.deepEqual(err, ['SyntaxError', 'ERR_WEBNODER_TYPESCRIPT_FALLBACK']);
});

test('NTF-094/198: text that begins with the binary marker stays text in the runtime', async () => {
  const rt = loadRuntime({ keep: true });
  const marker = '__WEBNODER_WASM64__:';
  const got = await runNodeScript(rt, 'marker198.cjs', `const fs = require('fs');
const t = ${JSON.stringify(marker)} + 'aGVsbG8=';
fs.writeFileSync('/project/m.txt', t);
fs.appendFileSync('/project/n.txt', t);
fs.promises.writeFile('/project/p.txt', t).then(() => {
  console.log(fs.readFileSync('/project/m.txt', 'utf8') === t, fs.readFileSync('/project/m.txt').length, fs.readFileSync('/project/n.txt', 'utf8') === t, fs.readFileSync('/project/p.txt', 'utf8') === t);
});`);
  assert.equal(got.stdout.trim(), 'true 28 true true');
  /* Shell redirection, process substitution and a script piped into node. */
  const shell = await rt.run(`cd /project && printf '%s' '${marker}aGk=' > s.txt && cat s.txt && echo && cat <(printf '%s' '${marker}eA==') && echo && echo '${marker} console.log(41 + 1)' | node -`);
  assert.equal(shell.stdout, marker + 'aGk=\n' + marker + 'eA==\n42\n');
});

test('NTF-094/198 and NTF-171: the kernel keeps marker text as text and never reports a missing exit code as success', async () => {
  const vm = await import('node:vm');
  const posted = [];
  const context = {
    document: { createElement() { return { setAttribute() {}, addEventListener() {}, remove() {}, style: {}, contentWindow: { postMessage() {} } }; }, body: { appendChild() {} }, querySelector() { return null; } },
    setTimeout() { return 1; }, clearTimeout() {},
    Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL,
    btoa: globalThis.btoa, atob: globalThis.atob,
  };
  context.window = context;
  context.addEventListener = () => {}; context.removeEventListener = () => {};
  context.globalThis = context;
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(fs.readFileSync(new URL('../o/embed/webnoder-kernel.js', import.meta.url), 'utf8') + '\n;WebNoderKernel;', context);
  const k = api.create({ loading: false, autostart: false });
  k._state = 'ready'; k._ready.resolve(k); k._booted.resolve(k);
  k._channel = { postMessage(m) { posted.push(m); if (m.type === 'setfiles') queueMicrotask(() => k._receive({ type: 'host-reply', id: m.id, result: { epoch: 1 } })); }, close() {} };
  const text = '__WEBNODER_WASM64__:aGVsbG8=';
  await k.writeFile('m.txt', text);
  assert.equal(k.readFile('m.txt'), text, 'readFile returns the text that was written');
  assert.equal(new TextDecoder().decode(k.readFileBytes('m.txt')), text);
  const wire = posted.filter(m => m.type === 'setfiles').pop().files['/project/m.txt'].c;
  assert.equal(Buffer.from(wire.slice('__WEBNODER_WASM64__:'.length), 'base64').toString('utf8'), text, 'it travels as a binary record of its UTF-8 bytes');
  await k.writeFileBytes('b.bin', new Uint8Array([0, 0x80, 0xff]));
  assert.equal(k.readFile('b.bin'), null, 'real binary stays null');

  const exit = async message => {
    const pending = k.run('true');
    await new Promise(resolve => setTimeout(resolve, 0));
    const sent = posted[posted.length - 1];
    assert.equal(sent.type, 'cmd');
    k._receive({ type: 'done', id: sent.id, ...message });
    return (await pending).code;
  };
  assert.equal(await exit({ code: 0 }), 0);
  assert.equal(await exit({ code: 3 }), 3);
  assert.equal(await exit({ code: '2' }), 2);
  assert.equal(await exit({}), 1, 'no code is a failure, not success');
  assert.equal(await exit({ code: null, signal: 'SIGTERM' }), 143);
  assert.equal(await exit({ code: undefined, signal: 'SIGKILL' }), 137);
  assert.equal(await exit({ code: 'NaN' }), 1);
});

test('NTF-192: crypto.randomUUID is a CSPRNG v4 UUID and never a Math.random fallback', async () => {
  const rt = loadRuntime({ keep: true, globals: { crypto: { getRandomValues: a => nodeCrypto.getRandomValues(a) } } });
  const got = await runNodeScript(rt, 'uuid192.cjs', `const c = require('crypto'); const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ids = new Set(); for (let i = 0; i < 200; i++) ids.add(c.randomUUID());
console.log([...ids].every(id => re.test(id)), ids.size, re.test(c.webcrypto.randomUUID()));`);
  assert.equal(got.stdout.trim(), 'true 200 true');
});

test('NTF-208: GCM auth tags are validated like Node (length, authTagLength, once, decipher only)', async () => {
  const rt = loadRuntime({ keep: true, globals: { crypto: { getRandomValues: a => nodeCrypto.getRandomValues(a), randomUUID: () => nodeCrypto.randomUUID() } } });
  await sameAsNode(rt, 'ntf208-', [['gcm.cjs', `const c = require('crypto'); const k = Buffer.alloc(16, 1), iv = Buffer.alloc(12, 2);
for (const [len, opt] of [[1], [4], [7], [8], [12], [16], [17], [8, { authTagLength: 16 }], [16, { authTagLength: 16 }], [4, { authTagLength: 4 }]]) {
  const d = c.createDecipheriv('aes-128-gcm', k, iv, opt);
  try { d.setAuthTag(Buffer.alloc(len)); console.log(len, opt ? 'opt' : '', 'ok'); } catch (e) { console.log(len, opt ? 'opt' : '', e.name, e.code, e.message); }
}
for (const bad of [3, 17]) { try { c.createCipheriv('aes-128-gcm', k, iv, { authTagLength: bad }); console.log('cipher', bad, 'ok'); } catch (e) { console.log('cipher', bad, e.code); } }
const e = c.createCipheriv('aes-128-gcm', k, iv, { authTagLength: 8 }); const ct = Buffer.concat([e.update('secret'), e.final()]); const tag = e.getAuthTag();
console.log('tag', tag.length);
const d = c.createDecipheriv('aes-128-gcm', k, iv, { authTagLength: 8 }); d.setAuthTag(tag); console.log(String(Buffer.concat([d.update(ct), d.final()])));
const e2 = c.createCipheriv('aes-128-gcm', k, iv); const ct2 = Buffer.concat([e2.update('hi'), e2.final()]); const t2 = e2.getAuthTag();
const d2 = c.createDecipheriv('aes-128-gcm', k, iv); d2.setAuthTag(t2.subarray(0, 12)); console.log('truncated', String(Buffer.concat([d2.update(ct2), d2.final()])));
const d3 = c.createDecipheriv('aes-128-gcm', k, iv); const forged = Buffer.from(t2.subarray(0, 12)); forged[0] ^= 1; d3.setAuthTag(forged); d3.update(ct2);
try { d3.final(); console.log('forged accepted'); } catch (err) { console.log('forged rejected'); }
const d4 = c.createDecipheriv('aes-128-gcm', k, iv); d4.setAuthTag(t2); try { d4.setAuthTag(t2); } catch (err) { console.log('twice', err.code, err.message); }`]]);
});

test('NTF-210/211: npm uninstall takes one name or several, removes the folders (and empty scopes) and spawn errors stay handled', async () => {
  const rt = loadRuntime({ keep: true });
  rt.evaluate(`(() => { const fs = CORE.module.createRequire('/project/index.js')('fs');
    const put = (p, c) => { fs.mkdirSync(p.slice(0, p.lastIndexOf('/')), { recursive: true }); fs.writeFileSync(p, c); };
    put('/project/package.json', JSON.stringify({ name: 'app', version: '1.0.0', dependencies: { solo: '1.0.0' } }));
    for (const n of ['left-pad', '@s/b', 'solo']) { put('/project/node_modules/' + n + '/package.json', JSON.stringify({ name: n, version: '1.0.0' })); put('/project/node_modules/' + n + '/.webnoder-package.json', JSON.stringify({ name: n, version: '1.0.0' })); }
    put('/project/node_modules/handmade/package.json', JSON.stringify({ name: 'handmade', version: '1.0.0' }));
  })()`);
  const api = rt.sandbox.self.webnoderAPI();
  assert.equal((await api.npm.uninstall('solo')).code, 0, 'one name is one package, not its letters');
  assert.equal(rt.evaluate(`!!FS['/project/node_modules/solo']`), false);
  /* The test is offline, so every declared dependency goes in one call. */
  rt.evaluate(`CORE.fs.writeFileSync('/project/package.json', JSON.stringify({ name: 'app', version: '1.0.0', dependencies: { 'left-pad': '1.0.0', '@s/b': '1.0.0' } }))`);
  assert.equal((await api.npm.uninstall(['left-pad', '@s/b'])).code, 0);
  assert.deepEqual(JSON.parse(rt.evaluate(`JSON.stringify([!!FS['/project/node_modules/solo'], !!FS['/project/node_modules/left-pad'], !!FS['/project/node_modules/@s'], !!FS['/project/node_modules/handmade'], JSON.parse(CORE.fs.readFileSync('/project/package.json', 'utf8')).dependencies])`)),
    [false, false, false, true, {}], 'only packages the installer owns are removed');
  /* The prune pass on its own (a dependency dropped from package.json). */
  rt.evaluate(`(() => { const fs = CORE.fs; fs.mkdirSync('/project/node_modules/@z/old', { recursive: true }); fs.writeFileSync('/project/node_modules/@z/old/.webnoder-package.json', '{}'); fs.mkdirSync('/project/node_modules/keep', { recursive: true }); fs.writeFileSync('/project/node_modules/keep/.webnoder-package.json', '{}'); })()`);
  assert.equal(rt.evaluate(`pruneExtraneousPackages(new Set(['/project/node_modules/keep']))`), 1);
  assert.deepEqual(JSON.parse(rt.evaluate(`JSON.stringify([!!FS['/project/node_modules/@z'], !!FS['/project/node_modules/keep']])`)), [false, true]);

  let unhandled = 0;
  const onUnhandled = () => { unhandled++; };
  process.on('unhandledRejection', onUnhandled);
  try {
    const child = api.spawn('nonexistent-cmd');
    const seen = await new Promise(resolve => child.on('error', error => resolve(error.message)));
    assert.match(seen, /nonexistent-cmd/);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(unhandled, 0, 'an error handled with child.on("error") is not also an unhandled rejection');
    await assert.rejects(child.done, error => error.name === 'WebNoderAPIError', 'awaiting done still rejects');
    assert.throws(() => api.spawn(''), error => error.name === 'WebNoderAPIError' && typeof error.code === 'string');
  } finally { process.off('unhandledRejection', onUnhandled); }
});

/* ---- Batch: NTF-054, 105, 126, 148, 149, 152, 176, 181, 185, 207, 222 ----
 * The runtime cases are recorded scripts in test/fixtures/needtofix/; each one
 * prints what it observes and must print exactly what Node 22 prints. */
const needtofixFixture = name => fs.readFileSync(new URL('./fixtures/needtofix/' + name, import.meta.url), 'utf8');
const sameAsNodeFixtures = (rt, prefix, names) => sameAsNode(rt, prefix, names.map(name => [name, needtofixFixture(name)]));

test('NTF-185: Buffer encodings, write, search, compare and argument errors match Node', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNodeFixtures(rt, 'ntf185-', ['ntf185-buffer.cjs', 'ntf185-buffer-fuzz.cjs']);
});

test('NTF-181: process.stdout/stderr are real Writables, and stream callbacks get Node\'s arguments', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNodeFixtures(rt, 'ntf181-', ['ntf181-stdio.cjs', 'ntf181-stream-callbacks.cjs']);
});

test('NTF-207: named modp groups generate keys and negotiate secrets like Node', async () => {
  const rt = loadRuntime({ keep: true, globals: { crypto: { getRandomValues: a => nodeCrypto.getRandomValues(a) } } });
  await sameAsNodeFixtures(rt, 'ntf207-', ['ntf207-dh-groups.cjs']);
  /* Interop: the same private key gives the same public key and secret as Node. */
  const node = nodeCrypto.getDiffieHellman('modp14');
  node.generateKeys();
  const r = await runNodeScript(rt, 'ntf207-interop.cjs', `const c = require('crypto');
    const g = c.createDiffieHellman(c.getDiffieHellman('modp14').getPrime(), 2);
    g.setPrivateKey(Buffer.from('${node.getPrivateKey('hex')}', 'hex'));
    console.log(g.generateKeys('hex'));
    console.log(g.computeSecret('${node.getPublicKey('hex')}', 'hex', 'hex'));`);
  const [publicKey, secret] = r.stdout.trim().split('\n');
  assert.equal(publicKey, node.getPublicKey('hex'));
  assert.equal(secret, node.computeSecret(node.getPublicKey()).toString('hex'));
});

/* node --test turns on async hooks, and V8 then stamps async-id symbols on
 * every promise in the process, the sandboxed runtime's included. A browser
 * has no such properties, so scripts that print promises run in a plain child. */
function sameAsNodeInChild(prefix, names) {
  const scratch = fs.mkdtempSync(nodePath.join(os.tmpdir(), prefix));
  try {
    for (const name of names) {
      const source = needtofixFixture(name);
      fs.writeFileSync(nodePath.join(scratch, name), source);
      const expected = execFileSync(process.execPath, [nodePath.join(scratch, name)], { encoding: 'utf8' });
      const driver = `import { loadRuntime } from ${JSON.stringify(new URL('./helpers/runtime.mjs', import.meta.url).href)};
        const rt = loadRuntime({ keep: true });
        rt.FS['/project/' + ${JSON.stringify(name)}] = { c: ${JSON.stringify(source)}, m: Date.now() };
        const r = await rt.run('node ' + ${JSON.stringify(name)});
        process.stdout.write(r.stdout);
        process.exit(0);`;
      const got = execFileSync(process.execPath, ['--input-type=module', '-e', driver], { encoding: 'utf8' });
      assert.equal(got, expected, name);
    }
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

test('NTF-222: console.table and inspect(Promise) print what Node prints', () => {
  sameAsNodeInChild('ntf222-', ['ntf222-console-table.cjs', 'ntf222-promise-inspect.cjs']);
});

test('NTF-176: fs flags, modes, append descriptors, rmdir recursive, trailing slashes, hard links and inodes match Node', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNodeFixtures(rt, 'ntf176-', ['ntf176-fs-flags.cjs']);
});

test('NTF-105: node:test mock.timers works like Node and each test gets its own tracker', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNodeFixtures(rt, 'ntf105-', ['ntf105-mock-timers.mjs']);
  const r = await runNodeScript(rt, 'ntf105-per-test.mjs', `import test from 'node:test';
import assert from 'node:assert';
test('fake time', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 500 });
  let fired = 0; setTimeout(() => fired++, 1000);
  t.mock.timers.tick(999); assert.equal(fired, 0);
  t.mock.timers.tick(1); assert.equal(fired, 1);
  assert.equal(Date.now(), 1500);
  console.log('MARK fake ok');
});
test('real timers are back after the previous test', async () => {
  assert.equal(Date.isMock, undefined);
  await new Promise(r => setTimeout(r, 5));
  console.log('MARK real ok');
});
test('method mocks take an implementation', (t) => {
  const o = { f: () => 1 };
  const m = t.mock.method(o, 'f', () => 2);
  console.log('MARK method', o.f(), m.mock.calls.length);
});`);
  const marks = r.stdout.split('\n').filter(line => line.startsWith('MARK '));
  assert.deepEqual(marks, ['MARK fake ok', 'MARK real ok', 'MARK method 2 1']);
  assert.match(r.stdout, /pass 3/);
});

test('NTF-054: os.userInfo(), the os uid helpers and process.getuid() report one identity', async () => {
  const rt = loadRuntime({ keep: true });
  const r = await runNodeScript(rt, 'ntf054.cjs', `const os = require('os');
    const info = os.userInfo();
    console.log(JSON.stringify(info));
    console.log(JSON.stringify([process.getuid(), process.geteuid(), process.getgid(), process.getegid()]));
    console.log(JSON.stringify([os.getuid?.(), os.getgid?.()]));
    console.log(Buffer.isBuffer(os.userInfo({ encoding: 'buffer' }).username), os.homedir() === process.env.HOME || os.homedir() === info.homedir);
    console.log(require('fs').statSync('.').uid === process.getuid(), process.umask().toString(8));`);
  const lines = r.stdout.trim().split('\n');
  assert.deepEqual(JSON.parse(lines[0]), { uid: 1000, gid: 1000, username: 'webnoder', homedir: '/', shell: '/bin/sh' });
  assert.deepEqual(JSON.parse(lines[1]), [1000, 1000, 1000, 1000]);
  assert.ok(['[1000,1000]', '[null,null]'].includes(lines[2]), lines[2]);
  assert.equal(lines[3], 'true true');
  assert.equal(lines[4], 'true 22');
});

test('NTF-126: a misspelt coop/coep/corp value fails at configuration time', async () => {
  const { getCrossOriginIsolationHeaders, ISOLATION_OPTION_VALUES } = await import('../o/embed/shared.mjs');
  const { createWebNoderMiddleware } = await import('../o/embed/server.mjs');
  const defaults = getCrossOriginIsolationHeaders({});
  assert.equal(defaults['Cross-Origin-Embedder-Policy'], 'require-corp');
  assert.equal(defaults['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.equal(defaults['Cross-Origin-Resource-Policy'], 'same-origin');
  assert.equal(getCrossOriginIsolationHeaders({ coep: null, corp: undefined })['Cross-Origin-Embedder-Policy'], 'require-corp');
  for (const [key, values] of Object.entries(ISOLATION_OPTION_VALUES)) for (const value of values) getCrossOriginIsolationHeaders({ [key]: value });
  assert.equal(getCrossOriginIsolationHeaders({ coep: 'credentialless' })['Cross-Origin-Embedder-Policy'], 'credentialless');
  for (const bad of [{ coep: 'credentialles' }, { coep: 'require-cors' }, { corp: 'same_site' }, { coop: 'unsafe-none' }, { coep: true }, { corp: '' }]) {
    assert.throws(() => getCrossOriginIsolationHeaders(bad), error => error instanceof TypeError && error.code === 'ERR_WEBNODER_INVALID_OPTION' && error.message.includes(Object.keys(bad)[0]), JSON.stringify(bad));
  }
  assert.throws(() => createWebNoderMiddleware({ coep: 'credentialles' }), { code: 'ERR_WEBNODER_INVALID_OPTION' });
});

test('NTF-152: the registry proxy forwards legacy capitalised package names', async () => {
  const http = await import('node:http');
  const { createRegistryProxy } = await import('../o/embed/registry-proxy.mjs');
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(decodeURIComponent(req.url));
    const name = decodeURIComponent(req.url.slice(1));
    if (name !== 'JSONStream') { res.writeHead(404).end('{}'); return; }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ name, 'dist-tags': { latest: '1.3.5' }, versions: { '1.3.5': { name, version: '1.3.5', dist: { tarball: 'http://' + req.headers.host + '/JSONStream/-/JSONStream-1.3.5.tgz' } } } }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const authorized = [];
    const proxy = createRegistryProxy({ upstream: { url: origin, tarballOrigins: [] }, allowAnonymous: true, authorize: (_session, info) => { authorized.push(info.name); return true; } });
    const response = await proxy.handle(new Request('https://ide.example.test/__webnoder__/registry/JSONStream'));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).name, 'JSONStream');
    assert.deepEqual(seen, ['/JSONStream'], 'the upstream was asked, under the exact name');
    /* An unsigned standard tarball path keeps its case for authorize(). */
    const unsigned = Buffer.from(origin + '/JSONStream/-/JSONStream-1.3.5.tgz').toString('base64url');
    await proxy.handle(new Request('https://ide.example.test/__webnoder__/registry/-/t/0/' + unsigned + '/JSONStream-1.3.5.tgz'));
    assert.ok(authorized.includes('JSONStream'), JSON.stringify(authorized));
    /* Scoped names stay lowercase-only, and traversal is still refused. */
    for (const bad of ['@Acme%2fui', '..', 'a%2f..%2fb', 'UPPER%2f..%2fx']) {
      const refused = await proxy.handle(new Request('https://ide.example.test/__webnoder__/registry/' + bad));
      assert.ok(refused === null || refused.status === 404, bad + ' is never served');
    }
    assert.deepEqual(seen, ['/JSONStream', '/JSONStream/-/JSONStream-1.3.5.tgz'], 'refused names never reach the upstream');
  } finally { server.close(); }
});

/* The SDK in a VM with a scripted channel, as in the NTF-171 test above. */
async function scriptedKernel() {
  const vm = await import('node:vm');
  const posted = [];
  const context = {
    document: { createElement() { return { setAttribute() {}, addEventListener() {}, remove() {}, style: {}, contentWindow: { postMessage() {} } }; }, body: { appendChild() {} }, querySelector() { return null; } },
    setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: id => clearTimeout(id),
    Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL, Date,
    btoa: globalThis.btoa, atob: globalThis.atob,
  };
  context.window = context;
  context.addEventListener = () => {}; context.removeEventListener = () => {};
  context.globalThis = context;
  if (!context.crypto) context.crypto = globalThis.crypto; // every browser has Web Crypto (the SDK uses it for ids, NTF-169)
  const api = vm.runInNewContext(fs.readFileSync(new URL('../o/embed/webnoder-kernel.js', import.meta.url), 'utf8') + '\n;WebNoderKernel;', context);
  const k = api.create({ loading: false, autostart: false });
  k._state = 'ready'; k._ready.resolve(k); k._booted.resolve(k);
  k._channel = { postMessage(m) { posted.push(m); }, close() {} };
  const commands = () => posted.filter(m => m.type === 'cmd');
  const settle = () => new Promise(resolve => setTimeout(resolve, 5));
  return { k, posted, commands, settle };
}

test('NTF-148: concurrent run() calls are queued, so each result carries only its own output', async () => {
  const { k, commands, settle } = await scriptedKernel();
  const first = k.run('echo one');
  const second = k.run('echo two');
  await settle();
  assert.equal(commands().length, 1, 'the second command waits for the first');
  k._receive({ type: 'stdout', data: 'one\n' });
  k._receive({ type: 'done', id: commands()[0].id, code: 0 });
  assert.deepEqual({ ...(await first) }, { code: 0, stdout: 'one\n', stderr: '', cwd: undefined, outputTruncated: false });
  await settle();
  assert.equal(commands().length, 2);
  assert.equal(commands()[1].line, 'echo two');
  k._receive({ type: 'stdout', data: 'two\n' });
  k._receive({ type: 'done', id: commands()[1].id, code: 0 });
  assert.equal((await second).stdout, 'two\n');

  /* While queued, abort and timeout reject only that caller; nothing is stopped. */
  const busy = k.run('sleep');
  const controller = new AbortController();
  const aborted = k.run('never', { signal: controller.signal });
  const timed = k.run('never either', { timeoutMs: 20 });
  await settle();
  controller.abort();
  await assert.rejects(aborted, { name: 'AbortError' });
  await assert.rejects(timed, error => error.code === 'ETIMEDOUT' && error.queued === true);
  assert.equal(k.state, 'ready', 'the kernel was not stopped');
  const after = k.run('echo three');
  k._receive({ type: 'done', id: commands()[2].id, code: 0 });
  await busy;
  await settle();
  assert.deepEqual(commands().map(c => c.line), ['echo one', 'echo two', 'sleep', 'echo three'], 'cancelled calls were never sent');
  k._receive({ type: 'done', id: commands()[3].id, code: 0 });
  assert.equal((await after).code, 0);
});

test('NTF-149: mountPreview() and reload() reject after stop() instead of hanging', async () => {
  const { k, settle } = await scriptedKernel();
  const iframe = { setAttribute() {}, addEventListener() {}, removeEventListener() {}, contentWindow: { postMessage() {} } };
  k.stop();
  assert.equal(k.state, 'stopped');
  const outcome = await Promise.race([
    k.mountPreview(iframe, { port: 3000, inspector: false }).then(() => 'resolved', error => error.code),
    new Promise(resolve => setTimeout(() => resolve('still pending'), 200)),
  ]);
  assert.equal(outcome, 'ERR_KERNEL_STOPPED');
  await settle();
});

/* ---- Batch: NTF-151, 158, 164, 165, 166, 169, 172, 187, 188, 189, 196 ----
 * (NTF-164, 165 and 166 are in sso.test.mjs, next to its mock identity provider.) */
import { spawnSync } from 'node:child_process';

test('NTF-189: url.resolve/resolveObject/parse/format are Node\'s, and fileURLToPath applies Node\'s rules', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNodeFixtures(rt, 'ntf189-', ['ntf189-url.cjs']);
});

test('NTF-187: dws, test_module, typescript and bare test are not builtins; node: names only builtins', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNodeFixtures(rt, 'ntf187-', ['ntf187-builtins.cjs']);
  /* An npm package named like a runtime internal is the one require() loads. */
  rt.FS['/project/node_modules'] = rt.FS['/project/node_modules'] || { d: true, m: Date.now() };
  for (const name of ['dws', 'test', 'test_module']) {
    rt.FS['/project/node_modules/' + name] = { d: true, m: Date.now() };
    rt.FS['/project/node_modules/' + name + '/package.json'] = { c: JSON.stringify({ name, version: '1.0.0', main: 'index.js' }), m: Date.now() };
    rt.FS['/project/node_modules/' + name + '/index.js'] = { c: 'module.exports = "npm:' + name + '";', m: Date.now() };
  }
  const r = await runNodeScript(rt, 'ntf187-npm.cjs', `console.log(require('dws'), require('test'), require('test_module'), typeof require('node:test').test);`);
  assert.equal(r.stdout, 'npm:dws npm:test npm:test_module function\n');
});

test('NTF-188: EventEmitter leak warnings and process.emitWarning reach listeners and stderr as in Node', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNodeFixtures(rt, 'ntf188-', ['ntf188-warnings.cjs']);
  /* stderr: Node's "(node:PID) [CODE] Name: message" lines, with the hint once. */
  const scratch = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'ntf188-'));
  try {
    const source = needtofixFixture('ntf188-warnings.cjs');
    fs.writeFileSync(nodePath.join(scratch, 'w.cjs'), source);
    const pid = text => text.replace(/\(node:\d+\)/g, '(node:PID)');
    const node = flags => pid(spawnSync(process.execPath, [...flags, nodePath.join(scratch, 'w.cjs')], { encoding: 'utf8' }).stderr);
    rt.FS['/project/w.cjs'] = { c: source, m: Date.now() };
    const runtime = async flags => pid((await rt.run(['node', ...flags, 'w.cjs'].join(' '))).stderr);
    const expected = node([]);
    assert.match(expected, /MaxListenersExceededWarning: Possible EventEmitter memory leak detected\. 11 x listeners added/);
    assert.equal(await runtime([]), expected);
    assert.equal(await runtime(['--no-warnings']), node(['--no-warnings']), '--no-warnings prints nothing');
    assert.equal(await runtime(['--no-deprecation']), node(['--no-deprecation']), '--no-deprecation drops DeprecationWarnings');
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
});

test('NTF-196: request-handler errors go to process listeners, never to the client, and a crash resets the connection', async () => {
  const rt = loadRuntime({ keep: true });
  await sameAsNodeFixtures(rt, 'ntf196-', ['ntf196-http-handler-errors.cjs']);
  /* No listener: the program crashes with Node's report; the client was reset. */
  const source = `const http = require('http');
    const s = http.createServer(async () => { throw new Error('secret-internal-detail'); });
    s.listen(0, () => http.get('http://127.0.0.1:' + s.address().port + '/', r => console.log('response', r.statusCode)).on('error', e => console.log('client', e.code)));`;
  rt.FS['/project/ntf196-crash.cjs'] = { c: source, m: Date.now() };
  const r = await rt.run('node ntf196-crash.cjs; echo code=$?');
  assert.match(r.stdout, /code=1/);
  assert.doesNotMatch(r.stdout, /response/, 'no response reached the client');
  assert.match(r.stderr, /Error: secret-internal-detail/);
  /* A listener that throws crashes with its own error. */
  rt.FS['/project/ntf196-rethrow.cjs'] = { c: `process.on('uncaughtException', () => { throw new Error('listener-failed'); });
    setTimeout(() => { throw new Error('first'); }, 0);`, m: Date.now() };
  const again = await rt.run('node ntf196-rethrow.cjs; echo code=$?');
  assert.match(again.stdout, /code=[1-9]/);
  assert.match(again.stderr, /listener-failed/);
  /* Listeners belong to one program: the next one starts with none. */
  rt.FS['/project/ntf196-next.cjs'] = { c: `console.log(process.listenerCount('uncaughtException'), process.listenerCount('unhandledRejection'), process.listenerCount('warning'));`, m: Date.now() };
  assert.equal((await rt.run('node ntf196-next.cjs')).stdout, '0 0 0\n');
});

test('NTF-151: writeFetchResponse settles when the client disconnects while the socket is full', async () => {
  const http = await import('node:http');
  const net = await import('node:net');
  const { writeFetchResponse } = await import('../o/embed/http-adapter.mjs');
  let outcome = 'pending', cancelled = false;
  const chunk = new Uint8Array(1024 * 1024);
  const server = http.createServer((req, res) => {
    const body = new ReadableStream({ pull(controller) { controller.enqueue(chunk); }, cancel() { cancelled = true; } }, { highWaterMark: 1 });
    writeFetchResponse(res, new Response(body)).then(() => { outcome = 'resolved'; }, () => { outcome = 'rejected'; });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const socket = net.connect(server.address().port, '127.0.0.1');
    socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n');
    socket.pause(); // never reads, so the server's writes back up
    await new Promise(resolve => setTimeout(resolve, 300));
    socket.destroy();
    for (let i = 0; i < 40 && outcome === 'pending'; i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(outcome, 'resolved', 'the response promise settled');
    assert.equal(cancelled, true, 'the body stream was cancelled');
  } finally { server.close(); }
});

test('NTF-158: createWebAssetResponse reads the kernel bundle once, not on every request', async () => {
  const { createWebAssetResponse } = await import('../o/embed/server.mjs');
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'ntf158-'));
  const kernelPath = nodePath.join(dir, 'kernel.js');
  fs.writeFileSync(kernelPath, 'kernel-v1');
  const realRead = fs.readFileSync, realStat = fs.statSync;
  let reads = 0, stats = 0;
  fs.readFileSync = function (file, ...rest) { if (String(file) === kernelPath) reads++; return realRead.call(this, file, ...rest); };
  fs.statSync = function (file, ...rest) { if (String(file) === kernelPath) stats++; return realStat.call(this, file, ...rest); };
  try {
    for (let i = 0; i < 25; i++) {
      // A fresh options literal per request, as route handlers write it.
      const response = createWebAssetResponse(new Request('https://app.test/__webnoder__/webnoder-kernel.js'), { kernelPath });
      assert.equal(await response.text(), 'kernel-v1');
    }
    assert.equal(reads, 1, 'read once');
    assert.ok(stats <= 2, 'not stat-ed per request (' + stats + ')');
  } finally {
    fs.readFileSync = realRead; fs.statSync = realStat;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('NTF-169: preview ids and bridge tokens come from crypto.getRandomValues, never Math.random', async () => {
  const sources = {
    'o/embed/webnoder-kernel-api.template.js': fs.readFileSync(new URL('../o/embed/webnoder-kernel-api.template.js', import.meta.url), 'utf8'),
    'o/runtime/boot-screen.js': fs.readFileSync(new URL('../o/runtime/boot-screen.js', import.meta.url), 'utf8'),
    'o/runtime/preview-bridge.js': fs.readFileSync(new URL('../o/runtime/preview-bridge.js', import.meta.url), 'utf8'),
    'o/site/coi-sw.js': fs.readFileSync(new URL('../o/site/coi-sw.js', import.meta.url), 'utf8'),
  };
  for (const [file, text] of Object.entries(sources)) assert.doesNotMatch(text, /Math\.random/, file);
  const vm = await import('node:vm');
  const context = { document: {}, setTimeout, clearTimeout, Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL, Date, crypto: globalThis.crypto, location: { href: 'https://app.test/' } };
  context.window = context; context.globalThis = context;
  const api = vm.runInNewContext(fs.readFileSync(new URL('../o/embed/webnoder-kernel.js', import.meta.url), 'utf8') + '\n;WebNoderKernel;', context);
  const ids = new Set();
  for (let i = 0; i < 20; i++) ids.add(api.create({ loading: false, autostart: false })._previewSessionId);
  assert.equal(ids.size, 20);
  for (const id of ids) assert.match(id, /^[0-9a-f]{16}$/);
});

test('NTF-172: the registry proxy requires publicOrigin with trustProxy and encodes ids without escape/unescape', async () => {
  const http = await import('node:http');
  const { createRegistryProxy } = await import('../o/embed/registry-proxy.mjs');
  assert.throws(() => createRegistryProxy({ allowAnonymous: true, trustProxy: true }), /publicOrigin/);
  assert.throws(() => createRegistryProxy({ allowAnonymous: true, publicOrigin: 'javascript:alert(1)' }), /publicOrigin/);
  const source = fs.readFileSync(new URL('../o/embed/registry-proxy.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\bescape\(|\bunescape\(/);
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(decodeURIComponent(req.url));
    if (req.url.includes('/-/')) { res.writeHead(200, { 'content-type': 'application/octet-stream' }).end('tgz'); return; }
    const tarball = 'http://' + req.headers.host + '/pkg/-/pkg-1.0.0-é.tgz';
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ name: 'pkg', versions: { '1.0.0': { name: 'pkg', version: '1.0.0', dist: { tarball } } } }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const proxy = createRegistryProxy({ upstream: origin, allowAnonymous: true, trustProxy: true, publicOrigin: 'https://ide.example.test/ignored-path' });
    const middlewareRequest = new Request('https://ide.example.test/__webnoder__/registry/pkg', { headers: { 'x-forwarded-host': 'evil.test' } });
    const packument = await (await proxy.handle(middlewareRequest)).json();
    const link = new URL(packument.versions['1.0.0'].dist.tarball);
    assert.equal(link.origin, 'https://ide.example.test', 'tarball links use publicOrigin, never the forwarded host');
    const tarball = await proxy.handle(new Request(link.href));
    assert.equal(tarball.status, 200);
    assert.equal(await tarball.text(), 'tgz');
    assert.equal(seen.at(-1), '/pkg/-/pkg-1.0.0-é.tgz', 'a non-ASCII tarball URL round-trips through the id');
  } finally { server.close(); }
});

test('NTF-147: a sandboxed preview can only reach its own port', async () => {
  const vm = await import('node:vm');
  const bridgeSrc = fs.readFileSync(new URL('../o/runtime/preview-bridge.js', import.meta.url), 'utf8');

  // The bridge must refuse cross-port requests and sockets itself, not silently
  // re-route them.
  assert.match(bridgeSrc, /throw new TypeError\('Requests to other ports are disabled/);
  assert.match(bridgeSrc, /throw new TypeError\('WebSockets to other ports are disabled/);

  // The SDK-side preview path passes the document cookies as-is (credentials:
  // 'omit'), never the host's jar with HttpOnly, and validates every WebSocket
  // open against the ports the embedder permitted (the mounted port plus any
  // explicit allowPorts) before forwarding it to the kernel.
  const templateSrc = fs.readFileSync(new URL('../o/embed/webnoder-kernel-api.template.js', import.meta.url), 'utf8');
  assert.match(templateSrc, /if \(msg\.op === 'open'\)[\s\S]*?!wsPorts\.has\(port\)[\s\S]*?activeSockets\.set\(msg\.id, port\);/, 'ws open is validated against the permitted set (mounted port plus allowPorts)');
  assert.match(templateSrc, /mountPreview\(iframe, \{ port = 3000, path = '\/', inspector, allowPorts \} = \{\}\)/, 'mountPreview accepts an allowPorts option');
  const requestCall = templateSrc.slice(templateSrc.indexOf("const res = await this.http('http://localhost:' + requestPort"), templateSrc.indexOf("const res = await this.http('http://localhost:' + requestPort") + 500);
  assert.ok(requestCall.includes('requestPort') && requestCall.includes('credentials: \'omit\''), 'a preview request sends credentials: \'omit\' (no port jar, no HttpOnly)');

  // Drive the real bridge through a host vm harness: cross-port fetches and
  // WebSockets are refused; the mounted port still answers, with the
  // document's own cookies only.
  const posts = [];
  const messageListeners = [];
  const parent = {};
  const document = { readyState: 'complete' };
  const window = {
    __WEBNODER_PREVIEW_CONFIG__: { port: 5173, path: '/', token: 'test-token', storage: {}, cookies: ['ui=frontend; Path=/'] },
    addEventListener(type, listener) { if (type === 'message') messageListeners.push(listener); },
    removeEventListener() {},
  };
  const channel = {
    start() {},
    postMessage(message) {
      posts.push(message);
      if (message.type === 'request') {
        queueMicrotask(() => channel.onmessage({ data: {
          id: message.id, status: 200, headers: { 'content-type': 'application/json' },
          body: new TextEncoder().encode(JSON.stringify({ port: message.port, method: message.method })),
          setCookies: ['doc=ok; Path=/'],
        } }));
      }
    },
  };
  const context = { window, parent, document, location: { pathname: '/' }, URL, Request, Response,
    Headers, DOMException, Uint8Array, Map, Promise, setTimeout: (...args) => setTimeout(...args).unref(), clearTimeout,
    crypto: globalThis.crypto,
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    EventTarget,
    WebSocket: class {}, XMLHttpRequest: class {},
  };
  // The bridge installs its own WebSocket/XMLHttpRequest wrappers over these.
  context.window = window;
  const cutAt = bridgeSrc.indexOf('  /* ES modules in the preview.');
  assert.ok(cutAt > 0, 'module-loader marker exists');
  vm.runInNewContext(bridgeSrc.slice(0, cutAt) + '\n})();', context);
  // The first 'message' listener is the connection handshake.
  const connect = messageListeners[0];
  assert.equal(typeof connect, 'function', 'the bridge registered a connection handler');
  connect({ source: parent, data: { type: 'webnoder-preview', token: 'test-token' }, ports: [channel] });

  for (const host of ['localhost', '127.0.0.1', '0.0.0.0', '[::1]']) {
    await assert.rejects(window.fetch('http://' + host + ':5000/api/value?limit=1'), /other ports are disabled/);
  }
  assert.throws(() => new window.WebSocket('ws://localhost:5000/echo'), /WebSockets to other ports are disabled/);
  assert.throws(() => new window.WebSocket('ws://127.0.0.1:5001/echo'), /WebSockets to other ports are disabled/);

  // The mounted port answers with its request; the frontend's own document
  // cookies attach; nothing else reaches the runtime.
  const echo = await (await window.fetch('/api/value', { method: 'POST', body: JSON.stringify({ text: 'x' }) })).json();
  assert.deepEqual(echo, { port: 5173, method: 'POST' });
  const message = posts.find(post => post.type === 'request');
  assert.equal(message.port, 5173);
  assert.equal(message.headers.cookie, 'ui=frontend', 'only the document cookie is attached');

  // An embedder may permit extra sibling ports for WebSockets (allowPorts) — the
  // app's own dev-server HMR port — while fetch/XHR stay mounted-port-only.
  const posts2 = [];
  const listeners2 = [];
  const channel2 = { start() {}, postMessage(message) { posts2.push(message); } };
  const window2 = {
    __WEBNODER_PREVIEW_CONFIG__: { port: 5173, path: '/', token: 't', storage: {}, cookies: [], allowedWsPorts: [24678] },
    addEventListener(type, listener) { if (type === 'message') listeners2.push(listener); },
    removeEventListener() {},
  };
  const context2 = { window: window2, parent, document, location: { pathname: '/' }, URL, Request, Response,
    Headers, DOMException, Uint8Array, Map, Promise, setTimeout: (...args) => setTimeout(...args).unref(), clearTimeout,
    crypto: globalThis.crypto,
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    EventTarget,
    WebSocket: class {}, XMLHttpRequest: class {},
  };
  context2.window = window2;
  vm.runInNewContext(bridgeSrc.slice(0, cutAt) + '\n})();', context2);
  listeners2[0]({ source: parent, data: { type: 'webnoder-preview', token: 't' }, ports: [channel2] });

  const ws = new window2.WebSocket('ws://localhost:24678/echo');
  await new Promise(resolve => setTimeout(resolve, 20));
  const wsOpen = posts2.find(post => post.type === 'ws' && post.op === 'open');
  assert.ok(wsOpen, 'the permitted port is forwarded to the runtime');
  assert.equal(wsOpen.port, 24678, 'the real target port is forwarded, not the mounted port');
  assert.throws(() => new window2.WebSocket('ws://localhost:5000/echo'), /WebSockets to other ports are disabled/);
  await assert.rejects(window2.fetch('http://localhost:24678/api'), /other ports are disabled/, 'fetch stays mounted-port-only even when the sibling port is permitted for sockets');
});

test('NTF-175: project code cannot widen the fetch allowlist or enable the host relay through process.env', async () => {
  const rt = loadRuntime({
    keep: true,
    globals: {
      fetch: async () => new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } }),
    },
  });
  const out = await rt.evaluate(`(async () => {
    setNetworkConfig({ allowedFetchDomains: ['api.example.com'], corsProxy: null, useHostProxy: false });
    /* Project code must not widen the host's policy through process.env. */
    process.env.WEBNODER_ALLOWED_FETCH_DOMAINS = 'evil.example.com';
    process.env.WEBNODER_CORS_PROXY = 'https://evil.example.com/proxy?url={url}';
    const results = {};
    try { await fetch('https://evil.example.com/steal'); results.evil = 'allowed'; } catch (e) { results.evil = e.message; }
    try { await fetch('https://api.example.com/zen'); results.allowed = 'allowed'; } catch (e) { results.allowed = e.message; }
    return results;
  })()`);
  assert.match(out.evil, /Network restricted/);
  assert.equal(out.allowed, 'allowed');
});

test('NTF-179: http.request to plain-http non-loopback hosts is refused (ENOTCAPABLE)', async () => {
  const rt = loadRuntime();
  const http = rt.CORE.http;
  const outcome = await new Promise(resolve => {
    const req = http.request({ host: 'example.com', port: 80, path: '/', protocol: 'http:', headers: {} }, () => resolve({ code: 'ok' }));
    req.on('error', error => resolve({ code: error.code }));
    req.end();
  });
  assert.equal(outcome.code, 'ENOTCAPABLE');
});

test('NTF-167: the verify script gates on the generated kernel', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.scripts.verify, /build-embed\.mjs --check/, 'verify must include build-embed --check');
});

test('NTF-145: the service-worker WS shim routes to the URL port and only the owning tab forwards', () => {
  const sw = fs.readFileSync(new URL('../o/site/coi-sw.js', import.meta.url), 'utf8');
  assert.match(sw, /port: Number\(parsed\.port\) \|\| previewPort \|\| 80/, 'the shim must use the URL port, not always the preview port');
  const page = fs.readFileSync(new URL('../o/site/index.html', import.meta.url), 'utf8');
  assert.match(page, /if \(channel && ready && ports\.has\(d\.port\)\) channel\.postMessage\(d\)/, 'the IDE must forward a broadcast only when it serves the port');
});

test('NTF-146: inspector fill/select/press behave like a user typing', () => {
  const bridge = fs.readFileSync(new URL('../o/runtime/preview-bridge.js', import.meta.url), 'utf8');
  assert.match(bridge, /desc\.set\.call\(el, value\)/, 'fill must write through the native prototype setter');
  assert.match(bridge, /optionValues\.includes/, 'select must check that the option exists');
  assert.match(bridge, /new InputEvent\('beforeinput'/, 'press must send beforeinput like the browser does');
  assert.match(bridge, /requestSubmit\(\)/, 'Enter must submit forms like a user press');
  const sw = fs.readFileSync(new URL('../o/site/coi-sw.js', import.meta.url), 'utf8');
  assert.match(sw, /valueDescriptor\.set\.call\(el/, 'the SW shim must write through the native prototype setter');
  assert.match(sw, /requestSubmit/, 'the SW shim must submit forms like a user press');
});

test('NTF-161: inspector replies are only accepted from the iframe they were asked for', () => {
  const template = fs.readFileSync(new URL('../o/embed/webnoder-kernel-api.template.js', import.meta.url), 'utf8');
  assert.match(template, /if \(event\.source !== win\) return;/, 'only messages from the target iframe may answer');
  assert.match(template, /if \(target\.token && d\.token !== target\.token\) return;/, 'a reply with a different token may not settle the wait');
});

test('NTF-170: inspector refs stay in a WeakMap, not in the app DOM', () => {
  const bridge = fs.readFileSync(new URL('../o/runtime/preview-bridge.js', import.meta.url), 'utf8');
  const sw = fs.readFileSync(new URL('../o/site/coi-sw.js', import.meta.url), 'utf8');
  assert.match(bridge, /inspectElementToRef/, 'the bridge keeps refs in a WeakMap');
  assert.match(sw, /insElemToRef/, 'the service-worker shim keeps refs in a WeakMap');
  assert.doesNotMatch(bridge, /data-webnoder-ref/, 'refs must not be written into the DOM');
  assert.doesNotMatch(sw, /data-webnoder-ref/, 'refs must not be written into the DOM');
});

test('NTF-154: the host-fetch relay caps the response body', async () => {
  const vm = await import('node:vm');
  const source = fs.readFileSync(new URL('../o/embed/webnoder-kernel.js', import.meta.url), 'utf8');
  const posted = [];
  const kernelWindow = { postMessage(message) { if (message && message.type === 'webnoder-runtime') posted.push(message); } };
  const context = {
    document: { createElement() { return { tagName: 'DIV', style: {}, setAttribute() {}, addEventListener() {}, remove() {}, contentWindow: kernelWindow }; }, body: { appendChild() {} }, querySelector() { return null; } },
    setTimeout() { return 1; }, clearTimeout() {},
    Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Promise, Error, TypeError, Object, Set, Map, URL,
    btoa: globalThis.btoa, atob: globalThis.atob, console, Date: { now: () => 1000 },
    crypto: globalThis.crypto,
    global: {}, self: {},
  };
  context.window = context;
  context.addEventListener = () => {};
  context.removeEventListener = () => {};
  context.globalThis = context;
  context.self = context;
  const kernel = new Function(source + '\n;return WebNoderKernel;')().create({
    loading: false, autostart: false,
    network: { allowedFetchDomains: ['api.example.com'], corsProxy: null, useHostProxy: true },
    hostFetch: async () => new Response('x', { status: 200, headers: { 'content-length': String(513 * 1024 * 1024), 'content-type': 'text/plain' } }),
  });
  const frame = { postMessage(message) { if (message && message.type === 'webnoder-runtime') { posted.push(message); } } };
  // Deliver the host-fetch message like the kernel would, with an attached channel.
  const channel = { postMessage(message) { posted.push(message); } };
  kernel._channel = channel;
  await kernel._receive({ type: 'host-fetch', id: 'hf-cap', url: 'https://api.example.com/zen', method: 'GET', headers: {}, body: null });
  await new Promise(resolve => setTimeout(resolve, 10));
  const reply = posted.find(m => m && m.type === 'host-fetch-reply' && m.id === 'hf-cap');
  assert.ok(reply, 'the host answered');
  assert.equal(reply.error !== undefined, true);
});

test('NTF-213: preview bridge accepts messages only from its embedding IDE and never restores hidden tokens', () => {
  const source = fs.readFileSync(new URL('../o/runtime/preview-bridge.js', import.meta.url), 'utf8');
  assert.match(source, /window\.addEventListener\('message', event => \{\s*\/\*[\s\S]*?if \(event\.source !== parent\) return;/);
  assert.match(source, /node\.type === 'password' \|\| node\.type === 'file' \|\| node\.type === 'hidden'/);
  assert.match(source, /if \(event\.source !== parent\) return;[\s\S]*?webnoder-preview-restore/);
});

test('NTF-218: .npmrc credentials are eligible for npmjs.org private package requests', () => {
  const source = fs.readFileSync(new URL('../o/runtime/worker-runtime.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function registryFetch(url, init = {})');
  const end = source.indexOf('function registryHttpError', start);
  assert.ok(start >= 0 && end > start, 'registryFetch implementation is present');
  const implementation = source.slice(start, end);
  assert.match(implementation, /const auth = registryAuthHeader\(url, config\);/);
  assert.doesNotMatch(implementation, /const auth = publicRegistry \? null/);
  assert.match(implementation, /redirect: publicRegistry \|\| auth \?/);
});

test('NTF-183: vm contexts are isolated from the realm global', () => {
  const rt = loadRuntime({ keep: true });
  const w = (code, ...args) => rt.evaluate(`require('vm').runInNewContext(${JSON.stringify(code)}${args.length ? ', ' + args.map(a => JSON.stringify(a)).join(', ') : ''})`);
  // Realm-global names do not reach the context.
  assert.equal(w('typeof process'), 'undefined');
  assert.equal(w('typeof require'), 'undefined');
  assert.equal(w('typeof globalThis.fetch'), 'undefined');
  assert.equal(w('typeof fetch'), 'undefined');
  assert.equal(w('typeof setTimeout'), 'undefined');
  assert.equal(w('typeof setImmediate'), 'undefined');
  assert.equal(w('typeof Buffer'), 'undefined');
  assert.equal(w('typeof navigator'), 'undefined');
  // A fresh context carries its JavaScript built-ins and console, like Node.
  assert.equal(w('typeof console'), 'object');
  assert.equal(w('typeof Object'), 'function');
  assert.equal(w('typeof Array'), 'function');
  assert.equal(w('typeof JSON'), 'object');
  assert.equal(w('typeof Math'), 'object');
  assert.equal(w('typeof globalThis'), 'object');
  assert.equal(w('this === globalThis'), true);
  assert.equal(w('globalThis === globalThis'), true);
  // A sandbox's own properties resolve and writes stay inside the context.
  assert.equal(rt.evaluate(`require('vm').runInNewContext('log(value)', { log: v => 'logged ' + v, value: 3 })`), 'logged 3');
  const writes = rt.evaluate(`(() => {
    const vm = require('vm');
    const ctx = { label: 'init' };
    vm.runInNewContext('globalThis.marker = 7; this.marker2 = 8; var top = 5;', ctx);
    return { marker: ctx.marker, marker2: ctx.marker2, top: ctx.top, keys: Object.keys(ctx) };
  })()`);
  assert.equal(writes.marker, 7);
  assert.equal(writes.marker2, 8);
  assert.equal(writes.top, 5);
  assert.deepEqual(Array.from(writes.keys).sort(), ['label', 'marker', 'marker2', 'top']);
  // compileFunction: the parsing context owns the globals, extensions resolve,
  // and no realm-global leaks through the function body.
  assert.equal(rt.evaluate(`(() => {
    const vm = require('vm');
    const ctx = vm.createContext({ describe: () => 'described' });
    const fn = vm.compileFunction('return typeof process + " " + typeof require + " " + describe();', [], { parsingContext: ctx });
    return fn();
  })()`), 'undefined undefined described');
});
