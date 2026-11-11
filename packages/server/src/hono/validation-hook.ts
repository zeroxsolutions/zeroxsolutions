import type { Hook } from '@hono/zod-openapi';
import type { Env } from 'hono';
import { BASE_ERROR_CODES, type ErrorObject } from '@zeroxsolutions/response';
import { RequestInvalid } from './request-invalid.js';
import type { SurfaceVocabulary } from '../surface-vocabulary.js';

/** The validator target a rejected parse came from, as `@hono/zod-validator` names it. */
type ValidationTarget = 'json' | 'form' | 'query' | 'header' | 'param' | 'cookie';

/** The deepest prefix of `path` that exists in what the client sent, which is where a pointer may point. */
function existingPrefix(data: unknown, path: readonly PropertyKey[]): PropertyKey[] {
  const found: PropertyKey[] = [];
  let current: unknown = data;
  for (const segment of path) {
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, segment)) break;
    current = (current as Record<PropertyKey, unknown>)[segment];
    found.push(segment);
  }
  return found;
}

/** A JSON Pointer to a path, `""` for the whole document (RFC 6901 escapes `~` and `/`). */
const pointerTo = (path: readonly PropertyKey[]): string =>
  path.map((segment) => `/${String(segment).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');

/**
 * The `defaultHook` an `OpenAPIHono` is constructed with, rejecting a request its own schema refuses as one error
 * object per issue - 422 for a `json` or `form` target, 400 otherwise.
 *
 * It throws rather than answering, so the rejection renders through the app's `createErrorHandler` like every other
 * failure, carrying the request id that handler stamps; an app without that handler answers the throw with hono's
 * text 500. @hono/zod-validator 0.9.0 lets a hook's throw through, and answers `c.json(result, 400)` itself unless a
 * hook answers or throws first - which is why the hook is still passed to the constructor.
 *
 * A body issue's `source.pointer` names the deepest object that exists in what the client sent, not the member the
 * schema expected - a missing member has no member of its own to point at, so the pointer stops at its parent (`""`
 * when nothing past the document root was sent). A query issue names its parameter; a route's query schema is a
 * house query schema or a `z.strictObject`, and each key such a schema does not recognize answers as its own error
 * object naming that key. A header issue names its header. A `param` or `cookie` issue carries no spec member for a
 * path segment, so it goes in `meta` instead.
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
    // @hono/zod-validator 0.9.0 calls the hook with `data`, the value it validated; the `Hook` type this package
    // takes from `@hono/zod-openapi` does not declare that member on a failed result, so it is read through a cast.
    const data = (result as { data?: unknown }).data;

    const errors: ErrorObject[] = result.error.issues.flatMap((issue) => {
      const base = { status: String(status), code, title, detail: issue.message };
      if (target === 'query' && issue.code === 'unrecognized_keys') {
        return issue.keys.map((key) => ({
          ...base,
          detail: `The query parameter "${key}" cannot be processed.`,
          source: { parameter: key },
        }));
      }
      if (body) return [{ ...base, source: { pointer: pointerTo(existingPrefix(data, issue.path)) } }];
      const path = issue.path.map(String).join('.');
      if (path === '') return [base];
      if (target === 'query') return [{ ...base, source: { parameter: path } }];
      if (target === 'header') return [{ ...base, source: { header: path } }];
      return [{ ...base, meta: { target, path } }];
    });

    throw new RequestInvalid(status, errors);
  };
}
