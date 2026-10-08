# Twilio adapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `@zeroxsolutions/sms/twilio` exports a `TwilioSmsSender` that sends one SMS through Twilio's Messages API and raises the port's refusal classes.

**Architecture:** A new folder `packages/sms/src/lib/twilio/` beside `esms/`, holding the sender, its barrel and its specs, and one new `exports` entry. The sender posts a form body with Basic auth over the global `fetch` and translates Twilio's error `code` through one table onto the existing classes in `src/lib/sender/errors.ts`. No class, type or root export changes.

**Tech Stack:** TypeScript (ESM, NodeNext), vitest, msw 2.15.0 (already a devDependency), nx release.

**Spec:** `docs/specs/2026-10-08-sms-twilio-adapter-design.md`

## Global Constraints

- Released as `0.1.2` (the tool shifts a feature to a patch under `0.x`); every change additive; nothing from `./twilio` reaches the root entry.
- No new dependency: global `fetch`, `btoa`, `URLSearchParams`, `AbortSignal.timeout` only.
- Request: `POST {endpoint}/2010-04-01/Accounts/{accountSid}/Messages.json`, `authorization: Basic base64(accountSid:authToken)`, `content-type: application/x-www-form-urlencoded`, fields `To`, `MessagingServiceSid` or `From`, `Body`.
- `endpoint` defaults to `https://api.twilio.com`; `timeoutMs` defaults to `10_000`.
- `message.from` matching `/^MG[0-9a-fA-F]{32}$/` goes as `MessagingServiceSid`, anything else as `From`.
- `message.to` not matching `/^\+[1-9]\d{7,14}$/` throws `SmsRecipientInvalid` before any request.
- `reference` is never sent.
- `201` with a string `sid` answers `{ messageId: sid }`.
- Refusal table: `21211`, `21614` -> `SmsRecipientInvalid`; `21612`, `21610` -> `SmsRecipientUnreachable`; `21212`, `21606`, `21408` -> `SmsSenderNotRegistered`; `21617` -> `SmsMessageRejected`; `20429`, `21611` -> `SmsRateLimited`; any other code -> `SmsSendFailed`.
- HTTP `429` -> `SmsRateLimited` whatever the body; `5xx`, a rejected or timed-out `fetch`, a body that is not JSON -> `SmsProviderUnavailable`; a `4xx` without a readable `code`, a `2xx` without a string `sid` -> `SmsSendFailed`.
- Every refusal carries Twilio's body (or the thrown error) in `cause` and keeps the class's constant message.
- Comments and docs are plain ASCII.
- Commits: conventional, scope `sms` (`feat(sms): ...`, `test(sms): ...`, `docs(sms): ...`), ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. An `endpoint` given with a trailing slash (`https://relay.example/`) must not produce `//2010-04-01`; the URL is built by trimming trailing slashes.
2. A `to` in national form (`0901234567`) or with spaces (`+84 90 123 4567`) is refused with `SmsRecipientInvalid` and no request is made.
3. A `from` that starts with `MG` but is not 34 characters of `MG` plus hex (`MGTRIPVN`) is sent as `From`, not `MessagingServiceSid`.
4. Text outside ASCII (`Ma xac thuc` with Vietnamese diacritics, `\uC778\uC99D`) reaches the form body unchanged, because `URLSearchParams` percent-encodes UTF-8.
5. Twilio's `code` arriving as a string (`"21211"`) maps the same as the number `21211`.

Each line has its test in Task 1.

---

### Task 1: `TwilioSmsSender` and the `./twilio` subpath

**Files:**
- Create: `packages/sms/src/lib/twilio/sender.ts`
- Create: `packages/sms/src/lib/twilio/index.ts`
- Create: `packages/sms/src/lib/twilio/sender.spec.ts`
- Modify: `packages/sms/package.json` (the `exports` map, after the `./esms` entry)

**Interfaces:**
- Consumes: `ISmsSender`, `SmsMessage`, `SendSmsResult` from `../sender/port.js`; `SmsMessageRejected`, `SmsProviderUnavailable`, `SmsRateLimited`, `SmsRecipientInvalid`, `SmsRecipientUnreachable`, `SmsSendFailed`, `SmsSenderNotRegistered` from `../sender/errors.js`.
- Produces: `class TwilioSmsSender implements ISmsSender` with `constructor(options: TwilioSmsSenderOptions)` and `send(message: SmsMessage): Promise<SendSmsResult>`; `interface TwilioSmsSenderOptions { accountSid: string; authToken: string; endpoint?: string; timeoutMs?: number }` (all `readonly`); both exported from `@zeroxsolutions/sms/twilio`.

- [ ] **Step 1: Write the failing spec**

`packages/sms/src/lib/twilio/sender.spec.ts`:

```ts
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

/** Twilio's send call for the account below, spelled here so a changed URL turns this file red. */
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
    { code, message: 'The number +84901234567 is refused', more_info: `https://www.twilio.com/docs/errors/${code}`, status },
    { status },
  );
}

