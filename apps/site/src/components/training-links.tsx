import type { Locale } from '@x-nurse/i18n';
import type { HomeContent, HomeDomain } from '../lib/home-domains';
import SiteLocale from '../lib/site-locale';
import { siteNumber, siteSay } from '../lib/site-say';

const SHOWN = 4;

type Entry = { key: string; href: string; name: string };

function Row({ domain, entries, locale }: {
  domain: HomeDomain; entries: Entry[]; locale: Locale;
}) {
  return (
    <div data-live-section={domain.kind} className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border pt-4">
      <a href={domain.href} data-domain={domain.kind} className="inline-flex items-center font-semibold text-[var(--act)] hover:underline">
        <span data-live-count={domain.kind}>{`${siteNumber(locale, domain.count)} ${siteSay(locale, domain.unit)}`}</span>
      </a>
      {entries.map(({ key, href, name }) => (
        <a key={key} href={href} className="inline-flex items-center text-sm underline decoration-border underline-offset-4 hover:decoration-current">{name}</a>
      ))}
    </div>
  );
}

/**
 * The published training as links (005/FR-053). The exercises are listed here only when the body
 * has no muscle to show: after the launch a muscle needs the confirmation of an operator, and the
 * exercise is public without it (007/FR-009).
 */
export function TrainingLinks({
  content, domains, body, locale,
}: {
  content: Pick<HomeContent, 'exercises' | 'programs'>;
  domains: readonly HomeDomain[];
  /** Whether the body already lists the exercises. */
  body: boolean;
  locale: Locale;
}) {
  const exercise = domains.find(({ kind }) => kind === 'exercise');
  const program = domains.find(({ kind }) => kind === 'program');
  const page = (path: string, id: string) => (
    SiteLocale.publicPath(locale, `${path}/${encodeURIComponent(id)}`));
  return (
    <>
      {exercise && !body ? (
        <Row
          domain={exercise}
          locale={locale}
          entries={content.exercises.slice(0, SHOWN).map(({ name, normalizedName }) => ({
            key: normalizedName, href: page('/exercicios', normalizedName), name,
          }))}
        />
      ) : null}
      {program ? (
        <Row
          domain={program}
          locale={locale}
          entries={content.programs.slice(0, SHOWN).map(({ id, title }) => ({
            key: id, href: page('/programas', id), name: title,
          }))}
        />
      ) : null}
    </>
  );
}
