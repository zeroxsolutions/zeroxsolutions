import { PGlite } from '@electric-sql/pglite';
import type { FilterTree } from '@zeroxsolutions/jsonapi';
import type { SQL } from 'drizzle-orm';
import { integer as pgInteger, pgTable, text as pgText } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import {
  integer as sqliteInteger,
  sqliteTable,
  text as sqliteText,
} from 'drizzle-orm/sqlite-core';
import { drizzle as drizzleSqlite } from 'drizzle-orm/sqlite-proxy';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { DEFAULT_OFFSET, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './constants.js';
import {
  baseQuerySchema,
  buildFilterConditions,
  buildOrderBy,
  filterValueSchema,
  type FilterNode,
  type FilterValue,
  type OrderByValue,
} from './filter.js';

const ROWS = [
  { id: '1', name: 'Turbo', price: 10, tag: 'a' },
  { id: '2', name: 'turbo deluxe', price: 50, tag: 'b' },
  { id: '3', name: '100% cotton', price: 5, tag: 'a' },
  { id: '4', name: 'a_b plain', price: 99, tag: 'b' },
];

const sqliteItems = sqliteTable('items', {
  id: sqliteText('id').primaryKey(),
  name: sqliteText('name'),
  price: sqliteInteger('price'),
  tag: sqliteText('tag'),
});

const pgItems = pgTable('items', {
  id: pgText('id').primaryKey(),
  name: pgText('name'),
  price: pgInteger('price'),
  tag: pgText('tag'),
});

/** A real SQLite, so a condition that only type-checks is caught. */
function sqliteDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('create table items (id text primary key, name text, price integer, tag text)');
  for (const row of ROWS) {
    raw.prepare('insert into items values (?, ?, ?, ?)').run(row.id, row.name, row.price, row.tag);
  }
  return drizzleSqlite(async (query, params, method) => {
    const statement = raw.prepare(query);
    if (method === 'run') return { rows: [] };
    const rows = method === 'all' ? statement.all(...params) : [statement.get(...params)];
    return { rows: rows.filter(Boolean).map((row: unknown) => Object.values(row as object)) };
  });
}

const sqlite = sqliteDb();

/**
 * A real Postgres, in-process. The dialect difference this file turns on is only observable by
 * running: SQLite's `LIKE` is already case-insensitive for ASCII, Postgres' is not, so `ilike` is
 * load-bearing on one engine and absent from the other.
 */
let postgres: ReturnType<typeof drizzlePglite>;

beforeAll(async () => {
  const client = new PGlite();
  await client.exec('create table items (id text primary key, name text, price integer, tag text)');
  for (const row of ROWS) {
    await client.query('insert into items values ($1, $2, $3, $4)', [
      row.id,
      row.name,
      row.price,
      row.tag,
    ]);
  }
  postgres = drizzlePglite(client);
});

const BY_ID: OrderByValue[] = [{ field: 'id', direction: 'asc' }];

/** Ids of the rows a filter tree matches, from a real SQLite. Ordered, so a result is not row order. */
function matching(filters: FilterNode[], orderBy: OrderByValue[] = BY_ID): Promise<string[]> {
  return sqlite
    .select()
    .from(sqliteItems)
    .where(buildFilterConditions({ table: sqliteItems, filters }))
    .orderBy(...buildOrderBy(sqliteItems, orderBy))
    .then((rows) => rows.map((row) => row.id));
}

/** Ids of the rows a filter tree matches, from a real Postgres. */
function matchingPg(filters: FilterNode[], orderBy: OrderByValue[] = BY_ID): Promise<string[]> {
  return postgres
    .select()
    .from(pgItems)
    .where(buildFilterConditions({ table: pgItems, filters }))
    .orderBy(...buildOrderBy(pgItems, orderBy))
    .then((rows) => rows.map((row) => row.id));
}

/** The SQL and bound params a filter tree emits for Postgres - for what execution cannot show. */
function postgresSql(filters: FilterNode[]): { sql: string; params: unknown[] } {
  return postgres
    .select()
    .from(pgItems)
    .where(buildFilterConditions({ table: pgItems, filters }) as SQL)
    .toSQL();
}

