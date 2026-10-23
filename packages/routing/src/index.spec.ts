vi.mock('nuqs/server', () => {
  throw new Error('the root entry loaded nuqs');
});

describe('the root entry', () => {
  it('builds and matches routes without loading the search subpath', async () => {
    const entry = await import('./index.js');

    expect(Object.keys(entry).sort()).toEqual(['createDynamicRoute', 'createStaticRoute', 'isMatch', 'pathSegment']);
  });
});
