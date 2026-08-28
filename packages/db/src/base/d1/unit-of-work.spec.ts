import type { DomainEvent, IUnitOfWork } from '@zeroxsolutions/cosmic';
import { drizzle } from 'drizzle-orm/d1';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { outboxTable } from './outbox-table.js';
import { DrizzleOutbox } from './outbox.js';
import { DrizzleD1UnitOfWork } from './unit-of-work.js';

/**
 * Minimal fake of the Cloudflare D1 binding, backed by `node:sqlite`, exercising the real SQL the
 * drizzle-orm/d1 driver emits and the batch-atomic semantics D1 documents ("if a statement fails,
 * an error is thrown and all statements are rolled back").
 *
 * The drizzle D1 session needs only `prepare(sql)` returning a chainable `bind/run/all/raw`, and
 * `batch(items)` returning `{ results, success, meta }` per item, which is what this provides.
 */
interface D1Result {
  results: unknown[];
  success: true;
  meta: Record<string, unknown>;
}

class FakeD1PreparedStatement {
  private params: SQLInputValue[] = [];

  constructor(
    private readonly db: DatabaseSync,
    private readonly sqlText: string,
  ) {}

  /** D1 declares `unknown[]`; `node:sqlite` accepts only `SQLInputValue`, so the fake narrows here. */
  bind(...params: SQLInputValue[]): this {
    this.params = params;
    return this;
  }

  async run(): Promise<D1Result> {
    this.db.prepare(this.sqlText).run(...this.params);
    return { results: [], success: true, meta: {} };
  }

  async all(): Promise<D1Result> {
    const results = this.db.prepare(this.sqlText).all(...this.params) as unknown[];
    return { results, success: true, meta: {} };
  }

  async raw(): Promise<unknown[]> {
    const rows = this.db.prepare(this.sqlText).all(...this.params) as Record<string, unknown>[];
    return rows.map((row) => Object.values(row));
  }
}

class FakeD1Database {
  constructor(private readonly db: DatabaseSync) {}

  prepare(sqlText: string): FakeD1PreparedStatement {
    return new FakeD1PreparedStatement(this.db, sqlText);
  }

  /** D1 atomic batch: BEGIN; run every item; COMMIT. Any failure ROLLBACKs and propagates. */
  async batch(items: FakeD1PreparedStatement[]): Promise<D1Result[]> {
    this.db.exec('BEGIN');
    try {
      const out: D1Result[] = [];
      for (const item of items) {
        out.push(await item.all());
      }
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        /* ignore rollback failures so the original error reaches the caller */
      }
      throw err;
    }
  }
}

const linksTable = sqliteTable('links', {
  id: text('id').primaryKey(),
  url: text('url').notNull().unique(),
});

interface LinkRepositories {
  links: { save(id: string, url: string): Promise<void> };
  outbox: { stage(events: DomainEvent[]): Promise<void> };
}

class LinkCreated {
  readonly type = 'link.created';
  constructor(readonly linkId: string) {}
}

/**
 * Minimal local stand-in for `@zeroxsolutions/cosmic`'s `AggregateRoot`, mirroring the only surface
 * the unit-of-work uses: `raise` to record, `pullEvents` to drain.
 */
class LinkAggregate {
  private readonly events: DomainEvent[] = [];
  protected raise(event: DomainEvent): void {
    this.events.push(event);
  }
  pullEvents(): DomainEvent[] {
    return this.events.splice(0);
  }
  static create(id: string): LinkAggregate {
    const agg = new LinkAggregate();
    agg.raise(new LinkCreated(id));
    return agg;
  }
}

/**
 * Driver-agnostic handler: depends ONLY on {@link IUnitOfWork} and a repository interface, so
 * nothing in it names a driver. It is run below against the D1 unit of work via the fake binding.
 */
