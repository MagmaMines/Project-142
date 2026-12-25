// What Node's lib/url.js takes from `primordials`, internal bindings and internal modules,
// as plain code (it may only use JavaScript globals and the helpers passed to its loader).
const urlUncurry = fn => (self, ...args) => fn.apply(self, args);
const NODE_URL_PRIMORDIALS = Object.freeze({
  ArrayPrototypeJoin: urlUncurry(Array.prototype.join),
  Boolean,
  Int8Array,
  ObjectAssign: Object.assign,
  ObjectKeys: Object.keys,
  StringPrototypeAt: urlUncurry(String.prototype.at),
  StringPrototypeCharCodeAt: urlUncurry(String.prototype.charCodeAt),
  StringPrototypeIndexOf: urlUncurry(String.prototype.indexOf),
  StringPrototypeReplaceAll: urlUncurry(String.prototype.replaceAll),
  StringPrototypeSlice: urlUncurry(String.prototype.slice),
  decodeURIComponent,
});
// internal/constants: the character codes lib/url.js uses.
const NODE_URL_CONSTANTS = Object.freeze({
  CHAR_SPACE: 32, CHAR_TAB: 9, CHAR_CARRIAGE_RETURN: 13, CHAR_LINE_FEED: 10, CHAR_NO_BREAK_SPACE: 160,
  CHAR_ZERO_WIDTH_NOBREAK_SPACE: 65279, CHAR_HASH: 35, CHAR_FORWARD_SLASH: 47, CHAR_LEFT_SQUARE_BRACKET: 91,
  CHAR_RIGHT_SQUARE_BRACKET: 93, CHAR_LEFT_ANGLE_BRACKET: 60, CHAR_RIGHT_ANGLE_BRACKET: 62, CHAR_LEFT_CURLY_BRACKET: 123,
  CHAR_RIGHT_CURLY_BRACKET: 125, CHAR_QUESTION_MARK: 63, CHAR_DOUBLE_QUOTE: 34, CHAR_SINGLE_QUOTE: 39, CHAR_PERCENT: 37,
  CHAR_SEMICOLON: 59, CHAR_BACKWARD_SLASH: 92, CHAR_CIRCUMFLEX_ACCENT: 94, CHAR_GRAVE_ACCENT: 96, CHAR_VERTICAL_LINE: 124,
  CHAR_AT: 64, CHAR_COLON: 58,
});
// The ERR_INVALID_ARG_TYPE and ERR_INVALID_URL errors lib/url.js throws, with Node's messages.
function nodeUrlDescribe(value) {
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'function') return 'function ' + (value.name || '<anonymous>');
  if (typeof value === 'object') {
    if (value.constructor && value.constructor.name) return 'an instance of ' + value.constructor.name;
    return 'an instance of Object';
  }
  let shown = typeof value === 'string' ? "'" + value + "'" : String(value);
  if (typeof value === 'string' && value.length > 28) shown = "'" + value.slice(0, 25) + "'...";
  if (typeof value === 'bigint') shown += 'n';
  return 'type ' + typeof value + ' (' + shown + ')';
}
class NODE_URL_ERR_INVALID_ARG_TYPE extends TypeError {
  constructor(name, expected, actual) {
    const list = [].concat(expected);
    const types = list.filter(item => item === item.toLowerCase());
    const instances = list.filter(item => item !== item.toLowerCase());
    const parts = [];
    if (types.length) parts.push('of type ' + (types.length > 1 ? types.slice(0, -1).join(', ') + ' or ' + types[types.length - 1] : types[0]));
    if (instances.length) parts.push('an instance of ' + (instances.length > 1 ? instances.slice(0, -1).join(', ') + ' or ' + instances[instances.length - 1] : instances[0]));
    super('The "' + name + '" argument must be ' + parts.join(' or ') + '. Received ' + nodeUrlDescribe(actual));
    this.code = 'ERR_INVALID_ARG_TYPE';
  }
  get name() { return 'TypeError'; }
  toString() { return 'TypeError [' + this.code + ']: ' + this.message; }
}
class NODE_URL_ERR_INVALID_URL extends TypeError {
  constructor(input) { super('Invalid URL'); this.code = 'ERR_INVALID_URL'; if (input !== undefined) this.input = input; }
  get name() { return 'TypeError'; }
  toString() { return 'TypeError [' + this.code + ']: ' + this.message; }
}
const NODE_URL_ERRORS = Object.freeze({ codes: Object.freeze({ ERR_INVALID_ARG_TYPE: NODE_URL_ERR_INVALID_ARG_TYPE, ERR_INVALID_URL: NODE_URL_ERR_INVALID_URL }) });
const NODE_URL_VALIDATORS = Object.freeze({
  validateString(value, name) { if (typeof value !== 'string') throw new NODE_URL_ERR_INVALID_ARG_TYPE(name, 'string', value); },
  validateObject(value, name) { if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new NODE_URL_ERR_INVALID_ARG_TYPE(name, 'Object', value); },
});
const NODE_URL_UTIL = Object.freeze({
  spliceOne(list, index) { for (; index + 1 < list.length; index++) list[index] = list[index + 1]; list.pop(); },
});
// Node's IDNA toASCII (ada): ASCII hostnames are only lowercased; anything with a forbidden
// domain code point (such as %) becomes '', which lib/url.js reports as ERR_INVALID_URL.
function nodeUrlToASCII(hostname) {
  const text = String(hostname);
  if (/[\u0000-\u0020#%/:<>?@[\\\]^|\u007f]/.test(text)) return '';
  if (!/[^\u0000-\u007f]/.test(text)) return text.toLowerCase();
  try { return new URL('http://' + text + '/').hostname; } catch { return ''; }
}
// bindingUrl.format(href, fragment, unicode, search, auth) for url.format(new URL(...), options).
function nodeUrlBindingFormat(href, fragment, unicode, search, auth) {
  const url = new URL(href);
  if (!fragment) url.hash = '';
  if (!search) url.search = '';
  if (!auth) { url.username = ''; url.password = ''; }
  let text = url.href;
  if (unicode && url.hostname.includes('xn--') && typeof NODE_URL_DOMAIN_TO_UNICODE === 'function') text = text.replace(url.hostname, NODE_URL_DOMAIN_TO_UNICODE(url.hostname));
  return text;
}
let NODE_URL_DOMAIN_TO_UNICODE = null;
const NODE_URL_PROTOCOLS = Object.freeze({
  unsafeProtocol: new Set(['javascript', 'javascript:']),
  hostlessProtocol: new Set(['javascript', 'javascript:']),
  slashedProtocol: new Set(['http', 'http:', 'https', 'https:', 'ftp', 'ftp:', 'gopher', 'gopher:', 'file', 'file:', 'ws', 'ws:', 'wss', 'wss:']),
});
