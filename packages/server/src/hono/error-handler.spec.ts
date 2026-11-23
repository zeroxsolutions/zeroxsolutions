import { configureSync, resetSync, type LogRecord } from '@logtape/logtape';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { QueryNotPermitted } from '@zeroxsolutions/query';
import { JsonApiError, RequestConflict, RequestForbidden } from '@zeroxsolutions/response';
import { createErrorHandler, type ErrorHandlerOptions } from './error-handler.js';
import { PermissionRefused } from '../permission-refused.js';
import { RequestInvalid } from './request-invalid.js';
import { Unauthenticated } from '../unauthenticated.js';

const CATEGORY = ['<app>', 'http'];

interface BodyCall {
  data: string;
  status: number;
  headers: Record<string, string>;
}

/** A minimal Hono `Context` double that records the `c.body` call instead of hitting the runtime. */
function fakeContext(headers: Record<string, string> = {}): { c: Context; calls: BodyCall[] } {
  const calls: BodyCall[] = [];
  const c = {
    req: { header: (name: string) => headers[name], method: 'GET', path: '/v1/things' },
    get: () => undefined,
    body: (data: string, status: number, hdrs: Record<string, string>) => {
      calls.push({ data, status, headers: hdrs });
      return { data, status, hdrs };
    },
  } as unknown as Context;
  return { c, calls };
}

