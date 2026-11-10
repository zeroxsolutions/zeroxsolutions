import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { type ClientFilterCondition, type SortField } from '@zeroxsolutions/query';
import { collectionQuerySchema, permitsFor, renderCollectionQuery } from '@zeroxsolutions/query';
import { asc, eq, getTableColumns, inArray, is, sql, type SQL, type Table } from 'drizzle-orm';
import { integer as pgInteger, PgTable, pgTable, text as pgText, timestamp as pgTimestamp } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js';
import { integer as sqliteInteger, sqliteTable, text as sqliteText } from 'drizzle-orm/sqlite-core';
import { drizzle as drizzleSqlite, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { DatabaseSync } from 'node:sqlite';
import postgresJs from 'postgres';
import { z } from 'zod';
import { BaseRepository } from '../base/postgres/repository.js';
import { POSTGRES_IMAGE } from '../testing/postgres-image.js';
import {
  filterValueSchema,
  orderOf,
  UnknownQueryField,
  whereOf,
  type FieldContext,
  type FilterNode,
  type FilterValue,
  type VirtualField,
} from './filter.js';

/**
 * What resolving a field of `table` needs: its columns, the virtual names given, the relations to one row, and where
 * each column's NULL rows sort.
 */
function fieldsOf(
  table: Table,
  virtual: Readonly<Record<string, VirtualField>> = {},
  relationKeys: FieldContext['relationKeys'] = {},
  nulls: FieldContext['nulls'] = {},
): FieldContext {
  return {
    columns: getTableColumns(table),
    relationKeys,
    virtual,
    nulls,
    at: new Date(),
    context: undefined,
    caseInsensitiveOperator: is(table, PgTable),
  };
}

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
function sqliteDb(): SqliteRemoteDatabase<Record<string, never>> {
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

/** A real Postgres, on the deployed engine: the `ilike` branch is only observable by running against one. */
let postgres: ReturnType<typeof drizzlePg>;
let container: StartedPostgreSqlContainer;
let client: ReturnType<typeof postgresJs>;

beforeAll(async () => {
  container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  client = postgresJs(container.getConnectionUri());
  await client.unsafe('create table items (id text primary key, name text, price integer, tag text)');
  for (const row of ROWS) {
    await client.unsafe('insert into items values ($1, $2, $3, $4)', [row.id, row.name, row.price, row.tag]);
  }
  postgres = drizzlePg(client);
});

afterAll(async () => {
  await client?.end();
  await container?.stop();
});

const BY_ID: SortField[] = [{ field: 'id', direction: 'asc' }];

/** Ids of the rows a filter tree matches, from a real SQLite. Ordered, so a result is not row order. */
function matching(filter: FilterNode[], sort: SortField[] = BY_ID): Promise<string[]> {
  return sqlite
    .select()
    .from(sqliteItems)
    .where(whereOf(fieldsOf(sqliteItems), filter))
    .orderBy(...orderOf(fieldsOf(sqliteItems), sort, []))
    .then((rows) => rows.map((row) => row.id));
}

/** Ids of the rows a filter tree matches, from a real Postgres. */
function matchingPg(filter: FilterNode[], sort: SortField[] = BY_ID): Promise<string[]> {
  return postgres
    .select()
    .from(pgItems)
    .where(whereOf(fieldsOf(pgItems), filter))
    .orderBy(...orderOf(fieldsOf(pgItems), sort, []))
    .then((rows) => rows.map((row) => row.id));
}

/** The SQL and bound params a filter tree emits for Postgres - for what execution cannot show. */
function postgresSql(filter: FilterNode[]): { sql: string; params: unknown[] } {
  return postgres
    .select()
    .from(pgItems)
    .where(whereOf(fieldsOf(pgItems), filter) as SQL)
    .toSQL();
}

describe('whereOf', () => {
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
      expect(await matching([{ field: 'price', operator: 'notBetween', value: { from: 10, to: 60 } }])).toEqual([
        '3',
        '4',
      ]);
    });

    it('keeps between open-ended at the lower bound', async () => {
      expect(await matching([{ field: 'price', operator: 'between', value: { from: 50 } }])).toEqual(['2', '4']);
    });

    it('keeps between open-ended at the upper bound', async () => {
      expect(await matching([{ field: 'price', operator: 'between', value: { to: 10 } }])).toEqual(['1', '3']);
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
      expect(() => filterValueSchema.parse({ field: 'price', operator: 'notBetween', value: { from: 10 } })).toThrow(
        expect.objectContaining({ issues: [expect.objectContaining({ path: ['value', 'to'] })] }),
      );
    });
  });

  describe('text matching works on every supported dialect', () => {
    it('runs contains on SQLite, case-insensitively', async () => {
      expect(await matching([{ field: 'name', operator: 'contains', value: 'turbo' }])).toEqual(['1', '2']);
    });

    it('runs startsWith on SQLite', async () => {
      expect(await matching([{ field: 'name', operator: 'startsWith', value: 'TURBO D' }])).toEqual(['2']);
    });

    it('runs endsWith on SQLite', async () => {
      expect(await matching([{ field: 'name', operator: 'endsWith', value: 'DELUXE' }])).toEqual(['2']);
    });

    it('matches case-insensitively on Postgres, whose LIKE would not', async () => {
      // 'Turbo' and 'turbo deluxe'. A plain LIKE on Postgres returns only the lowercase row, so
      // this passing IS the ilike branch working - the assertion no SQLite run can make.
      expect(await matchingPg([{ field: 'name', operator: 'contains', value: 'turbo' }])).toEqual(['1', '2']);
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
      const { params } = postgresSql([{ field: 'name', operator: 'contains', value: '50%\\_off' }]);
      expect(params).toEqual(['%50\\%\\\\\\_off%']);
    });
  });

  describe('an inapplicable filter or sort fails the query', () => {
    it('throws rather than widening the result when a filter field cannot be resolved', () => {
      expect(() => whereOf(fieldsOf(sqliteItems), [{ field: 'secret', operator: 'equals', value: 'x' }])).toThrow(
        'secret',
      );
    });

    it('throws for an unresolvable field nested inside a group', () => {
      expect(() =>
        whereOf(fieldsOf(sqliteItems), [
          {
            conjunction: 'or',
            children: [{ field: 'secret', operator: 'equals', value: 'x' }],
          },
        ]),
      ).toThrow('secret');
    });

    it('throws rather than reordering when a sort field cannot be resolved', () => {
      expect(() => orderOf(fieldsOf(sqliteItems), [{ field: 'secret', direction: 'asc' }], [])).toThrow('secret');
    });
  });
});

