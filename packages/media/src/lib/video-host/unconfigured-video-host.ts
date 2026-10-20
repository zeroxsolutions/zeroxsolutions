import { VideoHostUnavailable } from './errors.js';
import type { IVideoHost, VideoInspection, VideoPlayback } from './port.js';

/**
 * The video host of a deploy that holds no provider account: every call raises `VideoHostUnavailable`, so
 * the service runs, and its other writes succeed, while videos wait for an account.
 */
export class UnconfiguredVideoHost implements IVideoHost {
  async createUpload(): Promise<{ uploadUrl: string; videoUid: string }> {
    throw new VideoHostUnavailable();
  }

  async inspect(): Promise<VideoInspection> {
    throw new VideoHostUnavailable();
  }

  async playback(): Promise<VideoPlayback> {
    throw new VideoHostUnavailable();
  }

  async delete(): Promise<void> {
    throw new VideoHostUnavailable();
  }
}