const createLink =
  (uow: IUnitOfWork<LinkRepositories>) =>
  async (id: string, url: string): Promise<string> => {
    const link = LinkAggregate.create(id);
    return uow.run(async (repos) => {
      await repos.links.save(id, url);
      await repos.outbox.stage(link.pullEvents());
      return id;
    });
  };

function setupDatabase(): { d1: FakeD1Database; underlying: DatabaseSync } {
  const underlying = new DatabaseSync(':memory:');
  underlying.exec(`
    CREATE TABLE outbox (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      published_at TEXT
    );
    CREATE INDEX idx_outbox_published_at ON outbox (published_at);
    CREATE TABLE links (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL UNIQUE
    );
  `);
  return { d1: new FakeD1Database(underlying), underlying };
}

describe('DrizzleD1UnitOfWork', () => {
  it('commits the aggregate save and the outbox stage together in one atomic batch', async () => {
    const { d1, underlying } = setupDatabase();
    const db = drizzle(d1);
    const uow = new DrizzleD1UnitOfWork<Record<string, unknown>, LinkRepositories>(db, (ctx) => ({
      links: {
        async save(id: string, url: string) {
          ctx.collector.push(db.insert(linksTable).values({ id, url }));
        },
      },
      outbox: new DrizzleOutbox(db, ctx.collector),
    }));

    const id = await createLink(uow)('link-1', 'https://example.com/a');

    expect(id).toBe('link-1');
    const linkRows = underlying.prepare('SELECT id, url FROM links').all() as Array<{
      id: string;
      url: string;
    }>;
    expect(linkRows).toEqual([{ id: 'link-1', url: 'https://example.com/a' }]);

    const outboxRows = underlying
      .prepare('SELECT id, type, payload, published_at FROM outbox')
      .all() as Array<{
      id: string;
      type: string;
      payload: string;
      published_at: string | null;
    }>;
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0].type).toBe('link.created');
    expect(JSON.parse(outboxRows[0].payload).linkId).toBe('link-1');
    expect(outboxRows[0].published_at).toBeNull();
  });

  it('rolls back the whole batch when a collected statement fails (no aggregate, no outbox)', async () => {
    const { d1, underlying } = setupDatabase();
    const db = drizzle(d1);
    const uow = new DrizzleD1UnitOfWork<Record<string, unknown>, LinkRepositories>(db, (ctx) => ({
      links: {
        async save(id: string, url: string) {
          ctx.collector.push(db.insert(linksTable).values({ id, url }));
        },
      },
      outbox: new DrizzleOutbox(db, ctx.collector),
    }));

    // Two saves with the same url in one batch: the second violates the UNIQUE constraint and
    // aborts. The atomic batch must roll back the first save AND the staged outbox row.
    await expect(
      uow.run(async (repos) => {
        await repos.links.save('link-a', 'https://example.com/same');
        await repos.links.save('link-b', 'https://example.com/same'); // UNIQUE violation
        await repos.outbox.stage([new LinkCreated('link-a')]);
      }),
    ).rejects.toThrow();

    expect(underlying.prepare('SELECT id FROM links').all()).toEqual([]);
    expect(underlying.prepare('SELECT id FROM outbox').all()).toEqual([]);
  });

  it('flushes nothing when work throws (rollback equivalent: no aggregate, no outbox)', async () => {
    const { d1, underlying } = setupDatabase();
    const db = drizzle(d1);
    const batchSpy = vi.spyOn(d1, 'batch');
    const uow = new DrizzleD1UnitOfWork<Record<string, unknown>, LinkRepositories>(db, (ctx) => ({
      links: {
        async save(id: string, url: string) {
          ctx.collector.push(db.insert(linksTable).values({ id, url }));
        },
      },
      outbox: new DrizzleOutbox(db, ctx.collector),
    }));

    await expect(
      uow.run(async (repos) => {
        await repos.links.save('link-c', 'https://example.com/c');
        await repos.outbox.stage([new LinkCreated('link-c')]);
        throw new Error('handler blew up');
      }),
    ).rejects.toThrow('handler blew up');

    // work threw before flush, so D1 batch() was never invoked and no rows were committed.
    expect(batchSpy).not.toHaveBeenCalled();
    expect(underlying.prepare('SELECT id FROM links').all()).toEqual([]);
    expect(underlying.prepare('SELECT id FROM outbox').all()).toEqual([]);
  });

  it('runs a handler written only against the IUnitOfWork port on the D1 driver unchanged', async () => {
    // `createLink` is typed against `IUnitOfWork<LinkRepositories>` alone, so running it here shows
    // that adopting the D1 driver costs only the UoW construction.
    const { d1 } = setupDatabase();
    const db = drizzle(d1);
    const d1Uow = new DrizzleD1UnitOfWork<Record<string, unknown>, LinkRepositories>(db, (ctx) => ({
      links: {
        async save(id: string, url: string) {
          ctx.collector.push(db.insert(linksTable).values({ id, url }));
        },
      },
      outbox: new DrizzleOutbox(db, ctx.collector),
    }));

    const id = await createLink(d1Uow)('link-x', 'https://example.com/x');
    expect(id).toBe('link-x');
  });
});

