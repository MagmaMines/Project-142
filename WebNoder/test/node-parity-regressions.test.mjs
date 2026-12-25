import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRuntime } from './helpers/runtime.mjs';

/* Differential regressions for the Round 3 hardening pass. Each case runs the
 * same command line twice: under real Node (the binary running this test, via
 * bash in a temp copy of the fixtures) and inside the runtime's shell. The
 * runtime must print byte-identical stdout. The fixtures are the probes that
 * found real bugs while running heavy npm dependency sets (grpc-js, undici,
 * got, execa, aws-sdk, readline-based CLIs):
 *
 *   http2-trailers        waitForTrailers / 'wantTrailers' / sendTrailers, the
 *                         client 'trailers' event and close-after-end ordering
 *   raw-http-bridge       raw net.connect() HTTP/1.1 to an in-process http.Server
 *                         (pipelining, chunked bodies, Connection/Keep-Alive)
 *   net-server-end        a client socket closes after the server ends it
 *   http-close-order      'end' -> req 'close' -> res 'close' on loopback clients
 *   readable-batch        'readable' once per batch, read(), 'close' after 'end'
 *   wire-headers-*        rawHeaders casing, Date/Connection/Keep-Alive and the
 *                         Content-Length vs chunked framing Node chooses
 *   readable-state        writable _readableState (undici) and highWaterMark 0
 *   readable-from / read-stream-ranges / zlib-streams / esm-live
 *   console/util-format   printf specifiers, group indentation, %o showHidden
 *   dynamic-import        import() from new Function bodies and of URL objects
 *   event-emitter-async-resource / message-port-listeners / events-once-ducktyped
 *                         the worker-pool contract tinypool and vitest rely on
 *   vm-compile-function   jest-runtime compiles test files against its context
 *   script.sh             sh scripts: $1/$#/$@, set -e, comments, scoped cd/env
 *   exit-after-tla        process.exit() after top-level await sets $?
 *   stdin-*               piped, redirected and heredoc stdin on process.stdin */

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, 'fixtures', 'node-parity');

const rt = loadRuntime();

function seedRuntime(dir, prefix) {
  const now = Date.now();
  rt.FS[prefix] = { d: true, m: now };
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const source = path.join(dir, entry.name), target = prefix + '/' + entry.name;
    if (entry.isDirectory()) seedRuntime(source, target);
    else rt.FS[target] = { c: fs.readFileSync(source, 'utf8'), m: now };
  }
}
seedRuntime(fixtures, '/project/parity');

const nodeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'webnoder-parity-'));
fs.cpSync(fixtures, nodeDir, { recursive: true });
test.after(() => fs.rmSync(nodeDir, { recursive: true, force: true }));

