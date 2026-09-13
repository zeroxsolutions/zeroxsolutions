import type { IQueueDecoder, IQueueHandler, QueueDecoding, QueueMessage } from './port.js';

/**
 * Runs one batch through a queue's decoder and handler, settling every message exactly once: acked
 * when its handler resolves or its body is rejected, retried when decoding or handling it threw.
 *
 * A message that fails is settled on its own rather than failing the batch, so the messages behind it
 * are still handled. Messages are handled one at a time, in batch order.
 */
export class QueueConsumer<Body> {
  constructor(
    private readonly decoder: IQueueDecoder<Body>,
    private readonly handler: IQueueHandler<Body>,
  ) {}

  /**
   * Resolves once every message is settled. Rejects only when a `rejected` or `failed` hook throws:
   * that message is already settled, and the platform redelivers the ones not yet reached.
   */
  async consume(messages: readonly QueueMessage[]): Promise<void> {
    for (const message of messages) {
      let decoding: QueueDecoding<Body>;
      try {
        decoding = this.decoder.decode(message.body);
      } catch (error) {
        message.retry();
        this.handler.failed(message, { stage: 'decoding', error });
        continue;
      }
      if (decoding.outcome !== 'decoded') {
        message.ack();
        this.handler.rejected(message, decoding);
        continue;
      }
      try {
        await this.handler.handle(decoding.body, message);
      } catch (error) {
        message.retry();
        this.handler.failed(message, { stage: 'handling', body: decoding.body, error });
        continue;
      }
      message.ack();
    }
  }
}
