import assert from 'node:assert';
import { createRequire } from 'node:module';
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import Stripe from 'stripe';
const { startMock, json } = createRequire(import.meta.url)('../_shared/mock.cjs');
const mock = await startMock((req, res, body) => {
  if (req.url === '/v1/chat/completions') {
    const input = JSON.parse(body);
    if (input.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const piece of ['Hel', 'lo']) res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: input.model, choices: [{ index: 0, delta: { content: piece }, finish_reason: null }] })}\n\n`);
      return res.end('data: [DONE]\n\n');
    }
    return json(res, 200, { id: 'c1', object: 'chat.completion', created: 1, model: input.model, choices: [{ index: 0, message: { role: 'assistant', content: 'echo:' + input.messages[0].content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
  }
  if (req.url === '/v1/messages') {
    const input = JSON.parse(body);
    // SDK versions differ: older ones send x-api-key, current ones a bearer token.
    assert.ok(req.headers['x-api-key'] === 'sk-ant-test' || req.headers.authorization === 'Bearer sk-ant-test');
    if (input.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: input.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 0 } } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      for (const t of ['Bon', 'jour']) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: t } });
      ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 2 } }); ev('message_stop', {});
      return res.end();
    }
    return json(res, 200, { id: 'm1', type: 'message', role: 'assistant', model: input.model, content: [{ type: 'text', text: 'hi ' + input.messages[0].content }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } });
  }
  if (req.url.startsWith('/v1/customers')) {
    assert.equal(req.headers.authorization, 'Bearer sk_test_123');
    const form = new URLSearchParams(body);
    return json(res, 200, { id: 'cus_1', object: 'customer', email: form.get('email'), metadata: { plan: form.get('metadata[plan]') } });
  }
  if (req.url === '/v1/rate') return json(res, 429, { error: { message: 'slow down', type: 'rate_limit_error' } }, { 'retry-after': '0' });
  json(res, 404, { error: { message: 'unknown ' + req.url } });
});
const openai = new OpenAI({ apiKey: 'sk-test', baseURL: mock.url + '/v1', maxRetries: 0 });
const chat = await openai.chat.completions.create({ model: 'gpt-test', messages: [{ role: 'user', content: 'ping' }] });
assert.equal(chat.choices[0].message.content, 'echo:ping');
let streamed = '';
for await (const chunk of await openai.chat.completions.create({ model: 'gpt-test', stream: true, messages: [{ role: 'user', content: 'x' }] })) streamed += chunk.choices[0].delta.content || '';
assert.equal(streamed, 'Hello');
const anthropic = new Anthropic({ apiKey: 'sk-ant-test', baseURL: mock.url, maxRetries: 0 });
const msg = await anthropic.messages.create({ model: 'claude-test', max_tokens: 10, messages: [{ role: 'user', content: 'there' }] });
assert.equal(msg.content[0].text, 'hi there');
const stream = anthropic.messages.stream({ model: 'claude-test', max_tokens: 10, messages: [{ role: 'user', content: 'x' }] });
let text = ''; stream.on('text', t => { text += t; });
const final = await stream.finalMessage();
assert.equal(text, 'Bonjour'); assert.equal(final.content[0].text, 'Bonjour');
const stripe = new Stripe('sk_test_123', { host: '127.0.0.1', port: mock.port, protocol: 'http', maxNetworkRetries: 0 });
const customer = await stripe.customers.create({ email: 'a@b.io', metadata: { plan: 'pro' } });
assert.deepEqual([customer.id, customer.email, customer.metadata.plan], ['cus_1', 'a@b.io', 'pro']);
// Webhook signature verification (HMAC-SHA256 over the raw payload).
const payload = JSON.stringify({ id: 'evt_1', type: 'invoice.paid', object: 'event' });
const header = stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_x' });
assert.equal(stripe.webhooks.constructEvent(payload, header, 'whsec_x').type, 'invoice.paid');
assert.throws(() => stripe.webhooks.constructEvent(payload, header, 'whsec_wrong'), /signature/i);
await mock.close();
console.log('PASS ai-payments');
