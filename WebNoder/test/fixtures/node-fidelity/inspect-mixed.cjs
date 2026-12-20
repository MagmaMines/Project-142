const util=require('util');
const vals={
 arr10:[1,2,3,4,5,6,7,8,9,10],
 arr30:Array.from({length:30},(_, i)=>i*37),
 strs:['alpha','beta','gamma','delta','epsilon','zeta','eta','theta'],
 longobj:{name:'webnoder-runtime',version:'3.0.0-rc.6',description:'A browser Node runtime',main:'index.js',license:'MIT'},
 nested:{a:{b:{c:{d:1}}},arr:[[1,[2,[3,[4]]]]]},
 quotes:["it's",'say "hi"',`both ' and "`,'nul\x00byte','tab\tnew\nline'],
 map:new Map([['a',1],['b',{c:2}]]),
 set:new Set([1,'two',[3]]),
 objarr:[{id:1,name:'one'},{id:2,name:'two'},{id:3,name:'three'}],
 sparse:[1,,3],
 symkey:{[Symbol('s')]:1,'key-with-dash':2,'1abc':3},
 classinst:new (class Foo{constructor(){this.x=1}})(),
 nullproto:Object.assign(Object.create(null),{a:1}),
 big:{a:1n,neg:-0,n:NaN,u:undefined,f(){},af:async()=>{},cls:class Bar{}},
 err: (()=>{const e=new TypeError('bad');e.stack='TypeError: bad\n    at x';return {e}})(),
 date:new Date(0),
 typed:new Uint8Array([1,2,3]),
 buf:Buffer.from('hi'),
 deep:{l1:{l2:{l3:{l4:{l5:1}}}}},
 circular:(()=>{const o={a:1};o.self=o;return o})(),
};
const out={};for(const [k,v] of Object.entries(vals))out[k]=util.inspect(v);
out.compactFalse=util.inspect({a:1,b:[1,2],c:{}},{compact:false});
out.sorted=util.inspect({b:1,a:2},{sorted:true});
out.consoleFmt=util.format('%s %d %o %j',{a:1},'42',[1],{x:1});
console.log(JSON.stringify(out));
