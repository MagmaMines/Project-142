process.on('beforeExit', () => console.log('beforeExit (not on uncaught)'));
process.on('exit', c => console.log('exit', c));
setTimeout(() => { throw new Error('async boom'); }, 5);
