/// <reference types="@cloudflare/workers-types" />
import { MailSendFailed, type IMailSender, type MailAddress, type MailMessage, type SendMailResult } from '../sender/index.js';

/**
 * The builder takes either spelling, and they are not the same value: `{ email, name: undefined }`
 * puts an empty display name on the envelope where a bare address puts none.
 */
function envelopeFrom(from: MailAddress): string | EmailAddress {
  return from.name === undefined ? from.email : { email: from.email, name: from.name };
}

/** Backs the mail port with a worker's Cloudflare Email Sending binding. */
export class CloudflareMailSender implements IMailSender {
  constructor(private readonly binding: SendEmail) {}

  async send(message: MailMessage): Promise<SendMailResult> {
    try {
      const result = await this.binding.send({
        to: message.to,
        from: envelopeFrom(message.from),
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return { messageId: result.messageId };
    } catch (cause) {
      throw new MailSendFailed({ cause });
    }
  }
}
