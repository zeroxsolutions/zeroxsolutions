import { recordMessageProcessSpan, type EnterSpan, type MessagingTarget } from '../tracing/message-span.js';
import type { IQueueDecoder, IQueueHandler, QueueDecoding, QueueMessage } from './port.js';

/**
 * Runs one batch through a queue's decoder and handler, settling every message exactly once: acked
 * when its handler resolves or its body is rejected, retried when decoding or handling it threw.
 *
 * A message that fails is settled on its own rather than failing the batch, so the messages behind it
 * are still handled. Messages are handled one at a time, in batch order.
 *
 * Given `tracing`, each message is settled inside a `process <queue>` span of its own carrying the
 * message's id, failed through `ISpan`'s `fail` when the message is retried. Without it, no span is opened.
 */
export class QueueConsumer<Body> {
  constructor(
    private readonly decoder: IQueueDecoder<Body>,
    private readonly handler: IQueueHandler<Body>,
    private readonly tracing?: { readonly target: MessagingTarget; readonly enterSpan: EnterSpan },
  ) {}

  /**
   * Resolves once every message is settled. Rejects only when a `rejected` or `failed` hook throws:
   * that message is already settled, and the platform redelivers the ones not yet reached.
   */
  async consume(messages: readonly QueueMessage[]): Promise<void> {
    for (const message of messages) {
      if (this.tracing === undefined) {
        await this.settle(message, () => undefined);
        continue;
      }
      const { target, enterSpan } = this.tracing;
      await enterSpan(`process ${target.queue}`, (span) =>
        this.settle(message, (error?: unknown) => recordMessageProcessSpan(span, target, message.id, error)),
      );
    }
  }

  /** `settled` runs after the ack or retry and before the hook, so a throwing hook leaves the span written. */
  private async settle(message: QueueMessage, settled: (error?: unknown) => void): Promise<void> {
    let decoding: QueueDecoding<Body>;
    try {
      decoding = this.decoder.decode(message.body);
    } catch (error) {
      message.retry();
      settled(error);
      this.handler.failed(message, { stage: 'decoding', error });
      return;
    }
    if (decoding.outcome !== 'decoded') {
      message.ack();
      settled();
      this.handler.rejected(message, decoding);
      return;
    }
    try {
      await this.handler.handle(decoding.body, message);
    } catch (error) {
      message.retry();
      settled(error);
      this.handler.failed(message, { stage: 'handling', body: decoding.body, error });
      return;
    }
    message.ack();
    settled();
  }
}
