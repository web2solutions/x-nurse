'use client';

import type { PublicProgramCatalog } from '@x-nurse/contracts';
import { ListChecks } from 'lucide-react';
import { PropArt } from '@x-nurse/ui/scenes';
import { useAddress } from '../lib/address';
import { siteSay } from '../lib/site-say';
import { domainGuides } from '../lib/domain-guides';
import { useSiteLocale } from './site-locale-provider';
import SiteLocale from '../lib/site-locale';
import { programFacts } from '../lib/item-facts';
import { countBands, keepBand, programBands } from '../lib/list-bands';
import { programBar } from '../lib/training-scenes';
import { BandFilter } from './guides/band-filter';
import { FigureList } from './guides/figure-list';
import { OpeningFrame } from './guides/guide-frame';
import { trainingCard as card } from './guides/training-card';
import Link from './page-link';

/** One loaded bar for each program: a plate is a set (005/FR-029). */
export function ProgramList({ programs }: { programs: PublicProgramCatalog['programs'] }) {
  const locale = useSiteLocale();
  const chosen = useAddress().faixa ?? '';
  const { color } = domainGuides.program;
  const rules = programBands(programs);
  const known = rules.some(({ key }) => key === chosen) ? chosen : '';
  const bands = countBands(rules, programs, known);
  const entries = keepBand(rules, known, programs).map((program) => {
    const { volume } = program;
    return {
      href: SiteLocale.publicPath(locale, `/programas/${encodeURIComponent(program.id)}`),
      name: program.title,
      note: volume ? `${volume.days} ${volume.days === 1 ? siteSay(locale, 'dia') : siteSay(locale, 'dias')} · ${volume.sets} ${volume.sets === 1 ? siteSay(locale, 'série') : siteSay(locale, 'séries')}` : '',
      facts: programFacts(program, locale),
      prop: programBar(program, color),
    };
  });
  const bars = entries.flatMap(({ prop, ...entry }) => (prop ? [{ ...entry, note: '', prop }] : []));
  return (
    <>
      <OpeningFrame kind="program" title={programs.length === 1 ? siteSay(locale, 'Programa') : siteSay(locale, 'Programas')} total={programs.length}
        guide={bars.length > 0}
        tools={bands.length ? (
          <BandFilter
            label={siteSay(locale, 'Dias de treino')}
            bands={bands}
            band={known}
            total={programs.length}
            to={(faixa) => (faixa
              ? `${SiteLocale.publicPath(locale, '/programas')}?faixa=${faixa}`
              : SiteLocale.publicPath(locale, '/programas'))}
            locale={locale}
          />
        ) : null}
      >
        {bars.length ? <FigureList layout="domains" label={`${bars.length} ${siteSay(locale, 'barras carregadas em 3D')}`} hint={siteSay(locale, 'Toque em uma barra')} entries={bars} /> : null}
      </OpeningFrame>
      <ul className="mt-8 grid list-none gap-4 p-0 sm:grid-cols-2">
        {entries.map(({
          href, name, note, prop,
        }) => (
          <li key={href}>
            <Link href={href} className={card}>
              {prop ? <PropArt prop={prop} className="mx-auto h-40" /> : <ListChecks className="size-10 text-[var(--domain)]" aria-hidden />}
              <span className="mt-4">
                <span className="public-display block break-words text-2xl">{name}</span>
                {note ? <span className="mt-1 block text-muted">{note}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
