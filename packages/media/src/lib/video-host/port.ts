/** The port a video is uploaded to, encoded, played from and deleted through. */

/** What the provider says about one video. */
export interface VideoInspection {
  /** `waiting`: an upload URL nobody has sent a file to yet. A video the provider no longer holds reads `failed`. */
  readonly state: 'waiting' | 'processing' | 'ready' | 'failed';
  /** Whole or fractional seconds; null until the provider has read the file. */
  readonly durationSeconds: number | null;
  readonly bytes: number | null;
}

/** A signed address a reader plays one video through, until `expiresAt`. */
export interface VideoPlayback {
  readonly manifestUrl: string;
  readonly posterUrl: string;
  readonly expiresAt: Date;
}

/** The caller's policy for one upload. Every field is the caller's to state. */
export interface CreateVideoUploadOptions {
  readonly maxDurationSeconds: number;
  /**
   * The most bytes the caller takes. A host holds an upload to it only as far as its upload kind allows, so
   * the caller checks `VideoInspection.bytes` once the video is ready; Stream's direct upload holds it to 200 MB
   * and no lower.
   */
  readonly maxBytes: number;
  /** When the upload URL stops taking a file. */
  readonly expiresAt: Date;
  /** The caller's own labels, stored with the video and read back by nothing here. */
  readonly meta: Readonly<Record<string, string>>;
}

/** Where videos are hosted. Nothing here decides whether a caller may play one. */
export interface IVideoHost {
  /** A one-time URL the browser uploads one file to. */
  createUpload(options: CreateVideoUploadOptions): Promise<{ uploadUrl: string; videoUid: string }>;
  inspect(videoUid: string): Promise<VideoInspection>;
  playback(videoUid: string, options: { expiresInSeconds: number }): Promise<VideoPlayback>;
  /** Deleting a video the provider no longer holds succeeds. */
  delete(videoUids: readonly string[]): Promise<void>;
}