function runNode(line) {
  const bin = path.dirname(process.execPath);
  return execFileSync('bash', ['-c', line], {
    cwd: nodeDir,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH, NODE_OPTIONS: '', NO_COLOR: '1', FORCE_COLOR: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/* A script whose server is still listening when its entry settles is
 * backgrounded by the runtime shell (the prompt returns), while its timers keep
 * printing - so collect output until it has been quiet for a moment. */
async function runRuntime(line) {
  await rt.run('cd /project/parity');
  const from = rt.posts.length;
  try {
    await rt.run(line);
    let seen = -1;
    for (let waited = 0; waited < 5000 && seen !== rt.posts.length; waited += 250) {
      seen = rt.posts.length;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    return rt.posts.slice(from).filter(message => message.type === 'stdout').map(message => String(message.data)).join('').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  } finally {
    await rt.run('cd /project');
  }
}

const cases = [
  ['HTTP/2 trailers and stream event order match Node (grpc-js contract)', 'node http2-trailers.mjs'],
  ['raw HTTP/1.1 over net reaches an in-process http.Server', 'node raw-http-bridge.mjs'],
  ['a net client closes after the server ends the connection', 'node net-server-end.mjs'],
  ['loopback http.get closes request then response after end', 'node http-close-order.mjs'],
  ["'readable' fires once per batch and the response closes after end", 'node readable-batch.mjs'],
  ['response rawHeaders keep their spelling and Node adds Date/Connection/Keep-Alive', 'node wire-headers-basic.mjs'],
  ['Node framing: Content-Length for one-shot bodies, chunked after streamed writes', 'node wire-headers-framing.mjs'],
  ['writeHead()/flushHeaders() commit headers so the body is chunked', 'node wire-headers-commit.mjs'],
  ['_readableState is writable and highWaterMark 0 streams still flow', 'node readable-state.mjs'],
  ['Readable.from covers buffers, strings, iterables, promises and errors', 'node readable-from.mjs'],
  ['fs.createReadStream honours start/end/highWaterMark and fd reads', 'node read-stream-ranges.mjs'],
  ['zlib stream subclasses, pipelines and flush semantics', 'node zlib-streams.mjs'],
  ['ESM exports are live bindings, including re-exports and cycles', 'node esm-live/main.mjs'],
  ['console.* applies printf-style specifiers, group indentation and dir options', 'node console-format.cjs 2>/dev/null'],
  ['ClientRequest sets req.res before response and keeps it through close', 'node http-req-res.mjs'],
  ['new Console(...) prints empty lines for no-argument calls and honours groups', 'node console-constructor.cjs 2>&1'],
  ['util.format follows Node for every specifier, BigInt, -0 and leftovers', 'node util-format.cjs'],
  ["import() inside new Function()/Function() resolves against the calling module", 'node dynamic-import/main.cjs'],
  ['import() accepts a URL object (mocha loads specs this way)', 'node dynamic-import/url.cjs'],
  ['EventEmitterAsyncResource exposes a real AsyncResource (tinypool/vitest)', 'node event-emitter-async-resource.mjs'],
  ["MessagePort starts on addListener/once('message') too (vitest thread RPC)", 'node message-port-listeners.mjs'],
  ['events.once accepts duck-typed emitters with on/once only (tinypool)', 'node events-once-ducktyped.mjs'],
  ['vm.compileFunction honours parsingContext and contextExtensions (jest-runtime)', 'node vm-compile-function.cjs'],
  ['$(...), backquotes and $((...)) expand like sh', 'echo $(echo a; echo b | tr a-z A-Z) "[$(printf \'a  b\')]" [$(printf \'a  b\')] $((1+2*3)) $(( (7/2) % 3 )) $((1<<4|1))\nX=5; echo $((X*2)) $(($X-7)) `echo back` $(echo $(echo nested))\nmkdir -p sub && cd sub && echo "$(basename $(pwd))" && cd ..\necho "n=$(printf \'1\\n2\\n\' | wc -l)" \'$(literal)\' $(node -p 6*7)'],
  ['sh script.sh / sh -c: positional parameters, set -e, comments, a scoped cwd and env', 'sh script.sh one "two words"; echo "status $?"\nP=$(pwd); sh -c \'echo "c: $0 $1"; cd /; SHONLY=1\' name arg; test "$(pwd)" = "$P" && echo "cwd kept SHONLY=[$SHONLY]"\nsh -c \'exit 3\'; echo "exit $?"\nbash -c \'set -o pipefail; false | cat\'; echo "pipefail $?"\nsh -c \'false | cat\'; echo "no pipefail $?"'],
  ['2>&1 keeps write order, NAME=$(...) is not word-split, a failing builtin sets $? and the list goes on', 'node -e "console.log(1); console.error(2); console.log(3)" 2>&1; V=$(echo a b); echo "[$V]"; cat missing-file.txt 2>/dev/null; echo "cat=$?"; ls -d missing-dir 2>/dev/null || echo fallback'],
  ['process.exit() after top-level await sets the exit status', 'node exit-after-tla.mjs; echo "status $?"'],
  ["process 'beforeExit'/'exit' run for a program typed in the terminal, with Node's ordering and exit codes", 'node exit-lifecycle.cjs; echo "status $?"; node exit-in-exit.cjs; echo "status $?"; node exit-listener-throws.cjs 2>/dev/null; echo "status $?"; node exit-after-uncaught.cjs 2>/dev/null; echo "status $?"; node -e "1" ; echo "no stale listeners $?"'],
  ['an unreferenced Worker lets the program finish', 'node worker-unref.cjs; echo "status $?"'],
  ["listen() callbacks run with this === server (http and net)", 'node listen-this.cjs'],
  ['piped and redirected stdin reach process.stdin with EOF', "echo piped | node stdin-read.mjs; node stdin-read.mjs < stdin-read.mjs | wc -c; node stdin-read.mjs <<< 'here string'"],
  ['readline over piped stdin and heredocs', "printf 'a\\nb\\n' | node stdin-lines.mjs\nexport WHO=dev\nnode stdin-lines.mjs <<EOF\nhello $WHO\n  indented\nEOF\nnode stdin-lines.mjs <<'RAW'\nliteral $WHO\nRAW\nnode stdin-lines.mjs <<-TABS\n\tstripped\n\tTABS"],
];

for (const [name, line] of cases) {
  test(name, async () => {
    const expected = runNode(line);
    const actual = await runRuntime(line);
    assert.equal(actual, expected);
  });
}

test('here-strings and heredocs feed shell builtins', async () => {
  const result = await rt.run("export N=7\ncat <<< \"n=$N\"\ngrep b <<< abc && echo matched\ncat <<EOF | tr a-z A-Z\nup $N\nEOF\ncat <<'Q'\nkeep $N\nQ");
  assert.equal(result.stdout, 'n=7\nabc\nmatched\nUP 7\nkeep $N\n');
  assert.equal(result.code, 0);
});

test('an unquoted newline separates commands like a semicolon', async () => {
  const result = await rt.run('echo one\necho "two\nlines"\necho three');
  assert.equal(result.stdout, 'one\ntwo\nlines\nthree\n');
});

test('wc prints a single requested count unpadded, as GNU wc does', async () => {
  rt.FS['/project/wc-sample.txt'] = { c: 'a b\nc\n', m: Date.now() };
  assert.equal((await rt.run('wc -l < /project/wc-sample.txt')).stdout, '2\n');
  assert.equal((await rt.run('wc -c /project/wc-sample.txt')).stdout, '6 /project/wc-sample.txt\n');
  assert.equal((await rt.run('wc /project/wc-sample.txt')).stdout, '     2      3      6 /project/wc-sample.txt\n');
});

test('http2.constants exposes the full Node table', () => {
  const runtimeConstants = rt.CORE.http2.constants;
  const nodeConstants = JSON.parse(execFileSync(process.execPath, ['-p', "JSON.stringify(require('http2').constants)"], { encoding: 'utf8' }));
  for (const [key, value] of Object.entries(nodeConstants)) assert.equal(runtimeConstants[key], value, key);
});

test('bins of npm: alias packages link to the alias directory', async () => {
  const now = Date.now();
  rt.FS['/project/node_modules'] = rt.FS['/project/node_modules'] || { d: true, m: now };
  rt.FS['/project/node_modules/aliasbin'] = { d: true, m: now };
  rt.FS['/project/node_modules/aliasbin/bin'] = { d: true, m: now };
  rt.FS['/project/node_modules/aliasbin/bin/cli.js'] = { c: "#!/usr/bin/env node\nconsole.log('alias-cli ok');\n", m: now };
  rt.evaluate("linkPackageBins('/project/node_modules/aliasbin', { name: '@scope/real-name', bin: { 'alias-cli': 'bin/cli.js' } })");
  assert.equal(rt.CORE.fs.readlinkSync('/project/node_modules/.bin/alias-cli'), '../aliasbin/bin/cli.js');
  const result = await rt.run('alias-cli');
  assert.equal(result.stdout.trim(), 'alias-cli ok');
});

test('napi-rs packages that omit their WASI binding get it as a soft dependency', () => {
  const twin = optional => JSON.parse(rt.evaluate(`JSON.stringify(napiWasiTwin({ version: '1.13.0', optionalDependencies: ${JSON.stringify(optional)} }))`));
  // unrs-resolver 1.13 (jest-resolve) lists only native platform bindings.
  assert.deepEqual(twin({ '@unrs/resolver-binding-linux-x64-gnu': '1.13.0', '@unrs/resolver-binding-darwin-arm64': '1.13.0', '@unrs/resolver-binding-win32-x64-msvc': '1.13.0' }), { name: '@unrs/resolver-binding-wasm32-wasi', range: '1.13.0' });
  assert.equal(twin({ '@x/b-linux-x64-gnu': '1.0.0', '@x/b-wasm32-wasi': '1.0.0' }), null, 'already listed');
  assert.equal(twin({ '@x/b-linux-x64-gnu': '1.0.0', 'fsevents': '2.0.0' }), null, 'not only platform bindings');
  assert.equal(twin({ '@x/b-linux-x64-gnu': '1.0.0', '@y/c-darwin-arm64': '1.0.0' }), null, 'mixed prefixes');
  assert.equal(rt.evaluate("nativeFallbackFor('@unrs/resolver-binding-linux-x64-gnu')"), '@unrs/resolver-binding-wasm32-wasi');
});

test("an entry's unref()'d timers do not fire after the command settles", async () => {
  rt.FS['/project/unref-timer.cjs'] = { c: fs.readFileSync(path.join(fixtures, 'unref-timer.cjs'), 'utf8'), m: Date.now() };
  const from = rt.posts.length;
  const result = await rt.run('node unref-timer.cjs');
  await new Promise(resolve => setTimeout(resolve, 500));
  const late = rt.posts.slice(from).filter(m => m.type === 'stdout').map(m => String(m.data)).join('');
  assert.equal(result.stdout, 'ref fired\n');
  assert.equal(late, 'ref fired\n', 'jest-style "did not exit" warnings must not print after the prompt returns');
});
