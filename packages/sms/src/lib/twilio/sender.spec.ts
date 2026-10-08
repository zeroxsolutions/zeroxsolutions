import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  SmsMessageRejected,
  SmsProviderUnavailable,
  SmsRateLimited,
  SmsRecipientInvalid,
  SmsRecipientUnreachable,
  SmsSendFailed,
  SmsSenderNotRegistered,
} from '../sender/errors.js';
import type { SmsMessage } from '../sender/port.js';
import { TwilioSmsSender } from './sender.js';

/** Twilio's send call for the account below. */
const SEND_URL = 'https://api.twilio.com/2010-04-01/Accounts/AC0123456789abcdef0123456789abcdef/Messages.json';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

interface SentRequest {
  readonly authorization: string | null;
  readonly contentType: string | null;
  readonly form: Record<string, string>;
}

/** Answers Twilio's send call at `url` with `respond`, and returns what it was sent, in order. */
function answerSend(respond: () => Response | Promise<Response>, url: string = SEND_URL): SentRequest[] {
  const sent: SentRequest[] = [];
  server.use(
    http.post(url, async ({ request }) => {
      sent.push({
        authorization: request.headers.get('authorization'),
        contentType: request.headers.get('content-type'),
        form: Object.fromEntries(new URLSearchParams(await request.text())),
      });
      return respond();
    }),
  );
  return sent;
}

/** A Twilio refusal carrying `code`, shaped as Twilio's error dictionary prints one. */
function refusal(code: number | string, status = 400): Response {
  return HttpResponse.json(
    {
      code,
      message: 'The number +84901234567 is refused',
      more_info: `https://www.twilio.com/docs/errors/${code}`,
      status,
    },
    { status },
  );
}

const queued = (): Response =>
  HttpResponse.json({ sid: 'SM0123456789abcdef0123456789abcdef', status: 'queued' }, { status: 201 });

const message: SmsMessage = { from: 'TRIPVN', to: '+821012345678', text: 'Your code is 123456.' };

const options = { accountSid: 'AC0123456789abcdef0123456789abcdef', authToken: 'auth-token' };
const sender = new TwilioSmsSender(options);

describe('TwilioSmsSender', () => {
  it('posts one form-encoded message with Basic auth and answers the sid', async () => {
    const sent = answerSend(queued);

    const result = await sender.send(message);

    expect(result).toEqual({ messageId: 'SM0123456789abcdef0123456789abcdef' });
    expect(sent).toEqual([
      {
        authorization: `Basic ${btoa('AC0123456789abcdef0123456789abcdef:auth-token')}`,
        contentType: 'application/x-www-form-urlencoded',
        form: { To: '+821012345678', From: 'TRIPVN', Body: 'Your code is 123456.' },
      },
    ]);
  });

  it('sends a Messaging Service id as MessagingServiceSid rather than From', async () => {
    const sent = answerSend(queued);

    await sender.send({ ...message, from: 'MG0123456789abcdef0123456789abcdef' });

    expect(sent[0]?.form).toEqual({
      To: '+821012345678',
      MessagingServiceSid: 'MG0123456789abcdef0123456789abcdef',
      Body: 'Your code is 123456.',
    });
  });

  it('sends a sender that only starts with MG as From', async () => {
    const sent = answerSend(queued);

    await sender.send({ ...message, from: 'MGTRIPVN' });

    expect(sent[0]?.form).toMatchObject({ From: 'MGTRIPVN' });
    expect(sent[0]?.form).not.toHaveProperty('MessagingServiceSid');
  });

  it('never sends the reference, which Twilio has no field for', async () => {
    const sent = answerSend(queued);

    await sender.send({ ...message, reference: 'msg_01j9' });

    expect(Object.values(sent[0]?.form ?? {})).not.toContain('msg_01j9');
  });

  it('carries text outside ASCII unchanged', async () => {
    const sent = answerSend(queued);
    const text = 'Mã xác thực: 123456 인증';

    await sender.send({ ...message, text });

    expect(sent[0]?.form['Body']).toBe(text);
  });

  it.each(['0901234567', '+84 90 123 4567', '+0901234567', '84901234567', '+8490'])(
    'refuses %s as not E.164 without a request',
    async (to) => {
      const sent = answerSend(queued);

      await expect(sender.send({ ...message, to })).rejects.toBeInstanceOf(SmsRecipientInvalid);
      expect(sent).toEqual([]);
    },
  );

  it('sends to the configured origin, a trailing slash trimmed', async () => {
    const sent = answerSend(
      queued,
      'https://relay.example/2010-04-01/Accounts/AC0123456789abcdef0123456789abcdef/Messages.json',
    );
    const relayed = new TwilioSmsSender({ ...options, origin: 'https://relay.example/' });

    await relayed.send(message);

    expect(sent).toHaveLength(1);
  });

  it.each([
    [21211, SmsRecipientInvalid],
    [21614, SmsRecipientInvalid],
    [21612, SmsRecipientUnreachable],
    [21610, SmsRecipientUnreachable],
    [21212, SmsSenderNotRegistered],
    [21606, SmsSenderNotRegistered],
    [21408, SmsSenderNotRegistered],
    [21617, SmsMessageRejected],
    [20429, SmsRateLimited],
    [21611, SmsRateLimited],
    [20003, SmsSendFailed],
    [20005, SmsSendFailed],
    [99999, SmsSendFailed],
  ])('refuses code %i as %o, keeping the body as its cause', async (code, Refusal) => {
    answerSend(() => refusal(code));

    const error = await sender.send(message).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Refusal);
    expect((error as Error).message).not.toContain('+84901234567');
    expect((error as Error).cause).toMatchObject({ code });
  });

  it('reads a code that arrives as a string', async () => {
    answerSend(() => refusal('21211'));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsRecipientInvalid);
  });

  it('answers 429 as rate limited whatever its body, keeping the body as its cause', async () => {
    answerSend(() => new HttpResponse('slow down', { status: 429 }));

    const error = await sender.send(message).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SmsRateLimited);
    expect((error as Error).cause).toMatchObject({ status: 429, body: 'slow down' });
  });

  it('answers a 5xx as the provider failing, keeping its status and body as its cause', async () => {
    answerSend(() => refusal(20500, 503));

    const error = await sender.send(message).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SmsProviderUnavailable);
    expect((error as Error).cause).toMatchObject({ status: 503, body: expect.stringContaining('20500') });
  });

  it('answers a 4xx whose body is not JSON as the provider failing', async () => {
    answerSend(() => new HttpResponse('<html>bad request</html>', { status: 400 }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it('answers a body that is not JSON as the provider failing', async () => {
    answerSend(() => new HttpResponse('<html>gateway</html>', { status: 201 }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it('answers a rejected fetch as the provider failing', async () => {
    answerSend(() => HttpResponse.error());

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it('gives up after timeoutMs as the provider failing', async () => {
    answerSend(async () => {
      await delay(200);
      return queued();
    });
    const impatient = new TwilioSmsSender({ ...options, timeoutMs: 20 });

    await expect(impatient.send(message)).rejects.toBeInstanceOf(SmsProviderUnavailable);
  });

  it('answers a 4xx without a code as a refusal nothing names', async () => {
    answerSend(() => HttpResponse.json({ message: 'no' }, { status: 400 }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsSendFailed);
  });

  it('answers a 2xx without a sid as a refusal nothing names', async () => {
    answerSend(() => HttpResponse.json({ status: 'queued' }, { status: 201 }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsSendFailed);
  });
});
