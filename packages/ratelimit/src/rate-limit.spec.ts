import { JsonApiError } from '@zeroxsolutions/response';
import { Hono } from 'hono';
import type { GetConnInfo } from 'hono/conninfo';
import { rateLimit, type Limiter } from './rate-limit.js';

const ADDRESS = '203.0.113.7';

/** The bindings a test app declares: three counters, and one binding that is not one. */
interface TestEnvironment {
  Bindings: {
    CREDENTIAL_LIMITER: Limiter;
    MAIL_LIMITER: Limiter;
    REST_LIMITER: Limiter;
    SOME_OTHER_BINDING: string;
  };
}

/** A counter that answers as told and keeps every key it was asked about, which is what the cases read. */
function counter(success = true): Limiter & { keys: string[] } {
  const keys: string[] = [];

  return {
    keys,
    limit({ key }): Promise<{ success: boolean }> {
      keys.push(key);

      return Promise.resolve({ success });
    },
  };
}

/** The runtime's answer for the caller's address, as the adapter Hono ships for one would give it. */
function reporting(address: string | undefined): GetConnInfo {
  return () => ({ remote: { address } });
}

/**
 * An app with the middleware on `<mount>/*` and a handler below it, so a case can tell a served call
 * from a refused one, and its refusal rendered the way a real surface's error handler renders it.
 */
function appOver(mount: string, connInfo: GetConnInfo): Hono<TestEnvironment> {
  const app = new Hono<TestEnvironment>();

  app.use(
    `${mount}/*`,
    rateLimit<TestEnvironment>({
      namespace: 'api',
      connInfo,
      buckets: [
        { binding: 'CREDENTIAL_LIMITER', calls: ['sign-in', 'email-otp/verify-email'] },
        { binding: 'MAIL_LIMITER', calls: ['forget-password'] },
      ],
      fallback: { binding: 'REST_LIMITER' },
    }),
  );
  app.all('*', (c) => c.text('served'));
  app.onError((error) => {
    if (!(error instanceof JsonApiError)) throw error;

    return Response.json({ code: error.code, title: error.title }, { status: error.status });
  });

  return app;
}

describe('rateLimit', () => {
  it('serves a call the bucket had room for, counted against that bucket under the reported address', async () => {
    const credential = counter();
    const app = appOver('/auth', reporting(ADDRESS));

    const response = await app.fetch(new Request('https://gateway.test/auth/sign-in'), {
      CREDENTIAL_LIMITER: credential,
      MAIL_LIMITER: counter(),
      REST_LIMITER: counter(),
      SOME_OTHER_BINDING: 'not a counter',
    });

    expect(response.status).toBe(200);
    expect(credential.keys).toStrictEqual([`CREDENTIAL_LIMITER:${ADDRESS}`]);
  });

  it('refuses a spent ceiling with the code this surface mints, and never reaches the handler', async () => {
    const app = appOver('/auth', reporting(ADDRESS));

    const response = await app.fetch(new Request('https://gateway.test/auth/sign-in'), {
      CREDENTIAL_LIMITER: counter(false),
      MAIL_LIMITER: counter(),
      REST_LIMITER: counter(),
      SOME_OTHER_BINDING: 'not a counter',
    });

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toStrictEqual({ code: 'api.rate_limited', title: 'Too Many Requests' });
  });

  it('counts a call no bucket names against the fallback rather than letting it through uncounted', async () => {
    const rest = counter();
    const app = appOver('/auth', reporting(ADDRESS));

    const response = await app.fetch(new Request('https://gateway.test/auth/an-endpoint-added-later'), {
      CREDENTIAL_LIMITER: counter(),
      MAIL_LIMITER: counter(),
      REST_LIMITER: rest,
      SOME_OTHER_BINDING: 'not a counter',
    });

    expect(response.status).toBe(200);
    expect(rest.keys).toStrictEqual([`REST_LIMITER:${ADDRESS}`]);
  });

  it('counts a path below a named call against the bucket of the call that claims its prefix', async () => {
    const credential = counter();
    const app = appOver('/auth', reporting(ADDRESS));

    await app.fetch(new Request('https://gateway.test/auth/sign-in/email'), {
      CREDENTIAL_LIMITER: credential,
      MAIL_LIMITER: counter(),
      REST_LIMITER: counter(),
      SOME_OTHER_BINDING: 'not a counter',
    });

    expect(credential.keys).toStrictEqual([`CREDENTIAL_LIMITER:${ADDRESS}`]);
  });

  it('refuses a caller the runtime reports no address for, without spending a ceiling on it', async () => {
    const credential = counter();
    const rest = counter();
    const app = appOver('/auth', reporting(undefined));

    const response = await app.fetch(new Request('https://gateway.test/auth/sign-in'), {
      CREDENTIAL_LIMITER: credential,
      MAIL_LIMITER: counter(),
      REST_LIMITER: rest,
      SOME_OTHER_BINDING: 'not a counter',
    });

    expect(response.status).toBe(429);
    expect([...credential.keys, ...rest.keys]).toStrictEqual([]);
  });

  it('reads the same table wherever it is mounted, because the calls are spelled relative to the mount', async () => {
    const mail = counter();
    const app = appOver('/somewhere/else', reporting(ADDRESS));

    await app.fetch(new Request('https://gateway.test/somewhere/else/forget-password'), {
      CREDENTIAL_LIMITER: counter(),
      MAIL_LIMITER: mail,
      REST_LIMITER: counter(),
      SOME_OTHER_BINDING: 'not a counter',
    });

    expect(mail.keys).toStrictEqual([`MAIL_LIMITER:${ADDRESS}`]);
  });
});
