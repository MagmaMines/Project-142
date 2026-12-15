#!/usr/bin/env node
// Stack positions and assert.ok source text: a hashbang must not shift lines,
// and line-1 columns must not include the module wrapper.
const where = error => (error.stack.split('\n')[1].match(/:(\d+:\d+)\)?$/) || [])[1];
console.log('line 5 position', where(new Error('x')));
try { require('assert').ok(typeof where === 'string') } catch (error) { console.log(JSON.stringify(error.message)) }
const assert = require('assert');
try { assert(0 > 1 && where, undefined) } catch (error) { console.log(JSON.stringify(error.message)) }
try { assert.equal(typeof where, 'function'); assert.ok(where.length !== 1) } catch (error) { console.log(JSON.stringify(error.message)) }
