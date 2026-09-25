import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  SmsBalanceExhausted,
  SmsMessageRejected,
  SmsProviderUnavailable,
  SmsRateLimited,
  SmsRecipientInvalid,
  SmsRecipientUnreachable,
  SmsSendFailed,
  SmsSenderNotRegistered,
} from '../sender/errors.js';
import type { SmsMessage } from '../sender/port.js';
import { EsmsSmsSender } from './sender.js';

/** eSMS's send call, spelled here rather than imported so a changed URL turns this file red. */
const SEND_URL = 'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

/** Answers eSMS's send call with `respond`, and returns the JSON bodies it was sent, in order. */
function answerSend(respond: () => Response): unknown[] {
  const bodies: unknown[] = [];
  server.use(
    http.post(SEND_URL, async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
  );
  return bodies;
}

/** An eSMS answer carrying `code`, shaped as eSMS's documentation prints a refusal. */
function refusal(code: string): Response {
  return HttpResponse.json({ CodeResult: code, CountRegenerate: 0, ErrorMessage: 'refused 0901234567' });
}

const message: SmsMessage = { from: 'TRIPVN', to: '+84901234567', text: 'Ma xac thuc cua ban la 123456.' };

const sender = new EsmsSmsSender({ apiKey: 'api-key', secretKey: 'secret-key' });

describe('EsmsSmsSender', () => {
  it('sends one customer-care message under the brandname, the number in national form', async () => {
    const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', CountRegenerate: 0, SMSID: 'sms-1' }));

    const result = await sender.send(message);

    expect(result).toEqual({ messageId: 'sms-1' });
    expect(bodies).toEqual([
      {
        ApiKey: 'api-key',
        SecretKey: 'secret-key',
        Brandname: 'TRIPVN',
        SmsType: '2',
        Phone: '0901234567',
        Content: 'Ma xac thuc cua ban la 123456.',
        IsUnicode: '0',
      },
    ]);
  });

  it('marks text outside ASCII as unicode', async () => {
    const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' }));

    await sender.send({ ...message, text: 'M\u00e3 x\u00e1c th\u1ef1c c\u1ee7a b\u1ea1n l\u00e0 123456.' });

    expect(bodies).toMatchObject([{ IsUnicode: '1' }]);
  });

  it('sends the sandbox flag, the reference and the callback only when configured', async () => {
    const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' }));
    const configured = new EsmsSmsSender({
      apiKey: 'api-key',
      secretKey: 'secret-key',
      sandbox: true,
      callbackUrl: 'https://app.example/esms-callback/token',
    });

    await configured.send({ ...message, reference: 'msg_01j9' });

    expect(bodies).toMatchObject([
      { Sandbox: '1', RequestId: 'msg_01j9', CallbackUrl: 'https://app.example/esms-callback/token' },
    ]);
  });

  it('answers a repeated reference as the send it repeats', async () => {
    // eSMS refuses a RequestId it saw in the last 24 hours with 124 and no SMSID. A queue retrying a
    // send whose answer was lost reaches exactly this, and the first send did go out.
    answerSend(() => refusal('124'));

    expect(await sender.send({ ...message, reference: 'msg_01j9' })).toEqual({ messageId: 'msg_01j9' });
  });

  it('treats 124 without a reference as a refusal it cannot name', async () => {
    answerSend(() => refusal('124'));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsSendFailed);
  });

  it.each([
    ['108', SmsRecipientInvalid],
    ['99', SmsRecipientUnreachable],
    ['104', SmsSenderNotRegistered],
    ['177', SmsSenderNotRegistered],
    ['146', SmsMessageRejected],
    ['201', SmsMessageRejected],
    ['103', SmsBalanceExhausted],
    ['160', SmsRateLimited],
    ['101', SmsSendFailed],
    ['140', SmsSendFailed],
    ['143', SmsSendFailed],
    ['999', SmsSendFailed],
  ] as const)('raises eSMS code %s as %o', async (code, Refusal) => {
    answerSend(() => refusal(code));

    await expect(sender.send(message)).rejects.toBeInstanceOf(Refusal);
  });

  it("keeps eSMS's answer as the cause and says the same thing whatever it said", async () => {
    // eSMS's ErrorMessage can name the number, so it stays in `cause`, which a caller never logs.
    answerSend(() => refusal('108'));

    const error = await sender.send(message).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ cause: { CodeResult: '108', ErrorMessage: 'refused 0901234567' } });
    expect((error as Error).message).toBe(new SmsRecipientInvalid().message);
  });

  it('reads an answer that is not 2xx as the provider failing', async () => {
    answerSend(() => new HttpResponse(null, { status: 503 }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it('reads a body that is not JSON as the provider failing', async () => {
    answerSend(() => new HttpResponse('<html>maintenance</html>', { headers: { 'content-type': 'text/html' } }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it('reads a dropped connection as the provider failing', async () => {
    answerSend(() => HttpResponse.error());

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it.each(['+12025550123', '0901234567', '+84 90 123 4567', '+84901'])(
    'refuses %s, not a well-formed +84 number, without asking eSMS',
    async (to) => {
      const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' }));

      await expect(sender.send({ ...message, to })).rejects.toBeInstanceOf(SmsRecipientInvalid);
      expect(bodies).toEqual([]);
    },
  );

  it('refuses a reference longer than eSMS keeps, without asking eSMS', async () => {
    const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' }));

    await expect(sender.send({ ...message, reference: 'r'.repeat(51) })).rejects.toBeInstanceOf(SmsSendFailed);
    expect(bodies).toEqual([]);
  });

  it('refuses an empty reference, without asking eSMS', async () => {
    const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' }));

    await expect(sender.send({ ...message, reference: '' })).rejects.toBeInstanceOf(SmsSendFailed);
    expect(bodies).toEqual([]);
  });

  it('sends a reference at the length bound as RequestId', async () => {
    const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' }));
    const reference = 'r'.repeat(50);

    await sender.send({ ...message, reference });

    expect(bodies).toMatchObject([{ RequestId: reference }]);
  });

  it('resolves an accepted send with no SMSID to the reference it was sent with', async () => {
    answerSend(() => HttpResponse.json({ CodeResult: '100' }));

    const result = await sender.send({ ...message, reference: 'msg_01j9' });

    expect(result).toEqual({ messageId: 'msg_01j9' });
  });

  it('treats an accepted send with neither an SMSID nor a reference as unresolvable', async () => {
    answerSend(() => HttpResponse.json({ CodeResult: '100' }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsSendFailed);
  });

  it('reads a numeric CodeResult the same as a string one', async () => {
    answerSend(() => HttpResponse.json({ CodeResult: 100, SMSID: 'sms-1' }));

    await expect(sender.send(message)).resolves.toEqual({ messageId: 'sms-1' });
  });

  it.each([null, []])('reads a JSON answer that is not an object as the provider failing', async (body) => {
    answerSend(() => HttpResponse.json(body));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it('treats a send that outlives the timeout as the provider failing', async () => {
    // AbortSignal.timeout's own internal timer does not run under vitest's fake timers (verified: a
    // faked clock advanced past a live AbortSignal.timeout(50) never aborts it), so this substitutes a
    // short real duration for the constant, keeping the wait real rather than simulated.
    const realAbortSignalTimeout = AbortSignal.timeout.bind(AbortSignal);
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => realAbortSignalTimeout(20));
    try {
      server.use(
        http.post(SEND_URL, async () => {
          await delay('infinite');
          return HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' });
        }),
      );

      await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);

      expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it('gives up after the timeout a caller configures', async () => {
    server.use(
      http.post(SEND_URL, async () => {
        await delay('infinite');
        return HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' });
      }),
    );
    const impatient = new EsmsSmsSender({ apiKey: 'api-key', secretKey: 'secret-key', timeoutMs: 20 });

    await expect(impatient.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it('sends to the endpoint a caller configures instead of eSMS itself', async () => {
    const relayed: unknown[] = [];
    server.use(
      http.post('https://relay.example/esms', async ({ request }) => {
        relayed.push(await request.json());
        return HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' });
      }),
    );
    const viaRelay = new EsmsSmsSender({
      apiKey: 'api-key',
      secretKey: 'secret-key',
      endpoint: 'https://relay.example/esms',
    });

    await expect(viaRelay.send(message)).resolves.toEqual({ messageId: 'sms-1' });
    expect(relayed).toHaveLength(1);
  });

  it('cancels the body of a non-2xx answer instead of leaving it unread', async () => {
    // msw's node interceptor never settles a real ReadableStream's own cancel() once it has piped
    // that stream through a mocked Response, so this spies the getter instead: it stands in for
    // whatever stream eSMS's answer carries and records whether the adapter cancelled it.
    let cancelled = false;
    const bodyGetter = vi.spyOn(Response.prototype, 'body', 'get').mockReturnValue({
      cancel: async () => {
        cancelled = true;
      },
    } as unknown as ReadableStream<Uint8Array>);
    try {
      answerSend(() => new HttpResponse(null, { status: 503 }));

      await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);

      expect(cancelled).toBe(true);
    } finally {
      bodyGetter.mockRestore();
    }
  });

  it('treats a body that fails to cancel as the provider failing, not a raw rejection', async () => {
    // A reset socket after the headers, or the abort signal firing before cancel() settles, can
    // reject that call; the rejection must not escape send() as anything other than
    // SmsProviderUnavailable.
    const bodyGetter = vi.spyOn(Response.prototype, 'body', 'get').mockReturnValue({
      cancel: () => Promise.reject(new TypeError('terminated')),
    } as unknown as ReadableStream<Uint8Array>);
    try {
      answerSend(() => new HttpResponse(null, { status: 503 }));

      await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
    } finally {
      bodyGetter.mockRestore();
    }
  });
});
