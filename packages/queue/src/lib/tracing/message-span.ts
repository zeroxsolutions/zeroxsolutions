/**
 * The span over one message sent or processed, and the OpenTelemetry messaging attributes it carries.
 * Knows no tracing runtime: a span is the `ISpan` port, which a runtime's adapter implements.
 */

import { errorType, type ISpan } from '@zeroxsolutions/telemetry';

/**
 * Opens a span named `name` around `callback`, hands the callback that span as an {@link ISpan}, and closes it
 * when the callback returns or its promise settles.
 *
 * On Workers, pass `(name, callback) => tracing.enterSpan(name, (span) => callback(new CloudflareSpan(span)))`,
 * with `CloudflareSpan` from `@zeroxsolutions/telemetry/cloudflare`. The detached `tracing.enterSpan` loses its
 * `this`.
 */
export type EnterSpan = <T>(name: string, callback: (span: ISpan) => T) => T;

/** Which messaging system a span is over, and the queue's name as that system knows it. */
export interface MessagingTarget {
  /** `messaging.system.name`; on Cloudflare Queues, `CLOUDFLARE_QUEUES_SYSTEM` from `./cloudflare`. */
  readonly system: string;
  readonly queue: string;
}

/**
 * Writes a `send <queue>` span's attributes. Pass `error` only when the send threw: the span is then failed
 * with `errorType(error)`, and is otherwise not failed.
 */
export function recordMessageSendSpan(span: ISpan, target: MessagingTarget, error?: unknown): void {
  recordOperation(span, target, 'send');
  if (error !== undefined) span.fail(errorType(error));
}

/**
 * Writes a `process <queue>` span's attributes, `messageId` among them. Pass `error` only when the
 * message was retried: the span is then failed with `errorType(error)`. A message acked unread was
 * handled correctly, so its span is not failed.
 */
export function recordMessageProcessSpan(
  span: ISpan,
  target: MessagingTarget,
  messageId: string,
  error?: unknown,
): void {
  recordOperation(span, target, 'process');
  span.setAttribute('messaging.message.id', messageId);
  if (error !== undefined) span.fail(errorType(error));
}

function recordOperation(span: ISpan, target: MessagingTarget, operation: 'send' | 'process'): void {
  span.setAttribute('messaging.system.name', target.system);
  span.setAttribute('messaging.operation.name', operation);
  span.setAttribute('messaging.operation.type', operation);
  span.setAttribute('messaging.destination.name', target.queue);
}