describe('buildFilterConditions', () => {
  describe('a filter is a tree', () => {
    it('joins a bare list of conditions conjunctively', async () => {
      expect(
        await matching([
          { field: 'tag', operator: 'equals', value: 'a' },
          { field: 'price', operator: 'gt', value: 6 },
        ]),
      ).toEqual(['1']);
    });

    it('joins a group of alternatives to a further condition', async () => {
      expect(
        await matching([
          { field: 'tag', operator: 'equals', value: 'b' },
          {
            conjunction: 'or',
            children: [
              { field: 'price', operator: 'equals', value: 10 },
              { field: 'price', operator: 'equals', value: 99 },
            ],
          },
        ]),
      ).toEqual(['4']);
    });

    it('preserves a group nested within a group', async () => {
      expect(
        await matching([
          { field: 'tag', operator: 'equals', value: 'a' },
          {
            conjunction: 'or',
            children: [
              { field: 'price', operator: 'lt', value: 6 },
              {
                conjunction: 'and',
                children: [
                  { field: 'price', operator: 'gt', value: 6 },
                  { field: 'price', operator: 'lt', value: 60 },
                ],
              },
            ],
          },
        ]),
      ).toEqual(['1', '3']);
    });
  });

  describe('the operator set covers the deployed convention', () => {
    it('excludes a range with notBetween', async () => {
      expect(
        await matching([{ field: 'price', operator: 'notBetween', value: { from: 10, to: 60 } }]),
      ).toEqual(['3', '4']);
    });

    it('keeps between open-ended at the lower bound', async () => {
      expect(
        await matching([{ field: 'price', operator: 'between', value: { from: 50 } }]),
      ).toEqual(['2', '4']);
    });

    it('keeps between open-ended at the upper bound', async () => {
      expect(await matching([{ field: 'price', operator: 'between', value: { to: 10 } }])).toEqual([
        '1',
        '3',
      ]);
    });

    it('accepts a notBetween carrying both bounds', () => {
      expect(() =>
        filterValueSchema.parse({
          field: 'price',
          operator: 'notBetween',
          value: { from: 10, to: 60 },
        }),
      ).not.toThrow();
    });

    it('refuses a notBetween missing a bound, which is just the opposite comparison', () => {
      expect(() =>
        filterValueSchema.parse({ field: 'price', operator: 'notBetween', value: { from: 10 } }),
      ).toThrow();
    });
  });

  describe('text matching works on every supported dialect', () => {
    it('runs contains on SQLite, case-insensitively', async () => {
      expect(await matching([{ field: 'name', operator: 'contains', value: 'turbo' }])).toEqual([
        '1',
        '2',
      ]);
    });

    it('runs startsWith on SQLite', async () => {
      expect(await matching([{ field: 'name', operator: 'startsWith', value: 'TURBO D' }])).toEqual(
        ['2'],
      );
    });

    it('runs endsWith on SQLite', async () => {
      expect(await matching([{ field: 'name', operator: 'endsWith', value: 'DELUXE' }])).toEqual([
        '2',
      ]);
    });

    it('matches case-insensitively on Postgres, whose LIKE would not', async () => {
      // 'Turbo' and 'turbo deluxe'. A plain LIKE on Postgres returns only the lowercase row, so
      // this passing IS the ilike branch working - the assertion no SQLite run can make.
      expect(await matchingPg([{ field: 'name', operator: 'contains', value: 'turbo' }])).toEqual([
        '1',
        '2',
      ]);
    });

    it('binds the pattern as a parameter rather than inlining it', () => {
      const { params } = postgresSql([{ field: 'name', operator: 'contains', value: 'turbo' }]);
      expect(params).toEqual(['%turbo%']);
    });
  });

  describe('pattern metacharacters in a value are literal', () => {
    it('matches a percent sign literally instead of matching everything', async () => {
      expect(await matching([{ field: 'name', operator: 'contains', value: '%' }])).toEqual(['3']);
    });

    it('matches an underscore literally instead of matching any character', async () => {
      expect(await matching([{ field: 'name', operator: 'contains', value: '_' }])).toEqual(['4']);
    });

    it('keeps both metacharacters literal on Postgres too, where the escape clause is separate', async () => {
      expect(await matchingPg([{ field: 'name', operator: 'contains', value: '%' }])).toEqual(['3']);
      expect(await matchingPg([{ field: 'name', operator: 'contains', value: '_' }])).toEqual(['4']);
    });

    it('escapes the escape character itself', () => {
      const { params } = postgresSql([
        { field: 'name', operator: 'contains', value: '50%\\_off' },
      ]);
      expect(params).toEqual(['%50\\%\\\\\\_off%']);
    });
  });

  describe('an inapplicable filter or sort fails the query', () => {
    it('throws rather than widening the result when a filter field cannot be resolved', () => {
      expect(() =>
        buildFilterConditions({
          table: sqliteItems,
          filters: [{ field: 'secret', operator: 'equals', value: 'x' }],
        }),
      ).toThrow('secret');
    });

    it('throws for an unresolvable field nested inside a group', () => {
      expect(() =>
        buildFilterConditions({
          table: sqliteItems,
          filters: [
            {
              conjunction: 'or',
              children: [{ field: 'secret', operator: 'equals', value: 'x' }],
            },
          ],
        }),
      ).toThrow('secret');
    });

    it('throws rather than reordering when a sort field cannot be resolved', () => {
      expect(() => buildOrderBy(sqliteItems, [{ field: 'secret', direction: 'asc' }])).toThrow(
        'secret',
      );
    });
  });
});

