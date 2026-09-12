/** The port a producer puts one message on a queue through, and the failure it raises; a runtime supplies the implementation. */

/**
 * Raised when the queue refuses a message. Every refusal raises this one class: Cloudflare Queues
 * reports a refusal as message text only ("Too Many Requests", "Storage Limit Exceeded") with no code
 * to tell one from another. The refusal itself is the `cause`, and a caller logs this class - never
 * `cause`, which may quote the body.
 */
export class QueueSendFailed extends Error {
  constructor(options?: ErrorOptions) {
    super('The queue refused the message', options);
    this.name = 'QueueSendFailed';
  }
}

/** Puts one message on a queue. Resolves once the queue has accepted it; throws {@link QueueSendFailed} when it refuses. */
export interface IQueueSender<Body> {
  send(body: Body): Promise<void>;
}
