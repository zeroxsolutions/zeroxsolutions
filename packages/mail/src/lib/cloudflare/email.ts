/// <reference types="@cloudflare/workers-types" />
import {
  MailDailyLimitExceeded,
  MailDeliveryFailed,
  MailMessageRejected,
  MailProviderUnavailable,
  MailRateLimited,
  MailRecipientNotAllowed,
  MailRecipientSuppressed,
  MailSendFailed,
  MailSenderNotVerified,
  type IMailSender,
  type MailAddress,
  type MailMessage,
  type SendMailResult,
} from '../sender/index.js';

/**
 * Every `code` the Email Sending binding documents on the error it throws
 * (developers.cloudflare.com/email-service/api/send-emails/workers-api/), and the class it raises.
 */
const REFUSALS = {
  E_RECIPIENT_SUPPRESSED: MailRecipientSuppressed,
  E_RECIPIENT_NOT_ALLOWED: MailRecipientNotAllowed,
  E_SENDER_NOT_VERIFIED: MailSenderNotVerified,
  E_SENDER_DOMAIN_NOT_AVAILABLE: MailSenderNotVerified,
  E_VALIDATION_ERROR: MailMessageRejected,
  E_FIELD_MISSING: MailMessageRejected,
  E_TOO_MANY_RECIPIENTS: MailMessageRejected,
  E_TOO_MANY_ATTACHMENTS: MailMessageRejected,
  E_CONTENT_TOO_LARGE: MailMessageRejected,
  E_HEADER_NOT_ALLOWED: MailMessageRejected,
  E_HEADER_USE_API_FIELD: MailMessageRejected,
  E_HEADER_VALUE_INVALID: MailMessageRejected,
  E_HEADER_VALUE_TOO_LONG: MailMessageRejected,
  E_HEADER_NAME_INVALID: MailMessageRejected,
  E_HEADERS_TOO_LARGE: MailMessageRejected,
  E_HEADERS_TOO_MANY: MailMessageRejected,
  E_RATE_LIMIT_EXCEEDED: MailRateLimited,
  E_DAILY_LIMIT_EXCEEDED: MailDailyLimitExceeded,
  E_DELIVERY_FAILED: MailDeliveryFailed,
  E_INTERNAL_SERVER_ERROR: MailProviderUnavailable,
} as const satisfies Record<string, new (options?: ErrorOptions) => Error>;

/** The class a thrown refusal raises - `MailSendFailed` wherever its `code` is not one of the table's own keys. */
function refusalClassOf(cause: unknown): new (options?: ErrorOptions) => Error {
  const code = (cause as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' && Object.hasOwn(REFUSALS, code)
    ? REFUSALS[code as keyof typeof REFUSALS]
    : MailSendFailed;
}

/**
 * The builder takes either spelling, and they are not the same value: `{ email, name: undefined }`
 * puts an empty display name on the envelope where a bare address puts none.
 */
function envelopeAddress(address: MailAddress): string | EmailAddress {
  return address.name === undefined ? address.email : { email: address.email, name: address.name };
}

/** Backs the mail port with a worker's Cloudflare Email Sending binding. */
export class CloudflareMailSender implements IMailSender {
  constructor(private readonly binding: SendEmail) {}

  async send(message: MailMessage): Promise<SendMailResult> {
    try {
      const result = await this.binding.send({
        to: message.to,
        from: envelopeAddress(message.from),
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.replyTo && { replyTo: envelopeAddress(message.replyTo) }),
        ...(message.headers && { headers: message.headers }),
      });
      return { messageId: result.messageId };
    } catch (cause) {
      const Refusal = refusalClassOf(cause);
      throw new Refusal({ cause });
    }
  }
}
