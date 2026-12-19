import { w, setW, seen } from './cyc1.mjs';
export var v = 'v0';
export function setV(x) { v = x; }
export function check() { setW('w1'); return [w, seen()]; }
