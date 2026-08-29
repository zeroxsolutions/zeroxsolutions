import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import * as entry from './server.js';

const BANNED = /cloudflare:workers|DurableObject|WebSocketPair/;

/**
 * Every relative specifier a module names, whether it imports, re-exports or dynamically imports it.
 * Bare specifiers are deliberately skipped: a package outside this tree is not part of `./server`'s own graph.
 */
function relativeSpecifiers(source: string): string[] {
  return [...source.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]*)['"]/g)].map((match) => match[1]);
}

/** Resolve a NodeNext `./x.js` specifier back to the `.ts` file the source tree actually holds. */
function sourceOf(importer: string, specifier: string): string {
  return normalize(join(dirname(importer), specifier.replace(/\.js$/, '.ts')));
}

/** The transitive closure of an entry's relative imports, the entry included - what "anywhere it reaches" means. */
function reachableFrom(entry: string): string[] {
  const seen = new Set<string>();
  const pending = [normalize(entry)];
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (seen.has(file)) {
      continue;
    }
    seen.add(file);
    for (const specifier of relativeSpecifiers(readFileSync(file, 'utf8'))) {
      pending.push(sourceOf(file, specifier));
    }
  }
  return [...seen];
}

describe('the ./server entry', () => {
  it('publishes the machine and nothing else at runtime', () => {
    // The reducers behind it are the machine's own workings: unexported, they refactor without a bump.
    expect(Object.keys(entry).sort()).toEqual(['createRealtime']);
  });

  it('names no Cloudflare type anywhere it reaches', () => {
    const offenders = reachableFrom('src/server.ts').filter((file) => BANNED.test(readFileSync(file, 'utf8')));

    expect(offenders).toEqual([]);
  });

  it('reaches the whole graph under it, protocol included', () => {
    const reachable = reachableFrom('src/server.ts');

    // Without this the check above passes on an empty scan. `protocol` is here by name because it is the
    // directory the earlier hand-listed scan missed while `presence/types.ts` imported straight into it.
    expect(reachable).toEqual(
      expect.arrayContaining([
        'src/server.ts',
        'src/lib/presence/types.ts',
        'src/lib/protocol/participant.ts',
        'src/lib/protocol/signaling.ts',
        'src/lib/provider/port.ts',
        'src/lib/session/machine.ts',
      ]),
    );
    expect(reachable.filter((file) => file.startsWith('src/lib/cloudflare/'))).toEqual([]);
  });

  it('would catch a Cloudflare type if one appeared', () => {
    expect(BANNED.test("import { DurableObject } from 'cloudflare:workers';")).toBe(true);
  });
});
