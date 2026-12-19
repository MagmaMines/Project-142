// util.isDeepStrictEqual / assert.deepEqual / assert.deepStrictEqual outcomes.
const a=require('assert');const r=[];
const t=(n,f)=>{try{f();r.push(n+': pass')}catch(e){r.push(n+': FAIL')}};
t('set objs strict',()=>a.deepStrictEqual(new Set([{a:1}]),new Set([{a:1}])));
t('map obj keys',()=>a.deepStrictEqual(new Map([[{k:1},'v']]),new Map([[{k:1},'v']])));
t('nonenum ignored',()=>a.deepStrictEqual(Object.defineProperty({a:1},'h',{value:2}),{a:1}));
t('err msg differs',()=>a.deepStrictEqual(new Error('a'),new Error('b')));
t('err same',()=>a.deepStrictEqual(new Error('a'),new Error('a')));
t('boxed differ',()=>a.deepStrictEqual(new Number(1),new Number(2)));
t('holes vs undef strict',()=>a.deepStrictEqual([,1],[undefined,1]));
t('holes vs undef loose',()=>a.deepEqual([,1],[undefined,1]));
t('loose num str',()=>a.deepEqual({a:1},{a:'1'}));
t('strict proto',()=>a.deepStrictEqual(Object.create(null),{}));
t('loose proto',()=>a.deepEqual(Object.create(null),{}));
t('date extra prop',()=>a.deepStrictEqual(Object.assign(new Date(0),{x:1}),new Date(0)));
t('typed diff type',()=>a.deepStrictEqual(new Uint8Array([1]),new Int8Array([1])));
t('f64 -0',()=>a.deepStrictEqual(new Float64Array([-0]),new Float64Array([0])));
t('NaN strict',()=>a.deepStrictEqual(NaN,NaN));
t('NaN loose',()=>a.deepEqual(NaN,NaN));
t('sym keys',()=>a.deepStrictEqual({[Symbol.for('s')]:1},{[Symbol.for('s')]:2}));
t('arr extra prop',()=>{const x=[1];x.p=1;a.deepStrictEqual(x,[1])});
t('regexp lastIndex',()=>{const x=/a/g;x.lastIndex=3;a.deepStrictEqual(x,/a/g)});
t('loose set prim',()=>a.deepEqual(new Set([1]),new Set(['1'])));
t('wrapper vs prim',()=>a.deepEqual(new String('a'),'a'));
t('circular',()=>{const x={};x.x=x;const y={};y.y=y;y.x=y;delete y.y;a.deepStrictEqual(x,y)});
t('-0 vs 0 strict',()=>a.deepStrictEqual(-0,0));
t('-0 vs 0 loose',()=>a.deepEqual(-0,0));
t('ArrayBuffer',()=>a.deepStrictEqual(new ArrayBuffer(2),new ArrayBuffer(2)));
t('ArrayBuffer diff',()=>a.deepStrictEqual(new Uint8Array([1]).buffer,new Uint8Array([2]).buffer));
t('obj vs arr',()=>a.deepStrictEqual({0:1,length:1},[1]));
t('weakmap',()=>a.deepStrictEqual(new WeakMap(),new WeakMap()));
t('fn diff',()=>a.deepStrictEqual(()=>1,()=>1));
console.log(r.join('\n'));
const util=require('util'),assertLoose=require('assert');
const circ=()=>{const x={a:1};x.self=x;return x}; const circ2=()=>{const x={a:1};x.self={a:1,self:x};return x};
const sparse=[1,,3]; const err=(m,n)=>{const e=new Error(m);if(n)e.name=n;return e};
const pairs=[[1,1],[1,'1'],[0,-0],[NaN,NaN],[null,undefined],[{},{}],[{a:1},{a:'1'}],[[1,2],[1,2]],[[1,2],[2,1]],
[new Set([{a:1}]),new Set([{a:1}])],[new Set([{a:1},{b:2}]),new Set([{b:2},{a:1}])],[new Set([1,2,3,{x:1}]),new Set([3,2,1,{x:1}])],[new Set([1,'2']),new Set(['1',2])],[new Set([{a:1},{a:1}]),new Set([{a:1},{a:2}])],
[new Map([[{k:1},'v']]),new Map([[{k:1},'v']])],[new Map([[1,'a'],[{k:1},{v:1}],[{k:2},{v:2}]]),new Map([[1,'a'],[{k:2},{v:2}],[{k:1},{v:1}]])],[new Map([['1','a']]),new Map([[1,'a']])],[new Map([[1,{a:1}]]),new Map([[1,{a:2}]])],
[Object.defineProperty({a:1},'h',{value:2}),{a:1}],[err('a'),err('b')],[err('a'),err('a')],[err('a','X'),err('a')],[new Error('a',{cause:1}),new Error('a',{cause:2})],[new Error('a',{cause:1}),new Error('a')],
[new Number(1),new Number(2)],[new Number(1),new Number(1)],[new String('a'),'a'],[[,1],[undefined,1]],[sparse,[1,,3]],[Object.create(null),{}],[Object.assign(new Date(0),{x:1}),new Date(0)],[new Date(0),new Date(0)],
[new Uint8Array([1]),new Int8Array([1])],[new Float64Array([-0]),new Float64Array([0])],[new Float64Array([NaN]),new Float64Array([NaN])],[{[Symbol.for('s')]:1},{[Symbol.for('s')]:2}],
[Object.assign([1],{p:1}),[1]],[(()=>{const x=/a/g;x.lastIndex=3;return x})(),/a/g],[/a/g,/a/i],[new Set([1]),new Set(['1'])],[circ(),circ()],[circ(),circ2()],
[new ArrayBuffer(2),new ArrayBuffer(2)],[new Uint8Array([1]).buffer,new Uint8Array([2]).buffer],[{0:1,length:1},[1]],[new WeakMap(),new WeakMap()],[()=>1,()=>1],
[Buffer.from('a'),Buffer.from('a')],[Buffer.from('a'),new Uint8Array([97])],[{a:undefined},{}],[{a:undefined},{b:undefined}],[[undefined],[]],[{a:[1,{b:new Map([[1,new Set([2])]])}]},{a:[1,{b:new Map([[1,new Set([2])]])}]}],
[new (class A{constructor(){this.x=1}})(),{x:1}],[{x:1},new (class A{constructor(){this.x=1}})()],[[1,2,3],{0:1,1:2,2:3}],[new Map(),new Set()],[true,1],[new Boolean(true),new Boolean(true)],
[new URL('http://a/'),new URL('http://a/')],[new URL('http://a/'),new URL('http://b/')],[[{a:1},{b:2}],[{a:1},{b:2}]],[Object(1n),Object(1n)],[1n,1n],[1n,1],
[new Set([NaN]),new Set([NaN])],[new Set([[1]]),new Set([[1]])],[new Set([null]),new Set([undefined])],[new Map([[null,1]]),new Map([[undefined,1]])]];
const loose=(a,b)=>{try{assertLoose.deepEqual(a,b);return true}catch{return false}};
pairs.forEach(([a,b],i)=>console.log('pair '+i+': strict='+util.isDeepStrictEqual(a,b)+' loose='+loose(a,b)));
