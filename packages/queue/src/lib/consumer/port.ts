/**
 * The consumer's seams: one message as a runtime hands it over, what reading its body can conclude, why
 * settling it threw, and the two roles a product fills for one queue - the decoder and the handler.
 */

/**
 * One message of a batch. A Cloudflare Queues `Message<unknown>` already satisfies it, so a consumer
 * passes `batch.messages` in unchanged.
 *
 * `body` is `unknown` because a producer can put anything on a queue; only a decoder gives it a type.
 * Settling is first-call-wins on the platform: once `ack` or `retry` has been called, the other is ignored.
 */
export interface QueueMessage {
  readonly id: string;
  readonly attempts: number;
  readonly body: unknown;
  ack(): void;
  retry(): void;
}

/** Where one refused slot failed and how - never the value that failed. `path` is dot-joined, `''` at the root. */
export interface QueueDecodeIssue {
  readonly path: string;
  readonly code: string;
}

/**
 * Why a body was acked unread. `ignored` is a body this queue carries for someone else - routine on a
 * shared queue. `malformed` is a body that will never become readable.
 */
export type QueueRejection =
  | { readonly outcome: 'ignored'; readonly type: string }
  | { readonly outcome: 'malformed'; readonly issues: readonly QueueDecodeIssue[] };

/** What reading one body concluded: a typed body to handle, or the reason it will not be handled. */
export type QueueDecoding<Body> = { readonly outcome: 'decoded'; readonly body: Body } | QueueRejection;

/**
 * Why a message was retried. `decoding` threw before the body had a type, so it carries none;
 * `handling` threw on a decoded body and carries it, so a failure can be named by what the body
 * identifies.
 */
export type QueueFailure<Body> =
  | { readonly stage: 'decoding'; readonly error: unknown }
  | { readonly stage: 'handling'; readonly body: Body; readonly error: unknown };

/** Reads one raw body. May throw; the consumer retries a message whose decoder threw. */
export interface IQueueDecoder<Body> {
  decode(body: unknown): QueueDecoding<Body>;
}

/**
 * What one queue does with a decoded message, and how each settlement is recorded.
 *
 * `rejected` and `failed` run after the message is settled, so a hook that throws cannot leave it
 * unsettled. They are where the product logs - the consumer itself logs nothing.
 */
export interface IQueueHandler<Body> {
  /** Resolving acks the message; throwing retries it. */
  handle(body: Body, message: QueueMessage): Promise<void>;
  /** The message was acked without being handled. */
  rejected(message: QueueMessage, rejection: QueueRejection): void;
  /** The message was retried because decoding or handling it threw. `failure.error` is whatever was thrown. */
  failed(message: QueueMessage, failure: QueueFailure<Body>): void;
}
