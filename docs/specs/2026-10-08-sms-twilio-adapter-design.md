# The Twilio adapter: a second provider behind `@zeroxsolutions/sms`

Measured at zeroxsolutions `cd7b493` (`@zeroxsolutions/sms@0.1.1`), against Twilio's Messages API
reference, its error dictionary and its test-credentials page, read on 2026-10-08.

## Why

travel#575: phone sign-in reaches Vietnamese numbers only, because eSMS, the one adapter, delivers
inside Vietnam and refuses any other number before it sends. A traveller visiting with a Korean,
Japanese, European or American number cannot receive a code.

The owner chose Twilio for numbers outside Vietnam. It charges per message with no platform fee, and
its per-country prices sit within a few tenths of a cent of Plivo's, which sells SMS only on a plan
from 1,000 USD a month. `+84` keeps going through eSMS; choosing a provider per number stays in the
product.

## What changes

`0.1.2`. Every change is additive: no export changes shape. Under `0.x` the release tool shifts a
feature down to a patch, so a caret range on `0.1` takes the adapter.

### A new subpath, `@zeroxsolutions/sms/twilio`

It is shaped like `./esms`: its own folder, its own entry file, its own `exports` entry, and nothing
from it reaches the root entry. Today one consumer loads both subpaths, so the split does not yet
pass the "a consumer that loads it alone" test; the owner chose the separate subpath, and a product
that sends inside one country loads one adapter.

```ts
export interface TwilioSmsSenderOptions {
  /** The account's `AC...` id; the path segment and the Basic-auth user. */
  readonly accountSid: string;
  /** The account's auth token; the Basic-auth password. */
  readonly authToken: string;
  /** Scheme and host the API path is appended to, Twilio's own by default. */
  readonly origin?: string;
  /** How long a send waits for Twilio before `SmsProviderUnavailable`, 10 000 by default. */
  readonly timeoutMs?: number;
}

export class TwilioSmsSender implements ISmsSender {
  constructor(options: TwilioSmsSenderOptions);
  send(message: SmsMessage): Promise<SendSmsResult>;
}
```

It calls the platform's global `fetch`, as the eSMS adapter does. Twilio's Node SDK depends on
Node's HTTP stack and brings dependencies a Worker does not need; its REST API takes Basic auth and
a form body, which `fetch` and `btoa` cover on workerd and on Node 18 and later. The subpath takes no
dependency.

One `send` is one
`POST {origin}/2010-04-01/Accounts/{accountSid}/Messages.json`, with
`authorization: Basic base64(accountSid:authToken)` and an `application/x-www-form-urlencoded` body:

| Field                 | Value                                                                     |
| --------------------- | ------------------------------------------------------------------------- |
| `To`                  | `message.to`                                                              |
| `MessagingServiceSid` | `message.from`, when it is a Messaging Service id: `MG` and 32 hex digits |
| `From`                | `message.from` otherwise: a Twilio number or an alphanumeric sender id    |
| `Body`                | `message.text`                                                            |

`message.from` takes either form because Twilio's sender rules differ by country: the United States
needs a registered number, while most countries a traveller comes from accept an alphanumeric sender
id. A Messaging Service picks the sender per destination from a pool the account configures, so a
product names the service and leaves the choice to Twilio.

A `to` that is not E.164 (`+`, then 8 to 15 digits, the first not `0`) is refused with
`SmsRecipientInvalid` before any request is made, so the form body never carries an arbitrary string.

`201` with a string `sid` answers `{ messageId: sid }`. It means Twilio queued the message, not that
the handset received it.

### `reference` is not sent

Twilio's Messages API takes no idempotency key, so `reference` has nothing to travel in and the
adapter ignores it. A send whose answer was lost to a timeout, retried by a caller delivering at least
once, can send and charge twice. The README says so; a caller that cannot accept a second message
does not retry `SmsProviderUnavailable` through this adapter.

### Refusals, by Twilio's error `code`

A refused request answers `4xx` with `{ code, message, more_info, status }`.

