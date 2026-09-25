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
import type { ISmsSender, SendSmsResult, SmsMessage } from '../sender/port.js';

/** eSMS's call that sends one message (developers.esms.vn, "Tin CSKH"); the default `endpoint`. */
const SEND_URL = 'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/';

/** `SmsType` 2, customer care: the type a brandname sends a one-time code as. */
const CUSTOMER_CARE = '2';

/** The `CodeResult` eSMS answers a request it accepted with. Accepted, not delivered. */
const ACCEPTED = '100';

/** The `CodeResult` eSMS answers a `RequestId` it saw in the last 24 hours with. */
const REPEATED_REQUEST = '124';

/** The longest `RequestId` eSMS accepts. */
const MAX_REFERENCE_LENGTH = 50;

/** Vietnam's national prefix plus a 9- or 10-digit subscriber number, the shape eSMS delivers to. */
const VIETNAM_PHONE = /^\+84\d{9,10}$/;

/**
 * How long a send waits for eSMS before giving up, unless `timeoutMs` says otherwise. A Worker waits
 * on a stalled subrequest as long as its client stays connected, so a send with no bound would hang
 * the caller rather than fail fast.
 */
const ESMS_SEND_TIMEOUT_MS = 10_000;

/**
 * Every `CodeResult` eSMS documents for this call that a caller acts on differently, and the class it
 * raises (developers.esms.vn, "Bang ma loi"). Any other code, `101` wrong keys and `140` IP not
 * whitelisted among them, raises `SmsSendFailed`.
 */
const REFUSALS = {
  '99': SmsRecipientUnreachable,
  '103': SmsBalanceExhausted,
  '104': SmsSenderNotRegistered,
  '108': SmsRecipientInvalid,
  '146': SmsMessageRejected,
  '160': SmsRateLimited,
  '177': SmsSenderNotRegistered,
  '201': SmsMessageRejected,
} as const satisfies Record<string, new (options?: ErrorOptions) => Error>;

/** eSMS's answer to the send call, as far as this adapter reads it. `CodeResult` arrives as either type. */
interface EsmsAnswer {
  readonly CodeResult?: string | number;
  readonly SMSID?: string;
}

/** How an `EsmsSmsSender` reaches the account. */
export interface EsmsSmsSenderOptions {
  readonly apiKey: string;
  readonly secretKey: string;
  /** `Sandbox=1`: eSMS accepts and answers, delivers nothing, and charges nothing. */
  readonly sandbox?: boolean;
  /** Sent as `CallbackUrl` on every message; eSMS calls it with the message's final status. */
  readonly callbackUrl?: string;
  /**
   * Where the send call goes, eSMS's own URL by default. A relay with a fixed egress address goes here
   * when the account only accepts whitelisted addresses (code `140`), since a Worker has none.
   */
  readonly endpoint?: string;
  /** How long a send waits for eSMS before refusing with `SmsProviderUnavailable`, 10 000 by default. */
  readonly timeoutMs?: number;
}

/** The class a `CodeResult` raises - `SmsSendFailed` wherever it is not one of the table's own keys. */
function refusalClassOf(code: string | undefined): new (options?: ErrorOptions) => Error {
  return code !== undefined && Object.hasOwn(REFUSALS, code) ? REFUSALS[code as keyof typeof REFUSALS] : SmsSendFailed;
}

/**
 * Whether every character of `text` is ASCII. A code-point test rather than a `[^\x00-\x7f]` class,
 * which `no-control-regex` refuses.
 */
function isAscii(text: string): boolean {
  return [...text].every((character) => (character.codePointAt(0) ?? 0) <= 0x7f);
}

/** `+84901234567` as eSMS spells it, `0901234567`; `undefined` for a number that is not this shape. */
function nationalNumber(e164: string): string | undefined {
  return VIETNAM_PHONE.test(e164) ? `0${e164.slice(3)}` : undefined;
}

/**
 * Backs the SMS port with eSMS's REST API over the runtime's own `fetch`. Delivers inside Vietnam
 * only; `send` resolving means eSMS accepted the message, and its delivery report says whether the
 * handset received it.
 */
export class EsmsSmsSender implements ISmsSender {
  constructor(private readonly options: EsmsSmsSenderOptions) {}

  async send(message: SmsMessage): Promise<SendSmsResult> {
    const phone = nationalNumber(message.to);
    if (phone === undefined) throw new SmsRecipientInvalid();
    if (
      message.reference !== undefined &&
      (message.reference.length === 0 || message.reference.length > MAX_REFERENCE_LENGTH)
    ) {
      throw new SmsSendFailed();
    }

    const answer = await this.post({
      ApiKey: this.options.apiKey,
      SecretKey: this.options.secretKey,
      Brandname: message.from,
      SmsType: CUSTOMER_CARE,
      Phone: phone,
      Content: message.text,
      IsUnicode: isAscii(message.text) ? '0' : '1',
      ...(this.options.sandbox ? { Sandbox: '1' } : {}),
      ...(message.reference === undefined ? {} : { RequestId: message.reference }),
      ...(this.options.callbackUrl === undefined ? {} : { CallbackUrl: this.options.callbackUrl }),
    });
    const codeResult = answer.CodeResult === undefined ? undefined : String(answer.CodeResult);

    if (codeResult === ACCEPTED) {
      const messageId = answer.SMSID ?? message.reference;
      if (messageId !== undefined) return { messageId };
      throw new SmsSendFailed({ cause: answer });
    }
    if (codeResult === REPEATED_REQUEST && message.reference !== undefined) {
      return { messageId: message.reference };
    }
    const Refusal = refusalClassOf(codeResult);
    throw new Refusal({ cause: answer });
  }

  /** Sends `body` and reads eSMS's answer; anything short of a JSON object is the provider failing. */
  private async post(body: Record<string, string>): Promise<EsmsAnswer> {
    let response: Response;
    try {
      response = await fetch(this.options.endpoint ?? SEND_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? ESMS_SEND_TIMEOUT_MS),
      });
    } catch (cause) {
      throw new SmsProviderUnavailable({ cause });
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new SmsProviderUnavailable({ cause: new Error(`eSMS answered ${response.status}`) });
    }
    let answer: unknown;
    try {
      answer = await response.json();
    } catch (cause) {
      throw new SmsProviderUnavailable({ cause });
    }
    if (answer === null || typeof answer !== 'object' || Array.isArray(answer)) {
      throw new SmsProviderUnavailable({ cause: answer });
    }
    return answer as EsmsAnswer;
  }
}
