# eSMS Adapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `@zeroxsolutions/sms@0.1.0` ships its first provider, eSMS, behind `ISmsSender`, and reads
eSMS's delivery callback into a typed report.

**Architecture:** The root entry gains an optional `reference` on `SmsMessage`, a provider-neutral
`SmsDeliveryReport` type and a ninth refusal, `SmsDeliveryReportInvalid`. A new folder,
`src/lib/esms/`, holds `EsmsSmsSender` (one `fetch` POST per message, eSMS's codes mapped onto the
refusals) and `parseEsmsDeliveryReport`, and publishes as the subpath `@zeroxsolutions/sms/esms`.

**Tech Stack:** TypeScript 6 (`module: nodenext`), the platform's global `fetch`, vitest 4 under Node,
`msw@2.15.0` (`msw/node`) intercepting requests in specs, nx release.

**Spec:** `docs/specs/2026-09-25-sms-esms-adapter-design.md`

## Global Constraints

| Constraint                                                                                      | Check                                                                                                  |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Every change is additive: a caller of `send({ from, to, text })` compiles and behaves as before | `errors.spec.ts`'s `ConformingSender` still compiles, unchanged                                        |
| The subpath takes no runtime dependency and no peer dependency; it calls the global `fetch`     | `packages/sms/package.json` `dependencies` stays `{ "tslib": "^2.3.0" }` and has no `peerDependencies` |
| `fetch` is not a constructor parameter                                                          | `EsmsSmsSenderOptions` has exactly `apiKey`, `secretKey`, `sandbox?`, `callbackUrl?`                   |
| The entry is a folder's `index.ts`, mirrored under `dist/`                                      | `exports["./esms"]` names `./dist/lib/esms/index.js` and `./dist/lib/esms/index.d.ts`                  |
| Every refusal message is a constant; eSMS's body stays in `cause`                               | the refusal cases assert `cause` and a constant `message`                                              |
| The delivery report carries no phone number                                                     | `SmsDeliveryReport` has exactly `messageId`, `reference?`, `outcome`, `cost?`                          |
| `msw` is a plain pin in `packages/sms` `devDependencies`, `"2.15.0"`                            | one declarer in this workspace, so no catalog entry (`declaring-a-dependency`)                         |
| ASCII only in every file this plan touches                                                      | `LC_ALL=C grep -n '[^ -~]' <file>` prints nothing; Vietnamese in a spec is written with `\u` escapes   |
| The workspace sweep is green                                                                    | the pre-commit hook prints `Successfully ran targets lint, typecheck, build, test for 13 projects`     |

## Review Focus

1. **A retried send.** A queue retries a send whose answer was lost; with the same `reference`, eSMS
   answers `124` and the retry must answer the first send's id, not a refusal. Pinned by Task 2's
   "answers a repeated reference as the send it repeats".
2. **A number from outside Vietnam, or already in national form.** `+1 ...` or `0901...` must be
   refused before any request is made, since eSMS would bill or misroute it. Pinned by Task 2's
   "refuses a number outside +84 without asking eSMS" (both inputs).
3. **eSMS down or answering garbage.** A 503, an HTML error page, and a dropped connection must all be
   `SmsProviderUnavailable`, never a crash or `SmsSendFailed`. Pinned by Task 2's three
   provider-unavailable cases.
4. **A forged or malformed callback.** A query with no `SMSID`, or `TotalPrice=abc`, must throw
   `SmsDeliveryReportInvalid` so the product's route answers 400 rather than recording garbage.
   Pinned by Task 3's two invalid cases.
5. **A callback for a finished message with both counts at 0.** It must read `pending`, not
   `delivered`. Pinned by Task 3's "reads a finished message with no count as pending".

---

### Task 1: Widen the port

**Files:**