/** The attributes an item publishes, which is what a permit list declares its filters off. */
const itemAttributes = z.object({ name: z.string(), price: z.number(), deletedAt: z.string().nullable() });
const item = permitsFor(itemAttributes);

describe('a parsed wire query is the finder options', () => {
  const permits = {
    sortable: ['name', 'price'],
    filterable: { ...item.filter('name', ['equals']) },
    include: ['author'],
    filterItem: filterValueSchema,
  } as const;
  const parser = collectionQuerySchema(permits);

  it('reaches the filter builder with no renaming at the call site', async () => {
    // Rendered rather than hand-spelled: render and parse are inverses, so a change to either is caught here.
    const parsed = parser.parse(
      renderCollectionQuery<typeof permits>({ filter: [{ field: 'name', operator: 'equals', value: 'Turbo' }] }),
    );
    // Spread, never destructure: the parse result IS the options object. A call site that renames
    // members by hand type-checks whether it got them right or wrong, which is the whole defect.
    const ids = await postgres
      .select()
      .from(pgItems)
      .where(whereOf(fieldsOf(pgItems), parsed.filter))
      .then((rows) => rows.map((row) => row.id));
    expect(ids).toEqual(['1']);
  });

  it('is the only shape that describes a list query', async () => {
    // Pinned as an export test: a second query shape reintroduced here would compile green, and the
    // hand-written rename at every call site is the cost that follows.
    expect(Object.keys(await import('./filter.js'))).not.toContain('baseQuerySchema');
  });
});

