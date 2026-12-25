describe('strings (jest)', () => {
  test('upper', () => expect('abc'.toUpperCase()).toBe('ABC'));
  test('mock fn', () => { const f = jest.fn(x => x * 2); [1, 2].map(f); expect(f).toHaveBeenCalledTimes(2); expect(f.mock.results[1].value).toBe(4); });
  test('async', async () => { await expect(Promise.resolve(3)).resolves.toBe(3); });
});
