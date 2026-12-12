import { describe, expect, it } from 'bun:test';
import { GUIDE_MEDIA, GuideMedia } from './guide-media';

describe('GuideMedia', () => {
  it('falls back to the drawing while no photo is registered', () => {
    expect(GuideMedia.get('body-front')).toMatchObject({ key: 'body-front', photo: false });
    expect(GuideMedia.credits()).toEqual([]);
  });

  it('uses a photo only with a local path, a credit and a licence', () => {
    const registry = {
      ...GUIDE_MEDIA,
      'vial-powder': {
        alt: 'a', src: '/guide/vial/powder.webp', credit: 'Autor', license: 'CC0' as const,
      },
      'vial-mixed': {
        alt: 'b', src: 'https://example.org/x.webp', credit: 'Autor', license: 'CC0' as const,
      },
      'body-back': { alt: 'c', src: '/guide/body/back.webp' },
    };
    expect(GuideMedia.get('vial-powder', registry).photo).toBe(true);
    expect(GuideMedia.get('vial-mixed', registry).photo).toBe(false);
    expect(GuideMedia.get('body-back', registry).photo).toBe(false);
    expect(GuideMedia.credits(registry).map((media) => media.key)).toEqual(['vial-powder']);
  });
});
