import { createRequire } from 'node:module';

/** The part of testcontainers' runtime client a forced remove reaches. */
interface ContainerRuntime {
  container: { getById(id: string): { remove(options: { force: boolean; v: boolean }): Promise<unknown> } };
}

/**
 * Removes `container` and its volumes in one forced call, which the daemon carries out as a kill and a
 * removal together. The container's own stop sends a stop and then a remove, and on a loaded host that
 * remove answered 409 "container is running", failing a suite whose every case had passed
 * (testcontainers@12.1.0, Docker Desktop 29).
 * @param container - a container started through `@testcontainers/postgresql`.
 * @throws whatever the daemon answers, including that it knows no such container, so a second teardown
 * of the same container shows.
 */
export async function removeContainer(container: { getId(): string }): Promise<void> {
  const runtime = await containerRuntime();
  await runtime.container.getById(container.getId()).remove({ force: true, v: true });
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
