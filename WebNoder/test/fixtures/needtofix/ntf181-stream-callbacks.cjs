const s = require('stream');
console.log(new s.Writable().destroyed, new s.Readable().destroyed, new s.Duplex().destroyed, new s.PassThrough().destroyed, new s.Transform().destroyed);
// One stream at a time: the callback arguments are what is checked, not the
// order of unrelated streams finishing.
s.finished(s.Readable.from(['a']).resume(), (...a) => {
  console.log('finished cb', a.length, a[0]);
  s.pipeline(s.Readable.from(['a']), new s.Writable({ write(c, e, cb) { cb(); } }), (...b) => {
    console.log('pipeline cb', b.length, b[0], b[1]);
    const broken = new s.Readable({ read() { this.destroy(new Error('boom')); } });
    s.pipeline(broken, new s.PassThrough(), (...c) => {
      console.log('pipeline error cb', c.length, c[0] && c[0].message);
      s.finished(new s.Readable({ read() { this.destroy(new Error('eos')); } }).resume(), (...d) => {
        console.log('finished error cb', d.length, d[0] && d[0].message);
        s.promises.pipeline(s.Readable.from(['a']), new s.Writable({ write(c2, e, cb) { cb(); } })).then(v => console.log('promise pipeline', v));
      });
    });
  });
});
