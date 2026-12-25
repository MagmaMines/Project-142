const stream = require('stream');
const log = (...a) => process.stderr.write(a.join(' ') + '\n');
const o = process.stdout;
console.log('instanceof', o instanceof stream.Writable, process.stderr instanceof stream.Writable, o instanceof require('events'));
console.log('types', typeof o.once, typeof o.removeListener, typeof o.off, typeof o.prependListener, typeof o.cork);
console.log('state', o.writable, o.writableEnded, o.writableFinished, o.writableLength, o.writableObjectMode, o.destroyed);
console.log('fds', process.stdin.fd, o.fd, process.stderr.fd);
console.log('mem', typeof process.memoryUsage.rss, typeof process.memoryUsage.rss(), Object.keys(process.memoryUsage()).sort().join());
console.log('ret', o.write(''));
const order = [];
o.write('A\n', (...args) => order.push('cb1:' + args.length + ':' + args[0]));
o.write('B\n', 'utf8', () => order.push('cb2'));
process.nextTick(() => order.push('tick'));
Promise.resolve().then(() => order.push('promise'));
order.push('sync');
setTimeout(() => {
  console.log('order', order.join(','));
  o.write('6869\n', 'hex'); console.log('');
  o.write(Buffer.from([0xe2, 0x82])); o.write(Buffer.from([0xac, 10]));
  o.write(new Uint16Array([0x6968])); console.log('');
  for (const bad of [123, {}, undefined]) { try { o.write(bad); console.log('no throw'); } catch (e) { console.log(e.code, e.message); } }
  try { o.write(null); } catch (e) { console.log(e.code, e.message); }
  try { o.write('x', 'foo'); } catch (e) { console.log(e.code, e.message); }
  const h = () => {}; o.once('drain', h); console.log('drain listeners', o.listenerCount('drain')); o.removeListener('drain', h); console.log('after remove', o.listenerCount('drain'));
  const r = stream.Readable.from(['p1\n', 'p2\n']);
  r.pipe(o, { end: false });
  r.on('end', () => setTimeout(() => {
    stream.pipeline(stream.Readable.from(['pl\n']), new stream.PassThrough(), err => {
      console.log('pipeline done', err === undefined ? 'undefined' : err);
      // flush before exit, the classic CLI pattern
      process.stdout.write("bye\n", () => { console.log("flushed"); });
    });
  }, 5));
}, 10);
