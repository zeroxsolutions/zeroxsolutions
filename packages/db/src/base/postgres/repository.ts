import type { ExtractTablesWithRelations, InferInsertModel, InferSelectViewModel, SQL } from 'drizzle-orm';
import {
  and,
  count,
  eq,
  getTableColumns,
  getViewSelectedFields,
  inArray,
  sql,
  type InferSelectModel,
} from 'drizzle-orm';
import type {
  PgColumn,
  PgDatabase,
  PgQueryResultHKT,
  PgTable,
  PgTransaction,
  SelectedFields,
  TableConfig,
} from 'drizzle-orm/pg-core';
import { type PgMaterializedView } from 'drizzle-orm/pg-core';
import { orderOf, whereOf, type FieldContext, type FilterNode } from '../../utils/filter.js';
import { plainColumns, type ColumnName, type MatchOptions, type OrderEntry, type Read } from '../../utils/read.js';
import type { Reads } from '../../utils/reads.js';
import {
  conditionOf,
  liveCondition,
  loadsRelations,
  orderClausesOf,
  primaryKeyFields,
  queryDelegateOf,
  relationalReadOf,
  type ReadSource,
} from '../read-engine.js';

/** The tables-with-relations view a drizzle schema expands into, for typing relational queries. */
export type RelationalSchema<TSchema extends Record<string, unknown>> = ExtractTablesWithRelations<TSchema>;

/**
 * A Postgres database connection bound to a full schema and its relations, on any drizzle Postgres driver
 * (`postgres-js`, `node-postgres`, ...). What a raw `execute` returns is the driver's own shape, so through this type
 * its result is `unknown`; every query a repository runs reads rows through the query builder instead.
 */
export type Database<TFullSchema extends Record<string, unknown> = Record<string, unknown>> = PgDatabase<
  PgQueryResultHKT,
  TFullSchema,
  ExtractTablesWithRelations<TFullSchema>
>;
/** A transaction handle bound to a full schema and its relations, on any drizzle Postgres driver. */
export type Transaction<TFullSchema extends Record<string, unknown> = Record<string, unknown>> = PgTransaction<
  PgQueryResultHKT,
  TFullSchema,
  ExtractTablesWithRelations<TFullSchema>
>;
/** Whatever runs a given query: a standalone database connection, or an open transaction. */
export type Executor<TFullSchema extends Record<string, unknown> = Record<string, unknown>> =
  | Database<TFullSchema>
  | Transaction<TFullSchema>;

/** A read of one row: what it loads, whether marked rows match, and the instant a `virtual` name is decided at. */
export type FindOneOptions<
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> = {
  read?: Read<ColumnName<TSchema, TTableName>>;
  softDeleted?: boolean;
  at?: Date;
  context?: unknown;
};

/**
 * A read of many rows: a read of one, and the filter they match, their order (the primary key appended) and their page
 * window. With no `limit` the finder reads every match.
 */
export type FindAllOptions<
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> = FindOneOptions<TSchema, TTableName> & {
  filter?: readonly FilterNode[];
  orderBy?: readonly OrderEntry<ColumnName<TSchema, TTableName>>[];
  limit?: number;
  offset?: number;
};

/** A count: the options that change which rows match, so a page and its total read the same filter. */
export type CountOptions = MatchOptions;

/** Transaction context to enlist a single-row {@link BaseRepository.create} into. */
export type CreateOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

/** Transaction context to enlist a bulk {@link BaseRepository.createMany} into. */
export type CreateManyOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

/** Transaction context shared by the updates. */
export type UpdateOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

/** Transaction context shared by the deletes. */
export type DeleteOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

/** Transaction context shared by the soft deletes. */
export type SoftDeleteOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

type InferUpdateModel<TTable extends PgTable<TableConfig>> = Partial<{
  [Key in keyof TTable['$inferInsert']]: TTable['$inferInsert'][Key] | SQL | undefined;
}>;

/** The table's own id as its column declares it - branded where the table tagged it, `string | number` where the table has no id column. */
export type IdOf<TTable extends PgTable<TableConfig>> =
  InferSelectModel<TTable> extends { id: infer TId } ? TId : string | number;

/**
 * What every table repository answers to its callers. No method here takes a condition: a read or a write keyed by
 * anything but the id is a finder the repository names, over the protected methods that take a `where`, as a Spring
 * Data repository's derived queries are.
 */
