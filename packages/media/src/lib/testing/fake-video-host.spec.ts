import { VideoHostFailed } from '../video-host/errors.js';
import { FakeVideoHost } from './fake-video-host.js';

const UPLOAD = {
  maxDurationSeconds: 60,
  access: 'signed' as const,
  maxBytes: 1024,
  expiresAt: new Date(0),
  meta: { uploadId: 'upload-1' },
};

describe('FakeVideoHost', () => {
  it('fails as many calls of a method as were queued, then answers again', async () => {
    const host = new FakeVideoHost();
    host.failNext('inspect');
    host.failNext('inspect');

    await expect(host.inspect('video-1')).rejects.toBeInstanceOf(VideoHostFailed);
    await expect(host.inspect('video-1')).rejects.toBeInstanceOf(VideoHostFailed);
    await expect(host.inspect('video-1')).resolves.toMatchObject({ state: 'waiting' });
  });

  it('hands out a copy of a video state, not the one it holds', async () => {
    const host = new FakeVideoHost();
    host.setState('video-1', { state: 'ready', durationSeconds: 30 });

    const first = { ...(await host.inspect('video-1')) };
    Object.assign(await host.inspect('video-1'), { state: 'failed' });

    expect((await host.inspect('video-1')).state).toBe(first.state);
  });

  it('mints a uid per upload and records what each asked for', async () => {
    const host = new FakeVideoHost();

    const first = await host.createUpload(UPLOAD);
    const second = await host.createUpload(UPLOAD);

    expect([first.videoUid, second.videoUid]).toEqual(['video-1', 'video-2']);
    expect(host.uploads[0]).toEqual({ videoUid: 'video-1', ...UPLOAD });
  });

  it('records the uids it deleted and inspected', async () => {
    const host = new FakeVideoHost();

    await host.inspect('video-3');
    await host.delete(['video-1', 'video-2']);

    expect(host.inspected).toEqual(['video-3']);
    expect(host.deleted).toEqual(['video-1', 'video-2']);
  });

  it('signs an address naming the uid, expiring after the seconds asked for', async () => {
    const playback = await new FakeVideoHost().playback('video-1', { access: 'signed', expiresInSeconds: 60 });

    expect(playback.access).toBe('signed');
    expect(playback.manifestUrl).toContain('video-1');
    expect(playback.posterUrl).toContain('video-1');
    expect(playback.access === 'signed' && playback.expiresAt).toEqual(new Date('2026-09-13T08:01:00.000Z'));
  });

  it('answers a public video by its addresses alone, with no expiry', async () => {
    const playback = await new FakeVideoHost().playback('video-1', { access: 'public' });

    expect(playback).toEqual({
      access: 'public',
      manifestUrl: 'https://play.video-host.test/video-1/manifest/video.m3u8',
      posterUrl: 'https://play.video-host.test/video-1/thumbnails/thumbnail.jpg',
    });
  });
});
