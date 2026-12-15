// assert.partialDeepStrictEqual outcomes (experimental in Node 22).
const assert=require('assert'),strict=require('assert/strict');
const P=(a,b)=>{try{assert.partialDeepStrictEqual(a,b);return 'pass'}catch(e){return 'FAIL '+(e.code||'')+' '+JSON.stringify(e.message)}};
const cases=[
['obj subset',{a:1,b:2},{a:1}],['obj missing',{a:1},{b:1}],['obj nested',{a:{b:1,c:2},d:3},{a:{b:1}}],['obj type',{a:1},{a:'1'}],
['arr subseq',[1,2,3,4],[1,3]],['arr order',[1,2,3],[3,1]],['arr longer',[1],[1,2]],['arr objs',[{a:1,b:2},{c:3}],[{a:1}]],['arr same',[1,2],[1,2]],
['set subset',new Set([1,2,3]),new Set([2])],['set missing',new Set([1]),new Set([2])],['set objs',new Set([{a:1,b:2}]),new Set([{a:1}])],
['map subset',new Map([[1,2],[3,4]]),new Map([[3,4]])],['map val',new Map([[1,{a:1,b:2}]]),new Map([[1,{a:1}]])],['map miss',new Map([[1,2]]),new Map([[1,3]])],
['date',new Date(0),new Date(0)],['date diff',new Date(0),new Date(1)],['regexp',/a/g,/a/g],['nulls',null,null],['prim',1,1],['prim diff',1,2],['-0',0,-0],['NaN',NaN,NaN],
['class',new (class A{constructor(){this.x=1;this.y=2}})(),{x:1}],['err',new Error('x'),new Error('x')],['err name',new TypeError('x'),new Error('x')],
['sym key',{[Symbol.for('s')]:1,a:1},{[Symbol.for('s')]:1}],['deep arr in obj',{list:[1,2,3],n:'x'},{list:[2]}],['undefined prop',{a:1},{a:1,b:undefined}],
['typed',new Uint8Array([1,2,3]),new Uint8Array([1,2,3])],
];
for(const [n,a,b] of cases) console.log(n+': '+P(a,b));
try{assert.partialDeepStrictEqual(1)}catch(e){console.log('missing: '+e.code)}
console.log(typeof strict.partialDeepStrictEqual, typeof strict.CallTracker, typeof strict.Assert, Object.keys(strict).sort().join());