export interface IBaseRepository<
  TTable extends PgTable<TableConfig>,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> {
  findOneById<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    id: IdOf<TTable>,
    options?: FindOneOptions<TSchema, TTableName>,
  ): Promise<R | null>;
  findAllById<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    ids: readonly IdOf<TTable>[],
    options?: Omit<FindAllOptions<TSchema, TTableName>, 'limit' | 'offset'>,
  ): Promise<R[]>;
  existsById(id: IdOf<TTable>, options?: Pick<CountOptions, 'softDeleted'>): Promise<boolean>;
  findAll<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    options?: FindAllOptions<TSchema, TTableName>,
  ): Promise<R[]>;
  findAllAndCount<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    options?: FindAllOptions<TSchema, TTableName>,
  ): Promise<[R[], number]>;
  count(options?: CountOptions): Promise<number>;
  create(data: InferInsertModel<TTable>, options?: CreateOptions<TSchema>): Promise<InferSelectModel<TTable>>;
  createMany(
    data: InferInsertModel<TTable>[],
    options?: CreateManyOptions<TSchema>,
  ): Promise<InferSelectModel<TTable>[]>;
  updateById(
    id: IdOf<TTable>,
    data: InferUpdateModel<TTable>,
    options?: UpdateOptions<TSchema>,
  ): Promise<InferSelectModel<TTable> | null>;
  deleteById(id: IdOf<TTable>, options?: DeleteOptions<TSchema>): Promise<void>;
  deleteAllById(ids: readonly IdOf<TTable>[], options?: DeleteOptions<TSchema>): Promise<void>;
  softDeleteById(id: IdOf<TTable>, options?: SoftDeleteOptions<TSchema>): Promise<void>;
  softDeleteAllById(ids: readonly IdOf<TTable>[], options?: SoftDeleteOptions<TSchema>): Promise<void>;
}

/** The relational query delegate of one table, narrowed to the two reads a finder makes. */
interface QueryDelegate<R> {
  findMany(config: Record<string, unknown>): Promise<R[]>;
  findFirst(config: Record<string, unknown>): Promise<R | undefined>;
}

