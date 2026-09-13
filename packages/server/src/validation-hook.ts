import type { Hook } from '@hono/zod-openapi';
import type { Env } from 'hono';
import { BASE_ERROR_CODES, type ErrorObject, type ErrorSource } from '@zeroxsolutions/response';
import { RequestInvalid } from './request-invalid.js';
import type { SurfaceVocabulary } from './surface-vocabulary.js';

/** The validator target a rejected parse came from, as `@hono/zod-validator` names it. */
type ValidationTarget = 'json' | 'form' | 'query' | 'header' | 'param' | 'cookie';

/**
 * The error object's `source` for one issue, by the slot it was read from.
 *
 * The spec defines exactly three members, and a path segment matches none of them: `pointer` is a JSON
 * Pointer into the request DOCUMENT, `parameter` a URI query parameter, `header` a header name. So a
 * `param` or `cookie` issue names its slot in `meta` rather than borrowing a member that means
 * something else.
 */
function sourceFor(target: ValidationTarget, path: string): { source?: ErrorSource; meta?: Record<string, unknown> } {
  if (target === 'json' || target === 'form') return { source: { pointer: `/${path.split('.').join('/')}` } };
  if (target === 'query') return { source: { parameter: path } };
  if (target === 'header') return { source: { header: path } };
  return { meta: { target, path } };
}

/**
 * The `defaultHook` an `OpenAPIHono` is constructed with, rejecting a request its own schema refuses as one error
 * object per issue - 422 for a `json` or `form` target, 400 otherwise.
 *
 * It throws rather than answering, so the rejection renders through the app's `createErrorHandler` like every other
 * failure, carrying the request id that handler stamps; an app without that handler answers the throw with hono's
 * text 500. @hono/zod-validator 0.9.0 lets a hook's throw through, and answers `c.json(result, 400)` itself unless a
 * hook answers or throws first - which is why the hook is still passed to the constructor.
 */
export function createValidationHook<E extends Env = Env>(
  options: SurfaceVocabulary,
): Hook<unknown, E, string, undefined> {
  return (result) => {
    if (result.success) return;

    const target = result.target as ValidationTarget;
    const body = target === 'json' || target === 'form';
    const { status, title } = body ? BASE_ERROR_CODES.UNPROCESSABLE_ENTITY : BASE_ERROR_CODES.BAD_REQUEST;
    const code = `${options.namespace}.${body ? 'unprocessable_entity' : 'bad_request'}`;

    const errors: ErrorObject[] = result.error.issues.map((issue) => ({
      status: String(status),
      code,
      title,
      detail: issue.message,
      // A whole-object refinement carries an empty path, so the slot it was read from stands in.
      ...sourceFor(target, issue.path.map(String).join('.') || target),
    }));

    throw new RequestInvalid(status, errors);
  };
}
