import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { readLabelPhoto, redrawPhoto } from './inventory-label-photo';

// 021/FR-014 and XNU-200: the photo is drawn again in the browser. The stand-ins below are the
// browser parts this runtime does not have; the end-to-end tests use the real ones.

type Drawn = { width: number; height: number; quality: number };

const names = ['document', 'createImageBitmap', 'FileReader'] as const;
const scope = globalThis as unknown as Record<string, unknown>;

describe('photo drawn again in the browser', () => {
  let drawn: Drawn[] = [];
  let closed = 0;
  let context: object | null = null;
  let encoded: (quality: number) => Blob | null = () => null;
  const before = new Map<string, PropertyDescriptor | undefined>();

  beforeEach(() => {
    drawn = [];
    closed = 0;
    context = { drawImage: () => undefined };
    encoded = (quality) => new Blob([quality < 0.85 ? 'small' : 'a much larger picture']);
    names.forEach((name) => before.set(name, Object.getOwnPropertyDescriptor(globalThis, name)));
    const canvas = () => {
      const made = {
        width: 0,
        height: 0,
        getContext: () => context,
        toBlob: (give: (blob: Blob | null) => void, _type: string, quality: number) => {
          drawn.push({ width: made.width, height: made.height, quality });
          give(encoded(quality));
        },
      };
      return made;
    };
    const stand: Record<(typeof names)[number], unknown> = {
      document: { createElement: canvas },
      createImageBitmap: async () => ({
        width: 4000, height: 3000, close: () => { closed += 1; },
      }),
      FileReader: class {
        result = '';

        onload: (() => void) | null = null;

        readAsDataURL(blob: Blob) {
          blob.arrayBuffer().then((bytes) => {
            this.result = `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;
            this.onload?.();
          }).catch(() => undefined);
        }
      },
    };
    names.forEach((name) => Object.defineProperty(globalThis, name, {
      value: stand[name], configurable: true, writable: true,
    }));
  });

  afterEach(() => {
    names.forEach((name) => {
      const old = before.get(name);
      if (old === undefined) {
        delete scope[name];
      } else {
        Object.defineProperty(globalThis, name, old);
      }
    });
  });

  const photo = (bytes: number, type = 'image/jpeg') => new File([new Uint8Array(bytes)], 'p', { type });
  const text = (base64: string) => Buffer.from(base64, 'base64').toString();

  it('draws a meal photo even when it is small, so the camera data never goes along', async () => {
    const sent = await redrawPhoto(photo(10), { maxSide: 1000, maxBytes: 1000 });
    expect(text(sent)).toBe('a much larger picture');
    expect(drawn).toEqual([{ width: 1000, height: 750, quality: 0.85 }]);
    expect(closed).toBe(1);
  });

  it('draws once more with less quality when the first is too large', async () => {
    const sent = await redrawPhoto(photo(10), { maxSide: 1000, maxBytes: 8 });
    expect(text(sent)).toBe('small');
    expect(drawn.map(({ quality }) => quality)).toEqual([0.85, 0.5]);
  });

  it('sends a small label photo as it is and draws a large or unknown one again', async () => {
    expect(await readLabelPhoto(new File(['label'], 'p', { type: 'image/png' })))
      .toEqual({ contentType: 'image/png', dataBase64: Buffer.from('label').toString('base64') });
    expect(drawn).toEqual([]);
    expect((await readLabelPhoto(photo(800 * 1024))).contentType).toBe('image/jpeg');
    expect((await readLabelPhoto(photo(10, 'image/heic'))).contentType).toBe('image/jpeg');
    expect(drawn.map(({ width }) => width)).toEqual([1600, 1600]);
  });

  it('fails, and still frees the picture, when the browser cannot draw', async () => {
    const limits = { maxSide: 1000, maxBytes: 1000 };
    const failure = () => redrawPhoto(photo(10), limits)
      .then(() => '', (error: unknown) => (error as Error).message);
    encoded = () => null;
    expect(await failure()).toBe('encode_failed');
    context = null;
    expect(await failure()).toBe('canvas_unavailable');
    expect(closed).toBe(2);
  });
});