- Modify: `packages/sms/src/lib/sender/port.ts`
- Modify: `packages/sms/src/lib/sender/errors.ts`
- Modify: `packages/sms/src/index.ts`
- Test: `packages/sms/src/lib/sender/errors.spec.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `SmsMessage.reference?: string`; `SmsDeliveryReport` (`messageId: string`,
  `reference?: string`, `outcome: 'delivered' | 'failed' | 'pending'`,
  `cost?: { amount: number; currency: string }`); `SmsDeliveryReportInvalid` (an `Error` subclass,
  `constructor(options?: ErrorOptions)`). All three exported from the root entry. Tasks 2 and 3
  import them from `../sender/port.js` and `../sender/errors.js`.

- [ ] **Step 1: Write the failing tests**

In `errors.spec.ts`, change the count case to nine:

```ts
it('publishes nine of them', () => {
  // The count is what makes every case below mean something: with an empty barrel they all pass
  // having examined nothing.
  expect(refusals).toHaveLength(9);
});
```

and add, after the `describe('the port', ...)` block's existing case, inside it:

```ts
it('carries a caller reference beside the message', async () => {
  // `reference` is optional, so the three-field message above still compiles; this pins the
  // fourth field to the port rather than to one adapter.
  const message: SmsMessage = {
    from: 'TRIPVN',
    to: '+84900000000',
    text: 'Ma xac thuc cua ban la 123456.',
    reference: 'msg_01j9',
  };

  expect(await new ConformingSender().send(message)).toEqual({ messageId: 'sent-+84900000000' });
});

it('describes a delivery report without the number it was sent to', () => {
  // A report is logged, and a number in a logged type is how one leaks. `satisfies` turns a
  // widened type red here before it reaches a consumer.
  const report = {
    messageId: 'd8e0f1f0702544b2',
    reference: 'msg_01j9',
    outcome: 'delivered',
    cost: { amount: 470, currency: 'VND' },
  } satisfies SmsDeliveryReport;

  expect(Object.keys(report).sort()).toEqual(['cost', 'messageId', 'outcome', 'reference']);
});
```

and change the type import at the top to:

```ts
import type { ISmsSender, SendSmsResult, SmsDeliveryReport, SmsMessage } from '../../index.js';
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm nx run @zeroxsolutions/sms:test`
Expected: FAIL. "publishes nine of them" reports length 8; `pnpm nx run @zeroxsolutions/sms:typecheck`
fails on `reference` not existing in `SmsMessage` and `SmsDeliveryReport` not being exported.

- [ ] **Step 3: Widen `port.ts`**

Replace `SmsMessage` and add the report after `SendSmsResult`:

```ts
/**
 * One message, already composed. `from` is a single string where a mailbox takes a name and an
 * address pair, because an SMS sender is a brandname or a short code registered with the carriers.
 *
 * `to` is in E.164 and is not branded: which numbers a product accepts, and how it normalises one,
 * is the product's decision and not something this package can hold for it.
 *
 * `reference` is the caller's own id for this message. An adapter whose provider refuses a repeated
 * id sends it, so a retried send cannot deliver and charge twice; a provider without that check
 * ignores it.
 */
export interface SmsMessage {
  readonly from: string;
  readonly to: string;
  readonly text: string;
  readonly reference?: string;
}
```

```ts
/**
 * A message's final status as a provider reports it, in one shape whichever provider sent it. It
 * carries no phone number: the caller already holds the number through `messageId` or `reference`.
 */
export interface SmsDeliveryReport {
  /** The id `send` answered. */
  readonly messageId: string;
  /** The `reference` the message was sent with, when it had one. */
  readonly reference?: string;
  readonly outcome: 'delivered' | 'failed' | 'pending';
  /** What the provider charged, in integer minor units of `currency`. */
  readonly cost?: { readonly amount: number; readonly currency: string };
}
```

- [ ] **Step 4: Add the refusal**

In `errors.ts`, change the file docblock's first paragraph to:

```ts
/**
 * What a provider's refusal means, one class per meaning a caller acts on differently. An adapter
 * translates its own provider's codes onto these, so nothing above the port names a provider. The
 * last class is the one refusal not raised by a send: a delivery report that cannot be read.
```

and append:

```ts
/** A provider's delivery report is missing its message id or carries a count that is not a number. */
export class SmsDeliveryReportInvalid extends Error {
  constructor(options?: ErrorOptions) {
    super('The delivery report could not be read', options);
    this.name = 'SmsDeliveryReportInvalid';
  }
}
```

- [ ] **Step 5: Export them**

`packages/sms/src/index.ts`:

```ts
/** The SMS seam: one composed message, the port that sends it, and the refusals a provider raises through it. */
export {
  SmsBalanceExhausted,
  SmsDeliveryReportInvalid,
  SmsMessageRejected,
  SmsProviderUnavailable,
  SmsRateLimited,
  SmsRecipientInvalid,
  SmsRecipientUnreachable,
  SmsSendFailed,
  SmsSenderNotRegistered,
} from './lib/sender/errors.js';
export type { ISmsSender, SendSmsResult, SmsDeliveryReport, SmsMessage } from './lib/sender/port.js';
```

- [ ] **Step 6: Run them and watch them pass**

Run: `pnpm nx run-many -t typecheck test -p @zeroxsolutions/sms`
Expected: PASS, nine refusals in every `it.each`.

- [ ] **Step 7: Commit**

Write the message to a file, then commit by path:

```
feat(sms): carry a caller reference and describe a delivery report

