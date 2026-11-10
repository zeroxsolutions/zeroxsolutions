import { eq, sql } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import { Client } from 'pg';
import { CONTAINER_TIMEOUT_MS, type DisposablePostgres, fakeUuidV7, startDisposablePostgres } from './index.js';
import { POSTGRES_IMAGE } from './postgres-image.js';

const notes = pgTable('notes', { id: text('id').primaryKey(), body: text('body') });
const schema = { notes };

let database: DisposablePostgres<typeof schema>;

// The hook argument is what the README shows a consumer writing, so it is the shape under test here.
beforeAll(async () => {
  database = await startDisposablePostgres(schema, POSTGRES_IMAGE);
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await database?.stop();
});

describe('the container the seam hands back', () => {
  it('has the caller-supplied schema already migrated into it', async () => {
    const id = fakeUuidV7();
    await database.db.insert(notes).values({ id, body: 'written through the seam' });
    await expect(database.db.select().from(notes).where(eq(notes.id, id))).resolves.toEqual([
      { id, body: 'written through the seam' },
    ]);
  });

  it('publishes the address it dialled, so a caller that cannot use the client can still reach it', async () => {
    // A worker e2e reaches its database through a Hyperdrive binding, never a client object, so the
    // URL is the only form of this container it can be handed. Dialled with a second, independent
    // client here: that a fresh connection sees the migrated schema is what proves the string names
    // THIS container rather than something the caller happened to have running.
    const id = fakeUuidV7();
    await database.db.insert(notes).values({ id, body: 'written through the seam' });

    const client = new Client({ connectionString: database.connectionString });
    await client.connect();
    try {
      const { rows } = await client.query('select body from notes where id = $1', [id]);
      expect(rows).toEqual([{ body: 'written through the seam' }]);
    } finally {
      await client.end();
    }
  });

  it('runs the engine the caller named', async () => {
    // Read the major off the running server rather than off a second literal: what is under test is
    // that the caller's argument is what the container runs, which is the whole reason it is asked for.
    const [major] = POSTGRES_IMAGE.split(':')[1]?.split('-') ?? [];
    const { rows } = await database.db.execute<{ server_version: string }>('show server_version');
    expect(rows[0]?.server_version).toMatch(new RegExp(`^${major}\\b`));
  });

  it('refuses a call that names no engine at all', () => {
    // Never invoked: the refusal is the type error, which the typecheck target is what reads. Were the
    // parameter to take a default again, this suppression would go unused and that target would say so.
    // @ts-expect-error - `image` carries no default, so a forgotten argument cannot quietly run a suite
    // against whichever major this package happens to test on while its caller deploys another.
    const refused = (): Promise<DisposablePostgres<typeof schema>> => startDisposablePostgres(schema);

    expect(refused).toBeTypeOf('function');
  });
});

describe('the identifier the seam mints for a row', () => {
  it('lays random bits out as a v7 rather than minting a time-ordered one', () => {
    const ids = Array.from({ length: 20 }, () => fakeUuidV7());

    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(new Set(ids).size).toBe(20);
    // A minted v7 carries Date.now() in its leading 48 bits; these are random over 2^48 ms, so none
    // of twenty lands within a day of now unless the layout stopped being fake.
    const timestamps = ids.map((id) => Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16));
    expect(timestamps.some((ms) => Math.abs(ms - Date.now()) < 86_400_000)).toBe(false);
  });
});

describe('the notices the server raises', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('drops a NOTICE, which a search for a stop word alone raises twice per statement', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await database.db.execute(sql`do $$ begin raise notice 'text-search query contains only stop words'; end $$`);

    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('prints a WARNING as one line naming its code and message', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await database.db.execute(sql`do $$ begin raise warning 'disk nearly full'; end $$`);

    expect(warn.mock.calls).toEqual([['postgres 01000: disk nearly full']]);
  });
});

describe('stopping the container', () => {
  it(
    'leaves nothing answering on the address it published',
    async () => {
      const own = await startDisposablePostgres(schema, POSTGRES_IMAGE);

      await own.stop();

      const client = new Client({ connectionString: own.connectionString, connectionTimeoutMillis: 5_000 });
      await expect(client.connect()).rejects.toThrow(expect.objectContaining({ code: 'ECONNREFUSED' }));
    },
    CONTAINER_TIMEOUT_MS,
  );
});
