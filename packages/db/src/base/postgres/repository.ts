import type {
  DBQueryConfig,
  ExtractTablesWithRelations,
  InferInsertModel,
  InferSelectViewModel,
  SQL} from 'drizzle-orm';
import {
  and,
  count,
  eq,
  getTableColumns,
  getViewSelectedFields,
  isNull,
  sql,
  type InferSelectModel,
} from 'drizzle-orm';
import type { PgColumn, PgTable, PgTransaction, SelectedFields, TableConfig } from 'drizzle-orm/pg-core';
import type { SortField } from '@zeroxsolutions/query';
import { resolveRelationalRead, selectedColumns, type TableQuery } from '../../utils/index.js';
import { type PgMaterializedView } from 'drizzle-orm/pg-core';
import type { PostgresJsDatabase, PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js';
import { buildOrderBy, DEFAULT_OFFSET, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../utils/index.js';
import { totalOrder } from '../../utils/total-order.js';

/** The tables-with-relations view a drizzle schema expands into, for typing relational queries. */
export type RelationalSchema<TSchema extends Record<string, unknown>> = ExtractTablesWithRelations<TSchema>;

/** A `postgres-js` transaction handle bound to a full schema and its relations. */
export type Transaction<TFullSchema extends Record<string, unknown> = Record<string, unknown>> = PgTransaction<
  PostgresJsQueryResultHKT,
  TFullSchema,
  ExtractTablesWithRelations<TFullSchema>
>;
/** Whatever runs a given query: a standalone database connection, or an open transaction. */
export type Executor<TFullSchema extends Record<string, unknown> = Record<string, unknown>> =
  | PostgresJsDatabase<TFullSchema>
  | Transaction<TFullSchema>;

/** Paging, soft-delete visibility, relation-loading, and ordering controls for {@link BaseRepository.findAll}. */
export type FindAllOptions<
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> = {
  tx?: Transaction<TSchema>;
  limit?: number;
  offset?: number;
  softDeleted?: boolean;
  /** Root columns loaded on top of the root fieldset, for what the caller computes from; it never narrows the row. */
  columns?: DBQueryConfig<'many', true, RelationalSchema<TSchema>, RelationalSchema<TSchema>[TTableName]>['columns'];
  /** A relational config spelled out; where it names a relation `include` reaches too, this one wins. */
  with?: DBQueryConfig<'many', true, RelationalSchema<TSchema>, RelationalSchema<TSchema>[TTableName]>['with'];
  sort?: SortField[];
} & TableQuery<TSchema, TTableName>;

/** Query controls for {@link BaseRepository.findAllAndCount}: {@link FindAllOptions} unchanged. */
export type FindAllAndCountOptions<
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> = FindAllOptions<TSchema, TTableName>;

/**
 * A single-resource read: transaction, soft-delete visibility and relation loading, with no page
 * window and no `sort`. Ordering a `where` that matches several rows is `findAll(where, { limit: 1, sort })`.
 */
export type FindOneOptions<
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> = {
  tx?: Transaction<TSchema>;
  softDeleted?: boolean;
  /** Root columns loaded on top of the root fieldset, for what the caller computes from; it never narrows the row. */
  columns?: DBQueryConfig<'one', true, RelationalSchema<TSchema>, RelationalSchema<TSchema>[TTableName]>['columns'];
  /** A relational config spelled out; where it names a relation `include` reaches too, this one wins. */
  with?: DBQueryConfig<'one', true, RelationalSchema<TSchema>, RelationalSchema<TSchema>[TTableName]>['with'];
} & TableQuery<TSchema, TTableName>;

/** Transaction context to enlist a single-row {@link BaseRepository.create} into. */
export type CreateOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

/** Transaction context to enlist a bulk {@link BaseRepository.createMany} into. */
export type CreateManyOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

/** Transaction context shared by {@link BaseRepository.update} and {@link BaseRepository.updateById}. */
export type UpdateOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

/** Transaction context shared by {@link BaseRepository.delete} and {@link BaseRepository.deleteById}. */
export type DeleteOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

/** Transaction context, and whether tombstoned rows are tallied by {@link BaseRepository.count}. */
export type CountOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
  softDeleted?: boolean;
};

/** Transaction context, and whether tombstoned rows count by {@link BaseRepository.exists}. */
export type ExistsOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
  softDeleted?: boolean;
};

