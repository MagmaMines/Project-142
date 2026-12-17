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
  assert.match(body[1], /isLoopbackHost\(\)\s*&&/);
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
