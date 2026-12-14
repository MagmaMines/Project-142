let data = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { data += chunk; });
process.stdin.on('end', () => console.log('stdin', JSON.stringify(data), 'tty', process.stdin.isTTY));
