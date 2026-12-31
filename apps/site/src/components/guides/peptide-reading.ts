import { publicBodyTimelineSchema } from '@x-nurse/contracts';
import type {
  PeptideEffect, PeptideMoment, PeptideReading,
} from '../../lib/peptide-reading';
import SiteLocale from '../../lib/site-locale';

export type { PeptideEffect, PeptideMoment, PeptideReading };

const none: PeptideReading = {
  what: '', how: '', effects: [], timeline: [], expectation: '',
};

export const emptyReading = none;

/** A summary that only says the item is a card tells a reader nothing. */
const placeholder = /ficha de referência/iu;

const effectOf = (item: unknown): PeptideEffect | null => {
  if (typeof item === 'string' && item) return { text: item, place: null, system: null };
  if (!item || typeof item !== 'object') return null;
  const row = item as {
    text?: unknown;
    place?: PeptideEffect['place'];
    system?: PeptideEffect['system'];
  };
  return typeof row.text === 'string' && row.text
    ? { text: row.text, place: row.place ?? null, system: row.system ?? null }
    : null;
};

/** The published reading of one peptide, asked from the site, never from the catalog API. */
export const readPeptide = async (slug: string): Promise<PeptideReading | null> => {
  const locale = SiteLocale.localeOf(window.location.pathname)
    ?? (document.documentElement.lang === 'en' ? 'en' : 'pt');
  const path = SiteLocale.publicPath(locale, `/peptideos/texto/${encodeURIComponent(slug)}.json`);
  const response = await fetch(path, { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('texto');
  const body = await response.json() as Partial<PeptideReading> & { effects?: unknown };
  const what = body.what ?? '';
  const timeline = publicBodyTimelineSchema.safeParse(body.bodyTimeline);
  const effects = Array.isArray(body.effects)
    ? body.effects.flatMap((item) => {
      const effect = effectOf(item);
      return effect ? [effect] : [];
    })
    : [];
  return {
    what: placeholder.test(what) ? '' : what,
    how: body.how ?? '',
    effects,
    timeline: Array.isArray(body.timeline)
      ? body.timeline.map((item) => ({
        label: item.label ?? '',
        text: item.text ?? '',
        span: item.span ?? null,
      }))
      : [],
    expectation: body.expectation ?? '',
    ...(timeline.success && timeline.data.compoundSlug === slug
      ? { bodyTimeline: timeline.data } : {}),
  };
};

export const textOf = (effect: PeptideEffect | string): string => (
  typeof effect === 'string' ? effect : effect.text
);
