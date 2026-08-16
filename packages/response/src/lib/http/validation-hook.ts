import type { Hook } from '@hono/zod-openapi';
import type { Env } from 'hono';
import type { ApiError } from './api-error.js';
import { codeForStatus } from './status-code.js';

/**
 * Builds the `defaultHook` an `OpenAPIHono` is constructed with, so a request its own schema rejects
 * fails in the same shape as every other failure on the surface.
 *
 * It exists because that failure cannot reach `onError`: `@hono/zod-validator` *returns*
 * `c.json(result, 400)` on a rejected parse rather than throwing, so the raw Zod `SafeParseError` is
 * already the response by the time any handler could see it. This is therefore the only seam where the
 * commonest 4xx a public surface emits can be given the shape {@link createErrorHandler} guarantees for
 * every other one.
 *
 * The status is read off the validation target rather than taken as an option: a rejected body is 422
 * and a rejected param/query/header/cookie is 400. `target` is the validator's fact, not a product's
 * choice, and an option here would let two transports answer one failure two ways - which is the
 * uniformity this package exists to hold.
 */
export function createValidationHook<E extends Env = Env>(): Hook<
  unknown,
  E,
  string,
  Response | undefined
> {
  return (result, c) => {
    if (result.success) return;

    const status = result.target === 'json' || result.target === 'form' ? 422 : 400;
    const body: ApiError = {
      code: codeForStatus(status),
      message: status === 422 ? 'Request body is invalid' : 'Request parameters are invalid',
      fields: result.error.issues.map((issue) => ({
        // A whole-object refinement carries an empty path, so name the slot it was read from rather
        // than emit a blank one the client cannot act on.
        path: issue.path.map(String).join('.') || result.target,
        message: issue.message,
      })),
    };
    return c.json(body, status);
  };
}