/** A Postgres repository over `TTable`: reads that name what they load, soft delete, and writes keyed by id. */
export abstract class BaseRepository<
  TTable extends PgTable<TableConfig>,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> implements IBaseRepository<TTable, TSchema, TTableName> {
  /**
   * @param queryKey - the table's EXPORT name in the schema; omitted, a read that loads a relation throws
   * @param reads - the context's `READS`: each table's order as a relation, and its `virtual` names
   */
  constructor(
    protected db: Database<TSchema>,
    protected table: TTable,
    protected queryKey?: Extract<TTableName, string>,
    protected reads: Reads<TSchema> = {},
  ) {}

  protected getExecutor(tx?: Transaction<TSchema>): Executor<TSchema> {
    const executor = tx ?? this.db;
    if (!executor) throw new Error('Database executor is not available');
    return executor;
  }

  private get source(): ReadSource {
    return {
      table: this.table,
      queryKey: this.queryKey as string | undefined,
      reads: this.reads as ReadSource['reads'],
      caseInsensitiveOperator: true,
    };
  }

  private idColumn(action: string): PgColumn {
    const column = (getTableColumns(this.table) as Record<string, PgColumn>)['id'];
    if (!column) throw new Error(`${action} by id is not supported for this table`);
    return column;
  }

  async findOneById<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    id: IdOf<TTable>,
    options?: FindOneOptions<TSchema, TTableName>,
  ): Promise<R | null> {
    return this.findOneWhere<R>(eq(this.idColumn('Find one'), id), options);
  }

  async findAllById<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    ids: readonly IdOf<TTable>[],
    options?: Omit<FindAllOptions<TSchema, TTableName>, 'limit' | 'offset'>,
  ): Promise<R[]> {
    const column = this.idColumn('Find all');
    if (ids.length === 0) return [];
    return this.findAllWhere<R>(inArray(column, [...ids]), options);
  }

  async existsById(id: IdOf<TTable>, options?: Pick<CountOptions, 'softDeleted'>): Promise<boolean> {
    return this.existsWhere(eq(this.idColumn('Exists'), id), options);
  }

  async findAll<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    options?: FindAllOptions<TSchema, TTableName>,
  ): Promise<R[]> {
    return this.findAllWhere<R>(undefined, options);
  }

  async findAllAndCount<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    options?: FindAllOptions<TSchema, TTableName>,
  ): Promise<[R[], number]> {
    return this.findAllAndCountWhere<R>(undefined, options);
  }

  async count(options?: CountOptions): Promise<number> {
    return this.countWhere(undefined, options);
  }

  /** The rows matching `where` and the options, in their order and page window. */
  protected async findAllWhere<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindAllOptions<TSchema, TTableName>,
  ): Promise<R[]> {
    const executor = this.getExecutor();
    const condition = conditionOf(this.source, executor, where, options);
    const order = orderClausesOf(this.source, executor, options);
    if (loadsRelations(options?.read)) {
      const config = relationalReadOf(this.source, executor, options?.read);
      return queryDelegateOf<QueryDelegate<R>>(executor, String(this.queryKey)).findMany({
        ...config,
        where: condition,
        orderBy: order,
        limit: options?.limit,
        offset: options?.offset,
      });
    }
    let query = executor
      .select(this.plainSelection(options?.read))
      .from(this.table as PgTable<TableConfig>)
      .where(condition)
      .orderBy(...order)
      .$dynamic();
    if (options?.limit !== undefined) query = query.limit(options.limit);
    if (options?.offset !== undefined) query = query.offset(options.offset);
    return (await query) as unknown as R[];
  }

  /** {@link findAllWhere} and {@link countWhere} over the same `where` and filter, so the total matches the page. */
  protected async findAllAndCountWhere<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindAllOptions<TSchema, TTableName>,
  ): Promise<[R[], number]> {
    return await Promise.all([this.findAllWhere<R>(where, options), this.countWhere(where, options)]);
  }

  /** The first row matching `where`, loaded as the options' `read` names. */
  protected async findOneWhere<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindOneOptions<TSchema, TTableName>,
  ): Promise<R | null> {
    const executor = this.getExecutor();
    const condition = and(where, liveCondition(this.table, options?.softDeleted));
    if (loadsRelations(options?.read)) {
      const config = relationalReadOf(this.source, executor, options?.read);
      const row = await queryDelegateOf<QueryDelegate<R>>(executor, String(this.queryKey)).findFirst({
        ...config,
        where: condition,
      });
      return row ?? null;
    }
    const rows = await executor
      .select(this.plainSelection(options?.read))
      .from(this.table as PgTable<TableConfig>)
      .where(condition)
      .limit(1);
    return (rows[0] as unknown as R) ?? null;
  }

  /**
   * The condition a count under `options` runs: `where`, the options' filter with its `virtual` names decided at `at`
   * against `context`, and the soft-delete condition. It is for an aggregate the base has no method for, such as one
   * grouped count where a count per value would repeat the whole filter, so the aggregate matches the same rows a page
   * read under the same options does.
   */
  protected matchConditionOf(where: SQL | undefined, options?: MatchOptions): SQL | undefined {
    return conditionOf(this.source, this.getExecutor(), where, options);
  }

  /** How many rows match `where` and the options' filter. */
  protected async countWhere(where: SQL | undefined, options?: CountOptions): Promise<number> {
    const result = await this.getExecutor()
      .select({ count: count() })
      .from(this.table as PgTable<TableConfig>)
      .where(conditionOf(this.source, this.getExecutor(), where, options));
    return result[0]?.count ?? 0;
  }

  /** Whether any row matches `where` and the options' filter. */
  protected async existsWhere(where: SQL | undefined, options?: CountOptions): Promise<boolean> {
    const result = await this.getExecutor()
      .select({ value: sql<number>`1` })
      .from(this.table as PgTable<TableConfig>)
      .where(conditionOf(this.source, this.getExecutor(), where, options))
      .limit(1);
    return result.length > 0;
  }

  private plainSelection(read: Read | undefined): Record<string, PgColumn> {
    const columns = getTableColumns(this.table) as Record<string, PgColumn>;
    return plainColumns(columns, primaryKeyFields(this.table), read, String(this.queryKey ?? 'table'));
  }

  async create(data: InferInsertModel<TTable>, options?: CreateOptions<TSchema>): Promise<InferSelectModel<TTable>> {
    const rows = await this.getExecutor(options?.tx).insert(this.table).values(data).returning();
    return rows[0] as unknown as InferSelectModel<TTable>;
  }

  async createMany(
    data: InferInsertModel<TTable>[],
    options?: CreateManyOptions<TSchema>,
  ): Promise<InferSelectModel<TTable>[]> {
    const rows = await this.getExecutor(options?.tx).insert(this.table).values(data).returning();
    return rows as InferSelectModel<TTable>[];
  }

  async updateById(
    id: IdOf<TTable>,
    data: InferUpdateModel<TTable>,
    options?: UpdateOptions<TSchema>,
  ): Promise<InferSelectModel<TTable> | null> {
    return await this.updateWhere(eq(this.idColumn('Update'), id), data, options);
  }

  async deleteById(id: IdOf<TTable>, options?: DeleteOptions<TSchema>): Promise<void> {
    await this.deleteWhere(eq(this.idColumn('Delete'), id), options);
  }

  async deleteAllById(ids: readonly IdOf<TTable>[], options?: DeleteOptions<TSchema>): Promise<void> {
    const column = this.idColumn('Delete all');
    if (ids.length === 0) return;
    await this.deleteWhere(inArray(column, [...ids]), options);
  }

  async softDeleteById(id: IdOf<TTable>, options?: SoftDeleteOptions<TSchema>): Promise<void> {
    await this.softDeleteWhere(eq(this.idColumn('Soft delete'), id), options);
  }

  async softDeleteAllById(ids: readonly IdOf<TTable>[], options?: SoftDeleteOptions<TSchema>): Promise<void> {
    const column = this.idColumn('Soft delete all');
    if (ids.length === 0) return;
    await this.softDeleteWhere(inArray(column, [...ids]), options);
  }

  /** Updates the rows matching `where`, answering the first. */
  protected async updateWhere(
    where: SQL | undefined,
    data: InferUpdateModel<TTable>,
    options?: UpdateOptions<TSchema>,
  ): Promise<InferSelectModel<TTable> | null> {
    // Over a table type still generic here, drizzle types `returning()` as the driver's raw result, which the generic
    // driver leaves `unknown`; what it resolves to is the returned rows.
    const rows = (await this.getExecutor(options?.tx)
      .update(this.table)
      .set(data)
      .where(where)
      .returning()) as InferSelectModel<TTable>[];
    return rows[0] ?? null;
  }

  /** Removes the rows matching `where`. */
  protected async deleteWhere(where: SQL | undefined, options?: DeleteOptions<TSchema>): Promise<void> {
    await this.getExecutor(options?.tx).delete(this.table).where(where);
  }

  /** Marks the rows matching `where` deleted. */
  protected async softDeleteWhere(where: SQL | undefined, options?: SoftDeleteOptions<TSchema>): Promise<void> {
    const columns = getTableColumns(this.table);
    if (!columns.deletedAt) {
      throw new Error('Soft delete is not supported for this table');
    }
    await this.getExecutor(options?.tx)
      .update(this.table)
      .set({ deletedAt: new Date() } as InferUpdateModel<TTable>)
      .where(where);
  }

  /** Sets `field` to null on every row whose `field` holds `value`. */
  protected async nullifyBy(
    field: keyof TTable,
    value: string | number,
    options?: UpdateOptions<TSchema>,
  ): Promise<void> {
    const columns = getTableColumns(this.table);
    const column = columns[field as string];
    if (!column) {
      throw new Error(`Column "${String(field)}" does not exist on this table`);
    }
    await this.getExecutor(options?.tx)
      .update(this.table)
      .set({ [field]: null } as InferUpdateModel<TTable>)
      .where(eq(column as PgColumn, value));
  }
}

