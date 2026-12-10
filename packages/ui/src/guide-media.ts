/**
 * Photo registry for the guide. Each key has a drawn fallback in the UI; a photo replaces it only
 * once its file is in `apps/site/public/guide/<group>/<name>.webp` and its entry below gives `src`,
 * credit and licence (XNU-149). Until then every key renders the drawing.
 */
export type MediaKey =
  | 'body-front' | 'body-back' | 'skin-section' | 'vial-powder' | 'vial-mixed'
  | 'syringe-insulin' | 'prep-reconstitution' | 'storage-fridge';

export type MediaLicense = 'CC0' | 'Domínio público' | 'Própria';
export type MediaEntry = { alt: string; src?: string; credit?: string; license?: MediaLicense };
export type Media = MediaEntry & { key: MediaKey; photo: boolean };

export const GUIDE_MEDIA: Record<MediaKey, MediaEntry> = {
  'body-front': { alt: 'Corpo adulto de frente, em pose neutra, com as regiões de aplicação' },
  'body-back': { alt: 'Corpo adulto de costas, em pose neutra, com as regiões de aplicação' },
  'skin-section': { alt: 'Corte da pele com epiderme, derme, tecido subcutâneo e músculo' },
  'vial-powder': { alt: 'Frasco lacrado com o pó liofilizado no fundo' },
  'vial-mixed': { alt: 'Frasco com a solução já reconstituída' },
  'syringe-insulin': { alt: 'Seringa de insulina com a escala em unidades' },
  'prep-reconstitution': { alt: 'Diluente sendo adicionado ao frasco pela parede de vidro' },
  'storage-fridge': { alt: 'Frasco guardado na geladeira, longe da porta' },
};

const SRC = /^\/guide\/[a-z0-9-]+\/[a-z0-9-]+\.(?:webp|avif|jpe?g|png)$/u;

export class GuideMedia {
  /** A photo counts only with a local path under /guide/, a credit and a licence. */
  static get(key: MediaKey, registry: Record<MediaKey, MediaEntry> = GUIDE_MEDIA): Media {
    const entry = registry[key];
    const photo = Boolean(entry.src && SRC.test(entry.src) && entry.credit && entry.license);
    return { ...entry, key, photo };
  }

  /** Credits for every photo in use, for the page's image credits list. */
  static credits(registry: Record<MediaKey, MediaEntry> = GUIDE_MEDIA): Media[] {
    return (Object.keys(registry) as MediaKey[])
      .map((key) => GuideMedia.get(key, registry))
      .filter((media) => media.photo);
  }
}
