# @zeroxsolutions/sms

The SMS seam: a composed message, the port that sends it, and its typed refusals.

What it does not own is the reason an SMS exists at all - templates, message keys, locales, delivery
records, queues and retries are product decisions and stay in the product. This package takes a
message someone else composed and hands back the id the provider filed it under.

It is a sibling of `@zeroxsolutions/mail` rather than a subpath of it. That package's concern is
named for one channel, and a consumer installing something called mail to send an SMS reads a name
that describes nothing.

## Install

```sh
pnpm add @zeroxsolutions/sms
```

## The port

The package ships no adapter, so a consumer implements `ISmsSender` itself and calls `send` with a
composed message:

```ts
import type { ISmsSender, SendSmsResult, SmsMessage } from '@zeroxsolutions/sms';

/** Yours to write: one per provider, wrapping that provider's SDK. */
declare function sendThroughTheProviderSdk(message: SmsMessage): Promise<string>;

class ProviderSender implements ISmsSender {
  async send(message: SmsMessage): Promise<SendSmsResult> {
    return { messageId: await sendThroughTheProviderSdk(message) };
  }
}

const { messageId } = await new ProviderSender().send({
  from: 'TRIPVN',
  to: '+84900000000',
  text: 'Ma xac thuc cua ban la 123456.',
});
```

`from` is the brandname or short code registered with the carriers, a single string where a mailbox
takes a name and an address pair. `to` is in E.164 and is not validated here: which numbers a product
accepts, and how it normalises one, is the product's own decision.

## No adapter yet

This package publishes the port and its refusals and no implementation. An adapter wraps one
provider's SDK, and the table mapping that provider's codes onto the refusals below can only be
written against that provider's documentation. When an account exists, the adapter arrives as its own
subpath, `@zeroxsolutions/sms/<provider>`, with that SDK as an optional peer dependency, so a
consumer that never imports it does not install it.

Two things will constrain that choice, and both are the consumer's: the SDK has to run on workerd,
and A2P delivery in Vietnam goes through a brandname registered with the carriers, whose registration
also fixes the text a message may carry.

## Refusals

A refusal is one plain `Error` subclass per meaning a caller acts on differently - no wire status, no
code, no envelope. A caller maps them by class.

| Class | What happened |
| --- | --- |
| `SmsRecipientInvalid` | the number is not routable |
| `SmsRecipientUnreachable` | the carrier would not deliver to the subscriber |
| `SmsSenderNotRegistered` | the sender is not a brandname this account may send under |
| `SmsMessageRejected` | the text breaks a provider or carrier rule |
| `SmsRateLimited` | the provider is throttling this account |
| `SmsBalanceExhausted` | the account has no credit left |
| `SmsProviderUnavailable` | the provider failed on its own side |
| `SmsSendFailed` | a refusal none of the above names |

Every message is a constant. The provider's own text names the number it refused, so it stays in
`cause`: log the class, never `cause` and never `String(error)`.

There is no opt-out class. The first consumer sends transactional codes, which an opt-out does not
cover. A consumer that sends marketing adds one, and it arrives as a minor release rather than as a
field on an existing class.
