import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';

/* POSIX sh blocks in the virtual shell: if/elif/else, for, while/until, case,
 * functions (return/local), { } groups, ( ) subshells, break/continue, read,
 * and redirections or pipes applied to a whole block. Each expectation is what
 * /bin/sh prints for the same line. */

const rt = loadRuntime({ keep: true });
const run = line => rt.run(line);

function seed() {
  rt.restore();
  const live = rt.getFS();
  live['/project/scratch'] = { d: true, m: Date.now() };
  live['/project/scratch/a.txt'] = { c: 'alpha\nbeta\ngamma\n', m: Date.now() };
  live['/project/scratch/b.txt'] = { c: 'bee\n', m: Date.now() };
  live['/project/scratch/.hidden'] = { c: 'h\n', m: Date.now() };
  rt.evaluate("CWD = '/project/scratch'; processObj.env.PWD = '/project/scratch';");
}

const CASES = [
  ['if/else', 'if test -f a.txt; then echo IFYES; else echo IFNO; fi', 'IFYES\n'],
  ['elif', 'if [ -f nope ]; then echo Y; elif [ -f b.txt ]; then echo ELIF; else echo N; fi', 'ELIF\n'],
  ['no branch taken is status 0', 'if false; then echo never; fi; echo $?', '0\n'],
  ['for', 'for i in 1 2 3; do echo n$i; done', 'n1\nn2\nn3\n'],
  ['while', 'i=0; while [ $i -lt 3 ]; do echo w$i; i=$((i+1)); done', 'w0\nw1\nw2\n'],
  ['until', 'i=0; until [ $i -ge 2 ]; do echo u$i; i=$((i+1)); done', 'u0\nu1\n'],
  ['case glob', 'case abc in a*) echo CASEOK;; *) echo CASENO;; esac', 'CASEOK\n'],
  ['case alternatives', 'x=pear; case "$x" in apple|pear) echo fruit;; *) echo other;; esac', 'fruit\n'],
  ['case quoted pattern is literal', 'case "a*" in "a*") echo literal;; *) echo glob;; esac', 'literal\n'],
  ['case over several lines', 'x=zz\ncase $x in\n  a*)\n    echo A\n    ;;\n  *)\n    echo other-$x\n    ;;\nesac', 'other-zz\n'],
  ['function', 'f() { echo fn-$1; }; f x', 'fn-x\n'],
  ['function keyword and $# / $@', 'function g { echo g:$#:$@; }; g a b', 'g:2:a b\n'],
  ['return status', 'chk() { if [ "$1" = ok ]; then return 0; fi; return 3; }; chk no; echo $?; chk ok && echo good', '3\ngood\n'],
  ['local restores the caller value', 'v=outer; h() { local v=inner; echo $v; }; h; echo $v', 'inner\nouter\n'],
  ['recursion through $(( $(f) ))', 'fact() { if [ $1 -le 1 ]; then echo 1; else echo $(( $1 * $(fact $(( $1 - 1 ))) )); fi; }; fact 5', '120\n'],
  ['break and continue', 'for i in 1 2 3 4 5; do if [ $i = 2 ]; then continue; fi; if [ $i = 4 ]; then break; fi; echo $i; done', '1\n3\n'],
  ['break 2 leaves both loops', 'for a in x y; do for b in 1 2; do if [ $b = 2 ]; then break 2; fi; echo $a$b; done; done; echo end', 'x1\nend\n'],
  ['pipe into while read', 'cat a.txt | while read line; do echo "<$line>"; done', '<alpha>\n<beta>\n<gamma>\n'],
  ['while read < file', 'while read l; do echo "L:$l"; done < b.txt', 'L:bee\n'],
  ['while read from a heredoc', 'while read a b; do echo "$b-$a"; done <<EOF\n1 one\n2 two\nEOF', 'one-1\ntwo-2\n'],
  ['IFS splitting in read', 'echo "a,b,c" | { IFS=, read x y z; echo "$z$y$x"; }', 'cba\n'],
  ['read: the last name takes the rest', 'echo "1 2 3 4" | { read a b; echo "[$a][$b]"; }', '[1][2 3 4]\n'],
  ['for over a glob (relative, no dotfiles)', 'for f in *.txt; do echo F:$f; done', 'F:a.txt\nF:b.txt\n'],
  ['done | sort', 'for w in c a b; do echo $w; done | sort', 'a\nb\nc\n'],
  ['done > file', 'for w in 1 2; do echo $w; done > out.txt; cat out.txt', '1\n2\n'],
  ['group | wc', '{ echo one; echo two; } | wc -l', '2\n'],
  ['subshell keeps cd and variables inside', 'X=1; (X=2; cd /; echo in:$X:$(pwd)); echo out:$X:$(pwd)', 'in:2:/\nout:1:/project/scratch\n'],
  ['for over $(seq)', 'for i in $(seq 1 3); do printf "%s," $i; done; echo', '1,2,3,\n'],
  ['for splits an unquoted variable', 'L="x y z"; for w in $L; do echo [$w]; done', '[x]\n[y]\n[z]\n'],
  ['! negates', 'if ! test -f nope; then echo NEG; fi', 'NEG\n'],
  ['command -v in a condition', 'if command -v node >/dev/null; then echo HAVE-NODE; fi', 'HAVE-NODE\n'],
  ['sh -c runs blocks', "sh -c 'for i in a b; do echo s$i; done'", 'sa\nsb\n'],
  ['$( ) runs blocks', 'echo "got: $(for i in 1 2; do printf $i; done)"', 'got: 12\n'],
  ['&& after fi', 'if true; then echo T; fi && echo AFTER', 'T\nAFTER\n'],
  ['&& at the end of a line', 'echo A &&\necho B', 'A\nB\n'],
  ['| at the end of a line', 'printf "b\\na\\n" |\nsort', 'a\nb\n'],
  ['eval', 'cmd="echo evaled"; eval $cmd', 'evaled\n'],
  ['shift', "sh -c 'echo $1; shift; echo $1' n p q", 'p\nq\n'],
];

