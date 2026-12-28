'use client';

import { useSearchParams } from 'next/navigation';
import type { CatalogQuery } from '../../lib/catalog-query';
import type { FoodOption } from '../../lib/food-list';
import {
  peptideStage, peptideStageHref, type PeptideSuggestion,
} from '../../lib/peptide-list';
import SiteLocale from '../../lib/site-locale';
import { useSiteLocale } from '../site-locale-provider';
import { PeptideDesktopControls } from './peptide-desktop-controls';
import { PeptidePhoneControls } from './peptide-phone-controls';

const kept = (href: string, palco: string) => peptideStageHref(href, peptideStage(palco, 'grade'));

/**
 * The choices of the peptide list. The phone and the wide screen each have their own controls
 * (005/FR-029).
 */
export function PeptideControls({
  query, asked = '', peptides, goals, routes, statuses,
}: {
  query: CatalogQuery;
  asked?: string;
  peptides: PeptideSuggestion[];
  goals: FoodOption[]; routes: FoodOption[]; statuses: FoodOption[];
}) {
  const palco = useSearchParams().get('palco') ?? '';
  const locale = useSiteLocale();
  const shown = (href: string) => SiteLocale.publicHref(locale, kept(href, palco));
  const rows = [
    { name: 'via', label: 'Via', options: routes },
    { name: 'status', label: 'Situação', options: statuses },
  ].filter(({ options }) => (
    options.length > 2 || options.some(({ value, chosen }) => value && chosen)
  ));
  const shared = {
    query,
    asked,
    peptides,
    goals: goals.map((goal) => ({ ...goal, href: shown(goal.href) })),
    rows: rows.map((row) => ({
      ...row,
      options: row.options.map((option) => ({ ...option, href: shown(option.href) })),
    })),
  };
  return (
    <>
      <PeptideDesktopControls {...shared} />
      <PeptidePhoneControls {...shared} />
    </>
  );
}
