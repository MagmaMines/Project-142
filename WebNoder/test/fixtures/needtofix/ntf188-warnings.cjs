// NTF-188: MaxListeners leak warnings and process.emitWarning's type, code, detail and errors.
const E = require('events');
const seen = [];
process.on('warning', w => seen.push([w.name, w.code, w.message.replace(/\d+ ms/, ''), w.detail, w.emitter === undefined ? '-' : (w.emitter instanceof E), w.type, w.count].join('|')));
const e = new E(); for (let i = 0; i < 11; i++) e.on('x', () => {});
for (let i = 0; i < 3; i++) e.on('x', () => {});
const e2 = new E(); e2.setMaxListeners(2); for (let i = 0; i < 3; i++) e2.on('y', () => {});
const e3 = new E(); e3.setMaxListeners(0); for (let i = 0; i < 30; i++) e3.on('z', () => {});
process.emitWarning('msg', 'DeprecationWarning', 'DEP0999');
process.emitWarning('msg2', { type: 'CustomWarning', code: 'C1', detail: 'some detail' });
process.emitWarning('msg3');
process.emitWarning(new Error('err warn'));
const w = new Error('own'); w.name = 'MyWarning'; process.emitWarning(w);
process.emitWarning('msg4', 'TypeX');
try { process.emitWarning(5); } catch (err) { seen.push('throw ' + err.code); }
setTimeout(() => console.log(seen.join('\n')), 10);