/** Transaction context shared by {@link BaseRepository.softDelete} and {@link BaseRepository.softDeleteById}. */
export type SoftDeleteOptions<TSchema extends Record<string, unknown> = Record<string, unknown>> = {
  tx?: Transaction<TSchema>;
};

type InferUpdateModel<TTable extends PgTable<TableConfig>> = Partial<{
  [Key in keyof TTable['$inferInsert']]: TTable['$inferInsert'][Key] | SQL | undefined;
}>;

/** The table's own id as its column declares it - branded where the table tagged it, `string | number` where the table has no id column. */
export type IdOf<TTable extends PgTable<TableConfig>> = InferSelectModel<TTable> extends { id: infer TId }
  ? TId
  : string | number;

/** The CRUD, pagination, soft-delete, and relation-loading contract every table repository fulfils. */
export interface IBaseRepository<
  TTable extends PgTable<TableConfig>,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> {
  findAll<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindAllOptions<TSchema, TTableName>,
  ): Promise<R[]>;
  findAllAndCount<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindAllAndCountOptions<TSchema, TTableName>,
  ): Promise<[R[], number]>;
  findOne<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindOneOptions<TSchema, TTableName>,
  ): Promise<R | null>;
  findOneById<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    id: IdOf<TTable>,
    options?: FindOneOptions<TSchema, TTableName>,
  ): Promise<R | null>;
  create(data: InferInsertModel<TTable>, options?: CreateOptions<TSchema>): Promise<InferSelectModel<TTable>>;
  createMany(
    data: InferInsertModel<TTable>[],
    options?: CreateManyOptions<TSchema>,
  ): Promise<InferSelectModel<TTable>[]>;
  update(
    where: SQL | undefined,
    data: InferUpdateModel<TTable>,
    options?: UpdateOptions<TSchema>,
  ): Promise<InferSelectModel<TTable> | null>;
  updateById(
    id: IdOf<TTable>,
    data: InferUpdateModel<TTable>,
    options?: UpdateOptions<TSchema>,
  ): Promise<InferSelectModel<TTable> | null>;
  delete(where: SQL | undefined, options?: DeleteOptions<TSchema>): Promise<void>;
  deleteById(id: IdOf<TTable>, options?: DeleteOptions<TSchema>): Promise<void>;
  count(where: SQL | undefined, options?: CountOptions<TSchema>): Promise<number>;
  exists(where: SQL | undefined, options?: ExistsOptions<TSchema>): Promise<boolean>;
  softDelete(where: SQL | undefined, options?: SoftDeleteOptions<TSchema>): Promise<void>;
  softDeleteById(id: IdOf<TTable>, options?: SoftDeleteOptions<TSchema>): Promise<void>;
  nullifyBy(field: keyof TTable, value: string | number, options?: UpdateOptions<TSchema>): Promise<void>;
}

/** A Postgres repository over `TTable` with CRUD, pagination, soft-delete, and relation loading. */
export abstract class BaseRepository<
  TTable extends PgTable<TableConfig>,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
  TTableName extends keyof RelationalSchema<TSchema> = keyof RelationalSchema<TSchema>,
