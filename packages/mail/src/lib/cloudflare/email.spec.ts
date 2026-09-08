/// <reference types="@cloudflare/workers-types" />
import { MailSendFailed } from '../sender/index.js';
import { CloudflareMailSender } from './email.js';

function fakeBinding(
  send: (message: EmailMessageBuilder) => Promise<EmailSendResult>,
): { binding: SendEmail; sent: EmailMessageBuilder[] } {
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

  it('raises MailSendFailed when the provider refuses, keeping the refusal as the cause', async () => {
    const refusal = new Error('sender address not verified');
    const { binding } = fakeBinding(() => Promise.reject(refusal));

    const send = new CloudflareMailSender(binding).send(message);

    await expect(send).rejects.toBeInstanceOf(MailSendFailed);
    await expect(send).rejects.toMatchObject({ cause: refusal });
  });

  it('keeps the recipient out of the error a caller is most likely to log', async () => {
    const { binding } = fakeBinding(() => Promise.reject(new Error('no such mailbox mai@example.com')));

    await expect(new CloudflareMailSender(binding).send(message)).rejects.toThrow(
      new MailSendFailed().message,
    );
    await expect(new CloudflareMailSender(binding).send(message)).rejects.not.toThrow(/mai@example\.com/);
  });
});
