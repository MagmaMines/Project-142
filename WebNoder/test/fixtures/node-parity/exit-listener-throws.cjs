process.on('exit', c => { console.log('exit', c); throw new Error('boom in exit'); });
process.on('exit', c => console.log('exit2', c));
