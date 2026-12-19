import assert from 'node:assert';
import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
const typeDefs = `type Book { title: String!, author: String! } type Query { books(author: String): [Book!]! } type Mutation { add(title: String!, author: String!): Book! }`;
const books = [{ title: 'Dune', author: 'Herbert' }];
const resolvers = { Query: { books: (_, { author }) => books.filter(b => !author || b.author === author) }, Mutation: { add: (_, b) => (books.push(b), b) } };
// executeOperation() starts a server implicitly; the HTTP server is a second instance.
const direct = await new ApolloServer({ typeDefs, resolvers }).executeOperation({ query: 'query($a:String){ books(author:$a){ title } }', variables: { a: 'Herbert' } });
assert.deepEqual(direct.body.singleResult.data, { books: [{ title: 'Dune' }] });
const server = new ApolloServer({ typeDefs, resolvers });
const { url } = await startStandaloneServer(server, { listen: { port: 0 } });
const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: 'mutation { add(title:"Emma", author:"Austen"){ author } }' }) });
assert.deepEqual(await response.json(), { data: { add: { author: 'Austen' } } });
const bad = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: '{ nope }' }) });
assert.equal(bad.status, 400);
await server.stop();
console.log('PASS apollo-graphql');
