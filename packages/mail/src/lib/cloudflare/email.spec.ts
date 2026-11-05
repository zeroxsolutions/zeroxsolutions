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
} from '../sender/index.js';
import { CloudflareMailSender } from './email.js';

function fakeBinding(send: (message: EmailMessageBuilder) => Promise<EmailSendResult>): {
  binding: SendEmail;
  sent: EmailMessageBuilder[];
} {
  const sent: EmailMessageBuilder[] = [];
  return {
    sent,
    binding: {
      send: ((message: EmailMessageBuilder) => {
        sent.push(message);
        return send(message);
      }) as SendEmail['send'],
    },
  };
}

const message = {
  from: { email: 'no-reply@example.com', name: 'Example' },
  to: 'mai@example.com',
  subject: 'Verify your email',
  text: 'Open the link.',
  html: '<p>Open the link.</p>',
} as const;

/** A refusal shaped the way the binding throws one: an `Error` carrying a `code`, its text naming the recipient. */
function providerRefusal(code: unknown): Error {
  return Object.assign(new Error('no such mailbox mai@example.com'), { code });
}

describe('CloudflareMailSender', () => {
  it('answers with the message id the provider assigned', async () => {
    const { binding } = fakeBinding(async () => ({ messageId: 'cf-1' }));

    await expect(new CloudflareMailSender(binding).send(message)).resolves.toEqual({ messageId: 'cf-1' });
  });

  it('hands the binding the sender as a name and address pair', async () => {
    const { binding, sent } = fakeBinding(async () => ({ messageId: 'cf-1' }));

    await new CloudflareMailSender(binding).send(message);

    expect(sent).toEqual([
      {
        to: 'mai@example.com',
        from: { email: 'no-reply@example.com', name: 'Example' },
        subject: 'Verify your email',
        text: 'Open the link.',
        html: '<p>Open the link.</p>',
      },
    ]);
  });

  it('hands the binding a bare address when the sender carries no name', async () => {
    const { binding, sent } = fakeBinding(async () => ({ messageId: 'cf-1' }));

    await new CloudflareMailSender(binding).send({ ...message, from: { email: 'no-reply@example.com' } });

    expect(sent[0].from).toBe('no-reply@example.com');
  });

  it('passes the message headers to the binding', async () => {
    const { binding, sent } = fakeBinding(async () => ({ messageId: 'cf-1' }));
    const headers = {
      'List-Unsubscribe': '<https://a.example/u/t>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };

    await new CloudflareMailSender(binding).send({ ...message, headers });

    expect(sent[0]).toEqual(expect.objectContaining({ headers }));
  });

  it('hands the binding the reply address as a name and address pair', async () => {
    const { binding, sent } = fakeBinding(async () => ({ messageId: 'cf-1' }));

    await new CloudflareMailSender(binding).send({
      ...message,
      replyTo: { email: 'support@example.com', name: 'Example support' },
    });

    expect(sent[0]).toEqual(
      expect.objectContaining({ replyTo: { email: 'support@example.com', name: 'Example support' } }),
    );
  });

  it('hands the binding a bare reply address when it carries no name', async () => {
    const { binding, sent } = fakeBinding(async () => ({ messageId: 'cf-1' }));

    await new CloudflareMailSender(binding).send({ ...message, replyTo: { email: 'support@example.com' } });

    expect(sent[0]).toEqual(expect.objectContaining({ replyTo: 'support@example.com' }));
  });

  it('sends no replyTo key when the message has none', async () => {
    const { binding, sent } = fakeBinding(async () => ({ messageId: 'cf-1' }));

    await new CloudflareMailSender(binding).send(message);

    expect(sent[0]).not.toHaveProperty('replyTo');
  });

  it('sends no headers key when the message has none', async () => {
    const { binding, sent } = fakeBinding(async () => ({ messageId: 'cf-1' }));

    await new CloudflareMailSender(binding).send(message);

    expect(sent[0]).not.toHaveProperty('headers');
  });

  // Every code developers.cloudflare.com/email-service/api/send-emails/workers-api/ documents.
  it.each([
    ['E_RECIPIENT_SUPPRESSED', MailRecipientSuppressed],
    ['E_RECIPIENT_NOT_ALLOWED', MailRecipientNotAllowed],
    ['E_SENDER_NOT_VERIFIED', MailSenderNotVerified],
    ['E_SENDER_DOMAIN_NOT_AVAILABLE', MailSenderNotVerified],
    ['E_VALIDATION_ERROR', MailMessageRejected],
    ['E_FIELD_MISSING', MailMessageRejected],
    ['E_TOO_MANY_RECIPIENTS', MailMessageRejected],
    ['E_TOO_MANY_ATTACHMENTS', MailMessageRejected],
    ['E_CONTENT_TOO_LARGE', MailMessageRejected],
    ['E_HEADER_NOT_ALLOWED', MailMessageRejected],
    ['E_HEADER_USE_API_FIELD', MailMessageRejected],
    ['E_HEADER_VALUE_INVALID', MailMessageRejected],
    ['E_HEADER_VALUE_TOO_LONG', MailMessageRejected],
    ['E_HEADER_NAME_INVALID', MailMessageRejected],
    ['E_HEADERS_TOO_LARGE', MailMessageRejected],
    ['E_HEADERS_TOO_MANY', MailMessageRejected],
    ['E_RATE_LIMIT_EXCEEDED', MailRateLimited],
    ['E_DAILY_LIMIT_EXCEEDED', MailDailyLimitExceeded],
    ['E_DELIVERY_FAILED', MailDeliveryFailed],
    ['E_INTERNAL_SERVER_ERROR', MailProviderUnavailable],
  ] as const)('raises the class %s means, keeping the refusal as its cause', async (code, Refusal) => {
    const refusal = providerRefusal(code);
    const { binding } = fakeBinding(() => Promise.reject(refusal));

    const send = new CloudflareMailSender(binding).send(message);

    await expect(send).rejects.toBeInstanceOf(Refusal);
    await expect(send).rejects.toMatchObject({ cause: refusal });
  });

  it('raises MailSendFailed for a code the adapter does not know', async () => {
    const { binding } = fakeBinding(() => Promise.reject(providerRefusal('E_SOMETHING_NEW')));

    await expect(new CloudflareMailSender(binding).send(message)).rejects.toBeInstanceOf(MailSendFailed);
  });

  it('raises MailSendFailed for a code naming a property every object inherits', async () => {
    // Indexed without an own-key test, `toString` finds Object.prototype.toString, and constructing
    // that throws a TypeError where a refusal belongs.
    const { binding } = fakeBinding(() => Promise.reject(providerRefusal('toString')));

    await expect(new CloudflareMailSender(binding).send(message)).rejects.toBeInstanceOf(MailSendFailed);
  });

  it('raises MailSendFailed for a throw that carries no code, keeping it as the cause', async () => {
    const refusal = new Error('sender address not verified');
    const { binding } = fakeBinding(() => Promise.reject(refusal));

    const send = new CloudflareMailSender(binding).send(message);

    await expect(send).rejects.toBeInstanceOf(MailSendFailed);
    await expect(send).rejects.toMatchObject({ cause: refusal });
  });

  it.each([['E_RECIPIENT_SUPPRESSED'], ['E_SOMETHING_NEW'], [undefined]])(
    'keeps the recipient out of the refusal message when the provider sent code %s',
    async (code) => {
      const { binding } = fakeBinding(() => Promise.reject(providerRefusal(code)));

      await expect(new CloudflareMailSender(binding).send(message)).rejects.not.toThrow(/mai@example\.com/);
    },
  );
});