A provider that refuses a repeated request id needs the caller's own id
to stop a retried send from charging twice, and a product reading a
provider's delivery callback needs one report shape whichever provider
sent it. Both are optional additions, so existing callers are unchanged.

Refs: zeroxsolutions/travel#25
Co-Authored-By: <the model you are> <noreply@anthropic.com>
```

```bash
git commit -F <message file> -- packages/sms/src/lib/sender/port.ts packages/sms/src/lib/sender/errors.ts packages/sms/src/index.ts packages/sms/src/lib/sender/errors.spec.ts
```

---

### Task 2: Send through eSMS

**Files:**

- Create: `packages/sms/src/lib/esms/sender.ts`
- Create: `packages/sms/src/lib/esms/index.ts`
- Create: `packages/sms/src/lib/esms/sender.spec.ts`
- Modify: `packages/sms/package.json` (`exports`, `devDependencies`)
- Modify: `pnpm-lock.yaml` (through `pnpm add`, never by hand)

**Interfaces:**

- Consumes: `SmsMessage` (with `reference?`), `SendSmsResult`, `ISmsSender` from `../sender/port.js`;
  the refusals from `../sender/errors.js` (Task 1).
- Produces: `EsmsSmsSender` and `EsmsSmsSenderOptions` from `@zeroxsolutions/sms/esms`. Task 3 adds to
  the same `index.ts`.

- [ ] **Step 1: Add `msw` and the subpath**

Run: `pnpm add -D msw@2.15.0 --filter @zeroxsolutions/sms`
Expected: `packages/sms/package.json` gains `"devDependencies": { "msw": "2.15.0" }` (pinned exact:
change a `^2.15.0` the add writes to `2.15.0`), and `pnpm-lock.yaml` changes.

Add to `exports` in `packages/sms/package.json`, after `"."`:

```json
    "./esms": {
      "types": "./dist/lib/esms/index.d.ts",
      "import": "./dist/lib/esms/index.js",
      "default": "./dist/lib/esms/index.js"
    }
```

- [ ] **Step 2: Write the failing spec**

`packages/sms/src/lib/esms/sender.spec.ts`:

```ts
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  SmsBalanceExhausted,
  SmsMessageRejected,
  SmsProviderUnavailable,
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

  it.each(['+12025550123', '0901234567'])('refuses %s, a number outside +84, without asking eSMS', async (to) => {
    const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' }));

    await expect(sender.send({ ...message, to })).rejects.toBeInstanceOf(SmsRecipientInvalid);
    expect(bodies).toEqual([]);
  });

  it('refuses a reference longer than eSMS keeps, without asking eSMS', async () => {
    const bodies = answerSend(() => HttpResponse.json({ CodeResult: '100', SMSID: 'sms-1' }));

    await expect(sender.send({ ...message, reference: 'r'.repeat(51) })).rejects.toBeInstanceOf(SmsSendFailed);
    expect(bodies).toEqual([]);
  });
});
```

- [ ] **Step 3: Run it and watch it fail**

Run: `pnpm nx run @zeroxsolutions/sms:test`
Expected: FAIL to import `./sender.js`.

- [ ] **Step 4: Write the sender**

`packages/sms/src/lib/esms/sender.ts`:

```ts
import {
  SmsBalanceExhausted,
  SmsMessageRejected,
  SmsProviderUnavailable,
  SmsRecipientInvalid,
  SmsRecipientUnreachable,
  SmsSendFailed,
  SmsSenderNotRegistered,
} from '../sender/errors.js';
import type { ISmsSender, SendSmsResult, SmsMessage } from '../sender/port.js';

