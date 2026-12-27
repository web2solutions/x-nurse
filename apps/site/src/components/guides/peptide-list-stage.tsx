'use client';

import { chainColors, type Prop } from '@x-nurse/ui/scenes';
import { readableChain } from '@x-nurse/ui/residues';
import { halfLives } from '../../lib/half-life';
import {
  peptideStageLabels, peptideStages, type PeptideRow, type PeptideStage,
} from '../../lib/peptide-list';
import { timedProp } from '../../lib/compound-scenes';
import { packOf } from './peptide-hero';
import { PropStage } from './prop-stage';

const chip = [
  'inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-sm',
  '!whitespace-nowrap',
].join(' ');

const beadsOf = (row: PeptideRow): string[] => (
  chainColors(readableChain(row.sequence) ?? [])
);

const moleculeOf = (row: PeptideRow, note: string, front: boolean): Prop => ({
  kind: 'molecule',
  color: row.goal.color,
  name: row.name,
  note,
  source: `/molecula/${row.id}`,
  beads: beadsOf(row),
  front,
});

/** The published words of one stage, and the figures the camera frames. */
export function stageOf(palco: PeptideStage, row: PeptideRow, page: PeptideRow[]): {
  figures: Prop[];
  title: string;
  lines: string[];
  layout: 'domains' | 'wall';
  close: boolean;
} {
  if (palco === 'objetivo') {
    return {
      figures: page.map((one) => moleculeOf(one, '', one.id === row.id)),
      title: row.goal.label,
      lines: page.map((one) => one.name),
      layout: 'wall',
      close: false,
    };
  }
  if (palco === 'situacao') {
    const lines = [row.status || 'Situação não publicada'];
    return {
      figures: [moleculeOf(row, lines[0]!, true)],
      title: row.name,
      lines,
      layout: 'wall',
      close: true,
    };
  }
  if (palco === 'meia-vida') {
    const lines = [row.life?.text ?? 'Meia-vida não publicada'];
    const drawn = row.life?.share != null ? halfLives(row.halfLife)[0] : undefined;
    return {
      figures: drawn
        ? [timedProp('dial', drawn, 0, row.goal.color), moleculeOf(row, lines[0]!, true)]
        : [moleculeOf(row, lines[0]!, true)],
      title: 'Meia-vida',
      lines,
      layout: 'wall',
      close: true,
    };
  }
  if (palco === 'evidencia') {
    const lines = [row.grade ? `Grau ${row.grade}` : 'Evidência não publicada'];
    return {
      figures: [{ kind: 'seal', color: row.goal.color, grade: row.grade || '—' }],
      title: 'Evidência',
      lines,
      layout: 'domains',
      close: true,
    };
  }
  const lines = [
    row.storage,
    [row.formLabel, row.route, row.amount].filter(Boolean).join(' · '),
  ].filter(Boolean);
  return {
    figures: [packOf(row, false)],
    title: row.name,
    lines: lines.length ? lines : ['Uso não publicado'],
    layout: 'domains',
    close: true,
  };
}

function Poster({ title, lines, color }: { title: string; lines: string[]; color: string }) {
  return (
    <div className="grid h-full w-full content-center gap-2 bg-[#10192c] px-6 text-center">
      <p className="text-sm font-semibold" style={{ color }}>{title}</p>
      {lines.map((line) => (
        <p key={line} className="text-xl font-semibold leading-snug text-[#f4f7ff]">{line}</p>
      ))}
    </div>
  );
}

/** The open WebGL stage of the list, and the stages the peptide can show. */
export function PeptideListStage({
  palco, row, page, front, focus, stage, className,
}: {
  palco: PeptideStage;
  row: PeptideRow;
  page: PeptideRow[];
  front: (id: string) => void;
  focus: (id: string) => void;
  stage: (palco: PeptideStage) => void;
  className: string;
}) {
  const view = stageOf(palco, row, page);
  const stages = peptideStages.filter((one) => one !== 'evidencia' || row.grade);
  const selected = palco === 'objetivo'
    ? Math.max(0, page.findIndex(({ id }) => id === row.id))
    : 0;
  return (
    <div className="grid min-w-0 gap-2 overflow-visible" data-palco={palco} data-packs={page.length}>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Palco">
        {stages.map((one) => (
          <button
            key={one}
            type="button"
            role="tab"
            aria-selected={one === palco}
            className={`${chip} ${one === palco
              ? [
                'border-[var(--domain)] font-semibold',
                'bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]',
              ].join(' ')
              : 'border-border bg-background/60'}`}
            onClick={() => stage(one)}
          >
            {peptideStageLabels[one]}
          </button>
        ))}
      </div>
      <PropStage
        props={view.figures}
        selected={selected}
        layout={view.layout}
        close={view.close}
        label={`${peptideStageLabels[palco]}. ${row.goal.label}. ${row.name}`}
        className={className}
        onPick={(index) => {
          const chosen = palco === 'objetivo' && index !== null ? page[index] : undefined;
          if (chosen) front(chosen.id);
        }}
        onOpen={() => focus(row.id)}
        nameOf={(index) => (palco === 'objetivo' ? page[index]?.name : row.name)}
        poster={<Poster title={view.title} lines={view.lines} color={row.goal.color} />}
      />
    </div>
  );
}
