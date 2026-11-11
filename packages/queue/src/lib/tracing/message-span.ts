/**
 * The span over one message sent or processed, and the OpenTelemetry messaging attributes it carries.
 * Knows no tracing runtime: a runtime's span and its `enterSpan` satisfy these types structurally.
 */

/** The part of a span a messaging span writes. A Workers `Span` satisfies it. */
export interface MessageSpan {
  setAttribute(key: string, value: string | number | boolean): unknown;
  setStatus(status: { code: 'error' }): unknown;
}

/**
 * Opens a span named `name` around `callback` and closes it when the callback returns or its promise settles.
 *
 * On Workers, pass `(name, callback) => tracing.enterSpan(name, callback)`. The detached
 * `tracing.enterSpan` loses its `this`.
 */
export type EnterSpan = <T>(name: string, callback: (span: MessageSpan) => T) => T;

/** Which messaging system a span is over, and the queue's name as that system knows it. */
export interface MessagingTarget {
  /** `messaging.system.name`; on Cloudflare Queues, `CLOUDFLARE_QUEUES_SYSTEM` from `./cloudflare`. */
  readonly system: string;
  readonly queue: string;
}

/**
 * Writes a `send <queue>` span's attributes. Pass `error` only when the send threw: the span is then
 * marked Error with `error.type`, and is otherwise left unset.
 */
export function recordMessageSendSpan(span: MessageSpan, target: MessagingTarget, error?: unknown): void {
  recordOperation(span, target, 'send');
  if (error !== undefined) recordFailure(span, error);
}

/**
 * Writes a `process <queue>` span's attributes, `messageId` among them. Pass `error` only when the
 * message was retried: the span is then marked Error with `error.type`. A message acked unread was
 * handled correctly, so its span is left unset.
 */
export function recordMessageProcessSpan(
  span: MessageSpan,
  target: MessagingTarget,
  messageId: string,
  error?: unknown,
): void {
  recordOperation(span, target, 'process');
  span.setAttribute('messaging.message.id', messageId);
  if (error !== undefined) recordFailure(span, error);
}

function recordOperation(span: MessageSpan, target: MessagingTarget, operation: 'send' | 'process'): void {
  span.setAttribute('messaging.system.name', target.system);
  span.setAttribute('messaging.operation.name', operation);
  span.setAttribute('messaging.operation.type', operation);
  span.setAttribute('messaging.destination.name', target.queue);
}

// The exception itself is written by the product's log line; an exception event on the span would record it twice.
function recordFailure(span: MessageSpan, error: unknown): void {
  span.setAttribute('error.type', errorType(error));
  span.setStatus({ code: 'error' });
}

function errorType(error: unknown): string {
  if (typeof error === 'object' && error !== null && typeof error.constructor === 'function') {
    return error.constructor.name;
  }
  return typeof error;
}