/**
 * The wire package parses into `FilterTree` and this toolkit executes `FilterNode`, with no import
 * between them at runtime - they agree by structure alone. These two assignments are the only thing
 * that reports a drift, and they report it at typecheck, not here: the runtime assertions below
 * always hold. Delete them, or the type-only devDependency they need, and the two shapes are free to
 * diverge silently.
 */
describe('FilterNode conforms to the wire package FilterTree', () => {
  it('takes a tree the parser produced', () => {
    const parsed: FilterTree<FilterValue> = {
      conjunction: 'or',
      children: [{ field: 'name', operator: 'equals', value: 'x' }],
    };
    const executable: FilterNode = parsed;
    expect(executable).toBe(parsed);
  });

  it('hands a node back as a tree', () => {
    const executable: FilterNode = {
      conjunction: 'and',
      children: [{ field: 'name', operator: 'contains', value: 'x' }],
    };
    const parsed: FilterTree<FilterValue> = executable;
    expect(parsed).toBe(executable);
  });
});

describe('baseQuerySchema', () => {
  it('carries no free-text search term', () => {
    expect(baseQuerySchema.parse({ search: 'anything' })).not.toHaveProperty('search');
  });

  it('takes a decoded filter tree rather than a JSON string', () => {
    const filters: FilterNode[] = [{ field: 'name', operator: 'equals', value: 'x' }];
    expect(baseQuerySchema.parse({ filters }).filters).toEqual(filters);
  });

  it('refuses a JSON-encoded filters string, which is the wire format it no longer owns', () => {
    expect(() =>
      baseQuerySchema.parse({ filters: '[{"field":"name","operator":"equals","value":"x"}]' }),
    ).toThrow();
  });

  it('refuses a JSON-encoded orderBy string', () => {
    expect(() => baseQuerySchema.parse({ orderBy: '[{"field":"name"}]' })).toThrow();
  });

  it('takes limit and offset in the string form a query string always delivers', () => {
    expect(baseQuerySchema.parse({ limit: '20', offset: '40' })).toEqual({
      limit: 20,
      offset: 40,
    });
  });

  it('still takes limit and offset already decoded to numbers', () => {
    expect(baseQuerySchema.parse({ limit: 20, offset: 40 })).toEqual({
      limit: 20,
      offset: 40,
    });
  });

  // An OpenAPI 3.1 document IS JSON Schema, so a schema that cannot render into one cannot appear in
  // a route contract at all - the emitter refuses the whole document, not just the field.
  it('renders to JSON Schema, which is what an OpenAPI document is made of', () => {
    expect(() => z.toJSONSchema(baseQuerySchema, { io: 'input' })).not.toThrow();
  });

  // These state the numbers rather than reading the constants back: an assertion whose both sides
  // resolve the same constant moves with it and can never go red (see `test-proves-by-failing`).
  it('caps limit at the size the repository actually serves', () => {
    // `findAllAndCount` clamps a larger limit to MAX_PAGE_SIZE and returns the short page with no
    // signal, so a schema accepting more promises rows the read will never hand back.
    expect(MAX_PAGE_SIZE).toBe(100);
    expect(baseQuerySchema.parse({ limit: '100' }).limit).toBe(100);
    expect(() => baseQuerySchema.parse({ limit: '101' })).toThrow();
  });

  it('takes its page defaults from the one place that declares them', () => {
    expect([DEFAULT_PAGE_SIZE, DEFAULT_OFFSET]).toEqual([20, 0]);
    expect(baseQuerySchema.parse({})).toEqual({ limit: 20, offset: 0 });
  });

  it('holds the bounds against the string form, which must not widen what is accepted', () => {
    expect(() => baseQuerySchema.parse({ limit: '201' })).toThrow();
    expect(() => baseQuerySchema.parse({ offset: '-1' })).toThrow();
    expect(() => baseQuerySchema.parse({ limit: 'twenty' })).toThrow();
  });
});
