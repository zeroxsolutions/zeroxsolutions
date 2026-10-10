/**
 * What a provider's refusal means, one class per meaning a caller acts on differently. An adapter
 * translates its own provider's codes onto these, so nothing above the port names a provider.
 * `SmsDeliveryReportInvalid` is the one refusal not raised by a send: it names a delivery report that
 * cannot be read.
 *
 * Every message is a constant. The provider's own text - which often names the number - stays in
 * `cause`, so a caller logs the class and never `cause` or `String(error)`.
 *
 * There is no opt-out class. The first consumer sends transactional codes, which an opt-out does not
 * cover; a consumer that sends marketing adds one.
 */

/** The number is not routable: malformed, or a range no carrier serves. Sending it again fails the same way. */
export class SmsRecipientInvalid extends Error {
  constructor(options?: ErrorOptions) {
    super('The recipient number is not routable', options);
    this.name = 'SmsRecipientInvalid';
  }
}

/** The carrier refused the recipient: the subscriber is absent, barred, or blocking this sender. */
export class SmsRecipientUnreachable extends Error {
  constructor(options?: ErrorOptions) {
    super('The carrier would not deliver to this recipient', options);
    this.name = 'SmsRecipientUnreachable';
  }
}

/**
 * The account may not send from this sender, or to this destination. An operator fixes it in the
 * account, and every message it covers fails alike until then.
 */
export class SmsSenderNotRegistered extends Error {
  constructor(options?: ErrorOptions) {
    super('The sender is not registered with the provider', options);
    this.name = 'SmsSenderNotRegistered';
  }
}

/** The text breaks a provider or carrier rule: it departs from the registered pattern, exceeds a length, or carries a barred word. */
export class SmsMessageRejected extends Error {
  constructor(options?: ErrorOptions) {
    super('The provider rejected the message as composed', options);
    this.name = 'SmsMessageRejected';
  }
}

/** The provider is throttling this account's send rate; the same message may be accepted later. */
export class SmsRateLimited extends Error {
  constructor(options?: ErrorOptions) {
    super('The provider is limiting the send rate', options);
    this.name = 'SmsRateLimited';
  }
}

/** The account has no credit left, so nothing more is accepted until it is topped up. */
export class SmsBalanceExhausted extends Error {
  constructor(options?: ErrorOptions) {
    super('The sending account has no balance left', options);
    this.name = 'SmsBalanceExhausted';
  }
}

/**
 * The provider failed on its own side; the message itself may be fine. This refusal can follow a send
 * the provider already accepted - a timeout or a lost answer - so a retry must reuse the same
 * `reference`. An adapter whose provider takes no idempotency key, Twilio's, cannot make that retry
 * safe, so a retry may deliver twice.
 */
export class SmsProviderUnavailable extends Error {
  constructor(options?: ErrorOptions) {
    super('The sms provider failed internally', options);
    this.name = 'SmsProviderUnavailable';
  }
}

/** A refusal no other class names: a code the adapter does not know, or a throw that carried none. */
export class SmsSendFailed extends Error {
  constructor(options?: ErrorOptions) {
    super('The sms provider refused the message', options);
    this.name = 'SmsSendFailed';
  }
}

/** A delivery report that is missing its message id or carries a number it cannot read. */
export class SmsDeliveryReportInvalid extends Error {
  constructor(options?: ErrorOptions) {
    super('The delivery report could not be read', options);
    this.name = 'SmsDeliveryReportInvalid';
  }
}
