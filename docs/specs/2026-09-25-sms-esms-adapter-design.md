# The eSMS adapter: the first provider behind `@zeroxsolutions/sms`, and its delivery reports

Measured at zeroxsolutions `fb8a0e5` (`@zeroxsolutions/sms@0.0.2`), travel `df9f7f83`, against eSMS's
developer documentation (`https://developers.esms.vn/llms-full.txt`) read on 2026-09-25.

## Why

`@zeroxsolutions/sms@0.0.2` publishes the port, `ISmsSender`, and eight refusals, and no adapter. Its
README defers the adapter until a provider account exists. travel#25 (sign-in by phone number) cannot
send a code without one, and its owner has chosen the provider: eSMS (VIHAT), for SMS brandname in
Vietnam, priced at 520 VND a message on eSMS's public price list.

Zalo ZNS is not in this change. It is not SMS: it rides the Zalo app rather than a carrier, sends an
approved template by id rather than text, and reaches only numbers with a Zalo account. It belongs
with the chat-app channels (WhatsApp, Viber, Kakao AlimTalk, LINE) that share that shape, which is
the direction of the `channel-sdk` repository, and is decided there later.

## What changes

`0.1.0`, a minor release. Every change is additive: a caller of `send({ from, to, text })` compiles
and behaves as before.

### A new subpath, `@zeroxsolutions/sms/esms`

It is shaped like `@zeroxsolutions/mail/cloudflare`: its own entry file, its own `exports` entry, and
nothing from it reaches the root entry.

```ts
export interface EsmsSmsSenderOptions {
  readonly apiKey: string;
  readonly secretKey: string;
  /** `Sandbox=1`: eSMS accepts and answers, delivers nothing, and charges nothing. */
  readonly sandbox?: boolean;
  /** Sent as `CallbackUrl` on every message; eSMS calls it with the message's final status. */
  readonly callbackUrl?: string;
  /** Where the send call goes, eSMS's own URL by default; a relay with a fixed egress address. */
  readonly endpoint?: string;
  /** How long a send waits for eSMS before `SmsProviderUnavailable`, 10 000 by default. */
  readonly timeoutMs?: number;
}

export class EsmsSmsSender implements ISmsSender {
  constructor(options: EsmsSmsSenderOptions);
  send(message: SmsMessage): Promise<SendSmsResult>;
}
```

It calls the platform's global `fetch`. eSMS publishes a REST JSON API and no maintained SDK:
`esms-sdk@0.0.2` on npm dates from 2020. `fetch` is global on workerd and on Node 18 and later, so
the subpath takes no dependency and no peer dependency. `fetch` is not a constructor parameter: a
spec intercepts the real request instead (see Tests), so the URL, the body and the parse are the ones
production runs.

One `send` is one `POST https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/`
with a JSON body:

| Field                 | Value                                                                      |
| --------------------- | -------------------------------------------------------------------------- |
| `ApiKey`, `SecretKey` | the options                                                                |
| `Brandname`           | `message.from`                                                             |
| `SmsType`             | `"2"`, customer care, the type a one-time code is sent as                  |
| `Phone`               | `message.to` in national form: `+84901234567` becomes `0901234567`         |
| `Content`             | `message.text`                                                             |
| `IsUnicode`           | `"1"` when `message.text` holds a character outside ASCII, `"0"` otherwise |
| `Sandbox`             | `"1"` when `sandbox` is set; absent otherwise                              |
| `RequestId`           | `message.reference`, when present; absent otherwise                        |
| `CallbackUrl`         | `callbackUrl`, when set; absent otherwise                                  |

A `to` that does not start with `+84` is refused with `SmsRecipientInvalid` before any request is
made: eSMS delivers inside Vietnam, and every number in its documentation is in national form.

`CodeResult "100"` answers `{ messageId: SMSID }`. It means eSMS accepted the request, not that the
handset received the message; the delivery report below carries that.

### Refusals, by eSMS's `CodeResult`

| `CodeResult`                                        | eSMS's meaning                                                                                            | Refusal                           |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `108`                                               | the number is malformed                                                                                   | `SmsRecipientInvalid`             |
| `99`                                                | the number is blocked                                                                                     | `SmsRecipientUnreachable`         |
| `104`                                               | the brandname does not exist                                                                              | `SmsSenderNotRegistered`          |
| `177`                                               | the brandname is not registered with this carrier                                                         | `SmsSenderNotRegistered`          |
| `146`                                               | the text does not match the registered customer-care template                                             | `SmsMessageRejected`              |
| `201`                                               | the text holds a blocked keyword                                                                          | `SmsMessageRejected`              |
| `103`                                               | the balance cannot cover the message                                                                      | `SmsBalanceExhausted`             |
| `160`                                               | the account sent faster than its TPS limit                                                                | `SmsRateLimited`                  |
| `124`                                               | the `RequestId` was sent within the last 24 hours                                                         | none: answered as sent, see below |
| `101`, `102`, `118`, `140`, `143`, `300`, any other | wrong keys, no price list, unsupported type, IP not whitelisted, account locked, missing type, or unknown | `SmsSendFailed`                   |

A response that is not HTTP 2xx, a body that is not JSON, and a `fetch` that rejects are
`SmsProviderUnavailable`.

