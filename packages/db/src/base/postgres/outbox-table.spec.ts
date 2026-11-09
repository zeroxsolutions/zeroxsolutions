import { and, asc, inArray, isNull, type SQLWrapper, sql } from 'drizzle-orm';
import { CONTAINER_TIMEOUT_MS, type DisposablePostgres, startDisposablePostgres } from '../../testing/index.js';
import { POSTGRES_IMAGE } from '../../testing/postgres-image.js';
import { outboxTable } from './outbox-table.js';

const schema = { outboxTable };

let database: DisposablePostgres<typeof schema>;

interface PlanNode {
  'Node Type': string;
  'Index Name'?: string;
  Plans?: PlanNode[];
}

/** Every node of the plan Postgres picks for `query`, flattened. */
async function planOf(query: SQLWrapper): Promise<PlanNode[]> {
  const {
    rows: [row],
  } = await database.db.execute<{ 'QUERY PLAN': [{ Plan: PlanNode }] }>(sql`explain (format json) ${query}`);
  const nodes: PlanNode[] = [];
  const walk = (node: PlanNode): void => {
    nodes.push(node);
    node.Plans?.forEach(walk);
  };
  walk(row['QUERY PLAN'][0].Plan);
  return nodes;
}

beforeAll(async () => {
  database = await startDisposablePostgres(schema, POSTGRES_IMAGE);
  // The shape a relay meets once it has run a while: a long tail of published rows, a backlog of a
  // type no relay publishes, and a few unpublished rows of the type one does.
  const occurredAt = (minute: number): Date => new Date(Date.UTC(2026, 0, 1, 0, minute));
  await database.db.insert(outboxTable).values([
    ...Array.from({ length: 5000 }, (_, i) => ({
      type: 'a.happened',
      payload: {},
      occurredAt: occurredAt(i),
      publishedAt: occurredAt(i + 1),
    })),
    ...Array.from({ length: 5000 }, (_, i) => ({ type: 'b.happened', payload: {}, occurredAt: occurredAt(i) })),
    ...Array.from({ length: 20 }, (_, i) => ({ type: 'a.happened', payload: {}, occurredAt: occurredAt(5000 + i) })),
  ]);
  await database.db.execute(sql`analyze outbox`);
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await database?.stop();
});

describe('outboxTable', () => {
  it('answers a relay of every type from the unpublished rows alone, already in occurrence order', async () => {
    const nodes = await planOf(
      database.db
        .select()
        .from(outboxTable)
        .where(isNull(outboxTable.publishedAt))
        .orderBy(asc(outboxTable.occurredAt))
        .limit(100),
    );

    expect(nodes.map((node) => node['Index Name'])).toContain('idx_outbox_unpublished_occurred_at');
    expect(nodes.map((node) => node['Node Type'])).not.toContain('Sort');
  });

  it('answers a relay of one type from that type’s unpublished rows alone, already in occurrence order', async () => {
    const nodes = await planOf(
      database.db
        .select()
        .from(outboxTable)
        .where(and(isNull(outboxTable.publishedAt), inArray(outboxTable.type, ['a.happened'])))
        .orderBy(asc(outboxTable.occurredAt))
        .limit(100),
    );

    expect(nodes.map((node) => node['Index Name'])).toContain('idx_outbox_unpublished_type_occurred_at');
    expect(nodes.map((node) => node['Node Type'])).not.toContain('Sort');
  });
});
