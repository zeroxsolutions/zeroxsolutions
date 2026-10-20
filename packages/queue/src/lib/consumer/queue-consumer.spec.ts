import type {
  IQueueDecoder,
  IQueueHandler,
  QueueDecoding,
  QueueFailure,
  QueueMessage,
  QueueRejection,
} from './port.js';
import { QueueConsumer } from './queue-consumer.js';

/** A message that settles the way the platform does: the first `ack` or `retry` wins, and later calls are ignored. */
class FakeMessage implements QueueMessage {
  readonly attempts = 1;
  settlement: 'ack' | 'retry' | undefined;

  constructor(
    readonly id: string,
    readonly body: unknown,
  ) {}

  ack(): void {
    this.settlement ??= 'ack';
  }

  retry(): void {
    this.settlement ??= 'retry';
  }
}

/**
 * Reads `{ text }` as a string body, `{ type }` as a body for another consumer, `'explode'` as a
 * decoder that throws, and anything else as malformed.
 */
const textDecoder: IQueueDecoder<string> = {
  decode(body: unknown): QueueDecoding<string> {
    if (body === 'explode') throw new Error('decoder broke');
    if (typeof body === 'object' && body !== null && 'text' in body && typeof body.text === 'string') {
      return { outcome: 'decoded', body: body.text };
    }
    if (typeof body === 'object' && body !== null && 'type' in body && typeof body.type === 'string') {
      return { outcome: 'ignored', type: body.type };
    }
    return { outcome: 'malformed', issues: [{ path: 'text', code: 'invalid_type' }] };
  },
};

/** Keeps what it handled and every report, and throws for the body `'fail'`. */
class RecordingHandler implements IQueueHandler<string> {
  readonly handled: string[] = [];
  readonly rejections: { id: string; rejection: QueueRejection }[] = [];
  readonly failures: { id: string; failure: QueueFailure<string> }[] = [];

  async handle(body: string): Promise<void> {
    if (body === 'fail') throw new Error('handler broke');
    this.handled.push(body);
  }

  rejected(message: QueueMessage, rejection: QueueRejection): void {
    this.rejections.push({ id: message.id, rejection });
  }

  failed(message: QueueMessage, failure: QueueFailure<string>): void {
    this.failures.push({ id: message.id, failure });
  }
}

describe('QueueConsumer', () => {
  it('acks a message once its handler resolves', async () => {
    const message = new FakeMessage('m1', { text: 'hello' });

    await new QueueConsumer(textDecoder, new RecordingHandler()).consume([message]);

    expect(message.settlement).toBe('ack');
  });

  it('hands the handler the decoded body rather than the raw one', async () => {
    const handler = new RecordingHandler();

    await new QueueConsumer(textDecoder, handler).consume([new FakeMessage('m1', { text: 'hello' })]);

    expect(handler.handled).toEqual(['hello']);
  });

  it('retries a message whose handler threw, and reports the handling stage with the decoded body', async () => {
    const handler = new RecordingHandler();
    const message = new FakeMessage('m1', { text: 'fail' });

    await new QueueConsumer(textDecoder, handler).consume([message]);

    expect(message.settlement).toBe('retry');
    // `'fail'`, not `{ text: 'fail' }`: the body a failure is named by is the one the handler was handed.
    expect(handler.failures).toStrictEqual([
      { id: 'm1', failure: { stage: 'handling', body: 'fail', error: new Error('handler broke') } },
    ]);
  });

  it('still handles and acks the messages behind one that failed', async () => {
    const handler = new RecordingHandler();
    const behind = new FakeMessage('m2', { text: 'hello' });

    await new QueueConsumer(textDecoder, handler).consume([new FakeMessage('m1', { text: 'fail' }), behind]);

    expect(handler.handled).toEqual(['hello']);
    expect(behind.settlement).toBe('ack');
  });

  it('acks a malformed body without handling it, and reports its issues', async () => {
    const handler = new RecordingHandler();
    const message = new FakeMessage('m1', { text: 42 });

    await new QueueConsumer(textDecoder, handler).consume([message]);

    expect(message.settlement).toBe('ack');
    expect(handler.handled).toEqual([]);
    expect(handler.rejections).toEqual([
      { id: 'm1', rejection: { outcome: 'malformed', issues: [{ path: 'text', code: 'invalid_type' }] } },
    ]);
  });

  it('acks a body the decoder did not claim, and reports its type', async () => {
    const handler = new RecordingHandler();
    const message = new FakeMessage('m1', { type: 'billing.invoice.paid' });

    await new QueueConsumer(textDecoder, handler).consume([message]);

    expect(message.settlement).toBe('ack');
    expect(handler.rejections).toEqual([{ id: 'm1', rejection: { outcome: 'ignored', type: 'billing.invoice.paid' } }]);
  });

  it('retries a message whose decoder threw, and reports the decoding stage with no body', async () => {
    const handler = new RecordingHandler();
    const message = new FakeMessage('m1', 'explode');

    await new QueueConsumer(textDecoder, handler).consume([message]);

    expect(message.settlement).toBe('retry');
    // Strict, so a `body` key left `undefined` fails too: there is no decoded body to carry.
    expect(handler.failures).toStrictEqual([
      { id: 'm1', failure: { stage: 'decoding', error: new Error('decoder broke') } },
    ]);
  });

  it('acks a rejected message before reporting it, so a throwing hook leaves it settled', async () => {
    const handler = new RecordingHandler();
    handler.rejected = (): void => {
      throw new Error('logger broke');
    };
    const message = new FakeMessage('m1', { text: 42 });

    await expect(new QueueConsumer(textDecoder, handler).consume([message])).rejects.toThrow('logger broke');
    expect(message.settlement).toBe('ack');
  });

  it('retries a failed message before reporting it, so a throwing hook leaves it settled', async () => {
    const handler = new RecordingHandler();
    handler.failed = (): void => {
      throw new Error('logger broke');
    };
    const message = new FakeMessage('m1', { text: 'fail' });

    await expect(new QueueConsumer(textDecoder, handler).consume([message])).rejects.toThrow('logger broke');
    expect(message.settlement).toBe('retry');
  });

  it('handles one message at a time, in batch order', async () => {
    const events: string[] = [];
    let releaseFirst: () => void = () => undefined;
    const handler = new RecordingHandler();
    handler.handle = async (body: string): Promise<void> => {
      events.push(`start:${body}`);
      if (body === 'first') await new Promise<void>((resolve) => (releaseFirst = resolve));
      events.push(`end:${body}`);
    };

    const consuming = new QueueConsumer(textDecoder, handler).consume([
      new FakeMessage('m1', { text: 'first' }),
      new FakeMessage('m2', { text: 'second' }),
    ]);
    await Promise.resolve();
    expect(events).toEqual(['start:first']);

    releaseFirst();
    await consuming;
    expect(events).toEqual(['start:first', 'end:first', 'start:second', 'end:second']);
  });
});
