'use client';

import { useAddress } from '../../lib/address';
import type { CatalogQuery } from '../../lib/catalog-query';
import type { FoodOption } from '../../lib/food-list';
import {
  peptideStage, peptideStageHref, type PeptideSuggestion,
} from '../../lib/peptide-list';
import SiteLocale from '../../lib/site-locale';
import { useSiteLocale, useSiteSay } from '../site-locale-provider';
import { PeptideDesktopControls } from './peptide-desktop-controls';
import { PeptidePhoneControls } from './peptide-phone-controls';

const kept = (href: string, palco: string) => peptideStageHref(href, peptideStage(palco, 'grade'));

/**
 * The choices of the peptide list. The phone and the wide screen each have their own controls
 * (005/FR-029).
 */
export function PeptideControls({
  query, asked = '', peptides, goals, routes, statuses, compact,
}: {
  query: CatalogQuery;
  asked?: string;
  peptides: PeptideSuggestion[];
  goals: FoodOption[]; routes: FoodOption[]; statuses: FoodOption[];
  compact?: boolean;
}) {
  const palco = useAddress().palco ?? '';
  const locale = useSiteLocale();
  const say = useSiteSay();
  const shown = (href: string) => SiteLocale.publicHref(locale, kept(href, palco));
  const rows = [
    { name: 'via', label: say('Via'), options: routes },
    { name: 'status', label: say('Situação'), options: statuses },
  ].filter(({ options }) => (
    options.length > 2 || options.some(({ value, chosen }) => value && chosen)
  ));
  const shared = {
    query,
    asked,
    peptides,
    goals: goals.map((goal) => ({ ...goal, label: say(goal.label), href: shown(goal.href) })),
    rows: rows.map((row) => ({
      ...row,
      options: row.options.map((option) => ({
        ...option, label: say(option.label), href: shown(option.href),
      })),
    })),
  };
  if (compact === true) return <PeptidePhoneControls {...shared} />;
  if (compact === false) return <PeptideDesktopControls {...shared} />;
  return (
    <>
      <PeptideDesktopControls {...shared} />
      <PeptidePhoneControls {...shared} />
    </>
  );
}
