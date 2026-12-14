const dyn = new Function('m', 'return import(m)');
const dyn2 = Function('m', 'return import(m)');
module.exports = () => Promise.all([dyn('./target.mjs'), dyn2('./target.mjs')]);