Every refusal keeps eSMS's body in `cause` and a constant message, as the README already requires,
because eSMS's text can name the number.

### `reference`, and why `124` is a success

`SmsMessage` gains `readonly reference?: string`: the caller's own id for this message, at most 50
characters, sent as `RequestId`. eSMS refuses a `RequestId` it has seen in the last 24 hours with
`124`.

A product delivering from a queue delivers at least once, so a send whose answer was lost to a network
failure is retried. With the message's id as its `reference`, the retry cannot send and charge a
second time. `124` then means the first attempt reached eSMS, so `send` answers
`{ messageId: reference }`: eSMS returns no `SMSID` with `124`, and the reference is the id the
delivery report below carries back as `RequestId`.

A `reference` over 50 characters is refused with `SmsSendFailed` before any request is made. A `124`
answering a message sent without a `reference` cannot happen by eSMS's own rule; if it does, it is
`SmsSendFailed` like any code the table does not name.

### Delivery reports

eSMS reports a message's final status by calling `CallbackUrl` with `HTTPS GET` and the status in the
query string, retrying five times when the call times out and then giving up. It signs nothing: the
only authenticity it documents is its three source addresses.

The root entry gains the shape every provider's report takes:

```ts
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

and one refusal, `SmsDeliveryReportInvalid`, for a report that cannot be read.

`@zeroxsolutions/sms/esms` gains:

```ts
/** Reads the query eSMS calls `CallbackUrl` with. Throws `SmsDeliveryReportInvalid`. */
export function parseEsmsDeliveryReport(query: URLSearchParams): SmsDeliveryReport;

/** The addresses eSMS documents its callbacks as coming from. */
export const ESMS_CALLBACK_SOURCE_ADDRESSES: readonly string[];
```

| Query                                                           | Report                                                                                 |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `SMSID`                                                         | `messageId`; absent or empty is `SmsDeliveryReportInvalid`                             |
| `RequestId`                                                     | `reference`; empty is absent                                                           |
| `SendStatus=5` and `SendSuccess` at least 1                     | `outcome: 'delivered'`                                                                 |
| `SendStatus=5` and `SendFailed` at least 1                      | `outcome: 'failed'`                                                                    |
| any other `SendStatus`, or `SendStatus=5` with both counts at 0 | `outcome: 'pending'`                                                                   |
| `TotalPrice`                                                    | `cost: { amount, currency: 'VND' }`, `"470.0000"` read as `470`; VND has no minor unit |

`SendStatus`, `SendSuccess`, `SendFailed` or `TotalPrice` present but not a number is
`SmsDeliveryReportInvalid`.

The report carries no phone number, though the callback does (`phonenumber`). The product already
holds the number through `messageId` or `reference`, and a type that is logged is the wrong place for
one.

What stays in the product: the route that receives the callback, a secret token in `callbackUrl`'s
path that the route checks, the check of `CF-Connecting-IP` against
`ESMS_CALLBACK_SOURCE_ADDRESSES`, an access log that redacts the query, and a quick 200, since eSMS
retries only on a timeout.

## What the account needs, and what the README says

The README's "No adapter yet" section becomes an eSMS section: the options, the refusal table, what
`reference` buys, and four account facts a deploy depends on and no code can check.

1. The brandname is registered with the carriers before it sends.
2. The text matches the customer-care template registered for that brandname, or eSMS refuses with `146`.
3. The account must not require an IP whitelist (`140`), or `endpoint` must name a relay with a
   fixed egress address. A Worker has none. This is a question for eSMS before the first deploy.
4. `100` means accepted, not delivered.

## Tests

- **The adapter**, at unit level with `msw` intercepting the global `fetch` in Node. Each case asserts
  the body the adapter built and the result or refusal it made of eSMS's answer: every row of the
  refusal table, `124` with a reference, a non-2xx answer, a non-JSON body, a rejected `fetch`, the
  `+84` rule, the 50-character rule, `IsUnicode` both ways, and `Sandbox`, `RequestId` and
  `CallbackUrl` present only when configured. `msw` is a new dev dependency of `packages/sms`.
- **The parser**, over the callback queries eSMS's documentation prints for a customer-care message,
  a Viber message and a failed customer-care message, plus a missing `SMSID` and a non-numeric
  `TotalPrice`.
- **A live case against eSMS's sandbox**, which runs only when `ESMS_API_KEY` and `ESMS_SECRET_KEY`
  are set and is skipped otherwise, so CI needs no credential. It sends one sandbox message and
  asserts a `messageId` comes back.
- **The README's example** is compiled and run by hand, since no target runs it.

## Release

`@zeroxsolutions/sms@0.1.0`, cut with the three release subcommands (`version --git-tag=false`,
`changelog --from @zeroxsolutions/sms@0.0.2`, `publish`), and the tag pushed by name.

## Not in this change

- Zalo ZNS, and any chat-app channel.
- Querying a message's status by `SMSID`; the delivery report is the one status path.
- eSMS's own code generation (`SendMessageAutoGenCode_V5`): the product's auth provider mints the code.
- travel's side: `delivery-sms-sender.ts`, the callback route, the secrets and `sandbox` in
  development belong to travel#25's plan.
