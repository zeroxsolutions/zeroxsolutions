/// <reference types="@cloudflare/workers-types" />
import { QueueSendFailed, type IQueueSender } from '../sender/port.js';

/**
 * Backs the send port with a worker's Cloudflare Queues producer binding. The binding is passed in;
 * only its `send` is used, so a fake needs nothing else.
 */
export class CloudflareQueueSender<Body> implements IQueueSender<Body> {
  constructor(private readonly binding: Pick<Queue<Body>, 'send'>) {}

  async send(body: Body): Promise<void> {
    try {
      await this.binding.send(body);
    } catch (cause) {
      throw new QueueSendFailed({ cause });
    }
  }
}
