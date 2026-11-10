import { createRequire } from 'node:module';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { CONTAINER_TIMEOUT_MS } from '../testing/index.js';
import { POSTGRES_IMAGE } from '../testing/postgres-image.js';
import { removeContainer } from './remove-container.js';

/** Asks the daemon the container was started through for `id`, which rejects once it no longer knows it. */
async function inspect(id: string): Promise<unknown> {
  const fromPostgres = createRequire(createRequire(import.meta.url).resolve('@testcontainers/postgresql'));
  const { getContainerRuntimeClient } = fromPostgres('testcontainers') as {
    getContainerRuntimeClient(): Promise<{ container: { getById(id: string): { inspect(): Promise<unknown> } } }>;
  };
  return (await getContainerRuntimeClient()).container.getById(id).inspect();
}

describe('removeContainer', () => {
  it(
    'removes a running container in one call, so the daemon no longer knows it',
    async () => {
      const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();

      await removeContainer(container);

      await expect(inspect(container.getId())).rejects.toThrow('no such container');
    },
    CONTAINER_TIMEOUT_MS,
  );

  it(
    'rejects for a container that is already gone, so a second teardown is not swallowed',
    async () => {
      const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
      await removeContainer(container);

      await expect(removeContainer(container)).rejects.toThrow('no such container');
    },
    CONTAINER_TIMEOUT_MS,
  );
});
