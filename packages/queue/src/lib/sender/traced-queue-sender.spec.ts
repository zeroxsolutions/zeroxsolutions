import type { ISpan } from '@zeroxsolutions/telemetry';
import type { EnterSpan } from '../tracing/message-span.js';
import { QueueSendFailed, type IQueueSender } from './port.js';
import { TracedQueueSender } from './traced-queue-sender.js';

interface RecordedSpan {
  name: string;
  attributes: Record<string, string | number | boolean>;
  status: { code: 'error' } | undefined;
}

/** An `enterSpan` that keeps each span it opened, in the order it opened them. */
function recordingTracer(): { enterSpan: EnterSpan; spans: RecordedSpan[] } {
  const spans: RecordedSpan[] = [];
  const enterSpan: EnterSpan = (name, callback) => {
    const recorded: RecordedSpan = { name, attributes: {}, status: undefined };
    spans.push(recorded);
    const span: ISpan = {
      rename: (renamed) => void (recorded.name = renamed),
      setAttribute: (key, value) => void (recorded.attributes[key] = value),
      fail: (errorType) => {
        recorded.attributes['error.type'] = errorType;
        recorded.status = { code: 'error' };
      },
    };
    return callback(span);
  };
  return { enterSpan, spans };
}

const target = { system: 'cloudflare_queues', queue: 'translation' };

describe('TracedQueueSender', () => {
  it('opens send <queue> with the messaging attributes around a send', async () => {
    const { enterSpan, spans } = recordingTracer();
    const sent: unknown[] = [];
    const inner: IQueueSender<{ id: number }> = { send: async (body) => void sent.push(body) };

    await new TracedQueueSender(inner, target, enterSpan).send({ id: 1 });

    expect(sent).toEqual([{ id: 1 }]);
    expect(spans).toEqual([
      {
        name: 'send translation',
        status: undefined,
        attributes: {
          'messaging.system.name': 'cloudflare_queues',
          'messaging.operation.name': 'send',
          'messaging.operation.type': 'send',
          'messaging.destination.name': 'translation',
        },
      },
    ]);
  });

  it('fails the span of a refused send and still throws QueueSendFailed', async () => {
    const { enterSpan, spans } = recordingTracer();
    const refusal = new QueueSendFailed({ cause: new Error('Too Many Requests') });
    const refusing: IQueueSender<{ id: number }> = {
      send: async () => {
        throw refusal;
      },
    };

    const send = new TracedQueueSender(refusing, target, enterSpan).send({ id: 1 });

    await expect(send).rejects.toBe(refusal);
    expect(spans[0]?.attributes['error.type']).toBe('QueueSendFailed');
    expect(spans[0]?.status).toEqual({ code: 'error' });
  });
});