describe('the wire spelling carries every operator shape this vocabulary defines', () => {
  // A spelling that only ever moved scalars passes every test above and drops `in` and `between` on
  // the first real query, so all four value shapes are asserted here.
  const permits = {
    filterable: {
      ...item.filter('name', ['equals', 'contains']),
      ...item.filter('price', ['in', 'between', 'gt']),
      ...item.filter('deletedAt', ['isNull', 'isNotNull']),
    },
    include: ['author'],
    filterItem: filterValueSchema,
  } as const;
  const parser = collectionQuerySchema(permits);

  type Condition = ClientFilterCondition<typeof permits>;
  const only = (condition: Condition): ReturnType<typeof parser.parse>['filter'][number] =>
    parser.parse(renderCollectionQuery<typeof permits>({ filter: [condition] })).filter[0];

  it.each<[string, Condition, unknown]>([
    [
      'a scalar',
      { field: 'name', operator: 'contains', value: 'Tur' },
      { field: 'name', operator: 'contains', value: 'Tur' },
    ],
    ['a list', { field: 'price', operator: 'in', value: [1, 2] }, { field: 'price', operator: 'in', value: [1, 2] }],
    [
      'a range',
      { field: 'price', operator: 'between', value: { from: 1, to: 9 } },
      { field: 'price', operator: 'between', value: { from: 1, to: 9 } },
    ],
    ['no value at all', { field: 'deletedAt', operator: 'isNull' }, { field: 'deletedAt', operator: 'isNull' }],
  ])('carries %s, typed by the field that declared it', (_shape, sent, expected) => {
    expect(only(sent)).toEqual(expected);
  });

  it('carries `include` through to the finder options', () => {
    expect(parser.parse(renderCollectionQuery<typeof permits>({ include: ['author'] })).include).toEqual(['author']);
  });

  it('builds SQL from a list filter the wire spelling delivered', async () => {
    const parsed = parser.parse(
      renderCollectionQuery<typeof permits>({ filter: [{ field: 'name', operator: 'equals', value: 'Turbo' }] }),
    );
    const ids = await postgres
      .select()
      .from(pgItems)
      .where(whereOf(fieldsOf(pgItems), parsed.filter))
      .then((rows) => rows.map((row) => row.id));
    expect(ids).toEqual(['1']);
  });
});

