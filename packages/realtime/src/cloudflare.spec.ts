import { readFileSync } from 'node:fs';

/**
 * The `./cloudflare` entry names `cloudflare:workers`, so this spec covers it through its manifest rather
 * than by importing it - the runtime that can load it is the one no node-environment spec runs in.
 */
describe('the ./cloudflare entry', () => {
  it('is offered to workerd alone, so anything else fails at resolution rather than at evaluation', () => {
    const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
      exports: Record<string, Record<string, string>>;
    };

    // A `default` or `import` key here is the whole defect: it hands Node a module whose first line throws.
    expect(Object.keys(manifest.exports['./cloudflare'] ?? {})).toEqual(['types', 'workerd']);
  });
});