> implements IBaseRepository<TTable, TSchema, TTableName>
{
  /** @param queryKey - omitted: `findAll`/`findOne` throw if called with `with` or `include`, and a fieldset names no relation. */
  constructor(
    protected db: PostgresJsDatabase<TSchema>,
    protected table: TTable,
    protected queryKey?: Extract<TTableName, string>,
  ) {}

  protected getExecutor(tx?: Transaction<TSchema>): Executor<TSchema> {
    const executor = tx ?? this.db;
    if (!executor) throw new Error('Database executor is not available');
    return executor;
  }

  async findAll<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindAllOptions<TSchema, TTableName>,
  ): Promise<R[]> {
    const columns = getTableColumns(this.table);
    const limit = Math.min(options?.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    const offset = options?.offset ?? DEFAULT_OFFSET;
    let _where: SQL | undefined = where;
    if (!options?.softDeleted && columns.deletedAt) _where = and(where, isNull(columns.deletedAt));
    const executor = this.getExecutor(options?.tx);
    const read = resolveRelationalRead(executor, this.queryKey, this.table, options);
    // The key after the caller's sort: rows that tie on it have no order of their own, and two pages
    // cut from two orders of the same rows repeat one and skip another.
    const orderClauses = buildOrderBy(this.table, totalOrder(this.table, options?.sort));
    if (read.with) {
      if (!this.queryKey) throw new Error('queryKey must be provided to use the "with" option.');
      type QueryDelegate = {
        findMany: (config: {
          where?: SQL | undefined;
          limit?: number | undefined;
          offset?: number | undefined;
          columns?: Record<string, true> | undefined;
          with?: Record<string, unknown>;
          orderBy?: SQL[] | SQL | undefined;
        }) => Promise<R[]>;
      };
      const queries = executor.query as unknown as Record<string, QueryDelegate>;
      const safeQueryKey = String(this.queryKey);
      const queryDelegate = queries[safeQueryKey];
      if (!queryDelegate) throw new Error(`Invalid queryKey: ${safeQueryKey}`);
      return await queryDelegate.findMany({
        where: _where,
        limit,
        offset,
        columns: read.columns,
        with: read.with,
        orderBy: orderClauses,
      });
    }
    const rows = await executor
      .select(selectedColumns<Record<string, PgColumn>>(columns, read.columns))
      .from(this.table as PgTable<TableConfig>)
      .limit(limit)
      .offset(offset)
      .where(_where)
      .orderBy(...orderClauses);
    return rows as unknown as R[];
  }

  async findAllAndCount<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindAllAndCountOptions<TSchema, TTableName>,
  ): Promise<[R[], number]> {
    return await Promise.all([this.findAll<R>(where, options), this.count(where, options)]);
  }

  async findOne<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    where: SQL | undefined,
    options?: FindOneOptions<TSchema, TTableName>,
  ): Promise<R | null> {
    const columns = getTableColumns(this.table);
    let _where: SQL | undefined = where;
    if (!options?.softDeleted && columns.deletedAt) _where = and(where, isNull(columns.deletedAt));
    const executor = this.getExecutor(options?.tx);
    const read = resolveRelationalRead(executor, this.queryKey, this.table, options);
    if (read.with) {
      if (!this.queryKey) throw new Error('queryKey must be provided to use the "with" option.');
      type QueryDelegate = {
        findFirst: (config: {
          where?: SQL | undefined;
          columns?: Record<string, true> | undefined;
          with?: Record<string, unknown>;
        }) => Promise<R | undefined>;
      };
      const queries = executor.query as unknown as Record<string, QueryDelegate>;
      const safeQueryKey = String(this.queryKey);
      const queryDelegate = queries[safeQueryKey];
      if (!queryDelegate) throw new Error(`Invalid queryKey: ${safeQueryKey}`);
      const result = await queryDelegate.findFirst({
        where: _where,
        columns: read.columns,
        with: read.with,
      });
      return result ?? null;
    }
    const rows = await executor
      .select(selectedColumns<Record<string, PgColumn>>(columns, read.columns))
      .from(this.table as PgTable<TableConfig>)
      .where(_where)
      .limit(1);
    return (rows[0] as unknown as R) ?? null;
  }

  async findOneById<R extends Partial<InferSelectModel<TTable>> = InferSelectModel<TTable>>(
    id: IdOf<TTable>,
    options?: FindOneOptions<TSchema, TTableName>,
  ): Promise<R | null> {
    const columns = getTableColumns(this.table);
    if (!columns.id) {
      throw new Error('Find one by id is not supported for this table');
    }
    return this.findOne<R>(eq(columns.id as PgColumn, id), options);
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

  async update(
    where: SQL | undefined,
    data: InferUpdateModel<TTable>,
    options?: UpdateOptions<TSchema>,
  ): Promise<InferSelectModel<TTable> | null> {
    const rows = await this.getExecutor(options?.tx).update(this.table).set(data).where(where).returning();
    return rows[0] as InferSelectModel<TTable> | null;
  }

  async updateById(
    id: IdOf<TTable>,
    data: InferUpdateModel<TTable>,
    options?: UpdateOptions<TSchema>,
  ): Promise<InferSelectModel<TTable> | null> {
    const columns = getTableColumns(this.table);
    if (!columns.id) {
      throw new Error('Update by id is not supported for this table');
    }
    return await this.update(eq(columns.id as PgColumn, id), data, options);
  }

  async delete(where: SQL | undefined, options?: DeleteOptions<TSchema>): Promise<void> {
    await this.getExecutor(options?.tx).delete(this.table).where(where);
  }

  async deleteById(id: IdOf<TTable>, options?: DeleteOptions<TSchema>): Promise<void> {
    const columns = getTableColumns(this.table);
    if (!columns.id) {
      throw new Error('Delete by id is not supported for this table');
    }
    await this.delete(eq(columns.id as PgColumn, id), options);
  }

  async count(where: SQL | undefined, options?: CountOptions<TSchema>): Promise<number> {
    const columns = getTableColumns(this.table);
    const executor = this.getExecutor(options?.tx);
    let _where: SQL | undefined = where;
    if (!options?.softDeleted && columns.deletedAt) _where = and(where, isNull(columns.deletedAt));
    const result = await executor
      .select({ count: count() })
      .from(this.table as PgTable<TableConfig>)
      .where(_where);
    return result[0]?.count ?? 0;
  }

  async exists(where: SQL | undefined, options?: ExistsOptions<TSchema>): Promise<boolean> {
    const columns = getTableColumns(this.table);
    const executor = this.getExecutor(options?.tx);
    let _where: SQL | undefined = where;
    if (!options?.softDeleted && columns.deletedAt) _where = and(where, isNull(columns.deletedAt));
    const result = await executor
      .select({ value: sql<number>`1` })
      .from(this.table as PgTable<TableConfig>)
      .where(_where)
      .limit(1);
    return result.length > 0;
  }

  async softDelete(where: SQL | undefined, options?: SoftDeleteOptions<TSchema>): Promise<void> {
    const columns = getTableColumns(this.table);
    if (!columns.deletedAt) {
      throw new Error('Soft delete is not supported for this table');
    }
    await this.getExecutor(options?.tx)
      .update(this.table)
      .set({ deletedAt: new Date() } as InferUpdateModel<TTable>)
      .where(where);
  }

  async softDeleteById(id: IdOf<TTable>, options?: SoftDeleteOptions<TSchema>): Promise<void> {
    const columns = getTableColumns(this.table);
    if (!columns.id || !columns.deletedAt) {
      throw new Error('Soft delete by id is not supported for this table');
    }
    await this.softDelete(eq(columns.id as PgColumn, id), options);
  }

  async nullifyBy(field: keyof TTable, value: string | number, options?: UpdateOptions<TSchema>): Promise<void> {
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

/** A fieldset keyed by the view's name, holding its selected column names. */
export type ViewFields<ViewTable extends PgMaterializedView> = {
  [Name in ViewTable['_']['name']]?: readonly (keyof InferSelectViewModel<ViewTable> & string)[];
};

/** A page of a materialized view: transaction, page window and the view's fieldset. */
export type FindAllViewOptions<
  ViewTable extends PgMaterializedView,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
> = {
  tx?: Transaction<TSchema>;
  limit?: number;
  offset?: number;
  /** Those columns and the view's key where the view's name is given one; every column where it is not. */
  fields?: ViewFields<ViewTable>;
};

/** One row of a materialized view: transaction and the view's fieldset. */
export type FindOneViewOptions<
  ViewTable extends PgMaterializedView,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
> = Omit<FindAllViewOptions<ViewTable, TSchema>, 'limit' | 'offset'>;

/** The read-and-refresh contract a materialized-view repository fulfils. */
export interface IBaseViewRepository<
  ViewTable extends PgMaterializedView,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
> {
  findAll<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    where: SQL | undefined,
    options?: FindAllViewOptions<ViewTable, TSchema>,
  ): Promise<R[]>;
  findOne<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    where: SQL | undefined,
    options?: FindOneViewOptions<ViewTable, TSchema>,
  ): Promise<R | null>;
  findAllAndCount<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    where: SQL | undefined,
    options?: FindAllViewOptions<ViewTable, TSchema>,
  ): Promise<[R[], number]>;
  count(where: SQL | undefined, options?: CountOptions<TSchema>): Promise<number>;
  refresh(options?: RefreshMaterializedViewOptions<TSchema>): Promise<void>;
}

