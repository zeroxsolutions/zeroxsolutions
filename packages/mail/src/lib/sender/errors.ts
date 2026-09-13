/**
 * What a provider's refusal means, one class per meaning a caller acts on differently. An adapter
 * translates its own provider's codes onto these, so nothing above the port names a provider.
 *
 * Every message is a constant. The provider's own text - which often names the recipient - stays in
 * `cause`, so a caller logs the class and never `cause` or `String(error)`.
 */

/** The recipient is on the provider's suppression list after an earlier bounce or complaint; resending will not reach them. */
export class MailRecipientSuppressed extends Error {
  constructor(options?: ErrorOptions) {
    super('The recipient is on the provider suppression list', options);
    this.name = 'MailRecipientSuppressed';
  }
}

/** The provider does not allow this account to send to the recipient. */
export class MailRecipientNotAllowed extends Error {
  constructor(options?: ErrorOptions) {
    super('The provider does not allow sending to this recipient', options);
    this.name = 'MailRecipientNotAllowed';
  }
}

/** The sending address or its domain is not verified with the provider, so nothing sent from it is accepted. */
export class MailSenderNotVerified extends Error {
  constructor(options?: ErrorOptions) {
    super('The sender is not verified with the provider', options);
    this.name = 'MailSenderNotVerified';
  }
}

/** The message as composed breaks a provider rule - a missing field, a size or count limit, a header. Resending it unchanged fails the same way. */
export class MailMessageRejected extends Error {
  constructor(options?: ErrorOptions) {
    super('The provider rejected the message as composed', options);
    this.name = 'MailMessageRejected';
  }
}

/** The provider is throttling this account's send rate; the same message may be accepted later. */
export class MailRateLimited extends Error {
  constructor(options?: ErrorOptions) {
    super('The provider is limiting the send rate', options);
    this.name = 'MailRateLimited';
  }
}

/** The account's daily sending quota is spent; nothing more is accepted until it resets. */
export class MailDailyLimitExceeded extends Error {
  constructor(options?: ErrorOptions) {
    super('The daily sending limit is exhausted', options);
    this.name = 'MailDailyLimitExceeded';
  }
}

/** The provider took the message and could not deliver it. */
export class MailDeliveryFailed extends Error {
  constructor(options?: ErrorOptions) {
    super('The provider could not deliver the message', options);
    this.name = 'MailDeliveryFailed';
  }
}

/** The provider failed on its own side; the message itself may be fine. */
export class MailProviderUnavailable extends Error {
  constructor(options?: ErrorOptions) {
    super('The mail provider failed internally', options);
    this.name = 'MailProviderUnavailable';
  }
}

/** A refusal no other class names: a code the adapter does not know, or a throw that carried none. */
export class MailSendFailed extends Error {
  constructor(options?: ErrorOptions) {
    super('The mail provider refused the message', options);
    this.name = 'MailSendFailed';
  }
}
