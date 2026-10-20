/**
 * What the video host raises. An adapter translates its provider's failures into these, so nothing above the
 * adapter reads a provider's vocabulary.
 */

/** This deploy holds no provider account, or no signing key for playback. */
export class VideoHostUnavailable extends Error {
  constructor(options?: ErrorOptions) {
    super('Video host unavailable', options);
    this.name = 'VideoHostUnavailable';
  }
}

/**
 * The provider failed a call for a reason no other class names: a 5xx, an envelope reporting failure, an
 * answer the adapter cannot read, or a request that never landed.
 */
export class VideoHostFailed extends Error {
  /** @param options - `cause` is the provider's answer, for a debugger and never for a log line or a response */
  constructor(options?: ErrorOptions) {
    super('Video host failed', options);
    this.name = 'VideoHostFailed';
  }
}
