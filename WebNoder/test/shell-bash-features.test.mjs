import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRuntime } from './helpers/runtime.mjs';

/* NTF-204/205: the bash features and commands the audit found missing -
 * arrays, declare/read -a, brace expansion, (( )), C-style for, $'…', <(…) and
 * >(…), pushd/popd, alias rules, od, the shared escape decoder (echo -e,
 * printf %b, tr) and a POSIX awk. Every expected output below was recorded
 * from bash 5.2 with GNU coreutils 9.1 and mawk 1.3.4 running the same
 * script, so the cases check real behaviour, not this implementation. */

const rt = loadRuntime({ keep: true });

const CASES = [
  [
    "indexed arrays: literal, append, length, keys, slices",
    "a=(one \"two words\" three); a+=(four); a[7]=eight\necho \"${#a[@]} ${a[1]} ${!a[*]}\"; echo \"${a[@]:1:2}\"; for x in \"${a[@]}\"; do printf '<%s>' \"$x\"; done; echo\nunset 'a[0]'; echo \"${#a[@]} ${a[0]:-gone}\"; echo \"${#a[1]}\"\n",
    "5 two words 0 1 2 3 7\ntwo words three\n<one><two words><three><four><eight>\n4 gone\n9\n[0]"
  ],
  [
    "associative arrays and declare -p style iteration",
    "declare -A m; m[apple]=1; m[banana]=2; m[cherry]=3\nfor k in $(printf '%s\\n' \"${!m[@]}\" | sort); do echo \"$k=${m[$k]}\"; done; echo \"${#m[@]}\"\n",
    "apple=1\nbanana=2\ncherry=3\n3\n[0]"
  ],
  [
    "declare in a function is local; -g is global",
    "f() { declare x=inner; declare -g y=global; echo \"in:$x\"; }; x=outer; f; echo \"out:$x $y\"\n",
    "in:inner\nout:outer global\n[0]"
  ],
  [
    "read -a splits into an array",
    "read -r -a parts <<< \"a b  c\"; echo \"${#parts[@]} ${parts[2]}\"\n",
    "3 c\n[0]"
  ],
  [
    "brace expansion",
    "echo {a,b,c}-{1..3}; echo {10..1..3} {a..e} x{,y}z; echo \"{a,b}\" '{1..3}'\n",
    "a-1 a-2 a-3 b-1 b-2 b-3 c-1 c-2 c-3\n10 7 4 1 a b c d e xz xyz\n{a,b} {1..3}\n[0]"
  ],
  [
    "arithmetic command and C-style for",
    "(( n = 5 * 3 )); echo $n; (( n > 10 )) && echo big; (( 0 )); echo \"st=$?\"\nfor ((i = 0, j = 10; i < 3; i++, j -= 2)); do printf '%d:%d ' $i $j; done; echo\n",
    "15\nbig\nst=1\n0:10 1:8 2:6 \n[0]"
  ],
  [
    "ANSI-C quoting",
    "printf '%s|' $'tab\\there' $'nl\\\\n' $'\\x41\\101\\u00e9'; echo\n",
    "tab\there|nl\\n|AAé|\n[0]"
  ],
  [
    "process substitution",
    "paste <(printf 'a\\nb\\n') <(printf '1\\n2\\n'); wc -l < <(seq 5); cat <(echo inside)\necho data | tee >(cat > /tmp/procsub-out.txt) > /dev/null; cat /tmp/procsub-out.txt\n",
    "a\t1\nb\t2\n5\ninside\ndata\n[0]"
  ],
  [
    "pushd popd dirs",
    "cd /tmp; mkdir -p /tmp/ps1/ps2; pushd /tmp/ps1 > /dev/null; pushd ps2 > /dev/null; pwd; popd > /dev/null; pwd; popd > /dev/null; pwd\n",
    "/tmp/ps1/ps2\n/tmp/ps1\n/tmp\n[0]"
  ],
  [
    "aliases are off in scripts until shopt -s expand_aliases",
    "alias hi='echo alias-ran'; hi 2>/dev/null; echo \"st=$?\"; shopt -s expand_aliases\nalias hi2='echo second'\nhi2\n",
    "st=127\nsecond\n[0]"
  ],
  [
    "od formats",
    "printf 'AB\\n\\001' | od -c; printf 'hello world' | od -A x -t x1z; printf '\\x01\\x02\\x03\\x04' | od -A d -t u2\n",
    "0000000   A   B  \\n 001\n0000004\n000000 68 65 6c 6c 6f 20 77 6f 72 6c 64                 >hello world<\n00000b\n0000000   513  1027\n0000004\n[0]"
  ],
  [
    "echo -e printf %b and tr escapes",
    "echo -e 'a\\tb\\x41\\0101\\c'; echo; printf '%b|%s\\n' 'x\\ny' 'raw\\n'; printf 'a:b' | tr ':' '\\n'; printf 'abc' | tr 'a-c' '\\101-\\103'; echo\n",
    "a\tbAA\nx\ny|raw\\n\na\nbABC\n[0]"
  ],
  [
    "awk fields, FS, OFS and -v",
    "printf 'root:x:0\\nme:x:1000\\n' | awk -F: -v OFS=' | ' -v tag=T '{ print tag, $1, $NF, NF }'\n",
    "T | root | 0 | 3\nT | me | 1000 | 3\n[0]"
  ],
  [
    "awk BEGIN END arrays and sorted for-in",
    "printf 'k1 10\\nk2 5\\nk1 7\\n' | awk '{ s[$1] += $2; n++ } END { for (k in s) print k, s[k] | \"sort\"; close(\"sort\"); print \"rows\", n }'\n",
    "k1 17\nk2 5\nrows 3\n[0]"
  ],
  [
    "awk printf and number formatting",
    "awk 'BEGIN { printf \"%5d|%-4s|%.2f|%e|%x|%c|%%\\n\", 42, \"ab\", 3.14159, 12345.678, 255, 65; print 1/3, 1e6, 100000 * 3, 0.1 + 0.2; printf \"%.1f %.0f\\n\", 1.25, 2.5 }'\n",
    "   42|ab  |3.14|1.234568e+04|ff|A|%\n0.333333 1000000 300000 0.3\n1.2 2\n[0]"
  ],
  [
    "awk string functions",
    "awk 'BEGIN { s = \"Hello, World\"; print length(s), substr(s, 8), index(s, \"o\"), toupper(s); t = \"aaa bab\"; n = gsub(/a+/, \"<&>\", t); print n, t; print match(\"foobar\", /o+b/), RSTART, RLENGTH; n = split(\"a:b:c\", p, \":\"); print n, p[3] }'\n",
    "12 World 5 HELLO, WORLD\n2 <aaa> b<a>b\n2 2 3\n3 c\n[0]"
  ],
  [
    "awk ranges, next, exit status",
    "printf '1\\n2\\n3\\n4\\n5\\n' | awk 'NR == 2, NR == 4 { if ($1 == 3) next; print } END { exit 3 }'; echo \"st=$?\"\n",
    "2\n4\nst=3\n[0]"
  ],
  [
    "awk user functions and arrays by reference",
    "awk 'function fill(arr, n,   i) { for (i = 1; i <= n; i++) arr[i] = i * i } function fact(n) { return n <= 1 ? 1 : n * fact(n - 1) } BEGIN { fill(sq, 4); print sq[3], length(sq), fact(10) }'\n",
    "9 4 3628800\n[0]"
  ],
  [
    "awk getline, command pipes and output files",
    "printf 'l1\\nl2\\n' > /tmp/awk-in.txt\nawk 'BEGIN { while ((getline line < \"/tmp/awk-in.txt\") > 0) n++; print n; \"echo from-cmd\" | getline c; print c; print \"w\" > \"/tmp/awk-out.txt\"; close(\"/tmp/awk-out.txt\"); getline back < \"/tmp/awk-out.txt\"; print back; print system(\"exit 4\") }'\n",
    "2\nfrom-cmd\nw\n4\n[0]"
  ],
  [
    "awk NF assignment and record rebuild",
    "echo 'a b c d' | awk '{ NF = 2; print; $4 = \"z\"; print; print NF; $0 = \"x y z\"; print $3 }' | od -c\n",
    "0000000   a       b  \\n   a       b           z  \\n   4  \\n   z  \\n\n0000017\n[0]"
  ],
  [
    "awk paragraph mode and RS",
    "printf 'a b\\nc\\n\\nd\\n' | awk 'BEGIN { RS = \"\" } { print NR \": \" $1 \"-\" $NF \" (\" NF \")\" }'; printf 'x;y;z' | awk 'BEGIN { RS = \";\" } END { print NR }'\n",
    "1: a-c (3)\n2: d-d (1)\n3\n[0]"
  ],
  [
    "awk errors exit 2",
    "awk 'BEGIN { print ( }' 2>/dev/null; echo \"st=$?\"; awk '{ print }' /nonexistent 2>/dev/null; echo \"st=$?\"\n",
    "st=2\nst=2\n[0]"
  ]
];

