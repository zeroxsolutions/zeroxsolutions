/** The mail seam: one composed message, the port that sends it, and the failure a provider raises. */
export {
  MailSendFailed,
  type IMailSender,
  type MailAddress,
  type MailMessage,
  type SendMailResult,
} from './lib/sender/port.js';