describe('DrizzleOutbox (D1 relay)', () => {
  it('pullUnpublished returns NULL-publishedAt rows ordered by occurredAt; markPublished sets publishedAt on exactly those ids', async () => {
    const { d1, underlying } = setupDatabase();
    const db = drizzle(d1);
    const standaloneOutbox = new DrizzleOutbox(db);

    // Seed three rows with controlled occurredAt ordering and varied publishedAt states. The
    // relay's contract: pull only unpublished, oldest first; mark exactly the pulled ids.
    const seed = underlying.prepare(
      'INSERT INTO outbox (id, type, payload, occurred_at, published_at) VALUES (?, ?, ?, ?, ?)',
    );
    seed.run('id-a', 'link.created', '{}', '2024-01-03T00:00:00.000Z', null);
    seed.run('id-b', 'link.created', '{}', '2024-01-01T00:00:00.000Z', null);
    seed.run('id-c', 'link.created', '{}', '2024-01-02T00:00:00.000Z', '2024-01-02T12:00:00.000Z');

    const pulled = await standaloneOutbox.pullUnpublished(10);
    expect(pulled.map((row) => row.id)).toEqual(['id-b', 'id-a']); // occurredAt asc, NULL published_at only

    const sentAt = new Date('2024-02-01T00:00:00.000Z');
    await standaloneOutbox.markPublished(['id-b', 'id-a'], sentAt);

    const rowsAfter = underlying
      .prepare('SELECT id, published_at FROM outbox ORDER BY occurred_at')
      .all() as Array<{ id: string; published_at: string | null }>;
    const byId = Object.fromEntries(rowsAfter.map((r) => [r.id, r.published_at]));
    expect(byId['id-a']).toBe('2024-02-01T00:00:00.000Z');
    expect(byId['id-b']).toBe('2024-02-01T00:00:00.000Z');
    expect(byId['id-c']).toBe('2024-01-02T12:00:00.000Z'); // unchanged - was not in the pulled set
  });

  it('stage is a no-op for an empty event list and does not touch the collector', async () => {
    const { d1 } = setupDatabase();
    const db = drizzle(d1);
    const collected: unknown[] = [];
    const outbox = new DrizzleOutbox(db, {
      push: (stmt) => {
        collected.push(stmt);
      },
    });

    await outbox.stage([]);

    expect(collected).toEqual([]);
  });
});

// Pins the outbox row shape at compile time, which no runtime assertion in this file would catch.
const _typeCheck: typeof outboxTable.$inferSelect = {
  id: 'x',
  type: 't',
  payload: '{}',
  occurredAt: '2024-01-01T00:00:00.000Z',
  publishedAt: null,
};
void _typeCheck;
