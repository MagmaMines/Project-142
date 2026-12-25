await new Promise(resolve => setTimeout(resolve, 5));
console.log('before exit');
process.exit(4);
console.log('unreachable');
