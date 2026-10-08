/** The port a product sends one composed message through; a runtime supplies the implementation. */

/**
 * One message, already composed. `from` is a single string where a mailbox takes a name and an
 * address pair. Its form depends on the provider: a brandname or short code registered with the
 * carriers, or through Twilio an E.164 number, an alphanumeric sender id or an `MG...` Messaging
 * Service id.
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

/**
 * What the provider hands back. Normally the id its own logs and delivery reports name this message
 * by; the caller's own `reference` instead, whenever the provider answered no id of its own.
 */
export interface SendSmsResult {
  readonly messageId: string;
}

/**
 * A message's final status as a provider reports it, in one shape whichever provider sent it. It
 * carries no phone number: the caller already holds the number through `messageId` or `reference`.
 */
export interface SmsDeliveryReport {
  /** The provider's id for the message. */
  readonly messageId: string;
  /**
   * The `reference` the message was sent with, when it had one. A caller that sent one matches
   * reports by it, since `send` can answer with the reference itself instead of the provider's id,
   * whenever the provider answered no id of its own.
   */
  readonly reference?: string;
  readonly outcome: 'delivered' | 'failed' | 'pending';
  /** What the provider charged, in integer minor units of `currency`. */
  readonly cost?: { readonly amount: number; readonly currency: string };
}

/** Sends one composed message. The only seam a product substitutes to send an SMS. */
export interface ISmsSender {
  send(message: SmsMessage): Promise<SendSmsResult>;
}
