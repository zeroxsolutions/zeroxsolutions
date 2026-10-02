vi.mock('@zeroxsolutions/query', () => {
  throw new Error('the search subpath loaded the query package');
});

describe('the search subpath', () => {
  it('binds a route to a read without loading the query package', async () => {
    const entry = await import('./index.js');

    expect(Object.keys(entry).sort()).toEqual([
      'bindQuery',
      'day',
      'defineSearch',
      'flag',
      'listOf',
      'numeric',
      'oneOf',
      'paging',
      'record',
      'sortOf',
      'text',
    ]);
  });
});
