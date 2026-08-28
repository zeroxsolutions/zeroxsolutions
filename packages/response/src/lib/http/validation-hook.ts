import type { Hook } from '@hono/zod-openapi';
import type { Env } from 'hono';
import type { ApiError } from './api-error.js';
import { codeForStatus } from './status-code.js';

/**
 * The `defaultHook` an `OpenAPIHono` is constructed with, answering a request its own schema rejects in
 * the shape every other failure on the surface takes - 422 for a `json` or `form` target, 400 otherwise.
 *
 * @hono/zod-validator 0.9.0 answers a rejected parse with `return c.json(result, 400)` rather than a
 * throw, so the raw Zod result is already the response and `onError` never sees it.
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
        // A whole-object refinement carries an empty path, so the slot it was read from stands in.
        path: issue.path.map(String).join('.') || result.target,
        message: issue.message,
      })),
    };
    return c.json(body, status);
  };
}
