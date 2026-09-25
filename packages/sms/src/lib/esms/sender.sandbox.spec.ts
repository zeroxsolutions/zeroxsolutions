import { EsmsSmsSender } from './sender.js';

const apiKey = process.env['ESMS_API_KEY'];
const secretKey = process.env['ESMS_SECRET_KEY'];
const brandname = process.env['ESMS_BRANDNAME'];

// Skipped without an account, so the workspace gate needs no credential; run by hand before a release:
// ESMS_API_KEY=... ESMS_SECRET_KEY=... ESMS_BRANDNAME=... pnpm nx run @zeroxsolutions/sms:test
describe.skipIf(!apiKey || !secretKey || !brandname)('EsmsSmsSender against eSMS sandbox', () => {
  it('has a message accepted as the adapter builds it', async () => {
    const sender = new EsmsSmsSender({ apiKey: apiKey ?? '', secretKey: secretKey ?? '', sandbox: true });

    const result = await sender.send({
      from: brandname ?? '',
      to: '+84901888484',
      text: 'Ma xac thuc cua ban la 123456.',
    });

    expect(result.messageId).not.toBe('');
  });
});
