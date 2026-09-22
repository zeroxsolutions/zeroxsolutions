/** The SMS seam: one composed message, the port that sends it, and the refusals a provider raises through it. */
export {
  SmsBalanceExhausted,
  SmsMessageRejected,
  SmsProviderUnavailable,
  SmsRateLimited,
  SmsRecipientInvalid,
  SmsRecipientUnreachable,
  SmsSendFailed,
  SmsSenderNotRegistered,
} from './lib/sender/errors.js';
export type { ISmsSender, SendSmsResult, SmsMessage } from './lib/sender/port.js';
