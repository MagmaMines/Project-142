import assert from 'node:assert';
import fs from 'node:fs';
import initSqlJs from 'sql.js';
import { drizzle } from 'drizzle-orm/sql-js';
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
import { eq, gt, sql, desc } from 'drizzle-orm';
const SQL = await initSqlJs();
const db = new SQL.Database();
db.run('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, age INTEGER)');
const stmt = db.prepare('INSERT INTO users (name, age) VALUES (?, ?)');
for (const [n, a] of [['ann', 31], ['bob', 25], ['cy', 40]]) stmt.run([n, a]);
stmt.free();
assert.deepEqual(db.exec('SELECT name FROM users WHERE age > 30 ORDER BY age')[0].values, [['ann'], ['cy']]);
// Persist the SQLite file to the virtual fs and reopen it.
fs.writeFileSync('app.sqlite', Buffer.from(db.export()));
const reopened = new SQL.Database(fs.readFileSync('app.sqlite'));
assert.equal(reopened.exec('SELECT count(*) FROM users')[0].values[0][0], 3);
// Drizzle ORM on top of the same engine: typed schema, inserts, filters, aggregates.
const users = sqliteTable('users', { id: integer('id').primaryKey(), name: text('name').notNull(), age: integer('age') });
const orm = drizzle(reopened);
orm.insert(users).values({ name: 'dee', age: 22 }).run();
assert.deepEqual(orm.select({ name: users.name }).from(users).where(gt(users.age, 24)).orderBy(desc(users.age)).all().map(r => r.name), ['cy', 'ann', 'bob']);
orm.update(users).set({ age: 26 }).where(eq(users.name, 'bob')).run();
const [{ total }] = orm.select({ total: sql`sum(${users.age})` }).from(users).all();
assert.equal(total, 31 + 26 + 40 + 22);
orm.delete(users).where(eq(users.name, 'dee')).run();
assert.equal(orm.select().from(users).all().length, 3);
console.log('PASS sqljs-drizzle');
