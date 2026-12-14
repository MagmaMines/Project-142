// An unreferenced Worker does not keep the program alive, even while the
// worker itself is still busy (an open parentPort listener).
const { Worker } = require('worker_threads');
process.on('exit', code => console.log('main exit', code));
const w = new Worker('const p = require("worker_threads").parentPort; p.on("message", () => {}); p.postMessage("up")', { eval: true });
w.on('message', () => { w.unref(); console.log('unref'); });
w.on('exit', () => console.log('worker exit (must not print)'));
