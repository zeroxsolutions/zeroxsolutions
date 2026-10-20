import { describe, expect, it } from 'vitest';
import { CloudflareStreamVideoHost } from './video-host.js';

const { VIDEO_HOST_ACCOUNT_ID, VIDEO_HOST_API_TOKEN } = process.env;

// Reaches the real provider, so it is skipped without an account's token and the gate needs none; run by hand:
// VIDEO_HOST_ACCOUNT_ID=... VIDEO_HOST_API_TOKEN=... pnpm nx run @zeroxsolutions/media:test
describe.skipIf(!VIDEO_HOST_ACCOUNT_ID || !VIDEO_HOST_API_TOKEN)('Cloudflare Stream, for real', () => {
  it('issues an upload, reads it as waiting, and deletes it', async () => {
    const host = new CloudflareStreamVideoHost(
      {
        accountId: VIDEO_HOST_ACCOUNT_ID ?? '',
        apiToken: VIDEO_HOST_API_TOKEN ?? '',
        allowedOrigins: ['app.example.com'],
      },
      { now: (): Date => new Date() },
    );

    const { videoUid } = await host.createUpload({
      maxDurationSeconds: 60,
      access: 'signed',
      maxBytes: 200 * 1024 * 1024,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      meta: { accountId: 'live-spec', uploadId: 'live-spec' },
    });
    expect((await host.inspect(videoUid)).state).toBe('waiting');
    await host.delete([videoUid]);
    expect((await host.inspect(videoUid)).state).toBe('failed');
  });
});
