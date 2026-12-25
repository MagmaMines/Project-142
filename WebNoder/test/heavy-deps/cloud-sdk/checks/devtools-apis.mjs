import assert from 'node:assert';
import { createRequire } from 'node:module';
import { Octokit } from '@octokit/rest';
import { WebClient } from '@slack/web-api';
import { GraphQLClient, gql } from 'graphql-request';
import got from 'got';
import nodeFetch from 'node-fetch';
import { request as undiciRequest, fetch as undiciFetch } from 'undici';
const { startMock, json } = createRequire(import.meta.url)('../_shared/mock.cjs');
let attempts = 0;
const mock = await startMock((req, res, body) => {
  if (req.url === '/repos/octo/hello/issues?state=open&per_page=2') return json(res, 200, [{ number: 1, title: 'bug' }, { number: 2, title: 'feat' }], { link: '<' + 'http://127.0.0.1/next>; rel="next"' });
  if (req.url === '/repos/octo/hello/issues' && req.method === 'POST') return json(res, 201, { number: 3, ...JSON.parse(body) });
  if (req.url === '/api/chat.postMessage') { const form = req.headers['content-type'].includes('json') ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body)); return json(res, 200, { ok: true, channel: form.channel, ts: '1.2', message: { text: form.text } }); }
  if (req.url === '/graphql') { const { query, variables } = JSON.parse(body); return json(res, 200, { data: { user: { id: variables.id, name: query.includes('name') ? 'Ada' : null } } }); }
  if (req.url === '/flaky') { attempts++; return attempts < 3 ? json(res, 503, { e: 1 }) : json(res, 200, { attempts }); }
  if (req.url === '/stream') { res.writeHead(200, { 'content-type': 'text/plain' }); let i = 0; const t = setInterval(() => { res.write('chunk' + i + ';'); if (++i === 5) { clearInterval(t); res.end(); } }, 5); return; }
  json(res, 200, { method: req.method, url: req.url, body });
});
const octokit = new Octokit({ auth: 'ghp_test', baseUrl: mock.url });
const issues = await octokit.rest.issues.listForRepo({ owner: 'octo', repo: 'hello', state: 'open', per_page: 2 });
assert.deepEqual(issues.data.map(i => i.title), ['bug', 'feat']);
assert.equal((await octokit.rest.issues.create({ owner: 'octo', repo: 'hello', title: 'new' })).data.number, 3);
const slack = new WebClient('xoxb-test', { slackApiUrl: mock.url + '/api/', retryConfig: { retries: 0 } });
const posted = await slack.chat.postMessage({ channel: 'C1', text: 'deploy done' });
assert.deepEqual([posted.ok, posted.channel, posted.message.text], [true, 'C1', 'deploy done']);
const gqlClient = new GraphQLClient(mock.url + '/graphql');
const data = await gqlClient.request(gql`query($id: ID!) { user(id: $id) { id name } }`, { id: 'u7' });
assert.deepEqual(data, { user: { id: 'u7', name: 'Ada' } });
const flaky = await got(mock.url + '/flaky', { retry: { limit: 3, methods: ['GET'], statusCodes: [503], calculateDelay: ({ attemptCount }) => (attemptCount > 3 ? 0 : 5) } }).json();
assert.equal(flaky.attempts, 3);
const streamed = []; for await (const chunk of got.stream(mock.url + '/stream')) streamed.push(String(chunk));
assert.equal(streamed.join(''), 'chunk0;chunk1;chunk2;chunk3;chunk4;');
assert.equal((await (await nodeFetch(mock.url + '/x', { method: 'POST', body: 'b' })).json()).body, 'b');
const { statusCode, body } = await undiciRequest(mock.url + '/u', { method: 'PUT', body: 'z' });
assert.equal(statusCode, 200); assert.equal((await body.json()).method, 'PUT');
assert.equal((await (await undiciFetch(mock.url + '/f')).json()).url, '/f');
await mock.close();
console.log('PASS devtools-apis');
