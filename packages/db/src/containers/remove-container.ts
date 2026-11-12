import { createRequire } from 'node:module';

/** One container as testcontainers' runtime client hands it out, reduced to the forced remove. */
interface RuntimeContainer {
  remove(options: { force: boolean; v: boolean }): Promise<unknown>;
}

/** The part of testcontainers' runtime client a forced remove reaches. */
interface ContainerRuntime {
  container: {
    getById(id: string): RuntimeContainer;
    fetchByLabel(name: string, value: string): Promise<RuntimeContainer | undefined>;
  };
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
 * Removes, forced and with its volumes, the container carrying the label `name` set to `value`, and does
 * nothing when the daemon knows none. It reaches a container whose `start()` threw, which hands back no
 * id: the label is the only way left to name it.
 * @param name - the label's key.
 * @param value - a value only that one container carries; the first container found with it is removed.
 */
export async function removeContainerByLabel(name: string, value: string): Promise<void> {
  const runtime = await containerRuntime();
  await (await runtime.container.fetchByLabel(name, value))?.remove({ force: true, v: true });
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