| `code`                      | Twilio's title                                                                       | Refusal                   |
| --------------------------- | ------------------------------------------------------------------------------------ | ------------------------- |
| `21211`                     | Invalid 'To' Phone Number                                                            | `SmsRecipientInvalid`     |
| `21614`                     | 'To' number is not a valid mobile number                                             | `SmsRecipientInvalid`     |
| `21612`                     | Message cannot be sent with the current combination of 'To' and/or 'From' parameters | `SmsRecipientUnreachable` |
| `21610`                     | Attempt to send to unsubscribed recipient                                            | `SmsRecipientUnreachable` |
| `21212`                     | the 'From' number is invalid                                                         | `SmsSenderNotRegistered`  |
| `21606`                     | 'From' number is not a valid message-capable Twilio number for this account          | `SmsSenderNotRegistered`  |
| `21408`                     | Message blocked: permissions disabled for the destination region                     | `SmsSenderNotRegistered`  |
| `21617`                     | The concatenated message body exceeds the 1600 character limit                       | `SmsMessageRejected`      |
| `20429`                     | Too many requests                                                                    | `SmsRateLimited`          |
| `21611`                     | the 'From' number's message queue is full                                            | `SmsRateLimited`          |
| `20003`, `20005`, any other | Permission Denied, Account not active, or unknown                                    | `SmsSendFailed`           |

`21610` is a recipient who replied STOP. The package has no opt-out class by design, so it is a
recipient the caller cannot reach. `21408` is the account's own geographic permissions refusing the
destination country, which an operator fixes in the account as they would register a sender, so it
shares that class.

Twilio documents no create-time code for an exhausted balance: an account whose balance falls to zero
is suspended and answers `20005`, which is `SmsSendFailed`. `SmsBalanceExhausted` stays eSMS's.

A `429` answers `SmsRateLimited` whatever its body. A `5xx`, a body that is not JSON at any status,
and a `fetch` that rejects or times out are `SmsProviderUnavailable`. A `code` reads the same as a
number or as a string. A `4xx` whose JSON carries no `code`, and a `2xx` without a string `sid`, are
`SmsSendFailed`.

Every refusal keeps Twilio's body in `cause` and a constant message, because Twilio's `message` can
name the number.

## What the account needs, and what the README says

A Twilio section beside the eSMS one: the options, the refusal table, the missing idempotency, and
four account facts a deploy depends on and no code can check.

1. Each destination country is enabled in the account's geographic permissions, or Twilio refuses
   with `21408`.
2. The sender suits each destination: a Messaging Service whose pool covers them, or a sender id each
   destination accepts. The United States accepts no alphanumeric sender id.
3. A trial account sends only to numbers verified in it.
4. `201` means queued, not delivered.

## Tests

- **The adapter**, at unit level with `msw` intercepting the global `fetch` in Node. Each case asserts
  the request the adapter built (URL, Basic auth, form fields) and the result or refusal it made of
  Twilio's answer: every row of the refusal table, `429` with an unrelated body, a `5xx`, a non-JSON
  body, a `4xx` without a `code`, a `201` without a `sid`, a rejected `fetch`, the E.164 rule,
  `MessagingServiceSid` against `From`, `reference` absent from the body, and `origin` and
  `timeoutMs` honoured.
- **A live case against Twilio's test credentials**, which runs only when `TWILIO_TEST_ACCOUNT_SID`
  and `TWILIO_TEST_AUTH_TOKEN` are set and is skipped otherwise, so CI needs no credential. From
  `+15005550006` to an ordinary number it asserts a `messageId`; to `+15005550001` it asserts
  `SmsRecipientInvalid`, and to `+15005550003` `SmsSenderNotRegistered`. Test credentials send
  nothing and charge nothing.
- **The README's example** is compiled and run by hand, since no target runs it.

## Release

`@zeroxsolutions/sms@0.1.2`, cut with the three release subcommands (`version --git-tag=false`,
`changelog --from @zeroxsolutions/sms@0.1.1`, `publish`), and the tag pushed by name.

## Not in this change

- Twilio's status callbacks. No product reads a delivery report yet (travel reads none of eSMS's), and
  Twilio's signed form callback gets its parser when one does.
- Choosing a provider per number. travel's delivery consumer sends `+84` through eSMS and the rest
  through this adapter; that routing, the secrets and the country list belong to travel#575's plan.
- Twilio Verify, which mints and checks the code itself: the product's auth provider mints the code.
