import { SmsRecipientInvalid, SmsSenderNotRegistered } from '../sender/errors.js';
import { TwilioSmsSender } from './sender.js';

const accountSid = process.env['TWILIO_TEST_ACCOUNT_SID'];
const authToken = process.env['TWILIO_TEST_AUTH_TOKEN'];

/** Twilio's test-credentials sender that passes validation; test credentials send and charge nothing. */
const MAGIC_FROM = '+15005550006';

// Skipped without test credentials, so the workspace gate needs none; run by hand before a release:
// TWILIO_TEST_ACCOUNT_SID=... TWILIO_TEST_AUTH_TOKEN=... pnpm nx run @zeroxsolutions/sms:test
describe.skipIf(!accountSid || !authToken)('TwilioSmsSender against Twilio test credentials', () => {
  const sender = new TwilioSmsSender({ accountSid: accountSid ?? '', authToken: authToken ?? '' });

  it('has a message queued as the adapter builds it', async () => {
    const result = await sender.send({ from: MAGIC_FROM, to: '+821012345678', text: 'Your code is 123456.' });

    expect(result.messageId).toMatch(/^SM/);
  });

  it('reads the invalid-number refusal', async () => {
    await expect(
      sender.send({ from: MAGIC_FROM, to: '+15005550001', text: 'Your code is 123456.' }),
    ).rejects.toBeInstanceOf(SmsRecipientInvalid);
  });

  it('reads the geographic-permission refusal', async () => {
    await expect(
      sender.send({ from: MAGIC_FROM, to: '+15005550003', text: 'Your code is 123456.' }),
    ).rejects.toBeInstanceOf(SmsSenderNotRegistered);
  });
});
