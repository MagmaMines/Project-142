process.on('beforeExit', () => console.log('beforeExit (not on process.exit)'));
process.on('exit', c => { console.log('exit', c); process.exit(9); });
process.on('exit', c => console.log('exit2 (skipped?)', c));
setTimeout(() => process.exit(3), 5);
