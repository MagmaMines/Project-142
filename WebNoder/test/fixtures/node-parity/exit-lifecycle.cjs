let n = 0;
process.on('beforeExit', c => { console.log('beforeExit', c, n); if (n++ < 2) setTimeout(() => console.log('more work', n), 5); });
process.on('exit', c => { console.log('exit', c, process.exitCode); process.exitCode = 4; });
process.on('exit', c => console.log('exit2', c, process.exitCode));
process.exitCode = 2; console.log('main');
