// NTF-189: the legacy url API (parse, format, resolve, resolveObject, Url) is
// Node's own, and fileURLToPath applies Node's host, encoded-slash and type rules.
const url = require('url');
const pairs = [['/one/two', 'three'], ['/one/two/', '../x'], ['one/two', 'three'], ['', 'a'], ['/a', ''], ['mailto:a@b', 'c'],
  ['/a/b?x', '?q=1'], ['/a/b', '#h'], ['a/b/c', '../../..'], ['/a/b/c', '/'], ['http://ex.com/a/b', '../c'],
  ['http://ex.com/', '//other.org/p'], ['http://a/b/c/d;p?q', 'g;x?y#s'], ['http://a/b/c/d;p?q', '../../../g'], ['http://a/b', 'HTTP://B/c']];
for (const [from, to] of pairs) console.log(JSON.stringify([from, to]), url.resolve(from, to));
console.log(JSON.stringify(url.resolveObject('http://a/b/c', '../d')));
console.log(url.parse('http://user:pw@Host.COM:8080/p/a?x=1#h') instanceof url.Url, typeof url.Url);
console.log(JSON.stringify(url.parse('http://user:pw@Host.COM:8080/p/a?x=1#h', true)));
console.log(JSON.stringify(url.parse('http://x.com/a/../b\\c d')), url.parse('/p?q=1').path);
console.log(JSON.stringify(url.parse('//host/path', false, true)), JSON.stringify(url.parse('//host/path')));
console.log(JSON.stringify(url.parse('http://münchen.de/ä?ü=1')));
console.log(url.format({ protocol: 'https', host: 'x.org', pathname: '/a b', query: { q: 'é' } }));
console.log(url.format(url.parse('https://a.b/c?d=e#f')), url.format('http://x/y'));
console.log(url.format(new URL('http://u:p@xn--mnchen-3ya.de/a?b#c'), { unicode: true, auth: false, fragment: false }));
const fresh = new url.Url(); console.log(fresh.protocol, Object.keys(fresh).length);
for (const value of ['file://evil/x', 'file:///a%2fb', 'file:///a%2Fb', 'file:///C:/x', 'notaurl', 42, 'file:///a%20b', 'file://localhost/etc', 'http://x/', new URL('file:///u%C3%A9')]) {
  try { console.log(JSON.stringify(String(value)), url.fileURLToPath(value)); } catch (error) { console.log(JSON.stringify(String(value)), error.code, error.message); }
}
for (const value of ['file:///C:/x/y', 'file://server/share/f', 'file:///x%5cy', 'file:///nodrive']) {
  try { console.log(value, url.fileURLToPath(value, { windows: true })); } catch (error) { console.log(value, error.code, error.message); }
}
for (const bad of [5, null, undefined]) { try { url.parse(bad); } catch (error) { console.log(error.code, error.message); } }
console.log(url.domainToUnicode('xn--mnchen-3ya.de'), url.domainToASCII('münchen.de'));
