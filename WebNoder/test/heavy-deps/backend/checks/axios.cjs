const assert = require('assert');
const axios = require('axios');
const { startMock, json } = require('../_shared/mock.cjs');
(async () => {
  const mock = await startMock((req, res, body) => {
    if (req.method === 'POST') return json(res, 201, { got: JSON.parse(body), ct: req.headers['content-type'] });
    if (req.url === '/fail') return json(res, 404, { error: 'nope' });
    json(res, 200, { hello: 'world', q: new URL(req.url, 'http://x').searchParams.get('q') });
  });
  const client = axios.create({ baseURL: mock.url, timeout: 5000 });
  const get = await client.get('/items', { params: { q: 'a b' } });
  assert.deepEqual(get.data, { hello: 'world', q: 'a b' });
  const post = await client.post('/items', { n: 1 });
  assert.equal(post.status, 201); assert.deepEqual(post.data.got, { n: 1 }); assert.match(post.data.ct, /application\/json/);
  await assert.rejects(client.get('/fail'), e => e.response && e.response.status === 404);
  await mock.close();
  console.log('PASS axios');
})().catch(e => { console.error(e); process.exit(1); });
