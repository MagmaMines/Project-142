import { describe, it, expect, vi } from 'vitest';
import { sum, greet } from './lib.js';
describe('lib', () => {
  it('adds', () => {
    expect(sum(2, 3)).toBe(5);
  });
  it('greets', () => {
    expect(greet({ id: 1, name: 'x' })).toMatchInlineSnapshot(`"hello x"`);
  });
  it('mocks timers', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    setTimeout(fn, 1000);
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
