/** The port a product sends one composed message through; a runtime supplies the implementation. */

/** A mailbox and, where one is set, the display name shown beside it. */
export interface MailAddress {
  readonly email: string;
  readonly name?: string;
}

/**
 * One message, already composed. Both bodies are required where the provider's own builder makes each
 * optional: a message with no plain-text alternative is filed as spam by a large share of receivers.
 */
export interface MailMessage {
  readonly from: MailAddress;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  /**
   * Extra headers, sent as given. The provider refuses some names and some values, and the refusal
   * raises `MailMessageRejected`.
   */
  readonly headers?: Readonly<Record<string, string>>;
}

/** What the provider hands back: the id its own logs and webhooks name this message by. */
export interface SendMailResult {
  readonly messageId: string;
}

/** Sends one composed message. The only seam a product substitutes to send mail. */
export interface IMailSender {
  send(message: MailMessage): Promise<SendMailResult>;
}
