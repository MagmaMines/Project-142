// new Console(...) instances: a no-argument log/error prints an empty line,
// format specifiers and groups apply, and the legacy positional form works.
const { Console } = require('console');
const c = new Console({ stdout: process.stdout, stderr: process.stderr });
c.log(); c.log('x %s', 'y'); c.error(); c.log({ a: 1 }); c.group('g'); c.log('in'); c.groupEnd(); c.log('out');
const c2 = new Console(process.stdout); c2.log(); c2.info('i');