/**
 * A read-only repository over a Postgres materialized view, with paginated reads and a refresh. A view has no
 * `deletedAt` and no relational config, and its order is the one its own definition states.
 */
export abstract class BaseViewRepository<
  ViewTable extends PgMaterializedView,
  TSchema extends Record<string, unknown> = Record<string, unknown>,
> implements IBaseViewRepository<ViewTable, TSchema>
{
  constructor(
    protected db: PostgresJsDatabase<TSchema>,
    protected viewTable: ViewTable,
  ) {}

  protected getExecutor(tx?: Transaction<TSchema>): Executor<TSchema> {
    const executor = tx ?? this.db;
    if (!executor) throw new Error('Database executor is not available');
    return executor;
  }

  /** The view's selected fields, narrowed to the fieldset `options` gives it. */
  protected selectedFields(options: FindOneViewOptions<ViewTable, TSchema> | undefined): SelectedFields {
    const read = resolveRelationalRead(undefined, undefined, this.viewTable, { fields: options?.fields });
    // drizzle types a view's selection as `ColumnsSelection`, values `unknown`; it is the object its own `select()` reads.
    return selectedColumns(getViewSelectedFields(this.viewTable) as SelectedFields, read.columns);
  }

  async findAll<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    where: SQL | undefined,
    options?: FindAllViewOptions<ViewTable, TSchema>,
  ): Promise<R[]> {
    const limit = Math.min(options?.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    const executor = this.getExecutor(options?.tx);
    return (await executor
      .select(this.selectedFields(options))
      .from(this.viewTable as PgMaterializedView)
      .limit(limit)
      .offset(options?.offset ?? DEFAULT_OFFSET)
      .where(where)) as unknown as R[];
  }

  async findOne<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    where: SQL | undefined,
    options?: FindOneViewOptions<ViewTable, TSchema>,
  ): Promise<R | null> {
    const executor = this.getExecutor(options?.tx);
    const rows = await executor
      .select(this.selectedFields(options))
      .from(this.viewTable as PgMaterializedView)
      .where(where)
      .limit(1);
    return (rows[0] as unknown as R) ?? null;
  }

  async findAllAndCount<R extends Partial<InferSelectViewModel<ViewTable>> = InferSelectViewModel<ViewTable>>(
    where: SQL | undefined,
    options?: FindAllViewOptions<ViewTable, TSchema>,
  ): Promise<[R[], number]> {
    return await Promise.all([this.findAll<R>(where, options), this.count(where, options)]);
  }

  async count(where: SQL | undefined, options?: CountOptions<TSchema>): Promise<number> {
    const executor = this.getExecutor(options?.tx);
    const result = await executor
      .select({ count: count() })
      .from(this.viewTable as PgMaterializedView)
      .where(where);
    return result[0]?.count ?? 0;
  }

  async refresh(options?: RefreshMaterializedViewOptions<TSchema>): Promise<void> {
    const executor = this.getExecutor(options?.tx);
    let exec = executor.refreshMaterializedView(this.viewTable);
    if (options?.concurrently) exec = exec.concurrently();
    await exec.execute();
  }
}
