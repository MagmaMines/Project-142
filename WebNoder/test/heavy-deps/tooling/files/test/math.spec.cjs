const assert = require('assert');
describe('math (mocha)', () => {
  it('multiplies', () => assert.equal(6 * 7, 42));
  it('awaits', async () => { await new Promise(r => setTimeout(r, 5)); assert.ok(true); });
});
