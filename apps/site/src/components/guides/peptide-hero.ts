import type { Locale } from '@x-nurse/i18n';
import type { ReactNode } from 'react';
import { chainColors, type Prop } from '@x-nurse/ui/scenes';
import { readableChain } from '@x-nurse/ui/residues';
import type { PeptideRow, PeptideStage } from '../../lib/peptide-list';
import { siteSay } from '../../lib/site-say';

/** What both heroes of the peptide list show and do. */
export type PeptideHero = {
  rows: PeptideRow[];
  row: PeptideRow;
  prop: Prop | null;
  readingSlug?: string;
  filtersDesktop?: ReactNode;
  filtersPhone?: ReactNode;
  page: PeptideRow[];
  packs: Prop[];
  start: number;
  palco: PeptideStage;
  turn: (start: number) => void;
  focused: boolean;
  focus: (id: string) => void;
  front: (id: string) => void;
  stage: (palco: PeptideStage) => void;
  explore: (size: number) => void;
};

/** Each row says the purpose, the form, the route, the amount, and the situation (005/FR-029). */
export const noteOf = ({
  goal, formLabel, route, amount, statusNote,
}: PeptideRow): string => (
  [goal.label, formLabel, route, amount, statusNote].filter(Boolean).join(' · ')
);

export const sceneLabel = ({ row, prop }: PeptideHero, locale: Locale = 'pt'): string => {
  const chain = prop?.kind === 'pack' && prop.beads.length
    ? `, ${siteSay(locale, 'com a corrente de')} ${prop.beads.length} ${siteSay(locale, 'aminoácidos ao lado')}` : '';
  return `${[row.name, row.amount].filter(Boolean).join(', ')}, ${siteSay(locale, 'em 3D')}${chain}`;
};

/** The form of the peptide in front, without the chain, for the list. */
export const formLabel = (row: PeptideRow, locale: Locale = 'pt'): string => (
  `${[row.name, row.formLabel, row.amount].filter(Boolean).join(', ')}, ${siteSay(locale, 'em 3D')}`
);

export const packOf = ({
  form, goal, name, amount, sequence,
}: PeptideRow, chain = true): Prop | null => (form === null ? null : {
  kind: 'pack',
  color: goal.color,
  form,
  label: [name, amount, goal.label],
  beads: chain ? chainColors(readableChain(sequence) ?? []) : [],
});

/** The peptides of one page, and the one the camera holds in front. */
export function pageOf(rows: PeptideRow[], start: number, size: number, front: string) {
  const first = Math.floor(start / size) * size;
  const page = rows.slice(first, first + size);
  const row = page.find(({ id }) => id === front) ?? page[0] ?? rows[0]!;
  return { first, page, row };
}
