/// <reference types="@cloudflare/workers-types" />
import { QueueSendFailed } from '../sender/port.js';
import { CloudflareQueueSender } from './queue-sender.js';

// Cloudflare Queues' per-message limit, which a real binding refuses past.
const MAX_MESSAGE_BYTES = 128 * 1024;

interface IntakeBody {
  to: string;
  note: string;
}

/** A binding that keeps every body it accepted and refuses one over the per-message limit, as the real one does. */
function fakeBinding(): { binding: Pick<Queue<IntakeBody>, 'send'>; sent: IntakeBody[] } {
  const sent: IntakeBody[] = [];
  return {
    sent,
    binding: {
      send: async (body: IntakeBody): Promise<QueueSendResponse> => {
        if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_MESSAGE_BYTES) {
          throw new Error(`Queue send failed: message too large for mai@example.com`);
        }
        sent.push(body);
        return { metadata: { metrics: { backlogCount: sent.length, backlogBytes: 0 } } };
      },
    },
  };
}

const body: IntakeBody = { to: 'mai@example.com', note: 'hello' };
const oversized: IntakeBody = { ...body, note: 'x'.repeat(MAX_MESSAGE_BYTES) };

describe('CloudflareQueueSender', () => {
  it('puts the body on the queue as it was given', async () => {
    const { binding, sent } = fakeBinding();

    await new CloudflareQueueSender(binding).send(body);

    expect(sent).toEqual([{ to: 'mai@example.com', note: 'hello' }]);
  });

  it('raises QueueSendFailed when the queue refuses, keeping the refusal as the cause', async () => {
    const { binding } = fakeBinding();

    const send = new CloudflareQueueSender(binding).send(oversized);

    await expect(send).rejects.toBeInstanceOf(QueueSendFailed);
    await expect(send).rejects.toMatchObject({
      cause: new Error('Queue send failed: message too large for mai@example.com'),
    });
  });

  it("keeps the refusal's text out of the message and name a caller logs", async () => {
    const { binding } = fakeBinding();

    const refusal = await new CloudflareQueueSender(binding).send(oversized).catch((error: unknown) => error);

    expect(String(refusal)).toBe('QueueSendFailed: The queue refused the message');
  });
});
