import { createRequire } from 'node:module';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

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
      // One forced remove, which the daemon carries out as a kill and a removal together. The container's
      // own stop sends a stop and then a remove, and on a loaded host that remove answered 409 "container is
      // running", failing a suite whose every case had passed (testcontainers@12.1.0, Docker Desktop 29).
      const runtime = await containerRuntime();
      await runtime.container.getById(container.getId()).remove({ force: true, v: true });
    },
  };
}

/** The part of testcontainers' runtime client a forced remove reaches. */
interface ContainerRuntime {
  container: { getById(id: string): { remove(options: { force: boolean; v: boolean }): Promise<unknown> } };
}

/**
 * The runtime client of the testcontainers that `@testcontainers/postgresql` itself runs on. It is
 * resolved from that package rather than declared here, so a consumer installs nothing beyond the peer it
 * already has, and the client is the one the container was started through.
 */
function containerRuntime(): Promise<ContainerRuntime> {
  const fromPostgres = createRequire(createRequire(import.meta.url).resolve('@testcontainers/postgresql'));
  const { getContainerRuntimeClient } = fromPostgres('testcontainers') as {
    getContainerRuntimeClient(): Promise<ContainerRuntime>;
  };
  return getContainerRuntimeClient();
}

/**
 * Prints a server WARNING as one line and drops every lower severity. Left to its default, postgres.js
 * prints each notice as a raw object, and a full-text search for a stop word alone raises two per
 * statement, so a suite's real failure scrolls past between them.
 */
function reportNotice(notice: postgres.Notice): void {
  if (notice.severity === 'WARNING') console.warn(`postgres ${notice.code}: ${notice.message}`);
}
