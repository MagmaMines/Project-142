// node:assert messages, operators, codes and diffs; one line per case.
const util=require('util');const assert=require('assert');const strict=require('assert/strict');
const long=Array.from({length:30},(_, i)=>i);
const cases={
 'strictEqual(1,2)':a=>a.strictEqual(1,2), "strictEqual('a','b')":a=>a.strictEqual('a','b'), 'strictEqual({a:1},{a:1})':a=>a.strictEqual({a:1},{a:1}),
 'strictEqual objs diff':a=>a.strictEqual({a:1},{a:2}), 'strictEqual 0 -0':a=>a.strictEqual(0,-0), 'strictEqual long strings':a=>a.strictEqual('hello world','hello there'),
 'strictEqual NaN 1':a=>a.strictEqual(NaN,1), 'strictEqual undef null':a=>a.strictEqual(undefined,null), 'strictEqual custom':a=>a.strictEqual(1,2,'custom'),
 'strictEqual multiline str':a=>a.strictEqual('a\nb\nc','a\nB\nc'), 'strictEqual fns':a=>a.strictEqual(function f(){},function f(){}),
 'equal(1,2)':a=>a.equal(1,2), 'equal objs':a=>a.equal({a:1},{a:1}), 'equal custom':a=>a.equal(1,2,'custom'), 'equal NaN':a=>a.equal(NaN,NaN), 'equal missing':a=>a.equal(1),
 'notEqual(1,1)':a=>a.notEqual(1,1), 'notStrictEqual(1,1)':a=>a.notStrictEqual(1,1), 'notStrictEqual obj':a=>{const o={a:1};a.notStrictEqual(o,o)}, 'notStrictEqual str':a=>a.notStrictEqual('abcdef','abcdef'),
 'deepStrictEqual':a=>a.deepStrictEqual({a:1},{a:2}), 'deepStrictEqual nested':a=>a.deepStrictEqual({a:[1,{b:2}],c:'x'},{a:[1,{b:3}],c:'x'}),
 'deepStrictEqual arr long':a=>a.deepStrictEqual([1,2,3,4,5,6,7,8,9,10],[1,2,3,4,5,6,7,8,9,11]), 'deepStrictEqual map':a=>a.deepStrictEqual(new Map([[1,2]]),new Map([[1,3]])),
 'deepStrictEqual custom':a=>a.deepStrictEqual({a:1},{a:2},'custom'), 'deepStrictEqual identical-looking':a=>a.deepStrictEqual({a:1},Object.assign(Object.create({}),{a:1})),
 'deepStrictEqual big':a=>a.deepStrictEqual({list:long,name:'x'},{list:long.map(x=>x===15?99:x),name:'x'}), 'deepStrictEqual sorted keys':a=>a.deepStrictEqual({b:1,a:2},{a:2,b:3}),
 'deepStrictEqual types':a=>a.deepStrictEqual([1,'2'],[1,2]), 'deepStrictEqual class':a=>a.deepStrictEqual(new (class Foo{constructor(){this.x=1}})(),{x:1}),
 'deepEqual':a=>a.deepEqual({a:1},{a:2}), 'notDeepEqual':a=>a.notDeepEqual({a:1},{a:1}), 'notDeepStrictEqual':a=>a.notDeepStrictEqual({a:1},{a:1}), 'notDeepStrictEqual prim':a=>a.notDeepStrictEqual(1,1),
 'ok()':a=>a.ok(), 'fail()':a=>a.fail(), 'fail(msg)':a=>a.fail('boom'), 'fail(a,b)':a=>a.fail('a','b'), 'fail(err)':a=>a.fail(new TypeError('own')),
 'match':a=>a.match('abc',/x/), 'match custom':a=>a.match('abc',/x/,'mm'), 'match nonstring':a=>a.match(5,/x/), 'match bad regexp':a=>a.match('a','a'), 'doesNotMatch':a=>a.doesNotMatch('abc',/b/),
 'throws none':a=>a.throws(()=>{}), 'throws none msg':a=>a.throws(()=>{},'boom'), 'throws none type':a=>a.throws(()=>{},TypeError), 'throws none type msg':a=>a.throws(()=>{},TypeError,'m'),
 'throws wrong type':a=>a.throws(()=>{throw new TypeError('x')},RangeError), 'throws obj mismatch':a=>a.throws(()=>{throw new Error('x')},{message:'y'}),
 'throws obj regex ok':a=>a.throws(()=>{throw new Error('hello')},{message:/ell/}), 'throws regex mismatch':a=>a.throws(()=>{throw new Error('x')},/y/),
 'throws empty obj':a=>a.throws(()=>{throw new Error('x')},{}), 'throws bad arg':a=>a.throws(()=>{},5), 'throws validator false':a=>a.throws(()=>{throw new Error('x')},function check(){return false}),
 'throws ambiguous':a=>a.throws(()=>{throw new Error('same')},'same'), 'throws string+msg':a=>a.throws(()=>{throw new Error('x')},'a','b'), 'throws non-fn':a=>a.throws(5),
 'throws error instance':a=>a.throws(()=>{throw new TypeError('x')},new TypeError('y')), 'throws primitive thrown':a=>a.throws(()=>{throw 5},{a:1}),
 'doesNotThrow':a=>a.doesNotThrow(()=>{throw new Error('x')}), 'doesNotThrow msg':a=>a.doesNotThrow(()=>{throw new Error('x')},'why'), 'doesNotThrow other type':a=>a.doesNotThrow(()=>{throw new TypeError('x')},RangeError),
 'ifError':a=>a.ifError(new Error('bad')), 'ifError str':a=>a.ifError('oops'), 'ifError empty msg':a=>a.ifError(new TypeError('')), 'ifError null':a=>a.ifError(null),
 'strict.equal':a=>a.strict.equal(1,'1'), 'strict.deepEqual':a=>a.strict.deepEqual({a:1},{a:'1'}), 'strict.notEqual':a=>a.strict.notEqual(1,1),
 'AssertionError toString':a=>{throw {message:String(new a.AssertionError({actual:1,expected:2,operator:'strictEqual'}))}},
 'AssertionError inspect':a=>{throw {message:util.inspect(new a.AssertionError({actual:'x'.repeat(600),expected:2,operator:'strictEqual'})).split('\n    at')[0]+'|'+Object.keys(new a.AssertionError({actual:1,expected:2,operator:'strictEqual'})).join(',')}},
};

