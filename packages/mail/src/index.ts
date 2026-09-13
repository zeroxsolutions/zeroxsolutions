/** The mail seam: one composed message, the port that sends it, and the refusals a provider raises through it. */
export {
  MailDailyLimitExceeded,
  MailDeliveryFailed,
  MailMessageRejected,
  MailProviderUnavailable,
  MailRateLimited,
  MailRecipientNotAllowed,
  MailRecipientSuppressed,
  MailSendFailed,
  MailSenderNotVerified,
} from './lib/sender/errors.js';
export type { IMailSender, MailAddress, MailMessage, SendMailResult } from './lib/sender/port.js';
