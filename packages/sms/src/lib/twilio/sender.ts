import {
  SmsMessageRejected,
  SmsProviderUnavailable,
  SmsRateLimited,
  SmsRecipientInvalid,
  SmsRecipientUnreachable,
  SmsSendFailed,
  SmsSenderNotRegistered,
} from '../sender/errors.js';
import type { ISmsSender, SendSmsResult, SmsMessage } from '../sender/port.js';

/** Twilio's REST host; the default `origin`. */
const TWILIO_ORIGIN = 'https://api.twilio.com';

/** A Messaging Service id, which Twilio takes as `MessagingServiceSid` rather than `From`. */
const MESSAGING_SERVICE_SID = /^MG[0-9a-fA-F]{32}$/;

/** E.164: a plus, then 8 to 15 digits, the first not 0. Anything else never reaches the form body. */
const E164 = /^\+[1-9]\d{7,14}$/;

/** HTTP 429: Twilio throttling the account, whatever the body says. */
const TOO_MANY_REQUESTS = 429;

/**
 * How long a send waits for Twilio before giving up, unless `timeoutMs` says otherwise. A Worker waits
 * on a stalled subrequest as long as its client stays connected, so a send with no bound would hang
 * the caller rather than fail fast.
 */
const TWILIO_SEND_TIMEOUT_MS = 10_000;

/**
 * Every Twilio error `code` a caller acts on differently, and the class it raises (Twilio's error
 * dictionary). `21408` is the account's geographic permissions refusing the country, fixed in the
 * account as a sender is registered. Any other code, `20003` and `20005` among them, raises
 * `SmsSendFailed`.
 */
const REFUSALS = {
  '20429': SmsRateLimited,
  '21211': SmsRecipientInvalid,
  '21212': SmsSenderNotRegistered,
  '21408': SmsSenderNotRegistered,
  '21606': SmsSenderNotRegistered,
  '21610': SmsRecipientUnreachable,
  '21611': SmsRateLimited,
  '21612': SmsRecipientUnreachable,
  '21614': SmsRecipientInvalid,
  '21617': SmsMessageRejected,
} as const satisfies Record<string, new (options?: ErrorOptions) => Error>;

/** How a `TwilioSmsSender` reaches the account. */
export interface TwilioSmsSenderOptions {
  /** The account's `AC...` id: the path segment and the Basic-auth user. */
  readonly accountSid: string;
  /** The account's auth token: the Basic-auth password. */
  readonly authToken: string;
  /** Scheme and host the API path is appended to, Twilio's own by default. */
  readonly origin?: string;
  /** How long a send waits for Twilio before refusing with `SmsProviderUnavailable`, 10 000 by default. */
  readonly timeoutMs?: number;
}

/** The class a Twilio error `code` raises - `SmsSendFailed` wherever it is not one of the table's own keys. */
function refusalClassOf(code: unknown): new (options?: ErrorOptions) => Error {
  const key = typeof code === 'number' || typeof code === 'string' ? String(code) : undefined;
  return key !== undefined && Object.hasOwn(REFUSALS, key) ? REFUSALS[key as keyof typeof REFUSALS] : SmsSendFailed;
}

/** Whether `value` is a JSON object rather than an array, a primitive or null. */
function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Backs the SMS port with Twilio's Messages API over the runtime's own `fetch`. `send` resolving
 * means Twilio queued the message, not that the handset received it. Twilio takes no idempotency key,
 * so `reference` is not sent and a send retried after a lost answer can deliver twice.
 */
export class TwilioSmsSender implements ISmsSender {
  constructor(private readonly options: TwilioSmsSenderOptions) {}

  async send(message: SmsMessage): Promise<SendSmsResult> {
    if (!E164.test(message.to)) throw new SmsRecipientInvalid();

    const form = new URLSearchParams({ To: message.to });
    form.set(MESSAGING_SERVICE_SID.test(message.from) ? 'MessagingServiceSid' : 'From', message.from);
    form.set('Body', message.text);

    const response = await this.post(form);
    if (response.status === TOO_MANY_REQUESTS) {
      const body = await response.text().catch(() => undefined);
      throw new SmsRateLimited({ cause: { status: response.status, body } });
    }
    if (response.status >= 500) {
      const body = await response.text().catch(() => undefined);
      throw new SmsProviderUnavailable({ cause: { status: response.status, body } });
    }

    let answer: unknown;
    try {
      answer = await response.json();
    } catch (cause) {
      throw new SmsProviderUnavailable({ cause });
    }

    if (response.ok) {
      if (isObject(answer) && typeof answer['sid'] === 'string') return { messageId: answer['sid'] };
      throw new SmsSendFailed({ cause: answer });
    }
    const Refusal = refusalClassOf(isObject(answer) ? answer['code'] : undefined);
    throw new Refusal({ cause: answer });
  }

  /** Sends `form` to the account's Messages resource; a rejected or timed-out call is the provider failing. */
  private async post(form: URLSearchParams): Promise<Response> {
    const origin = (this.options.origin ?? TWILIO_ORIGIN).replace(/\/+$/, '');
    try {
      return await fetch(`${origin}/2010-04-01/Accounts/${encodeURIComponent(this.options.accountSid)}/Messages.json`, {
        method: 'POST',
        headers: {
          authorization: `Basic ${btoa(`${this.options.accountSid}:${this.options.authToken}`)}`,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: form,
        signal: AbortSignal.timeout(this.options.timeoutMs ?? TWILIO_SEND_TIMEOUT_MS),
      });
    } catch (cause) {
      throw new SmsProviderUnavailable({ cause });
    }
  }
}
