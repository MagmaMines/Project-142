// mocha's esm-utils: import() of a URL object (ToString applies).
const { pathToFileURL } = require('node:url');
const path = require('node:path');
import(pathToFileURL(path.join(__dirname, 'lib', 'target.mjs'))).then(ns => console.log('url import', ns.v));