const captured: LogRecord[] = [];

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
        { category: CATEGORY, lowestLevel: 'debug', sinks: ['capture'] },
        // logtape's own meta logger writes an info line on every configure; this spec configures per test.
        { category: ['logtape', 'meta'], lowestLevel: 'warning', sinks: [] },
      ],
    });
  });

  afterEach(() => {
    resetSync();
  });

  it('renders a JsonApiError verbatim at its status', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();

    void handler(new JsonApiError({ code: 'student_not_found', status: 404, title: 'Not Found', detail: 'no' }), c);

    expect(calls[0].status).toBe(404);
    expect(calls[0].headers['Content-Type']).toBe('application/vnd.api+json');
    const doc = JSON.parse(calls[0].data);
    expect(doc.errors[0]).toMatchObject({
      status: '404',
      code: 'student_not_found',
      title: 'Not Found',
      detail: 'no',
    });
  });

  it('answers a refused query 400, naming the parameter, before resolve sees it', () => {
    const resolve = vi.fn<NonNullable<ErrorHandlerOptions['resolve']>>(() => ({
      status: 500,
      errors: [{ code: 'mapped' }],
    }));
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve,
    });
    const { c, calls } = fakeContext();

    void handler(new QueryNotPermitted('filter[secret]', 'Filtering by "secret" is not supported.'), c);

    expect(resolve).not.toHaveBeenCalled();
    expect(calls[0].status).toBe(400);
    expect(JSON.parse(calls[0].data).errors[0]).toEqual({
      status: '400',
      code: 'test.query_not_permitted',
      title: 'Bad Request',
      detail: 'Filtering by "secret" is not supported.',
      source: { parameter: 'filter[secret]' },
    });
  });

  it('answers a request document naming another type or id 409, naming the pointer, before resolve sees it', () => {
    const resolve = vi.fn<NonNullable<ErrorHandlerOptions['resolve']>>(() => ({
      status: 500,
      errors: [{ code: 'mapped' }],
    }));
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve,
    });
    const { c, calls } = fakeContext();

    void handler(new RequestConflict('/data/type', 'This endpoint writes "items", and the document names "trips".'), c);

    expect(resolve).not.toHaveBeenCalled();
    expect(calls[0].status).toBe(409);
    expect(JSON.parse(calls[0].data).errors[0]).toEqual({
      status: '409',
      code: 'test.request_conflict',
      title: 'Conflict',
      detail: 'This endpoint writes "items", and the document names "trips".',
      source: { pointer: '/data/type' },
    });
    expect(captured[0].properties).toMatchObject({
      status: 409,
      claimedBy: 'request',
      'exception.type': 'RequestConflict',
    });
  });

  it('answers a request document asking an unsupported write 403, naming the pointer, before resolve sees it', () => {
    const resolve = vi.fn<NonNullable<ErrorHandlerOptions['resolve']>>(() => ({
      status: 500,
      errors: [{ code: 'mapped' }],
    }));
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve,
    });
    const { c, calls } = fakeContext();

    void handler(new RequestForbidden('/data/attributes/note', 'This endpoint does not write "note" on "items".'), c);

    expect(resolve).not.toHaveBeenCalled();
    expect(calls[0].status).toBe(403);
    expect(JSON.parse(calls[0].data).errors[0]).toEqual({
      status: '403',
      code: 'test.request_forbidden',
      title: 'Forbidden',
      detail: 'This endpoint does not write "note" on "items".',
      source: { pointer: '/data/attributes/note' },
    });
    expect(captured[0].properties).toMatchObject({
      status: 403,
      claimedBy: 'request',
      'exception.type': 'RequestForbidden',
    });
  });

  it('maps a bare HTTPException by status via the base registry', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();

    void handler(new HTTPException(403, { message: 'nope' }), c);

    expect(calls[0].status).toBe(403);
    expect(JSON.parse(calls[0].data).errors[0]).toMatchObject({
      status: '403',
      code: 'test.forbidden',
      title: 'Forbidden',
      detail: 'nope',
    });
  });

  it('maps a bare 429 HTTPException to the base registry title and code', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();

    void handler(new HTTPException(429, { message: 'slow down' }), c);

    expect(calls[0].status).toBe(429);
    expect(JSON.parse(calls[0].data).errors[0]).toStrictEqual({
      status: '429',
      code: 'test.too_many_requests',
      title: 'Too Many Requests',
      detail: 'slow down',
    });
  });

  it("renders a guard's Unauthenticated as this surface's own 401", () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();

    void handler(new Unauthenticated(), c);

    expect(calls[0].status).toBe(401);
    expect(JSON.parse(calls[0].data).errors[0]).toStrictEqual({
      status: '401',
      code: 'test.unauthenticated',
      title: 'Unauthenticated',
    });
  });

  it('names the challenge on a 401', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer realm="api"',
    });
    const { c, calls } = fakeContext();
    void handler(new Unauthenticated(), c);
    expect(calls[0].headers['WWW-Authenticate']).toBe('Bearer realm="api"');
  });

  it('names the challenge on a 401 resolve answers', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer realm="api"',
      resolve: () => ({ status: 401, errors: [{ status: '401', code: 'test.token_expired', title: 'Unauthorized' }] }),
    });
    const { c, calls } = fakeContext();
    void handler(new Error('expired'), c);
    expect(calls[0].headers['WWW-Authenticate']).toBe('Bearer realm="api"');
  });

  it('names the challenge on a 401 JsonApiError', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer realm="api"',
    });
    const { c, calls } = fakeContext();
    void handler(new JsonApiError({ code: 'test.unauthenticated', status: 401, title: 'Unauthorized' }), c);
    expect(calls[0].headers['WWW-Authenticate']).toBe('Bearer realm="api"');
  });

  it('names the challenge on a bare 401 HTTPException', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer realm="api"',
    });
    const { c, calls } = fakeContext();
    void handler(new HTTPException(401, { message: 'nope' }), c);
    expect(calls[0].headers['WWW-Authenticate']).toBe('Bearer realm="api"');
  });

  it("keeps a 401 HTTPException's own WWW-Authenticate rather than naming a second challenge", () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer realm="api"',
    });
    const { c, calls } = fakeContext();
    const res = new Response(null, { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="legacy"' } });
    void handler(new HTTPException(401, { res }), c);
    expect(calls[0].headers['www-authenticate']).toBe('Basic realm="legacy"');
  });

  it('keeps the headers of an HTTPException carrying a response', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();
    const res = new Response(null, { status: 429, headers: { 'Retry-After': '30' } });
    void handler(new HTTPException(429, { res }), c);
    // A `Headers` instance normalizes every name to lowercase on iteration - a header list keeps this
    // one's value, not its wire casing, which HTTP treats as the same header either way.
    expect(calls[0].headers['retry-after']).toBe('30');
    expect(calls[0].headers['Content-Type']).toBe('application/vnd.api+json');
  });

  it('renders a PermissionRefused as a 403 naming none of the permissions it refused', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();

    void handler(new PermissionRefused({ places: ['publish'] }), c);

    expect(calls[0].status).toBe(403);
    expect(calls[0].data).not.toContain('places');
    expect(JSON.parse(calls[0].data).errors[0]).toMatchObject({
      status: '403',
      code: 'test.forbidden',
      title: 'Forbidden',
    });
  });

  it('maps an unhandled error to a 500 document', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();

    void handler(new Error('boom'), c);

    expect(calls[0].status).toBe(500);
    expect(JSON.parse(calls[0].data).errors[0]).toStrictEqual({
      status: '500',
      code: 'test.internal_server_error',
      title: 'Internal Server Error',
    });
  });

  it('omits the detail of an HTTPException whose message only repeats its title', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();

    void handler(new HTTPException(404, { message: 'Not Found' }), c);

    expect(JSON.parse(calls[0].data).errors[0]).toStrictEqual({
      status: '404',
      code: 'test.not_found',
      title: 'Not Found',
    });
  });

  it('lets a transport resolve its own error type before the default dispatch', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve: (err) =>
        err.message === 'upstream'
          ? { status: 502, errors: [{ status: '502', code: 'bad_gateway', title: 'Bad Gateway' }] }
          : undefined,
    });
    const { c, calls } = fakeContext();

    void handler(new Error('upstream'), c);

    expect(calls[0].status).toBe(502);
    expect(JSON.parse(calls[0].data).errors[0].code).toBe('bad_gateway');
  });

  it('renders a request the validation hook rejected at its status, with every error object it carries', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c, calls } = fakeContext();
    const errors = [
      {
        status: '422',
        code: 'test.unprocessable_entity',
        title: 'Unprocessable Entity',
        detail: 'Required',
        source: { pointer: '/name' },
      },
      {
        status: '422',
        code: 'test.unprocessable_entity',
        title: 'Unprocessable Entity',
        detail: 'Too big',
        source: { pointer: '/gradeLevel' },
      },
    ];

    void handler(new RequestInvalid(422, errors), c);

    expect(calls[0].status).toBe(422);
    expect(calls[0].headers['Content-Type']).toBe('application/vnd.api+json');
    expect(JSON.parse(calls[0].data).errors).toStrictEqual(errors);
  });

  it('asks resolve before a rejected request and a JsonApiError', () => {
    const claimed = { status: 502, errors: [{ status: '502', code: 'test.claimed', title: 'Bad Gateway' }] };
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve: () => claimed,
    });
    const { c, calls } = fakeContext();

    void handler(new RequestInvalid(400, [{ status: '400', code: 'test.bad_request', title: 'Bad Request' }]), c);
    void handler(new JsonApiError({ code: 'test.not_found', status: 404, title: 'Not Found' }), c);

    expect(calls.map((call) => call.status)).toStrictEqual([502, 502]);
  });

  it('stamps a request id onto errors that carry none', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      requestId: (c) => c.req.header('cf-ray'),
    });
    const { c, calls } = fakeContext({ 'cf-ray': 'ray-123' });

    void handler(new JsonApiError({ code: 'x', status: 400, title: 'Bad Request' }), c);

    expect(JSON.parse(calls[0].data).errors[0].id).toBe('ray-123');
  });

  it('logs the failure nothing claimed at error level, because the 500 it renders carries none of it', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c } = fakeContext();

    void handler(new Error('boom'), c);

    expect(captured).toHaveLength(1);
    expect(captured[0].level).toBe('error');
    expect(captured[0].properties).toMatchObject({
      method: 'GET',
      path: '/v1/things',
      status: 500,
      claimedBy: 'status',
      'exception.type': 'Error',
      'exception.message': 'boom',
    });
  });

  it('logs an answer resolve claimed at error level where it answers a 5xx', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve: () => ({ status: 502, errors: [{ status: '502', code: 'test.bad_gateway', title: 'Bad Gateway' }] }),
    });
    const { c } = fakeContext();

    void handler(new Error('upstream'), c);

    expect(captured).toHaveLength(1);
    expect(captured[0].level).toBe('error');
    expect(captured[0].properties).toMatchObject({ status: 502, claimedBy: 'resolve', 'exception.type': 'Error' });
  });

  it('logs an answer resolve claimed at warn level where it answers a 4xx', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve: () => ({ status: 404, errors: [{ status: '404', code: 'test.place.not_found', title: 'Not Found' }] }),
    });
    const { c } = fakeContext();

    void handler(new Error('no such place'), c);

    expect(captured).toHaveLength(1);
    expect(captured[0].level).toBe('warning');
    expect(captured[0].properties).toMatchObject({ status: 404, claimedBy: 'resolve' });
  });

  it('writes the fields the resolved entry logs', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve: () => ({
        status: 422,
        errors: [{ status: '422', code: 'test.invalid', title: 'Unprocessable Entity' }],
        logged: { value: 'Hello World' },
      }),
    });
    const { c } = fakeContext();

    void handler(new Error('invalid'), c);

    expect(captured[0].properties).toMatchObject({ value: 'Hello World' });
  });

  it('keeps its own fields over a logged key of the same name', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      resolve: () => ({
        status: 422,
        errors: [{ status: '422', code: 'test.invalid', title: 'Unprocessable Entity' }],
        logged: { status: 999, 'exception.type': 'x' },
      }),
    });
    const { c } = fakeContext();

    void handler(new Error('invalid'), c);

    expect(captured[0].properties).toMatchObject({ status: 422, 'exception.type': 'Error' });
  });

  it('logs a request the validation hook rejected at warn level', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c } = fakeContext();

    void handler(
      new RequestInvalid(422, [{ status: '422', code: 'test.unprocessable_entity', title: 'Unprocessable Entity' }]),
      c,
    );

    expect(captured).toHaveLength(1);
    expect(captured[0].level).toBe('warning');
    expect(captured[0].properties).toMatchObject({
      status: 422,
      claimedBy: 'validation',
      'exception.type': 'RequestInvalid',
    });
  });

  it('logs a JsonApiError at the level its own status decides', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c } = fakeContext();

    void handler(new JsonApiError({ code: 'x', status: 404, title: 'Not Found' }), c);

    expect(captured).toHaveLength(1);
    expect(captured[0].level).toBe('warning');
    expect(captured[0].properties).toMatchObject({
      status: 404,
      claimedBy: 'jsonapi',
      'exception.type': 'JsonApiError',
    });
  });

  it('logs the permissions a guard refused, which its own answer withholds', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c } = fakeContext();

    void handler(new PermissionRefused({ places: ['publish'] }), c);

    expect(captured).toHaveLength(1);
    expect(captured[0].level).toBe('warning');
    expect(captured[0].properties).toMatchObject({
      status: 403,
      claimedBy: 'auth',
      'exception.type': 'PermissionRefused',
      permissions: { places: ['publish'] },
    });
  });

  it("logs a guard's refusal at warn level, so a 401 or a 403 leaves a trace the request arrived", () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c } = fakeContext();

    void handler(new HTTPException(403, { message: 'nope' }), c);

    expect(captured).toHaveLength(1);
    expect(captured[0].level).toBe('warning');
    // No `exception.type`: hono's HTTPException leaves `name` at `Error`, so the status and the step are what name this line.
    expect(captured[0].properties).toMatchObject({ status: 403, claimedBy: 'status', 'exception.message': 'nope' });
  });

  it('writes the exception under the OpenTelemetry keys only, and leaves an empty message out', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, authenticationChallenge: 'Bearer' });
    const { c } = fakeContext();

    void handler(new Error(''), c);

    expect(captured[0].properties).toMatchObject({ 'exception.type': 'Error' });
    expect(captured[0].properties).not.toHaveProperty('exception.message');
    expect(captured[0].properties).not.toHaveProperty('type');
    expect(captured[0].properties).not.toHaveProperty('message');
  });

  it('carries the request id the transport reads onto every line', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      authenticationChallenge: 'Bearer',
      requestId: (c) => c.req.header('cf-ray'),
    });
    const { c } = fakeContext({ 'cf-ray': 'ray-123' });

    void handler(new JsonApiError({ code: 'x', status: 404, title: 'Not Found' }), c);

    expect(captured[0].properties).toMatchObject({ requestId: 'ray-123' });
  });
});
