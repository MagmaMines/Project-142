import resolve from '@rollup/plugin-node-resolve';
export default { input: 'dist/tsc/app.js', output: { file: 'dist/rollup.mjs', format: 'es' }, plugins: [resolve()] };