describe('virtual names', () => {
  // Its own table rather than a row added to `items`: `a_b plain` already starts with "a", which
  // would answer the prefix name below alongside the rows this suite seeds to test it.
  const virtualItems = pgTable('virtual_items', {
    id: pgText('id').primaryKey(),
    name: pgText('name'),
  });

  beforeAll(async () => {
    await client.unsafe('create table virtual_items (id text primary key, name text)');
    for (const row of [
      { id: '1', name: 'alpha' },
      { id: '2', name: 'apple' },
      { id: '3', name: 'beta' },
    ]) {
      await client.unsafe('insert into virtual_items values ($1, $2)', [row.id, row.name]);
    }
  });

  // Stands in for an expression no column holds: an item whose name starts with, or is one of, the value.
  const virtual: Readonly<Record<string, VirtualField>> = {
    'label.prefix': {
      filter: (leaf: FilterValue) =>
        leaf.operator === 'equals' ? sql`${virtualItems.name} like ${`${String(leaf.value)}%`}` : undefined,
    },
    'label.any': {
      filter: (leaf: FilterValue) =>
        leaf.operator === 'in' && leaf.value.length > 0
          ? inArray(virtualItems.name, leaf.value as string[])
          : undefined,
    },
  };

  it('resolves a leaf through its virtual name before looking for a column', async () => {
    const where = whereOf(fieldsOf(virtualItems, virtual), [{ field: 'label.prefix', operator: 'equals', value: 'a' }]);
    expect((await postgres.select().from(virtualItems).where(where)).map((row) => row.name).sort()).toEqual([
      'alpha',
      'apple',
    ]);
  });

  it('resolves inside an or group', async () => {
    const where = whereOf(fieldsOf(virtualItems, virtual), [
      {
        conjunction: 'or',
        children: [
          { field: 'label.prefix', operator: 'equals', value: 'b' },
          { field: 'name', operator: 'equals', value: 'alpha' },
        ],
      },
    ]);
    expect((await postgres.select().from(virtualItems).where(where)).map((row) => row.name).sort()).toEqual([
      'alpha',
      'beta',
    ]);
  });

  it('lets a virtual name contribute nothing, as an empty in does on a column', () => {
    expect(
      whereOf(fieldsOf(virtualItems, virtual), [{ field: 'label.any', operator: 'in', value: [] }]),
    ).toBeUndefined();
  });

  it('still refuses a name neither a virtual entry nor a column answers', () => {
    expect(() =>
      whereOf(fieldsOf(virtualItems, virtual), [{ field: 'label.other', operator: 'equals', value: 'a' }]),
    ).toThrow(UnknownQueryField);
  });

  it('orders by a virtual expression in the direction asked', async () => {
    const orderBy = orderOf(
      fieldsOf(virtualItems, { 'label.length': { order: () => sql`length(${virtualItems.name})` } }),
      [{ field: 'label.length', direction: 'desc' }],
      [],
    );
    const rows = await postgres
      .select()
      .from(virtualItems)
      .orderBy(...orderBy, asc(virtualItems.name));
    expect(rows[0]?.name).toBe('alpha');
  });

  it('reads no virtual entry off the prototype for a name such as constructor', () => {
    expect(() =>
      whereOf(fieldsOf(virtualItems, virtual), [{ field: 'constructor', operator: 'equals', value: 'a' }]),
    ).toThrow(UnknownQueryField);
  });

  it('orders by no virtual entry off the prototype for a name such as constructor', () => {
    expect(() =>
      orderOf(
        fieldsOf(virtualItems, { 'label.length': { order: () => sql`length(${virtualItems.name})` } }),
        [{ field: 'constructor', direction: 'asc' }],
        [],
      ),
    ).toThrow(UnknownQueryField);
  });

  describe('a compound virtual condition stays one condition', () => {
    const scopedItems = pgTable('scoped_items', {
      id: pgText('id').primaryKey(),
      name: pgText('name'),
      deletedAt: pgTimestamp('deleted_at', { withTimezone: true }),
    });

    class ScopedItemRepository extends BaseRepository<typeof scopedItems> {
      findAllMatching(where: SQL | undefined): Promise<(typeof scopedItems.$inferSelect)[]> {
        return this.findAllWhere(where);
      }
    }

    // An `or` written as raw SQL, as a virtual name over a jsonb path or a subquery would be: nothing
    // around it binds it tighter than the `and` a sibling or a soft-delete scope joins it by.
    const either: Readonly<Record<string, VirtualField>> = {
      'label.either': { filter: () => sql`${scopedItems.name} = 'alpha' or ${scopedItems.name} = 'beta'` },
    };

    beforeAll(async () => {
      await client.unsafe('create table scoped_items (id text primary key, name text, deleted_at timestamptz)');
      await client.unsafe(
        "insert into scoped_items values ('1', 'alpha', now()), ('2', 'beta', null), ('3', 'gamma', null)",
      );
    });

    it('groups the virtual condition in the SQL it renders', () => {
      const where = whereOf(fieldsOf(scopedItems, either), [
        { field: 'label.either', operator: 'equals', value: 'x' },
        { field: 'name', operator: 'notEquals', value: 'alpha' },
      ]);
      expect(postgres.select().from(scopedItems).where(where).toSQL().sql).toContain(
        `("scoped_items"."name" = 'alpha' or "scoped_items"."name" = 'beta')`,
      );
    });

    it('joins a sibling leaf to the whole virtual condition', async () => {
      const where = whereOf(fieldsOf(scopedItems, either), [
        { field: 'label.either', operator: 'equals', value: 'x' },
        { field: 'name', operator: 'notEquals', value: 'alpha' },
      ]);
      expect((await postgres.select().from(scopedItems).where(where)).map((row) => row.name)).toEqual(['beta']);
    });

    it('leaves a soft-deleted row out through the repository scope', async () => {
      const repository = new ScopedItemRepository(postgres, scopedItems);
      const where = whereOf(fieldsOf(scopedItems, either), [{ field: 'label.either', operator: 'equals', value: 'x' }]);
      expect((await repository.findAllMatching(where)).map((row) => row.name)).toEqual(['beta']);
    });
  });
});

describe('a relationship filter', () => {
  // `tag` stands in for a foreign-key column: `pgItems` holds no relationship, but the condition only
  // ever compares a column to an id, which any text column exercises the same way.
  const fields = fieldsOf(pgItems, {}, { owner: pgItems.tag });

  /**
   * What a condition compiles to against a real dialect - `toEqual` on the `SQL` drizzle returns compares
   * private query-builder state, which two conditions built the same way do not share.
   */
  function rendered(condition: SQL | undefined): { sql: string; params: unknown[] } | undefined {
    return condition && postgres.select().from(pgItems).where(condition).toSQL();
  }

  it('answers equals on the key column', () => {
    expect(rendered(whereOf(fields, [{ field: 'owner', operator: 'equals', value: 'a' }]))).toEqual(
      rendered(eq(pgItems.tag, 'a')),
    );
  });

  it('answers in on the key column, and no condition for an empty list', () => {
    expect(rendered(whereOf(fields, [{ field: 'owner', operator: 'in', value: ['a', 'b'] }]))).toEqual(
      rendered(inArray(pgItems.tag, ['a', 'b'])),
    );
    expect(whereOf(fields, [{ field: 'owner', operator: 'in', value: [] }])).toBeUndefined();
  });

  it('throws on any other operator, which no relationship filter grants', () => {
    expect(() => whereOf(fields, [{ field: 'owner', operator: 'gt', value: 'a' }])).toThrow('gt');
  });
});

