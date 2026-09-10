import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

/** One D1 statement result, in the shape the drizzle-orm/d1 session reads back. */
export interface D1Result {
  results: unknown[];
  success: true;
  meta: Record<string, unknown>;
}

/**
 * Minimal fake of the Cloudflare D1 binding, backed by `node:sqlite`, exercising the real SQL the
 * drizzle-orm/d1 driver emits and the atomic `batch()` the unit-of-work depends on.
 *
 * The drizzle D1 session needs only `prepare(sql)` returning a chainable `bind/run/all/raw`, and
 * `batch(items)` returning `{ results, success, meta }` per item, which is what this provides.
 */
export class FakeD1PreparedStatement {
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

/** The binding itself: statement preparation, and the atomic batch D1 exposes. */
export class FakeD1Database {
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
