export let count = 0, label = 'x';
export var flag;
let hidden = 1; export { hidden as shown };
export function bump() { count++; count += 2; ++count; label = label + '!'; flag = !flag; hidden **= 2; hidden = hidden + 1; }
export function shadow(count) { count = 99; return count; }
export const arrow = label => { label = 'inner'; return label; };
export class K { count = 5; static label = 'S'; m(x) { let flag = 3; flag = 4; return flag + x; } }
export function destr(o) { let a, b; ({ a, b } = o); return a + b; }
export function cond() { if (count > 100) count = 0; else count = count; for (let i = 0; i < 2; i++) label += i; }
try { throw 1; } catch (count2) { }
const obj = { count: 1, label }; export { obj };