describe('where NULL rows sort', () => {
  // `score` is NULL on one row, so each placement shows where that row lands in both directions.
  const RANKED = [
    { id: '1', score: 2 },
    { id: '2', score: null },
    { id: '3', score: 1 },
  ];
  const pgRanked = pgTable('ranked_items', { id: pgText('id').primaryKey(), score: pgInteger('score') });
  const sqliteRanked = sqliteTable('ranked_items', {
    id: sqliteText('id').primaryKey(),
    score: sqliteInteger('score'),
  });
  const rankedSqlite = ((): SqliteRemoteDatabase<Record<string, never>> => {
    const raw = new DatabaseSync(':memory:');
    raw.exec('create table ranked_items (id text primary key, score integer)');
    for (const row of RANKED) raw.prepare('insert into ranked_items values (?, ?)').run(row.id, row.score);
    return drizzleSqlite(async (query, params) => ({
      rows: raw
        .prepare(query)
        .all(...params)
        .map((row: unknown) => Object.values(row as object)),
    }));
  })();

  beforeAll(async () => {
    await client.unsafe('create table ranked_items (id text primary key, score integer)');
    for (const row of RANKED) await client.unsafe('insert into ranked_items values ($1, $2)', [row.id, row.score]);
  });

  /** Ids in the order a field sorts them, on a real Postgres. */
  async function pgOrder(fields: FieldContext, field: string, direction: 'asc' | 'desc'): Promise<string[]> {
    const rows = await postgres
      .select()
      .from(pgRanked)
      .orderBy(...orderOf(fields, [{ field, direction }], ['id']));
    return rows.map((row) => row.id);
  }

  it.each([
    { direction: 'asc', nulls: 'last', ids: ['3', '1', '2'] },
    { direction: 'desc', nulls: 'last', ids: ['1', '3', '2'] },
    { direction: 'asc', nulls: 'first', ids: ['2', '3', '1'] },
    { direction: 'desc', nulls: 'first', ids: ['2', '1', '3'] },
  ] as const)('puts a column NULL $nulls on $direction', async ({ direction, nulls, ids }) => {
    expect(await pgOrder(fieldsOf(pgRanked, {}, {}, { score: nulls }), 'score', direction)).toEqual(ids);
  });

  it.each([
    { direction: 'asc', ids: ['3', '1', '2'] },
    { direction: 'desc', ids: ['1', '3', '2'] },
  ] as const)('puts a virtual name NULL where it declares, on $direction', async ({ direction, ids }) => {
    const fields = fieldsOf(pgRanked, { rank: { order: () => sql`${pgRanked.score}`, nulls: 'last' } });
    expect(await pgOrder(fields, 'rank', direction)).toEqual(ids);
  });

  it('leaves the database to place NULL where nothing is declared', async () => {
    expect(await pgOrder(fieldsOf(pgRanked), 'score', 'desc')).toEqual(['2', '1', '3']);
  });

  it('places by the column where a virtual name of the same name has a filter and no order', async () => {
    const fields = fieldsOf(pgRanked, { score: { filter: () => undefined, nulls: 'first' } }, {}, { score: 'last' });
    expect(await pgOrder(fields, 'score', 'desc')).toEqual(['1', '3', '2']);
  });

  it('places NULL on SQLite too, the engine the D1 base runs on', async () => {
    const rows = await rankedSqlite
      .select()
      .from(sqliteRanked)
      .orderBy(
        ...orderOf(fieldsOf(sqliteRanked, {}, {}, { score: 'last' }), [{ field: 'score', direction: 'desc' }], []),
      );
    expect(rows.map((row) => row.id)).toEqual(['1', '3', '2']);
  });
});
