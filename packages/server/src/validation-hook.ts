import type { Hook } from '@hono/zod-openapi';
import type { Env } from 'hono';
import type { SurfaceVocabulary } from './surface-vocabulary.js';
import {
  BASE_ERROR_CODES,
  buildErrorDocument,
  JSON_API_MEDIA_TYPE,
  type ErrorObject,
  type ErrorSource,
} from '@zeroxsolutions/response';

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
 * The `defaultHook` an `OpenAPIHono` is constructed with, answering a request its own schema rejects as
 * one `errors[]` document - 422 for a `json` or `form` target, 400 otherwise, one error object per issue.
 *
 * @hono/zod-validator 0.9.0 answers a rejected parse with `return c.json(result, 400)` rather than a
 * throw, so the raw Zod result is already the response and `onError` never sees it.
 */
export function createValidationHook<E extends Env = Env>(
  options: SurfaceVocabulary,
): Hook<unknown, E, string, Response | undefined> {
  return (result, c) => {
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

    return c.body(JSON.stringify(buildErrorDocument(errors)), status, { 'Content-Type': JSON_API_MEDIA_TYPE });
  };
}