test('sh blocks print what /bin/sh prints', async () => {
  seed();
  const failures = [];
  for (const [name, line, expected] of CASES) {
    const result = await run(line);
    if (result.stdout !== expected) failures.push(`${name}: ${JSON.stringify(result.stdout)} !== ${JSON.stringify(expected)} (stderr ${JSON.stringify(result.stderr)})`);
  }
  assert.deepEqual(failures, []);
});

test('globs keep the pattern prefix and skip dotfiles unless spelled', async () => {
  seed();
  assert.equal((await run('echo *.txt')).stdout, 'a.txt b.txt\n');
  assert.equal((await run('echo .h*')).stdout, '.hidden\n');
  assert.equal((await run('echo /project/scratch/b*')).stdout, '/project/scratch/b.txt\n');
  assert.equal((await run('mkdir -p sub && touch sub/c.md && echo sub/*.md && cd sub && echo ../a*')).stdout, 'sub/c.md\n../a.txt\n');
});

test('script files and sourced files use blocks, functions and return', async () => {
  seed();
  const live = rt.getFS();
  live['/project/scratch/deploy.sh'] = { c: [
    '#!/bin/sh',
    'set -e',
    'log() { echo "[deploy] $*"; }',
    'for env in staging prod; do',
    '  case "$env" in',
    '    prod) log "skipping $env" ;;',
    '    *) log "deploying $1 to $env" ;;',
    '  esac',
    'done',
    'if [ -n "$2" ]; then log "extra: $2"; fi',
  ].join('\n'), m: Date.now() };
  assert.equal((await run('sh deploy.sh v1.2')).stdout, '[deploy] deploying v1.2 to staging\n[deploy] skipping prod\n');
  live['/project/scratch/lib.sh'] = { c: 'greet() { echo "hi $1"; }\nif [ -z "$LIB_FULL" ]; then return 0; fi\necho full\n', m: Date.now() };
  const sourced = await run('. ./lib.sh && greet you');
  assert.equal(sourced.stdout, 'hi you\n', 'return ends the sourced file and keeps its functions');
});

test('an npm script may use if/for', async () => {
  seed();
  const live = rt.getFS();
  live['/project/scratch/package.json'] = { c: JSON.stringify({ name: 'cf', version: '1.0.0', scripts: {
    check: 'if [ -f a.txt ]; then echo has-a; else echo no-a; fi',
    each: 'for f in a b; do echo item-$f; done',
  } }), m: Date.now() };
  const check = await run('npm run check');
  assert.equal(check.code, 0);
  assert.match(check.stdout, /has-a/);
  assert.match((await run('npm run each')).stdout, /item-a\nitem-b/);
});

test('failures inside blocks behave like sh', async () => {
  seed();
  // An unknown command inside a loop is reported and the loop goes on.
  const loop = await run('for i in 1 2; do definitely-missing-cmd; echo after-$i; done');
  assert.equal(loop.stdout, 'after-1\nafter-2\n');
  assert.match(loop.stderr, /Unknown command: definitely-missing-cmd/);
  // set -e stops inside a block, but not for a tested condition.
  const errexit = await run("sh -c 'set -e; if false; then :; fi; for i in 1 2; do echo e$i; false; done; echo unreachable'");
  assert.equal(errexit.stdout, 'e1\n');
  // break outside a loop, return outside a function: reported, not fatal.
  const stray = await run('break; return; echo still-here');
  assert.equal(stray.stdout, 'still-here\n');
  assert.match(stray.stderr, /only meaningful in a .for', .while', or .until' loop/);
  // `while read` with no input ends at once instead of spinning.
  assert.equal((await run('while read l; do echo never; done; echo done-reading')).stdout, 'done-reading\n');
  // `exit` inside $( ) leaves only the substitution (and sets $? as bash does).
  assert.equal((await run('echo "[$(echo in; exit 3; echo no)]" $?')).stdout, '[in] 3\n');
  // Functions do not leak into a child sh.
  const child = await run("f() { echo parent; }; sh -c 'f' ; echo $?");
  assert.match(child.stdout, /127\n$/);
});

test('syntax errors are reported, not half-run', async () => {
  seed();
  await assert.rejects(run('if true; then echo x'), /syntax error/);
  await assert.rejects(run('for i in 1 2; echo $i; done'), /syntax error near unexpected token `echo'/);
  await assert.rejects(run('echo hi; fi'), /syntax error near unexpected token `fi'/);
  await assert.rejects(run('case x in a) echo a;;'), /syntax error/);
  assert.equal((await run('for ((i=0; i<3; i++)); do echo $i; done')).stdout, '0\n1\n2\n', 'C-style for runs (NTF-205)');
  await assert.rejects(run('for ((i=0; i<3)); do echo $i; done'), /syntax error/);
  assert.equal((await run('a=(1 2 3); echo ${#a[@]} done')).stdout, '3 done\n', 'arrays are supported (NTF-205)');
  await assert.rejects(run('a=(1 2'), /syntax error/);
  assert.equal((await run('echo "if then fi" done')).stdout, 'if then fi done\n', 'reserved words only count in command position');
});
