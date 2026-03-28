import { DecodedIdToken } from 'firebase-admin/auth';
import { createMiddleware } from 'hono/factory';
import { BaseCode } from '../../responses/code.js';
import { ErrorResponse } from '../../responses/error.js';

export type Env = {
  Variables: {
    user?: DecodedIdToken;
  };
};

export const guard = createMiddleware<Env, '*'>(async (c, next) => {
  if (!c.get('user')) {
    return c.json<ErrorResponse>({ error: 'Unauthorized', code: BaseCode.UNAUTHORIZED }, 401);
  }
  return next();
});
