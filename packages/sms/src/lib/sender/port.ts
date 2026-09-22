/** The port a product sends one composed message through; a runtime supplies the implementation. */

/**
 * One message, already composed. `from` is a single string where a mailbox takes a name and an
 * address pair, because an SMS sender is a brandname or a short code registered with the carriers.
 *
 * `to` is in E.164 and is not branded: which numbers a product accepts, and how it normalises one,
 * is the product's decision and not something this package can hold for it.
 */
export interface SmsMessage {
  readonly from: string;
  readonly to: string;
  readonly text: string;
}

/** What the provider hands back: the id its own logs and delivery reports name this message by. */
export interface SendSmsResult {
  readonly messageId: string;
}

/** Sends one composed message. The only seam a product substitutes to send an SMS. */
export interface ISmsSender {
  send(message: SmsMessage): Promise<SendSmsResult>;
}
