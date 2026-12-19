const path = require('path');
module.exports = { mode: 'production', target: 'node', entry: './dist/tsc/app.js', output: { path: path.resolve(__dirname, 'dist/webpack'), filename: 'bundle.cjs' }, experiments: { outputModule: false }, optimization: { minimize: true } };
