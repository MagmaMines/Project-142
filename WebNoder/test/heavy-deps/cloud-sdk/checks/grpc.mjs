import assert from 'node:assert';
import fs from 'node:fs';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
// gRPC over HTTP/2 between a server and a client in the same runtime.
fs.writeFileSync('greeter.proto', 'syntax = "proto3"; package demo; service Greeter { rpc Hello (Req) returns (Res); rpc Count (Req) returns (stream Res); } message Req { string name = 1; int32 n = 2; } message Res { string text = 1; }');
const def = protoLoader.loadSync('greeter.proto', { keepCase: true });
const { demo } = grpc.loadPackageDefinition(def);
const server = new grpc.Server();
server.addService(demo.Greeter.service, {
  Hello: (call, cb) => (call.request.name === 'boom' ? cb({ code: grpc.status.INVALID_ARGUMENT, details: 'bad name' }) : cb(null, { text: 'hello ' + call.request.name })),
  Count: call => { for (let i = 0; i < call.request.n; i++) call.write({ text: String(i) }); call.end(); },
});
const port = await new Promise((resolve, reject) => server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (e, p) => (e ? reject(e) : resolve(p))));
const client = new demo.Greeter(`127.0.0.1:${port}`, grpc.credentials.createInsecure());
const reply = await new Promise((resolve, reject) => client.Hello({ name: 'grpc' }, (e, r) => (e ? reject(e) : resolve(r))));
assert.equal(reply.text, 'hello grpc');
const err = await new Promise(resolve => client.Hello({ name: 'boom' }, e => resolve(e)));
assert.equal(err.code, grpc.status.INVALID_ARGUMENT); assert.equal(err.details, 'bad name');
const streamed = await new Promise((resolve, reject) => { const out = []; const call = client.Count({ n: 4 }); call.on('data', d => out.push(d.text)); call.on('end', () => resolve(out)); call.on('error', reject); });
assert.deepEqual(streamed, ['0', '1', '2', '3']);
client.close(); await new Promise(r => server.tryShutdown(r));
console.log('PASS grpc');
