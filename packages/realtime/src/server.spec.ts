import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const BANNED = /cloudflare:workers|DurableObject|WebSocketPair/;

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

describe('the ./server entry', () => {
  it('names no Cloudflare type anywhere it reaches', () => {
    const reachable = [
      'src/server.ts',
      ...['presence', 'provider', 'session'].flatMap((d) => filesUnder(`src/lib/${d}`)),
    ];
    const offenders = reachable.filter((file) => BANNED.test(readFileSync(file, 'utf8')));

    expect(offenders).toEqual([]);
  });

  it('would catch a Cloudflare type if one appeared', () => {
    expect(BANNED.test("import { DurableObject } from 'cloudflare:workers';")).toBe(true);
  });
});
