import { v, setV } from './cyc2.mjs';
export let w = 'w0';
export function setW(x) { w = x; }
setV('v1');
export const seen = () => v;
