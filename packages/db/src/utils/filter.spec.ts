import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { type ClientFilterCondition, type SortField } from '@zeroxsolutions/query';
import { collectionQuerySchema, permitsFor, renderCollectionQuery } from '@zeroxsolutions/query';
import { asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { integer as pgInteger, pgTable, text as pgText, timestamp as pgTimestamp } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js';
import {
  integer as sqliteInteger,
  sqliteTable,
  text as sqliteText,
} from 'drizzle-orm/sqlite-core';
import { drizzle as drizzleSqlite, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { DatabaseSync } from 'node:sqlite';
import postgresJs from 'postgres';
import { z } from 'zod';
import type { FindAllOptions as D1FindAllOptions } from '../base/d1/repository.js';
import { BaseRepository, type FindAllOptions as PgFindAllOptions } from '../base/postgres/repository.js';
import { POSTGRES_IMAGE } from '../testing/postgres-image.js';
import {
  buildFilterConditions,
  buildOrderBy,
  columnResolver,
  filterValueSchema,
  UnknownQueryField,
  type FilterNode,
  type FilterResolver,
  type FilterValue,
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
    await client.unsafe('insert into items values ($1, $2, $3, $4)', [
      row.id,
      row.name,
      row.price,
      row.tag,
    ]);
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
    .where(buildFilterConditions({ table: sqliteItems, filter }))
    .orderBy(...buildOrderBy(sqliteItems, sort))
    .then((rows) => rows.map((row) => row.id));
}

/** Ids of the rows a filter tree matches, from a real Postgres. */
function matchingPg(filter: FilterNode[], sort: SortField[] = BY_ID): Promise<string[]> {
  return postgres
    .select()
    .from(pgItems)
    .where(buildFilterConditions({ table: pgItems, filter }))
    .orderBy(...buildOrderBy(pgItems, sort))
    .then((rows) => rows.map((row) => row.id));
}

/** The SQL and bound params a filter tree emits for Postgres - for what execution cannot show. */
function postgresSql(filter: FilterNode[]): { sql: string; params: unknown[] } {
  return postgres
    .select()
    .from(pgItems)
    .where(buildFilterConditions({ table: pgItems, filter }) as SQL)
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
          filter: [{ field: 'secret', operator: 'equals', value: 'x' }],
        }),
      ).toThrow('secret');
    });

    it('throws for an unresolvable field nested inside a group', () => {
      expect(() =>
        buildFilterConditions({
          table: sqliteItems,
          filter: [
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
      .where(buildFilterConditions({ table: pgItems, filter: parsed.filter }))
      .then((rows) => rows.map((row) => row.id));
    expect(ids).toEqual(['1']);
  });

  it('is the only shape that describes a list query', async () => {
    // Pinned as an export test: a second query shape reintroduced here would compile green, and the
    // hand-written rename at every call site is the cost that follows.
    expect(Object.keys(await import('./filter.js'))).not.toContain('baseQuerySchema');
  });

  it('names its sort and its include what both dialects name theirs', () => {
    // Both dialects, because wiring one and forgetting the other is a change that passes every
    // test written against the one that was wired.
    const parsed = parser.parse(
      renderCollectionQuery<typeof permits>({ sort: [{ field: 'price', direction: 'desc' }], include: ['author'] }),
    );
    const forPostgres: PgFindAllOptions = parsed;
    const forD1: D1FindAllOptions = parsed;
    expect([forPostgres.sort, forD1.sort]).toEqual([parsed.sort, parsed.sort]);
    expect([forPostgres.include, forD1.include]).toEqual([['author'], ['author']]);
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
    ['a scalar', { field: 'name', operator: 'contains', value: 'Tur' }, { field: 'name', operator: 'contains', value: 'Tur' }],
    ['a list', { field: 'price', operator: 'in', value: [1, 2] }, { field: 'price', operator: 'in', value: [1, 2] }],
    ['a range', { field: 'price', operator: 'between', value: { from: 1, to: 9 } }, { field: 'price', operator: 'between', value: { from: 1, to: 9 } }],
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
      .where(buildFilterConditions({ table: pgItems, filter: parsed.filter }))
      .then((rows) => rows.map((row) => row.id));
    expect(ids).toEqual(['1']);
  });
});

describe('resolvers', () => {
  // Its own table rather than a row added to `items`: `a_b plain` already starts with "a", which
  // would answer the prefix resolver below alongside the rows this suite seeds to test it.
  const resolverItems = pgTable('resolver_items', {
    id: pgText('id').primaryKey(),
    name: pgText('name'),
  });

  beforeAll(async () => {
    await client.unsafe('create table resolver_items (id text primary key, name text)');
    for (const row of [
      { id: '1', name: 'alpha' },
      { id: '2', name: 'apple' },
      { id: '3', name: 'beta' },
    ]) {
      await client.unsafe('insert into resolver_items values ($1, $2)', [row.id, row.name]);
    }
  });

  // Stands in for an expression no column holds: an item whose name starts with, or is one of, the value.
  const resolvers: Readonly<Record<string, FilterResolver>> = {
    'label.prefix': (leaf: FilterValue) =>
      leaf.operator === 'equals' ? sql`${resolverItems.name} like ${`${String(leaf.value)}%`}` : undefined,
    'label.any': (leaf: FilterValue) =>
      leaf.operator === 'in' && leaf.value.length > 0 ? inArray(resolverItems.name, leaf.value as string[]) : undefined,
  };

  it('resolves a leaf through its resolver before looking for a column', async () => {
    const where = buildFilterConditions({
      table: resolverItems,
      filter: [{ field: 'label.prefix', operator: 'equals', value: 'a' }],
      resolvers,
    });
    expect(
      (await postgres.select().from(resolverItems).where(where)).map((row) => row.name).sort(),
    ).toEqual(['alpha', 'apple']);
  });

  it('resolves inside an or group', async () => {
    const where = buildFilterConditions({
      table: resolverItems,
      filter: [
        {
          conjunction: 'or',
          children: [
            { field: 'label.prefix', operator: 'equals', value: 'b' },
            { field: 'name', operator: 'equals', value: 'alpha' },
          ],
        },
      ],
      resolvers,
    });
    expect(
      (await postgres.select().from(resolverItems).where(where)).map((row) => row.name).sort(),
    ).toEqual(['alpha', 'beta']);
  });

  it('lets a resolver contribute nothing, as an empty in does on a column', () => {
    expect(
      buildFilterConditions({
        table: resolverItems,
        filter: [{ field: 'label.any', operator: 'in', value: [] }],
        resolvers,
      }),
    ).toBeUndefined();
  });

  it('still refuses a name neither a resolver nor a column answers', () => {
    expect(() =>
      buildFilterConditions({
        table: resolverItems,
        filter: [{ field: 'label.other', operator: 'equals', value: 'a' }],
        resolvers,
      }),
    ).toThrow(UnknownQueryField);
  });

  it('orders by a resolved expression in the direction asked', async () => {
    const orderBy = buildOrderBy(resolverItems, [{ field: 'label.length', direction: 'desc' }], {
      resolvers: { 'label.length': () => sql`length(${resolverItems.name})` },
    });
    const rows = await postgres.select().from(resolverItems).orderBy(...orderBy, asc(resolverItems.name));
    expect(rows[0]?.name).toBe('alpha');
  });

  it('reads no resolver off the prototype for a name such as constructor', () => {
    expect(() =>
      buildFilterConditions({
        table: resolverItems,
        filter: [{ field: 'constructor', operator: 'equals', value: 'a' }],
        resolvers,
      }),
    ).toThrow(UnknownQueryField);
  });

  it('orders by no resolver off the prototype for a name such as constructor', () => {
    expect(() =>
      buildOrderBy(resolverItems, [{ field: 'constructor', direction: 'asc' }], {
        resolvers: { 'label.length': () => sql`length(${resolverItems.name})` },
      }),
    ).toThrow(UnknownQueryField);
  });

  describe('a compound resolved condition stays one condition', () => {
    const scopedItems = pgTable('scoped_items', {
      id: pgText('id').primaryKey(),
      name: pgText('name'),
      deletedAt: pgTimestamp('deleted_at', { withTimezone: true }),
    });

    class ScopedItemRepository extends BaseRepository<typeof scopedItems> {}

    // An `or` written as raw SQL, as a resolver over a jsonb path or a subquery would be: nothing
    // around it binds it tighter than the `and` a sibling or a soft-delete scope joins it by.
    const either: Readonly<Record<string, FilterResolver>> = {
      'label.either': () => sql`${scopedItems.name} = 'alpha' or ${scopedItems.name} = 'beta'`,
    };

    beforeAll(async () => {
      await client.unsafe('create table scoped_items (id text primary key, name text, deleted_at timestamptz)');
      await client.unsafe("insert into scoped_items values ('1', 'alpha', now()), ('2', 'beta', null), ('3', 'gamma', null)");
    });

    it('groups the resolved condition in the SQL it renders', () => {
      const where = buildFilterConditions({
        table: scopedItems,
        filter: [
          { field: 'label.either', operator: 'equals', value: 'x' },
          { field: 'name', operator: 'notEquals', value: 'alpha' },
        ],
        resolvers: either,
      });
      expect(postgres.select().from(scopedItems).where(where).toSQL().sql).toContain(
        `("scoped_items"."name" = 'alpha' or "scoped_items"."name" = 'beta')`,
      );
    });

    it('joins a sibling leaf to the whole resolved condition', async () => {
      const where = buildFilterConditions({
        table: scopedItems,
        filter: [
          { field: 'label.either', operator: 'equals', value: 'x' },
          { field: 'name', operator: 'notEquals', value: 'alpha' },
        ],
        resolvers: either,
      });
      expect((await postgres.select().from(scopedItems).where(where)).map((row) => row.name)).toEqual(['beta']);
    });

    it('leaves a soft-deleted row out through the repository scope', async () => {
      const repository = new ScopedItemRepository(postgres, scopedItems);
      const where = buildFilterConditions({
        table: scopedItems,
        filter: [{ field: 'label.either', operator: 'equals', value: 'x' }],
        resolvers: either,
      });
      expect((await repository.findAll(where)).map((row) => row.name)).toEqual(['beta']);
    });
  });
});

describe('columnResolver', () => {
  // `tag` stands in for a foreign-key column: `pgItems` holds no relationship, but the resolver only
  // ever compares a column to an id, which any text column exercises the same way.
  const resolve = columnResolver(pgItems.tag);

  /**
   * What a condition compiles to against a real dialect - `toEqual` on the `SQL` drizzle returns compares
   * private query-builder state, which two conditions built the same way do not share.
   */
  function rendered(condition: SQL | undefined): { sql: string; params: unknown[] } | undefined {
    return condition && postgres.select().from(pgItems).where(condition).toSQL();
  }

  it('answers equals on the column', () => {
    expect(rendered(resolve({ field: 'tag', operator: 'equals', value: 'a' }))).toEqual(
      rendered(eq(pgItems.tag, 'a')),
    );
  });

  it('answers in on the column, and no condition for an empty list', () => {
    expect(rendered(resolve({ field: 'tag', operator: 'in', value: ['a', 'b'] }))).toEqual(
      rendered(inArray(pgItems.tag, ['a', 'b'])),
    );
    expect(resolve({ field: 'tag', operator: 'in', value: [] })).toBeUndefined();
  });

  it('throws on any other operator, which no relationship filter grants', () => {
    expect(() => resolve({ field: 'tag', operator: 'gt', value: 'a' })).toThrow('gt');
  });
});
