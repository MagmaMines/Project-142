/* CommonJS entry for `require('webnoder/kernel')`. The bundle itself is a
 * classic script that registers globalThis.WebNoderKernel; this re-exports it
 * so CommonJS consumers get the same named API as `import 'webnoder'`. */
'use strict';
require('./webnoder-kernel.js');

const api = globalThis.WebNoderKernel;
if (!api) throw new Error('WebNoderKernel failed to register on globalThis.');
module.exports = api;
