import { VideoHostFailed } from '../video-host/errors.js';
import type {
  CreateVideoUploadOptions,
  IVideoHost,
  VideoInspection,
  VideoPlayback,
  VideoPlaybackOptions,
} from '../video-host/port.js';

type Method = 'createUpload' | 'inspect' | 'playback' | 'delete';

/** The instant every fake playback address is signed at, so its expiry is one a case can write down. */
const SIGNED_AT = Date.parse('2026-09-13T08:00:00.000Z');

/**
 * The video host as a fake. Uploads mint `video-<n>` uids that inspect as `waiting` until a case sets their
 * state; playback signs nothing and answers addresses naming the uid, in the shape the access asks for. `failNext` fails one call of a method
 * the way a provider outage does, one per call queued.
 */
export class FakeVideoHost implements IVideoHost {
  /** Every upload asked for, in order. */
  readonly uploads: ({ videoUid: string } & CreateVideoUploadOptions)[] = [];
  /** Every uid a `delete` succeeded for, in order. */
  readonly deleted: string[] = [];
  /** Every uid `inspect` was asked about, in order. */
  readonly inspected: string[] = [];
  private readonly states = new Map<string, VideoInspection>();
  private readonly failures = new Map<Method, number>();

  setState(videoUid: string, inspection: Partial<VideoInspection> & Pick<VideoInspection, 'state'>): void {
    this.states.set(videoUid, { durationSeconds: null, bytes: null, ...inspection });
  }

  failNext(method: Method): void {
    this.failures.set(method, (this.failures.get(method) ?? 0) + 1);
  }

  async createUpload(options: CreateVideoUploadOptions): Promise<{ uploadUrl: string; videoUid: string }> {
    this.fail('createUpload');
    const videoUid = `video-${this.uploads.length + 1}`;
    this.uploads.push({ videoUid, ...options });
    return { uploadUrl: `https://upload.video-host.test/${videoUid}`, videoUid };
  }

  async inspect(videoUid: string): Promise<VideoInspection> {
    this.fail('inspect');
    this.inspected.push(videoUid);
    const state = this.states.get(videoUid);
    return state ? { ...state } : { state: 'waiting', durationSeconds: null, bytes: null };
  }

  async playback(videoUid: string, options: VideoPlaybackOptions): Promise<VideoPlayback> {
    this.fail('playback');
    const manifestUrl = `https://play.video-host.test/${videoUid}/manifest/video.m3u8`;
    const posterUrl = `https://play.video-host.test/${videoUid}/thumbnails/thumbnail.jpg`;
    if (options.access === 'public') return { access: 'public', manifestUrl, posterUrl };
    return {
      access: 'signed',
      manifestUrl,
      posterUrl,
      expiresAt: new Date(SIGNED_AT + options.expiresInSeconds * 1000),
    };
  }

  async delete(videoUids: readonly string[]): Promise<void> {
    this.fail('delete');
    this.deleted.push(...videoUids);
  }

  private fail(method: Method): void {
    const queued = this.failures.get(method) ?? 0;
    if (queued === 0) return;
    this.failures.set(method, queued - 1);
    throw new VideoHostFailed({ cause: new Error(`FakeVideoHost failed ${method}`) });
  }
}
