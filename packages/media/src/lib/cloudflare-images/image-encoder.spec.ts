/// <reference types="@cloudflare/workers-types" />
import { ImageEncodingFailed, ImageFormatNotAccepted } from '../image-encoder/errors.js';
import type { EncodeImageOptions } from '../image-encoder/port.js';
import { CloudflareImageEncoder } from './image-encoder.js';

const PHOTO: EncodeImageOptions = {
  accept: ['image/jpeg', 'image/png', 'image/webp'],
  maxSide: 12000,
  resize: { fit: 'scale-down', width: 2048, height: 2048 },
  format: 'image/webp',
};

/** An error as the Images binding throws one: an `Error` carrying the numeric `code` it reports. */
function bindingError(code: number): Error {
  return Object.assign(new Error(`IMAGES_INFO_ERROR ${code}`), { code });
}

function encoderOver(binding: Partial<ImagesBinding>): CloudflareImageEncoder {
  return new CloudflareImageEncoder(binding as ImagesBinding);
}

/** A transform chain whose output `info` answers `written` about. */
function bindingWriting(written: ImageInfoResponse): Partial<ImagesBinding> {
  let calls = 0;
  interface Chain {
    transform(): Chain;
    output(): Promise<{ response: () => Response }>;
  }
  const chain: Chain = {
    transform: (): Chain => chain,
    output: async (): Promise<{ response: () => Response }> => ({
      response: (): Response => new Response(Uint8Array.of(1)),
    }),
  };
  return {
    info: async () => {
      calls += 1;
      return calls === 1 ? { format: 'image/jpeg', fileSize: 1, width: 4, height: 3 } : written;
    },
    input: () => chain as unknown as ImageTransformer,
  };
}

/** What the call rejected with; a resolved call fails the case. */
async function rejectionOf(call: Promise<unknown>): Promise<unknown> {
  return call.then(
    () => {
      throw new Error('expected the encode to be refused, and it resolved');
    },
    (error: unknown) => error,
  );
}

describe('CloudflareImageEncoder over a binding that fails in ways the offline one does not', () => {
  it('raises ImageEncodingFailed for an error carrying no code, with that error as its cause', async () => {
    const outage = new Error('Images service unreachable');

    const refusal = await rejectionOf(
      encoderOver({ info: () => Promise.reject(outage) }).encode(Uint8Array.of(1), PHOTO),
    );

    expect(refusal).toBeInstanceOf(ImageEncodingFailed);
    expect(refusal).toMatchObject({ cause: outage });
  });

  it('raises ImageFormatNotAccepted for code 9520, with the binding error as its cause', async () => {
    const error = bindingError(9520);

    const refusal = await rejectionOf(
      encoderOver({ info: () => Promise.reject(error) }).encode(Uint8Array.of(1), PHOTO),
    );

    expect(refusal).toBeInstanceOf(ImageFormatNotAccepted);
    expect(refusal).toMatchObject({ cause: error });
  });

  it('raises ImageEncodingFailed when reading the written body fails, with that error as its cause', async () => {
    const dropped = new Error('stream dropped');
    const chain = {
      transform: (): typeof chain => chain,
      output: async (): Promise<{ response: () => Response }> => ({
        response: (): Response => ({ arrayBuffer: () => Promise.reject(dropped) }) as unknown as Response,
      }),
    } as { transform(): unknown; output(): Promise<{ response: () => Response }> };
    const binding: Partial<ImagesBinding> = {
      info: async () => ({ format: 'image/jpeg', fileSize: 1, width: 4, height: 3 }),
      input: () => chain as unknown as ImageTransformer,
    };

    const refusal = await rejectionOf(encoderOver(binding).encode(Uint8Array.of(1), PHOTO));

    expect(refusal).toBeInstanceOf(ImageEncodingFailed);
    expect(refusal).toMatchObject({ cause: dropped });
  });

  it('raises ImageEncodingFailed when the output answers no size', async () => {
    const refusal = await rejectionOf(
      encoderOver(bindingWriting({ format: 'image/svg+xml' })).encode(Uint8Array.of(1), PHOTO),
    );

    expect(refusal).toBeInstanceOf(ImageEncodingFailed);
  });
});
