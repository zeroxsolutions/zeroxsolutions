import { VideoHostUnavailable } from './errors.js';
import type { IVideoHost } from './port.js';
import { UnconfiguredVideoHost } from './unconfigured-video-host.js';

describe('the unconfigured video host', () => {
  it.each([
    [
      'createUpload',
      (host: IVideoHost): Promise<unknown> =>
        host.createUpload({ maxDurationSeconds: 60, access: 'signed', maxBytes: 1, expiresAt: new Date(0), meta: {} }),
    ],
    ['inspect', (host: IVideoHost): Promise<unknown> => host.inspect('video-1')],
    [
      'playback',
      (host: IVideoHost): Promise<unknown> => host.playback('video-1', { access: 'signed', expiresInSeconds: 60 }),
    ],
    ['delete', (host: IVideoHost): Promise<unknown> => host.delete(['video-1'])],
  ])('refuses %s as unavailable', async (_name, call) => {
    await expect(call(new UnconfiguredVideoHost())).rejects.toBeInstanceOf(VideoHostUnavailable);
  });
});
