import { getLogger } from '@logtape/logtape';
import type { Env, MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
// Its `declare module` puts `requestId` on Hono's ContextVariableMap, so `c.var.requestId` types here
// without a consumer redeclaring it; an empty type import keeps the augmentation and emits nothing.
import type {} from 'hono/request-id';
import type { ZodType } from 'zod';

/** What {@link createEnvironment} binds to: the schema a worker's bindings must match, and the category naming its isolate. */
export interface EnvironmentOptions {
  /** Parsed against `c.env`. Its inferred type is what the transport declares its `Bindings` from. */
  schema: ZodType;
  /** Handed to `getLogger` once, when the middleware is built rather than on each request. */
  category: readonly string[];
}

/**
 * Binds the environment gate to one package's schema and category, returning that package's own
 * `environment` factory - the gate refuses a request whose `c.env` does not match `schema`, before any
 * other middleware reads a field, so a missing binding is named once rather than at first use.
 *
 * It returns a FACTORY rather than the middleware: a middleware module exports a factory named for its
 * file and the mount site calls it, so `app.use('*', environment())` is what a transport still writes.
 */
export function createEnvironment<E extends Env = Env>({
  schema,
  category,
}: EnvironmentOptions): () => MiddlewareHandler<E> {
  const logger = getLogger(category);

  return () =>
    createMiddleware<E>(async (c, next) => {
      const parsed = schema.safeParse(c.env);
      if (!parsed.success) {
        // Paths only: the field names are the whole diagnostic, and zod 4.4.3 putting no failing value
        // on an issue is that version's property, not something a log sink could take back.
        logger.error('app.env.invalid {requestId} {fields}', {
          requestId: c.var.requestId,
          fields: parsed.error.issues.map((issue) => issue.path.join('.')),
        });
        // Carries no field name: which input an operator failed to set is not the caller's business,
        // and a transport's `onError` renders this as a bare 500.
        throw new Error('environment is not configured');
      }
      // `parsed.data` goes unused because every consumer reads `c.env`, the raw object.
      await next();
    });
}
