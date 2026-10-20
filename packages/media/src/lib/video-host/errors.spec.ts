import { VideoHostFailed, VideoHostUnavailable } from './errors.js';

const PROVIDER_ERROR = new Error('stream answered 503');

describe('the video host refusals', () => {
  it.each([
    ['VideoHostUnavailable', new VideoHostUnavailable({ cause: PROVIDER_ERROR }), 'Video host unavailable'],
    ['VideoHostFailed', new VideoHostFailed({ cause: PROVIDER_ERROR }), 'Video host failed'],
  ])('%s keeps a constant message and the provider error only as its cause', (name, refusal, message) => {
    expect(refusal).toBeInstanceOf(Error);
    expect(refusal.name).toBe(name);
    expect(refusal.message).toBe(message);
    expect(refusal.cause).toBe(PROVIDER_ERROR);
  });
});