/** Whether {@link BaseViewRepository.refresh} rebuilds without locking readers, and in which transaction. */
export type RefreshMaterializedViewOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  concurrently?: boolean;
  tx?: Transaction<TSchema>;
};

/** A column name of a materialized view. */
export type ViewColumnName<ViewTable extends PgMaterializedView> = keyof InferSelectViewModel<ViewTable> & string;

/** A read of one view row: which of its columns load, every one where `read` names none. */
export type FindOneViewOptions<ViewTable extends PgMaterializedView> = {
  read?: { columns?: readonly ViewColumnName<ViewTable>[] };
};

/** A read of many view rows: a read of one, and the filter they match, their order (the key appended) and page window. */
export type FindAllViewOptions<ViewTable extends PgMaterializedView> = FindOneViewOptions<ViewTable> & {
  filter?: readonly FilterNode[];
  orderBy?: readonly OrderEntry<ViewColumnName<ViewTable>>[];
  limit?: number;
  offset?: number;
};

/** A count of view rows: the filter they match. */
export type CountViewOptions = { filter?: readonly FilterNode[] };

/** What every materialized-view repository answers to its callers; no method takes a condition. */
export interface IBaseViewRepository<
  ViewTable extends PgMaterializedView,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
> {
  findAll<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    options?: FindAllViewOptions<ViewTable>,
  ): Promise<R[]>;
  findAllAndCount<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    options?: FindAllViewOptions<ViewTable>,
  ): Promise<[R[], number]>;
  count(options?: CountViewOptions): Promise<number>;
  refresh(options?: RefreshMaterializedViewOptions<TSchema>): Promise<void>;
}

