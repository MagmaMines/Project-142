// Database drivers load and build their protocol layers in the browser; the
// network leg is a raw TCP socket, which browsers do not offer, so connecting
// to a real database must fail cleanly (an error, not a hang or a crash).
const assert = require('assert');
const pg = require('pg');
const mysql = require('mysql2');
const Redis = require('ioredis');
(async () => {
  const client = new pg.Client({ host: 'db.example.com', port: 5432, user: 'u', password: 'p', database: 'd', connectionTimeoutMillis: 3000 });
  assert.equal(client.escapeLiteral("o'brien"), "'o''brien'");
  assert.equal(client.escapeIdentifier('we"ird'), '"we""ird"');
  assert.equal(pg.types.getTypeParser(1700)('1.50'), '1.50');
  await assert.rejects(client.connect(), e => /ENOTSUP|unavailable|ECONNREFUSED|timeout|ENOTFOUND/i.test(e.message + e.code));
  assert.equal(mysql.format('SELECT * FROM ?? WHERE id = ? AND tag IN (?)', ['t', 5, ['a', 'b']]), "SELECT * FROM `t` WHERE id = 5 AND tag IN ('a', 'b')");
  assert.equal(mysql.escape(new Date(Date.UTC(2024, 0, 2, 3, 4, 5))).length > 10, true);
  const redis = new Redis({ host: 'cache.example.com', lazyConnect: true, maxRetriesPerRequest: 0, retryStrategy: () => null, enableOfflineQueue: false });
  await assert.rejects(redis.connect(), e => /ENOTSUP|unavailable|ECONNREFUSED|closed|ENOTFOUND/i.test(e.message + e.code));
  redis.disconnect();
  console.log('PASS db-drivers');
})().catch(e => { console.error(e); process.exit(1); });
