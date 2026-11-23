import { errorType } from './error-type.js';

/**
 * The attributes of the log record an exception is written as, per OpenTelemetry's exception log record:
 * `exception.type` is {@link errorType}, the same type the span's `error.type` carries, and `exception.message`
 * is the thrown value's non-empty string `message`, or the thrown string itself. Where there is neither, the
 * key is left out rather than written empty.
 *
 * The message is what the code that threw wrote, so it can carry what a log line must not; the stack is not
 * included.
 */
export function exceptionOf(error: unknown): { 'exception.type': string; 'exception.message'?: string } {
  const message = messageOf(error);
  return message
    ? { 'exception.type': errorType(error), 'exception.message': message }
    : { 'exception.type': errorType(error) };
}

function messageOf(error: unknown): string | undefined {
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return undefined;
}
