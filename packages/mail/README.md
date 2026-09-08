# @zeroxsolutions/mail

The mail seam: a composed message, the port that sends it, its typed failure, and the Cloudflare
Email Sending adapter behind that port.

What it does not own is the reason mail exists at all - templates, message keys, locales, delivery
records, queues and retries are product decisions and stay in the product. This package takes a
message someone else composed and hands back the id the provider filed it under.

The concern is named `mail` rather than `messaging` because one channel exists today. A second one
is what decides whether this splits or grows a subpath.

## Install

```sh
pnpm add @zeroxsolutions/mail
```

## The port

```ts
import type { IMailSender, MailMessage } from '@zeroxsolutions/mail';

const { messageId } = await sender.send({
  from: { email: 'no-reply@example.com', name: 'Example' },
  to: 'mai@example.com',
  subject: 'Verify your email',
  text: 'Open the link.',
  html: '<p>Open the link.</p>',
});
```

`text` and `html` are both required where the provider's own builder makes each optional: a message
with no plain-text alternative is filed as spam by a large share of receivers. `from.name` is the
one optional field, and omitting it is not the same as passing `undefined` - a bare address goes on
the envelope where a name-and-address pair would put an empty display name.

## Cloudflare adapter

```ts
import { CloudflareMailSender } from '@zeroxsolutions/mail/cloudflare';

const sender = new CloudflareMailSender(env.EMAIL);
```

The binding is passed in, so nothing here reads `env` or a global: the adapter is a plain class and
its spec runs under node with a fake. `@cloudflare/workers-types` is an optional peer - a consumer
that never imports `./cloudflare` does not need it installed.

Cloudflare refuses a recipient the account has not onboarded. That is the account's own sending
state and not something this package can check, so it surfaces as a refusal like any other.

## Failure

`MailSendFailed` is a plain `Error` subclass - no wire status, no code, no envelope. A transport maps
it to a status by type.

**Its `cause` often names the recipient** ("no such mailbox mai@example.com", "sender address not
verified"), so a caller logs the `messageId` and the class, never `cause` and never `String(error)`.
The class's own `message` is a constant for exactly this reason, and a spec holds it that way.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/mail
pnpm nx test @zeroxsolutions/mail
```