cases['ok(false) src']=a=>a.ok(false);
cases['ok expr src']=a=>{const x=0;a.ok(x === 1 && typeof x, 'ignored'.length > 100 ? 1 : undefined)};
cases['assert(x) src']=()=>{const v=null;assert(v)};
cases['ok multi member']=()=>{const obj={a:{b:0}};assert.ok(obj.a.b)};
cases['strict mod equal']=()=>strict.equal(1,'1');
cases['strict identity']=()=>{throw {message:String(strict===assert.strict)+String(assert.strict.strict===assert.strict)+Object.keys(assert).sort().join(',')}};
cases['util isDeepStrictEqual']=()=>{throw {message:[util.isDeepStrictEqual(new Set([{a:1}]),new Set([{a:1}])),util.isDeepStrictEqual([1],['1']),util.isDeepStrictEqual(-0,0)].join()}};
cases['inspect AssertionError']=()=>{try{assert.strictEqual(1,2)}catch(e){throw {message:util.inspect(e).split('\n    at ')[0]}}};
cases['console.log error']=()=>{try{assert.deepStrictEqual({a:[1,2]},{a:[1,3]})}catch(e){throw {message:util.format('%s',e).split('\n    at ')[0]}}};
cases['deepStrictEqual errors']=()=>assert.deepStrictEqual(new Error('a'),new Error('b'));
cases['strictEqual same-looking errors']=()=>assert.strictEqual(new TypeError('a'),new TypeError('a'));
cases['notDeepStrictEqual errors']=()=>assert.notDeepStrictEqual(new Error('a'),new Error('a'));
cases['deepEqual long']=()=>assert.deepEqual({text:'x'.repeat(600)},{text:'y'});
cases['strictEqual 60 lines']=()=>assert.strictEqual(Array.from({length:60},(_,i)=>({i})),Array.from({length:60},(_,i)=>({i})));
const run=(f)=>{try{f(assert);return 'NO THROW'}catch(e){return JSON.stringify({name:e&&e.name,code:e&&e.code,message:e&&e.message,gen:e&&e.generatedMessage,op:e&&e.operator,str:e instanceof Error?String(e):undefined})}};
for(const[k,f] of Object.entries(cases)) console.log(k+' => '+run(f));
