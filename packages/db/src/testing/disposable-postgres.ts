import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { removeContainer } from '../containers/index.js';

/** Pulling the image on a cold machine costs far more than vitest's 5s default timeout. */
export const CONTAINER_TIMEOUT_MS = 180_000;

/** A throwaway Postgres carrying one schema, and the handle that tears its container down. */
export interface DisposablePostgres<TSchema extends Record<string, unknown>> {
  db: PostgresJsDatabase<TSchema>;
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
  const container = await new PostgreSqlContainer(image).start();
  const connectionString = container.getConnectionUri();
  const client = postgres(connectionString, { onnotice: reportNotice });
  // Applied statement by statement rather than through drizzle-kit's pushSchema, which swallows its
  // failure into a spinner and calls process.exit(1) (drizzle-kit@0.31.10).
  for (const statement of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))) {
    await client.unsafe(statement);
  }
  return {
    db: drizzle(client, { schema }),
    connectionString,
    async stop(): Promise<void> {
      await client.end();
      await removeContainer(container);
    },
  };
}

/**
 * Prints a server WARNING as one line and drops every lower severity. Left to its default, postgres.js
 * prints each notice as a raw object, and a full-text search for a stop word alone raises two per
 * statement, so a suite's real failure scrolls past between them.
 */
function reportNotice(notice: postgres.Notice): void {
  if (notice.severity === 'WARNING') console.warn(`postgres ${notice.code}: ${notice.message}`);
}
