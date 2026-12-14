const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { Writable } = require('stream');
const winston = require('winston');
const pino = require('pino');
const lines = [];
const sink = new Writable({ write(chunk, _e, cb) { lines.push(String(chunk)); cb(); } });
const logger = winston.createLogger({ level: 'info', format: winston.format.combine(winston.format.timestamp(), winston.format.json()), transports: [new winston.transports.Stream({ stream: sink }), new winston.transports.File({ filename: 'logs/app.log' })] });
logger.info('hello', { user: 'u1' }); logger.debug('hidden');
logger.on('finish', () => {
  setTimeout(() => {
    assert.equal(lines.length, 1); assert.equal(JSON.parse(lines[0]).user, 'u1');
    assert.match(fs.readFileSync('logs/app.log', 'utf8'), /"message":"hello"/);
    // pino: a synchronous destination, then a worker-thread transport to a file.
    const out = [];
    const direct = pino({ base: null }, { write: s => out.push(JSON.parse(s)) });
    direct.child({ req: 7 }).warn({ ms: 3 }, 'slow');
    assert.equal(out[0].req, 7); assert.equal(out[0].level, 40); assert.equal(out[0].msg, 'slow');
    const file = path.resolve('logs/pino.log');
    const transport = pino.transport({ target: 'pino/file', options: { destination: file, mkdir: true } });
    const threaded = pino(transport);
    // pino unrefs its worker once it is ready, so nothing keeps the program
    // alive until 'close': on real Node it could exit first. Hold it open.
    const keepAlive = setInterval(() => {}, 1000);
    threaded.info({ id: 42 }, 'through a worker thread');
    transport.on('close', () => {
      clearInterval(keepAlive);
      const text = fs.readFileSync(file, 'utf8');
      assert.match(text, /through a worker thread/); assert.match(text, /"id":42/);
      console.log('PASS logging');
    });
    threaded.flush(() => transport.end());
  }, 100);
});
logger.end();