function seed() {
  rt.restore();
  const live = rt.getFS();
  live['/tmp'] ??= { d: true, m: Date.now() };
  live['/project/scratch'] = { d: true, m: Date.now() };
  rt.evaluate("CWD = '/tmp'; processObj.env.PWD = '/tmp';");
}

async function runScript(body) {
  seed();
  rt.getFS()['/project/scratch/case.sh'] = { c: body, m: Date.now() };
  const result = await rt.run('bash /project/scratch/case.sh 2>/dev/null; echo "[$?]"');
  return result.stdout.replace(/\n$/, '');
}

for (const [name, body, expected] of CASES) {
  test(`bash parity: ${name}`, async () => {
    assert.equal(await runScript(body), expected);
  });
}

test('awk: division by zero is a fatal error (status 2), as in gawk and BWK awk', async () => {
  seed();
  const result = await rt.run("awk 'BEGIN { print 1/0 }'; echo \"[$?]\"");
  assert.equal(result.stdout, '[2]\n');
  assert.match(result.stderr, /awk: division by zero/);
});

test('awk: usage, missing program file and unwritable output are reported', async () => {
  seed();
  let result = await rt.run('awk; echo "[$?]"');
  assert.equal(result.stdout, '[2]\n');
  assert.match(result.stderr, /usage: awk/);
  result = await rt.run('awk -f /missing.awk; echo "[$?]"');
  assert.match(result.stderr, /couldn't open file \/missing\.awk/);
  result = await rt.run(`awk 'BEGIN { print "x" > "/nodir/f" }'; echo "[$?]"`);
  assert.equal(result.stdout, '[2]\n');
  assert.match(result.stderr, /cannot open "\/nodir\/f" for output/);
});

test('awk: a long loop yields to the event loop (Ctrl+C / Stop can get through)', async () => {
  seed();
  let timerFired = false;
  const timer = setTimeout(() => { timerFired = true; }, 5);
  const result = await rt.run("awk 'BEGIN { while (n < 400000) n++; print n }'");
  clearTimeout(timer);
  assert.equal(result.stdout, '400000\n');
  assert.equal(timerFired, true, 'a timer queued before the loop ran while it was still spinning');
});

test('awk is wired into pipelines, command substitution and help', async () => {
  seed();
  assert.equal((await rt.run("printf '3\\n1\\n2\\n' | awk '{ print $1 * 10 }' | sort -n")).stdout, '10\n20\n30\n');
  assert.equal((await rt.run("x=$(echo 'a b' | awk '{ print $2 }'); echo \"got $x\"")).stdout, 'got b\n');
  assert.equal((await rt.run("awk 'BEGIN { getline l < \"-\"; print \"l=\" l }' <<< 'here line'")).stdout, 'l=here line\n');
  assert.match((await rt.run('help')).stdout, /\bawk\b/);
  assert.match((await rt.run('help')).stdout, /\bod\b/);
});

test('an unterminated array literal is a syntax error, not a command', async () => {
  seed();
  await assert.rejects(rt.run('a=(1 2'), /unexpected EOF while looking for matching `\)'/);
  const result = await rt.run("bash -c 'a=(1 2' 2>/dev/null; echo \"[$?]\"");
  assert.notEqual(result.stdout, '[0]\n');
});
