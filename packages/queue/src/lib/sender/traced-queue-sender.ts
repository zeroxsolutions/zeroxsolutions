import { recordMessageSendSpan, type EnterSpan, type MessagingTarget } from '../tracing/message-span.js';
import type { IQueueSender } from './port.js';

/**
 * Wraps a send port so each send opens a `send <queue>` span. A refused send marks its span Error and
 * rethrows what the inner sender threw, so callers still catch `QueueSendFailed`.
 */
export class TracedQueueSender<Body> implements IQueueSender<Body> {
  constructor(
    private readonly inner: IQueueSender<Body>,
    private readonly target: MessagingTarget,
    private readonly enterSpan: EnterSpan,
  ) {}

  send(body: Body): Promise<void> {
    return this.enterSpan(`send ${this.target.queue}`, async (span) => {
      try {
        await this.inner.send(body);
      } catch (error) {
        recordMessageSendSpan(span, this.target, error);
        throw error;
      }
      recordMessageSendSpan(span, this.target);
    });
  }
}
