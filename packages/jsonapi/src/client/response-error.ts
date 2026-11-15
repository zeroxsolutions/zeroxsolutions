import { errorDocumentSchema, type ErrorDocument } from '@zeroxsolutions/response';
import { retryAfterSecondsOf } from './retry-after.js';

const SYSTEM_CLOCK = { now: (): Date => new Date() };

/**
 * A non-2xx response, as the client that made the request holds it.
 *
 * The counterpart of `JsonApiError`, which a SERVER raises for its `onError` to render: this one
 * is what a caller throws once a response has already come back. `body` is null wherever the failing
 * tier emitted no document - a proxy, a gateway timeout, or an auth server with a shape of its own.
 * `retryAfterSeconds` is how long the response's `Retry-After` asked the caller to wait before asking
 * again, and null where it named no wait or one in neither of the header's forms.
 */
export class ResponseError extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorDocument | null,
    readonly retryAfterSeconds: number | null,
  ) {
    super(`Request failed with status ${status}`);
    this.name = 'ResponseError';
  }
}

/**
 * The {@link ResponseError} a refused response yields: its status, the error document its body holds, every error
 * object kept in the order the server sent them, and the wait its `Retry-After` names.
 *
 * Reads the body once, so the response must not have been read before; a caller that needs the body for anything
 * else hands this a clone. `body` is null where the body is no JSON, such as a proxy's HTML page or an empty body,
 * and where it is JSON but no error document. It never rejects.
 *
 * @param clock - what a `Retry-After` HTTP-date is counted from, the system clock where omitted; a spec passes a
 * fixed clock to pin an HTTP-date's wait. `retryAfterSeconds` is the whole seconds from `clock.now()` until that
 * date, rounded up and never below 0. Delay-seconds are taken as sent.
 * @example
 * if (!response.ok) throw await errorOf(response);
 */
export async function errorOf(
  response: {
    readonly status: number;
    readonly headers: { get(name: string): string | null };
    json(): Promise<unknown>;
  },
  clock: { now(): Date } = SYSTEM_CLOCK,
): Promise<ResponseError> {
  const document = errorDocumentSchema.safeParse(await response.json().catch(() => null));
  const retryAfterSeconds = retryAfterSecondsOf(response.headers.get('Retry-After'), clock.now());

  return new ResponseError(response.status, document.success ? document.data : null, retryAfterSeconds);
}