/** eSMS's call that sends one message (developers.esms.vn, "Tin CSKH"). */
const SEND_URL = 'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/';

/** `SmsType` 2, customer care: the type a brandname sends a one-time code as. */
const CUSTOMER_CARE = '2';

/** The `CodeResult` eSMS answers a request it accepted with. Accepted, not delivered. */
const ACCEPTED = '100';

/** The `CodeResult` eSMS answers a `RequestId` it saw in the last 24 hours with. */
const REPEATED_REQUEST = '124';

/** The longest `RequestId` eSMS accepts. */
const MAX_REFERENCE_LENGTH = 50;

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
  '177': SmsSenderNotRegistered,
  '201': SmsMessageRejected,
} as const satisfies Record<string, new (options?: ErrorOptions) => Error>;

/** eSMS's answer to the send call, as far as this adapter reads it. */
interface EsmsAnswer {
  readonly CodeResult?: string;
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

/** `+84901234567` as eSMS spells it, `0901234567`; `undefined` for a number outside Vietnam. */
function nationalNumber(e164: string): string | undefined {
  return e164.startsWith('+84') ? `0${e164.slice(3)}` : undefined;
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
    if (message.reference !== undefined && message.reference.length > MAX_REFERENCE_LENGTH) {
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

    if (answer.CodeResult === ACCEPTED && answer.SMSID !== undefined) return { messageId: answer.SMSID };
    if (answer.CodeResult === REPEATED_REQUEST && message.reference !== undefined) {
      return { messageId: message.reference };
    }
    const Refusal = refusalClassOf(answer.CodeResult);
    throw new Refusal({ cause: answer });
  }

  /** Sends `body` and reads eSMS's answer; anything short of a JSON answer is the provider failing. */
  private async post(body: Record<string, string>): Promise<EsmsAnswer> {
    let response: Response;
    try {
      response = await fetch(SEND_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (cause) {
      throw new SmsProviderUnavailable({ cause });
    }
    if (!response.ok) throw new SmsProviderUnavailable({ cause: new Error(`eSMS answered ${response.status}`) });
    try {
      return (await response.json()) as EsmsAnswer;
    } catch (cause) {
      throw new SmsProviderUnavailable({ cause });
    }
  }
}
```

`packages/sms/src/lib/esms/index.ts`:

```ts
/** The eSMS half: the sender backed by eSMS's REST API. */
export { EsmsSmsSender, type EsmsSmsSenderOptions } from './sender.js';
```

- [ ] **Step 5: Run it and watch it pass**

Run: `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/sms`
Expected: PASS, and `ls packages/sms/dist/lib/esms/` lists `index.js`, `index.d.ts`, `sender.js`,
`sender.d.ts`.

- [ ] **Step 6: Commit**

```
feat(sms): send through esms

travel#25 cannot send a sign-in code without a provider, and eSMS is
the one chosen for SMS brandname in Vietnam. It has no maintained SDK,
so the adapter posts to its REST API over the runtime's fetch and maps
each code eSMS documents onto the refusal a caller acts on.

Refs: zeroxsolutions/travel#25
Co-Authored-By: <the model you are> <noreply@anthropic.com>
```

```bash
git add packages/sms/src/lib/esms/sender.ts packages/sms/src/lib/esms/index.ts packages/sms/src/lib/esms/sender.spec.ts
git commit -F <message file> -- packages/sms/src/lib/esms/sender.ts packages/sms/src/lib/esms/index.ts packages/sms/src/lib/esms/sender.spec.ts packages/sms/package.json pnpm-lock.yaml
```

---

### Task 3: Read eSMS's delivery callback

**Files:**

- Create: `packages/sms/src/lib/esms/delivery-report.ts`
- Create: `packages/sms/src/lib/esms/delivery-report.spec.ts`
- Modify: `packages/sms/src/lib/esms/index.ts`

**Interfaces:**

- Consumes: `SmsDeliveryReport` from `../sender/port.js`, `SmsDeliveryReportInvalid` from
  `../sender/errors.js` (Task 1).
- Produces: `parseEsmsDeliveryReport(query: URLSearchParams): SmsDeliveryReport` and
  `ESMS_CALLBACK_SOURCE_ADDRESSES: readonly string[]` from `@zeroxsolutions/sms/esms`.

- [ ] **Step 1: Write the failing spec**

`packages/sms/src/lib/esms/delivery-report.spec.ts`:

```ts
import { SmsDeliveryReportInvalid } from '../sender/errors.js';
import { ESMS_CALLBACK_SOURCE_ADDRESSES, parseEsmsDeliveryReport } from './delivery-report.js';

/** The query string of a callback, as eSMS calls `CallbackUrl` with it. */
function callback(query: string): URLSearchParams {
  return new URLSearchParams(query);
}

describe('parseEsmsDeliveryReport', () => {
  it('reads a delivered message, its reference and its price', () => {
    // eSMS's own Viber sample (developers.esms.vn, "Callback Url"), with a RequestId set.
    const report = parseEsmsDeliveryReport(
      callback(
        'SMSID=849fe08c19294b02857cf91687021a50250&SendFailed=0&SendStatus=5&SendSuccess=1&TotalPrice=470.0000&TotalReceiver=1&TotalSent=1&RequestId=msg_01j9&TypeId=23&telcoid=2&phonenumber=0901888484',
      ),
    );

    expect(report).toEqual({
      messageId: '849fe08c19294b02857cf91687021a50250',
      reference: 'msg_01j9',
      outcome: 'delivered',
      cost: { amount: 470, currency: 'VND' },
    });
  });

  it('reads a failed customer-care message, and no reference when RequestId is empty', () => {
    // eSMS's own customer-care sample, as printed.
    const report = parseEsmsDeliveryReport(
      callback(
        'SMSID=dc712784-9c5f-4c69-b9a8-ea69d56adc9a87&SendFailed=2&SendStatus=5&SendSuccess=0&TotalPrice=0.0000&TotalReceiver=2&TotalSent=2&RequestId=&TypeId=2&telcoid=1&phonenumber=0901888484&switchsmsid=',
      ),
    );

    expect(report).toEqual({
      messageId: 'dc712784-9c5f-4c69-b9a8-ea69d56adc9a87',
      outcome: 'failed',
      cost: { amount: 0, currency: 'VND' },
    });
  });

  it('carries no phone number, though the callback does', () => {
    const report = parseEsmsDeliveryReport(callback('SMSID=sms-1&SendStatus=5&SendSuccess=1&phonenumber=0901888484'));

    expect(JSON.stringify(report)).not.toContain('0901888484');
  });

  it('reads a message still being sent as pending', () => {
    expect(parseEsmsDeliveryReport(callback('SMSID=sms-1&SendStatus=7')).outcome).toBe('pending');
  });

  it('reads a finished message with no count as pending', () => {
    // Neither count says what happened, so the report does not guess delivered.
    expect(parseEsmsDeliveryReport(callback('SMSID=sms-1&SendStatus=5&SendSuccess=0&SendFailed=0')).outcome).toBe(
      'pending',
    );
  });

  it('refuses a callback with no message id', () => {
    expect(() => parseEsmsDeliveryReport(callback('SendStatus=5&SendSuccess=1'))).toThrow(SmsDeliveryReportInvalid);
  });

  it('refuses a callback whose price is not a number', () => {
    expect(() => parseEsmsDeliveryReport(callback('SMSID=sms-1&SendStatus=5&TotalPrice=abc'))).toThrow(
      SmsDeliveryReportInvalid,
    );
  });
});

describe('ESMS_CALLBACK_SOURCE_ADDRESSES', () => {
  it('lists the three addresses eSMS documents its callbacks as coming from', () => {
    expect(ESMS_CALLBACK_SOURCE_ADDRESSES).toEqual(['103.29.26.39', '103.29.26.80', '103.29.27.39']);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm nx run @zeroxsolutions/sms:test`
Expected: FAIL to import `./delivery-report.js`.

- [ ] **Step 3: Write the parser**

`packages/sms/src/lib/esms/delivery-report.ts`:

```ts
import { SmsDeliveryReportInvalid } from '../sender/errors.js';
import type { SmsDeliveryReport } from '../sender/port.js';

/**
 * The addresses eSMS documents its callbacks as coming from (developers.esms.vn, "Callback Url").
 * eSMS signs nothing, so a product's callback route checks the caller's address against these and a
 * secret in its own path.
 */
export const ESMS_CALLBACK_SOURCE_ADDRESSES: readonly string[] = ['103.29.26.39', '103.29.26.80', '103.29.27.39'];

/** eSMS's `SendStatus` for a message whose sending has finished; `SendSuccess` and `SendFailed` then say how. */
const SENDING_FINISHED = 5;

/** The currency eSMS prices in. It has no minor unit, so a price is already in minor units. */
const PRICE_CURRENCY = 'VND';

/** The number `name` carries; `undefined` where it is absent or empty. Anything else refuses the report. */
function numberIn(query: URLSearchParams, name: string): number | undefined {
  const raw = query.get(name);
  if (raw === null || raw === '') return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new SmsDeliveryReportInvalid();
  return value;
}

/**
 * Reads the query eSMS calls `CallbackUrl` with. Throws `SmsDeliveryReportInvalid` for a query with no
 * `SMSID`, or with a `SendStatus`, `SendSuccess`, `SendFailed` or `TotalPrice` that is not a number.
 */
export function parseEsmsDeliveryReport(query: URLSearchParams): SmsDeliveryReport {
  const messageId = query.get('SMSID');
  if (!messageId) throw new SmsDeliveryReportInvalid();

  const status = numberIn(query, 'SendStatus');
  const succeeded = numberIn(query, 'SendSuccess') ?? 0;
  const failed = numberIn(query, 'SendFailed') ?? 0;
  const price = numberIn(query, 'TotalPrice');
  const reference = query.get('RequestId');

  const outcome =
    status === SENDING_FINISHED && succeeded >= 1
      ? 'delivered'
      : status === SENDING_FINISHED && failed >= 1
        ? 'failed'
        : 'pending';

  return {
    messageId,
    ...(reference ? { reference } : {}),
    outcome,
    ...(price === undefined ? {} : { cost: { amount: Math.round(price), currency: PRICE_CURRENCY } }),
  };
}
```

Change `packages/sms/src/lib/esms/index.ts` to:

```ts
/** The eSMS half: the sender backed by eSMS's REST API, and the reader of its delivery callback. */
export { ESMS_CALLBACK_SOURCE_ADDRESSES, parseEsmsDeliveryReport } from './delivery-report.js';
export { EsmsSmsSender, type EsmsSmsSenderOptions } from './sender.js';
```

- [ ] **Step 4: Run it and watch it pass**

Run: `pnpm nx run-many -t lint typecheck build test -p @zeroxsolutions/sms`
Expected: PASS.

- [ ] **Step 5: Commit**

```
feat(sms): read esms's delivery callback into a report

eSMS reports whether a handset received a message only by calling a URL
the product names, with the status in the query string and no
signature. Reading that query into the port's own report keeps eSMS's
field names out of the product, and refusing a query with no message id
lets the product's route answer 400 to a forged one.

Refs: zeroxsolutions/travel#25
Co-Authored-By: <the model you are> <noreply@anthropic.com>
```

```bash
git add packages/sms/src/lib/esms/delivery-report.ts packages/sms/src/lib/esms/delivery-report.spec.ts
git commit -F <message file> -- packages/sms/src/lib/esms/delivery-report.ts packages/sms/src/lib/esms/delivery-report.spec.ts packages/sms/src/lib/esms/index.ts
```

---

### Task 4: Send one message against eSMS's sandbox

**Files:**

- Create: `packages/sms/src/lib/esms/sender.sandbox.spec.ts`

**Interfaces:**

- Consumes: `EsmsSmsSender` (Task 2).
- Produces: nothing.

`writing-integration-tests` puts an adapter's seam against the real resource or a stand-in the
resource publishes. eSMS's `Sandbox=1` is that stand-in: the real API, which answers and charges
nothing. Task 2's spec answers eSMS's documented bodies from a double this repository wrote, which
pins the code table and settles nothing about whether eSMS accepts the request as built. This case
does, and it runs only where an account's keys are in the environment.

- [ ] **Step 1: Write the case**

`packages/sms/src/lib/esms/sender.sandbox.spec.ts`:

```ts
import { EsmsSmsSender } from './sender.js';

const apiKey = process.env['ESMS_API_KEY'];
const secretKey = process.env['ESMS_SECRET_KEY'];
const brandname = process.env['ESMS_BRANDNAME'];

// Skipped without an account, so the workspace gate needs no credential; run by hand before a release:
// ESMS_API_KEY=... ESMS_SECRET_KEY=... ESMS_BRANDNAME=... pnpm nx run @zeroxsolutions/sms:test
describe.skipIf(!apiKey || !secretKey || !brandname)('EsmsSmsSender against eSMS sandbox', () => {
  it('has a message accepted as the adapter builds it', async () => {
    const sender = new EsmsSmsSender({ apiKey: apiKey ?? '', secretKey: secretKey ?? '', sandbox: true });

    const result = await sender.send({
      from: brandname ?? '',
      to: '+84901888484',
      text: 'Ma xac thuc cua ban la 123456.',
    });

    expect(result.messageId).not.toBe('');
  });
});
```

- [ ] **Step 2: Run it without keys**

Run: `pnpm nx run @zeroxsolutions/sms:test`
Expected: PASS, the sandbox case reported skipped.

- [ ] **Step 3: Run it with keys, if an account exists**

Run: `ESMS_API_KEY=... ESMS_SECRET_KEY=... ESMS_BRANDNAME=... pnpm nx run @zeroxsolutions/sms:test --skip-nx-cache`
Expected: PASS. If no account exists yet, say so in the task's report; the release waits on this run
(see Release).

- [ ] **Step 4: Commit**

```
test(sms): send one message against esms's sandbox

The code table is pinned against a double, which cannot say whether
eSMS accepts the request the adapter builds. Its sandbox can, and
charges nothing; the case runs only where an account's keys are set.

Refs: zeroxsolutions/travel#25
Co-Authored-By: <the model you are> <noreply@anthropic.com>
```

```bash
git add packages/sms/src/lib/esms/sender.sandbox.spec.ts
git commit -F <message file> -- packages/sms/src/lib/esms/sender.sandbox.spec.ts
```

---

### Task 5: Document the adapter

**Files:**

- Modify: `packages/sms/README.md`
- Modify: `packages/sms/package.json` (`description` only)

**Interfaces:**

- Consumes: every name Tasks 1-3 export.
- Produces: nothing.

- [ ] **Step 1: Rewrite the README's adapter sections**

In `packages/sms/README.md`:

1. Under "The port", change the sentence "The package ships no adapter, so a consumer implements
   `ISmsSender` itself and calls `send` with a composed message:" to "A consumer implements
   `ISmsSender` for a provider this package has no adapter for, and calls `send` with a composed
   message:". Keep its example.
2. After the paragraph ending "is the product's own decision.", add:

```markdown
`reference` is optional: the caller's own id for the message. An adapter whose provider refuses a
repeated id sends it, so a send retried after a lost answer cannot deliver and charge twice.
```

3. Replace the whole "## No adapter yet" section with:

````markdown
## eSMS

`@zeroxsolutions/sms/esms` sends through [eSMS](https://esms.vn) as customer-care SMS under a
registered brandname, inside Vietnam. It posts to eSMS's REST API over the runtime's own `fetch`, so it
installs nothing and runs on workerd as on Node.

```ts
import { EsmsSmsSender } from '@zeroxsolutions/sms/esms';

const sender = new EsmsSmsSender({
  apiKey: env.ESMS_API_KEY,
  secretKey: env.ESMS_SECRET_KEY,
  sandbox: false,
  callbackUrl: 'https://app.example.com/esms-callback/<a secret of yours>',
});

const { messageId } = await sender.send({
  from: 'TRIPVN',
  to: '+84900000000',
  text: 'Ma xac thuc cua ban la 123456.',
  reference: 'msg_01j9',
});
```

`send` resolving means eSMS accepted the message, not that the handset received it. A number outside
`+84` is refused before any request is made.

| eSMS `CodeResult`               | Refusal                                                         |
| ------------------------------- | --------------------------------------------------------------- |
| `108`                           | `SmsRecipientInvalid`                                           |
| `99`                            | `SmsRecipientUnreachable`                                       |
| `104`, `177`                    | `SmsSenderNotRegistered`                                        |
| `146`, `201`                    | `SmsMessageRejected`                                            |
| `103`                           | `SmsBalanceExhausted`                                           |
| not 2xx, not JSON, or no answer | `SmsProviderUnavailable`                                        |
| `124` with a `reference`        | none: answered as sent, with the `reference` as its `messageId` |
| any other                       | `SmsSendFailed`                                                 |

The account has to meet four conditions no code can check:

1. The brandname is registered with the carriers.
2. The text matches the customer-care template registered for it, or eSMS answers `146`.
3. The account does not require an IP whitelist (`140`): a Worker has no fixed egress address.
4. `sandbox: true` is set wherever a message must not reach a handset or be charged.

### Delivery reports

With `callbackUrl` set, eSMS calls it with `GET` and the message's final status in the query string,
retrying only on a timeout. `parseEsmsDeliveryReport` reads that query into an `SmsDeliveryReport`:

```ts
import { ESMS_CALLBACK_SOURCE_ADDRESSES, parseEsmsDeliveryReport } from '@zeroxsolutions/sms/esms';

const report = parseEsmsDeliveryReport(new URL(request.url).searchParams);
// { messageId, reference?, outcome: 'delivered' | 'failed' | 'pending', cost?: { amount, currency: 'VND' } }
```

eSMS signs nothing. The route that receives the callback checks the secret in its own path and the
caller's address against `ESMS_CALLBACK_SOURCE_ADDRESSES`, redacts the query in its access log (it
carries the number), and answers quickly. A query it cannot read throws `SmsDeliveryReportInvalid`.
````

4. In "## Refusals", add a row after `SmsSendFailed`:

```markdown
| `SmsDeliveryReportInvalid` | a provider's delivery report could not be read |
```

- [ ] **Step 2: Correct the manifest's description**

In `packages/sms/package.json`, set `description` to:

```json
"description": "The SMS seam: a composed message, the port that sends it, its typed refusals, and the eSMS adapter behind that port. Knows nothing of templates, locales or delivery records - those stay in the product.",
```

- [ ] **Step 3: Compile and run the README's examples by hand**

No target runs a README. Copy the two examples into a scratch file outside the repo that imports the
built package (`pnpm nx run @zeroxsolutions/sms:build` first), declare `env` and `request`, and run it
with `tsc --noEmit` against `packages/sms/dist`. Expected: no type error. Record the command and its
output in the task's report.

- [ ] **Step 4: Commit**

```
docs(sms): document the esms adapter and its delivery reports

The README said the package ships no adapter, which is no longer true,
and the four account conditions eSMS depends on are ones no gate can
check, so they are written where a consumer reads before deploying.

Refs: zeroxsolutions/travel#25
Co-Authored-By: <the model you are> <noreply@anthropic.com>
```

```bash
git commit -F <message file> -- packages/sms/README.md packages/sms/package.json
```

---

## Release

Not a task an implementer runs: a publish reaches the registry and cannot be taken back, so it waits
for the owner's go-ahead, and for Task 4's sandbox run to have passed with a real account. Then, from
the repository root on `master` after the branch merges:

```sh
pnpm nx release version --projects=@zeroxsolutions/sms --git-tag=false
pnpm nx release changelog 0.1.0 --projects=@zeroxsolutions/sms --from @zeroxsolutions/sms@0.0.2
pnpm nx release publish --projects=@zeroxsolutions/sms
git push origin master && git push origin '@zeroxsolutions/sms@0.1.0'
```

The version is read off the version step's output, not assumed; conventional commits with `feat`
make it `0.1.0`.

## Self-Review

- **Spec coverage.** Subpath and options: Task 2. Body fields, `+84` rule, `IsUnicode`: Task 2. Refusal
  table and provider-unavailable rows: Task 2. `reference` and `124`: Tasks 1 and 2. Delivery report
  type and refusal: Task 1. Parser, table, no phone number, source addresses: Task 3. Sandbox case:
  Task 4. README and account facts: Task 5. Release: its own section.
- **Placeholder scan.** `<message file>` and `<the model you are>` are the implementer's own values,
  named by `landing-a-change`; nothing else is left open.
- **Type consistency.** `SmsMessage.reference`, `SmsDeliveryReport`, `SmsDeliveryReportInvalid` are
  declared in Task 1 and consumed in Tasks 2 and 3 by those names. `EsmsSmsSender`,
  `EsmsSmsSenderOptions`, `parseEsmsDeliveryReport`, `ESMS_CALLBACK_SOURCE_ADDRESSES` are exported from
  `lib/esms/index.ts` and used in Task 5's README under the same names.
- **Review Focus.** Each of the five lines names the case that pins it.