/**
 * A read-only repository over a Postgres materialized view. A view has no `deletedAt` and no relational config, and it
 * is read back with no order of its own, so every order ends on the columns of its unique index.
 */
export abstract class BaseViewRepository<
  ViewTable extends PgMaterializedView,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
> implements IBaseViewRepository<ViewTable, TSchema> {
  /** @param key - the columns of the view's unique index, appended to every order as a table's primary key is */
  constructor(
    protected db: Database<TSchema>,
    protected viewTable: ViewTable,
    protected key: readonly ViewColumnName<ViewTable>[],
  ) {}

  protected getExecutor(tx?: Transaction<TSchema>): Executor<TSchema> {
    const executor = tx ?? this.db;
    if (!executor) throw new Error('Database executor is not available');
    return executor;
  }

  /** The view's selected fields, which a filter and an order resolve against. */
  private get selectable(): Record<string, PgColumn> {
    // drizzle types a view's selection as `ColumnsSelection`, values `unknown`; it is the object its own `select()` reads.
    return getViewSelectedFields(this.viewTable) as unknown as Record<string, PgColumn>;
  }

  private get fields(): FieldContext {
    return {
      columns: this.selectable,
      relationKeys: {},
      virtual: {},
      nulls: {},
      at: new Date(),
      context: undefined,
      caseInsensitiveOperator: true,
    };
  }

  async findAll<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    options?: FindAllViewOptions<ViewTable>,
  ): Promise<R[]> {
    return this.findAllWhere<R>(undefined, options);
  }

  async findAllAndCount<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    options?: FindAllViewOptions<ViewTable>,
  ): Promise<[R[], number]> {
    return this.findAllAndCountWhere<R>(undefined, options);
  }

  async count(options?: CountViewOptions): Promise<number> {
    return this.countWhere(undefined, options);
  }

  /** The view rows matching `where` and the options, in their order and page window. */
  protected async findAllWhere<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    where: SQL | undefined,
    options?: FindAllViewOptions<ViewTable>,
  ): Promise<R[]> {
    let query = this.getExecutor()
      .select(plainColumns(this.selectable, this.key, options?.read, 'view') as SelectedFields)
      .from(this.viewTable as PgMaterializedView)
      .where(and(where, whereOf(this.fields, options?.filter)))
      .orderBy(...orderOf(this.fields, options?.orderBy, this.key))
      .$dynamic();
    if (options?.limit !== undefined) query = query.limit(options.limit);
    if (options?.offset !== undefined) query = query.offset(options.offset);
    return (await query) as unknown as R[];
  }

  /** The first view row matching `where`. */
  protected async findOneWhere<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    where: SQL | undefined,
    options?: FindOneViewOptions<ViewTable>,
  ): Promise<R | null> {
    const rows = await this.getExecutor()
      .select(plainColumns(this.selectable, this.key, options?.read, 'view') as SelectedFields)
      .from(this.viewTable as PgMaterializedView)
      .where(where)
      .limit(1);
    return (rows[0] as unknown as R) ?? null;
  }

  /** {@link findAllWhere} and {@link countWhere} over the same `where` and filter. */
  protected async findAllAndCountWhere<
    R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>,
  >(where: SQL | undefined, options?: FindAllViewOptions<ViewTable>): Promise<[R[], number]> {
    return await Promise.all([this.findAllWhere<R>(where, options), this.countWhere(where, options)]);
  }

  /** How many view rows match `where` and the options' filter. */
  protected async countWhere(where: SQL | undefined, options?: CountViewOptions): Promise<number> {
    const result = await this.getExecutor()
      .select({ count: count() })
      .from(this.viewTable as PgMaterializedView)
      .where(and(where, whereOf(this.fields, options?.filter)));
    return result[0]?.count ?? 0;
  }

  async refresh(options?: RefreshMaterializedViewOptions<TSchema>): Promise<void> {
    const executor = this.getExecutor(options?.tx);
    let exec = executor.refreshMaterializedView(this.viewTable);
    if (options?.concurrently) exec = exec.concurrently();
    await exec.execute();
  }
}
