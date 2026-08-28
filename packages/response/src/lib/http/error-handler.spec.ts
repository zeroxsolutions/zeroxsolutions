import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { createErrorHandler } from './error-handler.js';
import { defineErrorMap } from './error-map.js';
import { HttpError } from './http-error.js';

class ClassNotFound extends Error {
  constructor() {
    super('Class not found');
  }
}

class ForgottenToMap extends Error {
  constructor() {
    super('an id the client should never see');
  }
}

const errors = defineErrorMap([[ClassNotFound, { status: 404, code: 'academics.class.not_found' }]]);

function respondTo(err: Error): Response | Promise<Response> {
  const app = new Hono();
  app.onError(createErrorHandler(errors));
  app.get('/', () => {
    throw err;
  });
  return app.request('/');
}

describe('createErrorHandler', () => {
  it('answers a mapped error with its status and code, and the error message', async () => {
    const res = await respondTo(new ClassNotFound());

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      code: 'academics.class.not_found',
      message: 'Class not found',
    });
  });

  it('re-emits an HttpError body verbatim, fields included', async () => {
    const body = {
      code: 'academics.class.invalid_grade_level',
      message: 'Grade level is out of range',
      fields: [{ path: 'gradeLevel', message: 'must be 1-12' }],
    };

    const res = await respondTo(new HttpError(422, body));

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual(body);
  });

  it('names an HTTPException by its status', async () => {
    const res = await respondTo(new HTTPException(403, { message: 'Insufficient permissions' }));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      code: 'forbidden',
      message: 'Insufficient permissions',
    });
  });

  it('answers an unmapped error as a 500 that leaks nothing of it', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await respondTo(new ForgottenToMap());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      code: 'internal_server_error',
      message: 'Internal Server Error',
    });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
