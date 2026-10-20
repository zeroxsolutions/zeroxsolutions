/** The port a video is uploaded to, encoded, played from and deleted through. */

/** What the provider says about one video. */
export interface VideoInspection {
  /** `waiting`: an upload URL nobody has sent a file to yet. A video the provider no longer holds reads `failed`. */
  readonly state: 'waiting' | 'processing' | 'ready' | 'failed';
  /** Whole or fractional seconds; null until the provider has read the file. */
  readonly durationSeconds: number | null;
  readonly bytes: number | null;
}

/** Who may play a video: anyone holding its address, or only a reader handed a signed one. */
export type VideoAccess = 'signed' | 'public';

/** The addresses a reader plays one video through. A signed pair works until `expiresAt`; a public pair does not expire. */
export type VideoPlayback =
  | {
      readonly access: 'signed';
      readonly manifestUrl: string;
      readonly posterUrl: string;
      readonly expiresAt: Date;
    }
  | {
      readonly access: 'public';
      readonly manifestUrl: string;
      readonly posterUrl: string;
    };

/** What a playback asks for: the access the video was uploaded with, and for a signed one how long its addresses live. */
export type VideoPlaybackOptions =
  | { readonly access: 'signed'; readonly expiresInSeconds: number }
  | { readonly access: 'public' };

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
  /** Whether playing the video will need a signed address. */
  readonly access: VideoAccess;
  /** The caller's own labels, stored with the video and read back by nothing here. */
  readonly meta: Readonly<Record<string, string>>;
}

/** Where videos are hosted. Nothing here decides whether a caller may play one. */
export interface IVideoHost {
  /** A one-time URL the browser uploads one file to. */
  createUpload(options: CreateVideoUploadOptions): Promise<{ uploadUrl: string; videoUid: string }>;
  inspect(videoUid: string): Promise<VideoInspection>;
  /**
   * The addresses a reader plays the video through. `options.access` is the one the video was uploaded with:
   * the host does not read it back, and an address for the other access is one the provider refuses.
   */
  playback(videoUid: string, options: VideoPlaybackOptions): Promise<VideoPlayback>;
  /** Deleting a video the provider no longer holds succeeds. */
  delete(videoUids: readonly string[]): Promise<void>;
}
