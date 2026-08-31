import { configureSync, resetSync, type LogRecord } from '@logtape/logtape';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { requestId } from 'hono/request-id';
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

const captured: LogRecord[] = [];

function respondTo(err: Error, headers?: Record<string, string>): Response | Promise<Response> {
  const app = new Hono();
  app.use('*', requestId());
  app.onError(createErrorHandler({ category: ['<app>', 'http'], errors }));
  app.get('/', () => {
    throw err;
  });
  return app.request('/', { headers });
}

describe('createErrorHandler', () => {
  beforeEach(() => {
    captured.length = 0;
    configureSync({
      sinks: {
        capture: (record: LogRecord) => {
          captured.push(record);
        },
      },
      loggers: [
        { category: ['<app>', 'http'], lowestLevel: 'debug', sinks: ['capture'] },
        // logtape's own meta logger writes an info line on every configure; this spec configures per test.
        { category: ['logtape', 'meta'], lowestLevel: 'warning', sinks: [] },
      ],
    });
  });

  afterEach(() => {
    resetSync();
  });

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
    const res = await respondTo(new ForgottenToMap());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      code: 'internal_server_error',
      message: 'Internal Server Error',
    });
  });

  it('writes the unmapped error to its own category, so a caller can find what the 500 hid', async () => {
    await respondTo(new ForgottenToMap());

    expect(captured).toHaveLength(1);
    // The ISOLATE's category, never the library's: that is the tree this isolate already configured a sink on.
    expect(captured[0]?.category).toEqual(['<app>', 'http']);
    expect(captured[0]?.properties).toMatchObject({
      method: 'GET',
      path: '/',
      type: 'Error',
      message: 'an id the client should never see',
    });
  });

  it('lands the line under the id the caller was answered with, not a second one', async () => {
    const res = await respondTo(new ForgottenToMap(), { 'X-Request-Id': 'req-abc' });

    expect(res.headers.get('X-Request-Id')).toBe('req-abc');
    expect(captured[0]?.properties).toMatchObject({ requestId: 'req-abc' });
  });

  it('writes no line for a mapped error - the response already carries its code', async () => {
    await respondTo(new ClassNotFound());

    expect(captured).toHaveLength(0);
  });
});
