import { randomUUID } from 'node:crypto';
import { removeContainerByLabel } from './remove-container.js';

/**
 * A container builder `startContainer` can start, such as `PostgreSqlContainer` or `GenericContainer`.
 * `start()` is called once per attempt on the same builder, so it must start a fresh container each time.
 */
export interface StartableContainer<TStarted> {
  withLabels(labels: Record<string, string>): unknown;
  start(): Promise<TStarted>;
}

/** How `startContainer` retries. */
export interface StartContainerOptions {
  /** How many times `start()` is called in all before the last error is thrown; 3 when omitted. */
  attempts?: number;
}

/** Removes the container carrying the label `name` set to `value`, if the daemon knows one. */
export type RemoveContainerByLabel = (name: string, value: string) => Promise<void>;

/** The label naming one attempt's container, which a failed `start()` gives back no other way. */
export const START_ATTEMPT_LABEL = 'com.zeroxsolutions.db.start-attempt';

const DEFAULT_ATTEMPTS = 3;

/**
 * testcontainers waits a fixed 10s for the daemon to report a started container's ports bound, and
 * `withStartupTimeout` does not reach that wait (testcontainers' `inspectContainerUntilPortsExposed`).
 * It throws a plain `Error`, so its message is the only thing that tells it apart.
 */
const PORT_BIND_TIMEOUT = /^Timed out after \d+ms while waiting for container ports to be bound to the host$/;

/**
 * Starts `container`, and starts it again when testcontainers gives up waiting for its ports to be
 * bound, which a loaded host does without anything being wrong with the container. Each attempt that
 * times out has its half-started container removed, volumes included, before the next one.
 *
 * Each attempt labels the container with a value of its own, so a builder set to `withReuse()` never
 * finds a container to reuse.
 * @param container - the builder to start; it is labelled and started again on each attempt.
 * @param options - `attempts`, the number of starts in all, 3 when omitted.
 * @returns what `container.start()` resolved to on the attempt that succeeded.
 * @throws any other error from `start()` at once, without a retry; the last port-bind timeout once
 * `attempts` starts have timed out; or whatever the daemon answers when a failed container's removal
 * fails.
 */
export function startContainer<TStarted>(
  container: StartableContainer<TStarted>,
  options: StartContainerOptions = {},
): Promise<TStarted> {
  return startContainerRemovingWith(container, options, removeContainerByLabel);
}

/** `startContainer` with the removal of a failed attempt's container handed in. */
export async function startContainerRemovingWith<TStarted>(
  container: StartableContainer<TStarted>,
  { attempts = DEFAULT_ATTEMPTS }: StartContainerOptions,
  removeByLabel: RemoveContainerByLabel,
): Promise<TStarted> {
  for (let attempt = 1; ; attempt++) {
    const attemptId = randomUUID();
    container.withLabels({ [START_ATTEMPT_LABEL]: attemptId });
    try {
      return await container.start();
    } catch (error) {
      if (!isPortBindTimeout(error)) throw error;
      await removeByLabel(START_ATTEMPT_LABEL, attemptId);
      if (attempt >= attempts) throw error;
    }
  }
}

function isPortBindTimeout(error: unknown): boolean {
  return error instanceof Error && PORT_BIND_TIMEOUT.test(error.message);
}