const queued = (): Response => HttpResponse.json({ sid: 'SM0123456789abcdef0123456789abcdef', status: 'queued' }, { status: 201 });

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
    const text = 'M\u00e3 x\u00e1c th\u1ef1c: 123456 \uC778\uC99D';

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

  it('sends to the configured endpoint, a trailing slash trimmed', async () => {
    const sent = answerSend(
      queued,
      'https://relay.example/2010-04-01/Accounts/AC0123456789abcdef0123456789abcdef/Messages.json',
    );
    const relayed = new TwilioSmsSender({ ...options, endpoint: 'https://relay.example/' });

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

  it('answers 429 as rate limited whatever its body', async () => {
    answerSend(() => new HttpResponse('slow down', { status: 429 }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(SmsRateLimited);
  });

  it('answers a 5xx as the provider failing', async () => {
    answerSend(() => refusal(20500, 503));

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
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm nx run @zeroxsolutions/sms:test -- src/lib/twilio/sender.spec.ts`
Expected: FAIL, `Failed to resolve import "./sender.js"`.

- [ ] **Step 3: Write the sender**

`packages/sms/src/lib/twilio/sender.ts`:

```ts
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

/** Twilio's REST host; the default `endpoint`. */
const TWILIO_API = 'https://api.twilio.com';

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
  /** Where the send call goes, Twilio's own host by default. */
  readonly endpoint?: string;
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
    const endpoint = (this.options.endpoint ?? TWILIO_API).replace(/\/+$/, '');
    try {
      return await fetch(`${endpoint}/2010-04-01/Accounts/${this.options.accountSid}/Messages.json`, {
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
```

`packages/sms/src/lib/twilio/index.ts`:

```ts
/** The Twilio half: the sender backed by Twilio's Messages API. */
export { TwilioSmsSender, type TwilioSmsSenderOptions } from './sender.js';
```

Note: `fetch` sets `content-type: application/x-www-form-urlencoded;charset=UTF-8` itself for a `URLSearchParams` body when no header is given; the explicit header above keeps it exactly `application/x-www-form-urlencoded`, which the spec's first case asserts.

- [ ] **Step 4: Add the subpath to the exports map**

In `packages/sms/package.json`, after the `"./esms"` entry:

```json
    "./twilio": {
      "types": "./dist/lib/twilio/index.d.ts",
      "import": "./dist/lib/twilio/index.js",
      "default": "./dist/lib/twilio/index.js"
    }
```

- [ ] **Step 5: Run the spec to see it pass, then the package gate**

Run: `pnpm nx run @zeroxsolutions/sms:test -- src/lib/twilio/sender.spec.ts`
Expected: PASS, every case.

Run: `pnpm nx run-many -t lint,typecheck,build,test -p @zeroxsolutions/sms` (heavy: ask the gate first)
Expected: all green; `packages/sms/dist/lib/twilio/index.js` and `index.d.ts` exist.

- [ ] **Step 6: Commit**

```bash
git add packages/sms/src/lib/twilio packages/sms/package.json
git commit -F <message file>   # feat(sms): send through twilio for numbers outside vietnam
```

### Task 2: The live case and the README

**Files:**
- Create: `packages/sms/src/lib/twilio/sender.live.spec.ts`
- Modify: `packages/sms/README.md` (description line, the `reference` paragraph under "The port", a `## Twilio` section after `## eSMS` and its `### Delivery reports`)
- Modify: `packages/sms/package.json` (`description`)

**Interfaces:**
- Consumes: `TwilioSmsSender` and `TwilioSmsSenderOptions` from Task 1 (`./sender.js`); `SmsRecipientInvalid`, `SmsSenderNotRegistered` from `../sender/errors.js`.
- Produces: nothing code depends on.

- [ ] **Step 1: Write the live case**

`packages/sms/src/lib/twilio/sender.live.spec.ts`:

```ts
import { SmsRecipientInvalid, SmsSenderNotRegistered } from '../sender/errors.js';
import { TwilioSmsSender } from './sender.js';

const accountSid = process.env['TWILIO_TEST_ACCOUNT_SID'];
const authToken = process.env['TWILIO_TEST_AUTH_TOKEN'];

/** Twilio's test-credentials sender that passes validation; test credentials send and charge nothing. */
const MAGIC_FROM = '+15005550006';

// Skipped without test credentials, so the workspace gate needs none; run by hand before a release:
// TWILIO_TEST_ACCOUNT_SID=... TWILIO_TEST_AUTH_TOKEN=... pnpm nx run @zeroxsolutions/sms:test
describe.skipIf(!accountSid || !authToken)('TwilioSmsSender against Twilio test credentials', () => {
  const sender = new TwilioSmsSender({ accountSid: accountSid ?? '', authToken: authToken ?? '' });

  it('has a message queued as the adapter builds it', async () => {
    const result = await sender.send({ from: MAGIC_FROM, to: '+821012345678', text: 'Your code is 123456.' });

    expect(result.messageId).toMatch(/^SM/);
  });

  it('reads the invalid-number refusal', async () => {
    await expect(
      sender.send({ from: MAGIC_FROM, to: '+15005550001', text: 'Your code is 123456.' }),
    ).rejects.toBeInstanceOf(SmsRecipientInvalid);
  });

  it('reads the geographic-permission refusal', async () => {
    await expect(
      sender.send({ from: MAGIC_FROM, to: '+15005550003', text: 'Your code is 123456.' }),
    ).rejects.toBeInstanceOf(SmsSenderNotRegistered);
  });
});
```

- [ ] **Step 2: Run it without credentials to see it skip**

Run: `pnpm nx run @zeroxsolutions/sms:test -- src/lib/twilio/sender.live.spec.ts`
Expected: `3 skipped`, exit 0.

- [ ] **Step 3: Update the README**

Replace the `reference` paragraph under "The port" with:

```md
`reference` is optional: the caller's own id for the message. An adapter whose provider refuses a
repeated id sends it, so a send retried after a lost answer cannot deliver and charge twice. Twilio
takes no such id, so its adapter ignores `reference`.
```

After the eSMS section's `### Delivery reports` subsection, add:

````md
## Twilio

`@zeroxsolutions/sms/twilio` sends through [Twilio](https://www.twilio.com)'s Messages API, for
numbers outside the countries a local provider covers. It posts a form body with Basic auth over the
runtime's own `fetch`, so it installs nothing and runs on workerd as on Node.

```ts
import { TwilioSmsSender } from '@zeroxsolutions/sms/twilio';

const sender = new TwilioSmsSender({
  accountSid: env.TWILIO_ACCOUNT_SID,
  authToken: env.TWILIO_AUTH_TOKEN,
});

const { messageId } = await sender.send({
  from: 'MG0123456789abcdef0123456789abcdef',
  to: '+821012345678',
  text: 'Your code is 123456.',
});
```

`from` is a Messaging Service id (`MG` and 32 hex digits), sent as `MessagingServiceSid`, or a Twilio
number or alphanumeric sender id, sent as `From`. A Messaging Service picks the sender per destination
from a pool the account configures. A `to` that is not E.164 is refused before any request is made.

`send` resolving means Twilio queued the message, not that the handset received it.

| Twilio error `code`                     | Refusal                   |
| --------------------------------------- | ------------------------- |
| `21211`, `21614`                        | `SmsRecipientInvalid`     |
| `21612`, `21610`                        | `SmsRecipientUnreachable` |
| `21212`, `21606`, `21408`               | `SmsSenderNotRegistered`  |
| `21617`                                 | `SmsMessageRejected`      |
| `20429`, `21611`, or HTTP 429           | `SmsRateLimited`          |
| 5xx, not JSON, or no answer in time     | `SmsProviderUnavailable`  |
| any other                               | `SmsSendFailed`           |

`21610` is a recipient who replied STOP. `21408` is the account's geographic permissions refusing the
destination country. Twilio has no code for an empty balance: a suspended account answers `20005`,
which is `SmsSendFailed`.

Twilio takes no idempotency key. `SmsProviderUnavailable` may follow a send Twilio already queued, and
retrying it can deliver and charge twice.

The account has to meet four conditions no code can check:

1. Each destination country is enabled in its geographic permissions, or Twilio answers `21408`.
2. The sender suits each destination. The United States accepts no alphanumeric sender id.
3. A trial account sends only to numbers verified in it.
4. Test credentials, with `+15005550006` as `from`, send nothing and charge nothing.
````

In `packages/sms/package.json`, change `description` to:

```json
  "description": "The SMS seam: a composed message, the port that sends it, its typed refusals, and the eSMS and Twilio adapters behind that port. Knows nothing of templates, locales or delivery records - those stay in the product.",
```

And the README's first line under the title to:

```md
The SMS seam: a composed message, the port that sends it, its typed refusals, and the eSMS and
Twilio adapters behind it.
```

- [ ] **Step 4: Check the README example compiles**

Write the example into a scratch file under `packages/sms/src/lib/twilio/readme-example.ts` with `declare const env: { TWILIO_ACCOUNT_SID: string; TWILIO_AUTH_TOKEN: string };` above it, run `pnpm nx run @zeroxsolutions/sms:typecheck`, expect green, then delete the scratch file before committing.

- [ ] **Step 5: Commit**

```bash
git add packages/sms/src/lib/twilio/sender.live.spec.ts packages/sms/README.md packages/sms/package.json
git commit -F <message file>   # docs(sms): document the twilio adapter and its live case
```

## After both tasks (controller, not a task)

- Whole-branch review, PR to `master`, CI or the local gate green, merge with `--merge`.
- Release `@zeroxsolutions/sms` (shipped as `0.1.2`): `version --git-tag=false`, `changelog --from @zeroxsolutions/sms@0.1.1`, `publish`, push the tag by name. Read the released number off the run.
- Then travel#575's own spec and plan: bump `@zeroxsolutions/sms` in `packages/notification`, route `+84` to eSMS and the rest to Twilio, the secret pair, and the country list.
