import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { removeContainer, startContainer } from '../containers/index.js';

/** Pulling the image on a cold machine costs far more than vitest's 5s default timeout. */
export const CONTAINER_TIMEOUT_MS = 180_000;

/** A throwaway Postgres carrying one schema, and the handle that tears its container down. */
export interface DisposablePostgres<TSchema extends Record<string, unknown>> {
  db: NodePgDatabase<TSchema>;
  /**
   * The address this container answers on, for a caller the client cannot serve: a worker suite
   * reaches its database through a Hyperdrive binding, and what a test pool overrides is the URL.
   */
  connectionString: string;
  stop(): Promise<void>;
}

/**
 * Starts a Postgres container, creates `schema` inside it, and returns a client typed against it
 * plus the address it dialled.
 * @param schema - the drizzle tables and relations to create; the module namespace of a schema barrel.
 * @param image - the Postgres image to run. It carries no default because only the caller knows which
 * engine its own deployment runs: a default would let a forgotten argument run a whole suite against
 * another major, passing, and reading afterwards like the engine that caller chose.
 */
export async function startDisposablePostgres<TSchema extends Record<string, unknown>>(
  schema: TSchema,
  image: string,
): Promise<DisposablePostgres<TSchema>> {
  const container = await startContainer(new PostgreSqlContainer(image));
  const connectionString = container.getConnectionUri();
  const pool = new Pool({ connectionString });
  pool.on('connect', (client) => client.on('notice', reportNotice));
  // Applied statement by statement rather than through drizzle-kit's pushSchema, which swallows its
  // failure into a spinner and calls process.exit(1) (drizzle-kit@0.31.10).
  for (const statement of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))) {
    await pool.query(statement);
  }
  return {
    db: drizzle(pool, { schema }),
    connectionString,
    async stop(): Promise<void> {
      await pool.end();
      await removeContainer(container);
    },
  };
}

/** The fields of a server notice this file reads; `pg` hands its listener `pg-protocol`'s `NoticeMessage`. */
type ServerNotice = { severity?: string; code?: string; message?: string };

/**
 * Prints a server WARNING as one line and drops every lower severity. A full-text search for a stop
 * word alone raises two NOTICEs per statement, so printing every notice lets a suite's real failure
 * scroll past between them.
 */
function reportNotice(notice: ServerNotice): void {
  if (notice.severity === 'WARNING') console.warn(`postgres ${notice.code}: ${notice.message}`);
}
