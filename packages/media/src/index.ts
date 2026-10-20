/** The media seams: the image encoder, the image store and the video host, and the refusals each raises. */
export { ImageDimensionsExceeded, ImageEncodingFailed, ImageFormatNotAccepted } from './lib/image-encoder/errors.js';
export type {
  EncodeImageOptions,
  EncodedImage,
  EncodedImageFormat,
  IImageEncoder,
  ImageFormat,
  ImageResize,
} from './lib/image-encoder/port.js';
export type { IImageStore, StoredImage } from './lib/image-store/port.js';
export { VideoHostFailed, VideoHostUnavailable } from './lib/video-host/errors.js';
export type {
  CreateVideoUploadOptions,
  IVideoHost,
  VideoAccess,
  VideoInspection,
  VideoPlayback,
  VideoPlaybackOptions,
} from './lib/video-host/port.js';
export { UnconfiguredVideoHost } from './lib/video-host/unconfigured-video-host.js';
