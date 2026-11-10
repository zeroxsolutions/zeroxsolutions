/**
 * The two write conflicts an aggregate repository's save can meet on Postgres, and how the handler that ran it tells
 * them apart: a root saved from a snapshot another write has moved past, and a value a unique index already holds.
 *
 * Postgres runs the save inside the unit of work's transaction, so a root's version is checked by the update itself
 * and a statement that matched no row throws, which rolls the transaction back with the events beside it. Above READ
 * COMMITTED the same race fails the statement with SQLSTATE `40001` instead, and that has its own reader.
 */
import { and, eq, getTableName, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type { PgColumn, PgDatabase, PgQueryResultHKT, PgTable, PgUpdateSetSource } from 'drizzle-orm/pg-core';

/** An aggregate root's table: it carries the id the root is saved by and the version a save checks. */
export type PgVersionedTable = PgTable & { id: PgColumn; version: PgColumn };

/** Whatever runs a versioned write: a node-postgres or postgres-js database, or a transaction of either. */
export type PgExecutor = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;

/** The error {@link updateAtVersion} and {@link deleteAtVersion} throw when no row held the id at the version. */
export class StaleRootWrite extends Error {
  /**
   * @param table - the name of the root's table
   * @param id - the id of the root that was written
   */
  constructor(
    readonly table: string,
    readonly id: string,
  ) {
    super('The root was saved at another version since it was loaded');
    this.name = 'StaleRootWrite';
  }
}

/**
 * Saves an existing root: updates it only where the store still holds `version`, moving the version on, and throws
 * {@link StaleRootWrite} when no row matched, whether another write moved the version or deleted the row.
 *
 * @param tx - the database or transaction the write runs on; a transaction rolls the events beside it back
 * @param table - the root's table
 * @param root - the root's id, the version it was loaded at and the columns it owns
 * @param root.version - the version the root was loaded at
 * @param root.set - the columns the root owns; a `version` in it is overridden by the move to the next version
 * @throws StaleRootWrite when the store no longer holds the root at `version`
 */
export async function updateAtVersion<T extends PgVersionedTable>(
  tx: PgExecutor,
  table: T,
  root: { id: string; version: number; set: PgUpdateSetSource<T> },
): Promise<void> {
  const saved = await tx
    .update(table)
    .set({ ...root.set, version: sql`${table.version} + 1` })
    .where(and(eq(table.id, root.id), eq(table.version, root.version)))
    .returning({ id: table.id });
  if (saved.length === 0) throw new StaleRootWrite(getTableName(table), root.id);
}

/**
 * Deletes an existing root only where the store still holds `version`, and throws {@link StaleRootWrite} when no row
 * matched, so a root another write moved past is never deleted unseen.
 *
 * @param tx - the database or transaction the write runs on
 * @param table - the root's table
 * @param root - the root's id and the version it was loaded at
 * @param root.version - the version the root was loaded at
 * @throws StaleRootWrite when the store no longer holds the root at `version`
 */
export async function deleteAtVersion<T extends PgVersionedTable>(
  tx: PgExecutor,
  table: T,
  root: { id: string; version: number },
): Promise<void> {
  const deleted = await tx
    .delete(table)
    .where(and(eq(table.id, root.id), eq(table.version, root.version)))
    .returning({ id: table.id });
  if (deleted.length === 0) throw new StaleRootWrite(getTableName(table), root.id);
}

/** `error` and every cause under it, since drizzle wraps the driver's error. */
function causesOf(error: unknown): unknown[] {
  const causes: unknown[] = [];
  const seen = new Set<unknown>();
  for (let at = error; at instanceof Error && !seen.has(at); at = at.cause) {
    seen.add(at);
    causes.push(at);
  }
  return causes;
}

/** The field `name` of `error` when it is a string. */
function fieldOf(error: unknown, name: string): string | undefined {
  if (typeof error !== 'object' || error === null || !(name in error)) return undefined;
  const value: unknown = Reflect.get(error, name);
  return typeof value === 'string' ? value : undefined;
}

/** Whether `error` is a {@link StaleRootWrite} for `table`, wrapped or not. */
export function isStaleRootWrite(error: unknown, table: PgVersionedTable): boolean {
  const name = getTableName(table);
  return causesOf(error).some((cause) => cause instanceof StaleRootWrite && cause.table === name);
}

/**
 * Whether `error` is Postgres failing a statement of a transaction above READ COMMITTED, SQLSTATE `40001`, as a
 * second writer of a row does under REPEATABLE READ or SERIALIZABLE. The unit of work is to be run again.
 */
export function isSerializationFailure(error: unknown): boolean {
  return causesOf(error).some((cause) => fieldOf(cause, 'code') === '40001');
}

/** Postgres cuts an identifier to at most 63 bytes, at a character boundary, so a longer constraint name is stored cut. */
function storedName(name: string): string {
  const bytes = new TextEncoder().encode(name);
  if (bytes.length <= 63) return name;
  let end = 63;
  while (end > 0 && ((bytes[end] ?? 0) & 0b1100_0000) === 0b1000_0000) end--;
  return new TextDecoder().decode(bytes.subarray(0, end));
}

/** The names Postgres gives the unique constraints and unique indexes of `table` that cover `column`. */
function uniqueNamesCovering(table: PgTable, column: PgColumn): string[] {
  const config = getTableConfig(table);
  const names: string[] = [];
  for (const own of config.columns) {
    if (own.name !== column.name) continue;
    if (own.isUnique && own.uniqueName !== undefined) names.push(own.uniqueName);
    if (own.primary) names.push(`${config.name}_pkey`);
  }
  for (const constraint of config.uniqueConstraints) {
    const name = constraint.getName();
    if (name !== undefined && constraint.columns.some((member) => member.name === column.name)) names.push(name);
  }
  for (const key of config.primaryKeys) {
    if (key.columns.some((member) => member.name === column.name)) names.push(key.getName());
  }
  for (const index of config.indexes) {
    const { name, unique, columns } = index.config;
    if (!unique) continue;
    const members = columns.flatMap((member) => ('name' in member && member.name !== undefined ? [member.name] : []));
    if (!members.includes(column.name)) continue;
    // drizzle-kit names an unnamed index this way, and only when every member is a column.
    if (name !== undefined) names.push(name);
    else if (members.length === columns.length) names.push(`${config.name}_${members.join('_')}_index`);
  }
  return names.map(storedName);
}

/**
 * Whether `error` is a unique index or key of `table` refusing a value in `column` that another row holds, SQLSTATE
 * `23505`. A composite index covers every member, so each member answers true; a column whose name another column's
 * name prefixes is told apart from it, because the constraint is found by its own name and never by a prefix.
 *
 * The constraint's name is read from `constraint` (node-postgres) or `constraint_name` (postgres-js) and matched to
 * the unique constraints, unique indexes and keys `table` declares, so an index created outside the table
 * definition is not recognised. An unnamed unique index is matched under the name drizzle-kit gives it, and one with
 * an expression member is not recognised unless it is named.
 */
export function isUniqueViolation(error: unknown, table: PgTable, column: PgColumn): boolean {
  const names = uniqueNamesCovering(table, column);
  return causesOf(error).some((cause) => {
    if (fieldOf(cause, 'code') !== '23505') return false;
    const raised = fieldOf(cause, 'table') ?? fieldOf(cause, 'table_name');
    if (raised !== undefined && raised !== getTableName(table)) return false;

    const constraint = fieldOf(cause, 'constraint') ?? fieldOf(cause, 'constraint_name');
    return constraint !== undefined && names.includes(constraint);
  });
}
