# @zeroxsolutions/queue

The queue seam: the port a producer sends one message through and its typed failure, the consumer
that decodes and settles every message of a batch exactly once, the span over one message sent or
processed, and the Cloudflare Queues adapter behind the send port.

What a message means - its shape, what handling it does, which level a refusal is logged at - stays
in the product. This package decides only how a message is settled.

## Install

```sh
pnpm add @zeroxsolutions/queue
```

## Sending

```ts
import type { IQueueSender } from '@zeroxsolutions/queue';
import { CloudflareQueueSender } from '@zeroxsolutions/queue/cloudflare';

const signUps: IQueueSender<{ userId: string }> = new CloudflareQueueSender(env.SIGN_UPS);
await signUps.send({ userId: 'u_1' });
```

The binding is passed in and only its `send` is used, so a fake implements one method.
`@cloudflare/workers-types` is an optional peer - a consumer that never imports `./cloudflare` does not
need it installed.

There is no batch send and no delay. A producer that marks what it sent, like an outbox relay, sends
one message at a time so a refusal partway through leaves an exact record of what went.

### Failure

Every refusal raises `QueueSendFailed`, with the queue's own error as `cause`. Cloudflare reports a
refusal as text alone ("Too Many Requests", "Storage Limit Exceeded"), so there is no code to split
it into classes by. Log the class, never `cause` or `String(cause)` - the refusal can quote the body.

## Consuming

A product writes two classes for a queue and hands the batch to `QueueConsumer`:

```ts
import {
  QueueConsumer,
  SchemaQueueDecoder,
  type IQueueHandler,
  type QueueFailure,
  type QueueMessage,
  type QueueRejection,
} from '@zeroxsolutions/queue';

const signUpSchema = z.object({ userId: z.string() });
type SignUp = z.infer<typeof signUpSchema>;

class WelcomeQueueHandler implements IQueueHandler<SignUp> {
  constructor(private readonly welcomes: IWelcomeMailer) {}

  async handle(signUp: SignUp): Promise<void> {
    await this.welcomes.send(signUp.userId);
  }

  rejected(message: QueueMessage, rejection: QueueRejection): void {
    logger.error('welcome.message.rejected {queueMessageId} {rejection}', { queueMessageId: message.id, rejection });
  }

  failed(message: QueueMessage, failure: QueueFailure<SignUp>): void {
    const error = failure.error instanceof Error ? failure.error.name : typeof failure.error;
    if (failure.stage === 'decoding') {
      logger.error('welcome.message.decode_failed {queueMessageId} {error}', { queueMessageId: message.id, error });
      return;
    }
    logger.error('welcome.message.failed {userId} {error}', { userId: failure.body.userId, error });
  }
}

export const welcome: ExportedHandlerQueueHandler<Env, unknown> = async (batch, env) => {
  const handler = new WelcomeQueueHandler(new WelcomeMailer(env.EMAIL));
  await new QueueConsumer(new SchemaQueueDecoder(signUpSchema), handler).consume(batch.messages);
};
```

`batch.messages` goes in unchanged: a Cloudflare `Message<unknown>` already satisfies `QueueMessage`.

| The message                                 | Settled | Reported through                        |
| ------------------------------------------- | ------- | --------------------------------------- |
| decoded, and `handle` resolved              | `ack`   | nothing - `handle` logs its own outcome |
| `ignored` - the decoder does not claim it   | `ack`   | `rejected`                              |
| `malformed` - it will never become readable | `ack`   | `rejected`                              |
| `decode` or `handle` threw                  | `retry` | `failed`, with the stage that threw     |

A failing message is retried on its own, so the messages behind it in the batch are still handled.
Messages run one at a time, in batch order.

`failed` is told which stage threw. A `handling` failure carries the decoded body, so its line can name
what the body identifies; a `decoding` failure has no body, only the message and its `id`.

The hooks run after the message is settled. A hook that throws rejects `consume`, and the platform
redelivers the messages it had not reached yet.

`SchemaQueueDecoder` reads a queue carrying one shape. A queue shared by several producers - an outbox
relay's, for one - needs its own `IQueueDecoder` that reads the type first and answers `ignored` for
the types it does not handle. That outcome is routine traffic there; log it below the level of
`malformed`, or it drowns the real refusals.

An issue carries `path` and `code` only. zod's `message` renders the refused value into its text, so it
is never copied across.

## Tracing

Each message sent or processed can get a span of its own, named and attributed by the OpenTelemetry
messaging conventions. The runtime's own span over a queue invocation covers the whole batch, so it
cannot carry one message's id or one message's failure; a consumer's log lines correlate by that id.

```ts
import { tracing } from 'cloudflare:workers';
import { QueueConsumer, TracedQueueSender, type EnterSpan } from '@zeroxsolutions/queue';
import { CLOUDFLARE_QUEUES_SYSTEM, CloudflareQueueSender } from '@zeroxsolutions/queue/cloudflare';
import { CloudflareSpan } from '@zeroxsolutions/telemetry/cloudflare';

const enterSpan: EnterSpan = (name, callback) => tracing.enterSpan(name, (span) => callback(new CloudflareSpan(span)));

const signUps = new TracedQueueSender(
  new CloudflareQueueSender(env.SIGN_UPS),
  { system: CLOUDFLARE_QUEUES_SYSTEM, queue: 'sign-ups' },
  enterSpan,
);

await new QueueConsumer(decoder, handler, {
  target: { system: CLOUDFLARE_QUEUES_SYSTEM, queue: batch.queue },
  enterSpan,
}).consume(batch.messages);
```

Pass `tracing.enterSpan` wrapped, as above, and hand the callback the runtime's span as the `ISpan` port
from `@zeroxsolutions/telemetry`. Handed over detached, `tracing.enterSpan` loses its `this`.

| The span          | Opened around                             | Carries                                                                                                                   |
| ----------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `send <queue>`    | one `send`                                | `messaging.system.name`, `messaging.operation.name` and `messaging.operation.type` (`send`), `messaging.destination.name` |
| `process <queue>` | one message's decode, settlement and hook | the same with `process`, and `messaging.message.id`                                                                       |

A send that throws, or a message that is retried, fails its span with `errorType` of what was thrown:
an `Error`'s `name`, which every house error class sets, or the `typeof` of anything else. A refused send still throws the same `QueueSendFailed`. A message acked
unread - `ignored` or `malformed` - was handled correctly, so its span is not failed. No span records
the exception as an event: the product's `failed` hook logs it, once.

A Queues send returns no message id, so a send span carries none. Without the third argument,
`QueueConsumer` opens no span, and settles exactly as it does with one.

The root never imports a tracing runtime: any `enterSpan` that hands its callback an `ISpan` and closes
the span when the callback settles fits. On OpenTelemetry, wrap the span with `new OpenTelemetrySpan(span)`
from `@zeroxsolutions/telemetry/opentelemetry`.
