import {
  type RemoveContainerByLabel,
  START_ATTEMPT_LABEL,
  type StartableContainer,
  startContainerRemovingWith,
} from './start-container.js';

const PORT_BIND_TIMEOUT = 'Timed out after 10000ms while waiting for container ports to be bound to the host';

/** A daemon holding the containers each attempt created, keyed by their attempt label. */
class FakeDaemon {
  readonly containers = new Set<string>();

  readonly removeByLabel: RemoveContainerByLabel = async (name, value) => {
    if (name === START_ATTEMPT_LABEL) this.containers.delete(value);
  };
}

/**
 * A builder that creates a container in `daemon` on every start, then settles each start with the next
 * outcome in `outcomes`: an error to throw once the container exists, or the started container's label.
 */
class FakeContainer implements StartableContainer<string> {
  starts = 0;
  private labels: Record<string, string> = {};

  constructor(
    private readonly daemon: FakeDaemon,
    private readonly outcomes: (Error | 'started')[],
  ) {}

  withLabels(labels: Record<string, string>): this {
    this.labels = { ...this.labels, ...labels };
    return this;
  }

  async start(): Promise<string> {
    const label = this.labels[START_ATTEMPT_LABEL];
    this.daemon.containers.add(label);
    const outcome = this.outcomes[this.starts++];
    if (outcome instanceof Error) throw outcome;
    return label;
  }
}

describe('startContainer', () => {
  it('starts again after a port-bind timeout and resolves to the second start', async () => {
    const daemon = new FakeDaemon();
    const container = new FakeContainer(daemon, [new Error(PORT_BIND_TIMEOUT), 'started']);

    const started = await startContainerRemovingWith(container, {}, daemon.removeByLabel);

    expect(container.starts).toBe(2);
    expect(daemon.containers).toEqual(new Set([started]));
  });

  it('removes the container a timed-out start left behind', async () => {
    const daemon = new FakeDaemon();
    const container = new FakeContainer(daemon, [new Error(PORT_BIND_TIMEOUT), new Error(PORT_BIND_TIMEOUT)]);

    await expect(startContainerRemovingWith(container, { attempts: 2 }, daemon.removeByLabel)).rejects.toThrow(
      PORT_BIND_TIMEOUT,
    );

    expect(daemon.containers).toEqual(new Set());
  });

  it('rethrows any other error at once, without starting again', async () => {
    const daemon = new FakeDaemon();
    const refusal = new Error('pull access denied for postgres');
    const container = new FakeContainer(daemon, [refusal, 'started']);

    await expect(startContainerRemovingWith(container, {}, daemon.removeByLabel)).rejects.toBe(refusal);

    expect(container.starts).toBe(1);
  });

  it('does not take a different timeout for the port-bind one', async () => {
    const daemon = new FakeDaemon();
    const container = new FakeContainer(daemon, [
      new Error('Timed out after 60000ms while waiting for log'),
      'started',
    ]);

    await expect(startContainerRemovingWith(container, {}, daemon.removeByLabel)).rejects.toThrow('waiting for log');

    expect(container.starts).toBe(1);
  });

  it('gives up after three starts by default, throwing the last timeout', async () => {
    const daemon = new FakeDaemon();
    const last = new Error(PORT_BIND_TIMEOUT);
    const container = new FakeContainer(daemon, [
      new Error(PORT_BIND_TIMEOUT),
      new Error(PORT_BIND_TIMEOUT),
      last,
      'started',
    ]);

    await expect(startContainerRemovingWith(container, {}, daemon.removeByLabel)).rejects.toBe(last);

    expect(container.starts).toBe(3);
  });

  it('gives up after the number of starts it is given', async () => {
    const daemon = new FakeDaemon();
    const container = new FakeContainer(daemon, [new Error(PORT_BIND_TIMEOUT), 'started']);

    await expect(startContainerRemovingWith(container, { attempts: 1 }, daemon.removeByLabel)).rejects.toThrow(
      PORT_BIND_TIMEOUT,
    );

    expect(container.starts).toBe(1);
  });
});
