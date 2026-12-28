'use client';

import { useUiSay } from '../../../ui-locale';

import type { ComponentType, ReactNode } from 'react';
import { GuideModel } from '../../../guide-model';

type Icon = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;

/** Scan-first summary tiles; each value comes from a published field (005/FR-003). */
export function GlanceTiles({ tiles, className = '' }: {
  tiles: { icon: Icon; label: string; value: string; hint?: string; href?: string }[];
  className?: string;
}) {
  const say = useUiSay();
  if (!tiles.length) return null;
  // Wrapping flex rows: each row is filled, so a short list never leaves an empty cell.
  return <dl className={`flex flex-wrap gap-3 ${className}`} data-testid="guide-glance">
    {tiles.map(({ icon: TileIcon, label, value, hint, href }) => {
      const body = <><TileIcon className="size-5 text-accent" aria-hidden /><dt className="mt-3 text-[11px] font-medium uppercase tracking-wider text-muted">{say(label)}</dt><dd className="mt-1 break-words font-mono text-sm font-semibold leading-snug sm:text-base">{value}</dd>{hint ? <dd className="mt-1 text-[11px] leading-snug text-subtle">{say(hint)}</dd> : null}</>;
      return <div key={label} className="min-w-0 flex-[1_1_150px] rounded-2xl border border-border bg-card/60 p-4 transition hover:border-accent/40">
        {href ? <a href={href} className="block">{body}</a> : body}
      </div>;
    })}
  </dl>;
}

const ladder = [
  { step: 1, label: "Sem dados", hint: "Relatos isolados" },
  { step: 2, label: "Preliminar", hint: "Laboratório ou animais" },
  { step: 3, label: "Inicial", hint: "Poucos dados em pessoas" },
  { step: 4, label: "Moderada", hint: "Ensaios controlados pequenos" },
  { step: 5, label: "Robusta", hint: "Ensaios amplos e consistentes" },
];

/** Five-step reading of a published grade; the grade itself stays visible as text. */
export function GradeLadder({ title, grade, kind }: { title: string; grade: string | null; kind: 'evidence' | 'safety' }) {
  const say = useUiSay();
  const step = GuideModel.gradeStep(grade);
  const safetyLabels = [say("Muito restrita"), say("Restrita"), say("Moderada"), say("Boa"), say("Ampla")];
  if (step === null) {
    return <p className="py-1.5 text-sm text-muted" data-testid={`grade-${kind}`}>{title}{say(". O registro não traz esta classificação.")}</p>;
  }
  return <figure className="min-w-0 py-1" data-testid={`grade-${kind}`}>
    <figcaption className="flex items-baseline justify-between gap-3"><span className="text-[11px] uppercase text-muted">{title}</span><span className="font-mono text-sm font-semibold">{grade}</span></figcaption>
    <ol className="mt-1.5 grid grid-cols-5 gap-1" aria-label={`${title}: ${say("nível")} ${step} ${say("de 5")}`}>
      {ladder.map((item) => {
        const on = step !== null && item.step <= step;
        return <li key={item.step} className="min-w-0">
          <span className={`block h-2 rounded-full ${on ? (kind === 'safety' ? 'bg-success' : 'bg-accent') : 'bg-border'}`} style={{ opacity: on ? 0.45 + item.step * 0.11 : 1 }} />
          <span className={`mt-2 hidden text-[10px] leading-tight sm:block ${step === item.step ? 'font-semibold text-foreground' : 'text-subtle'}`}>{kind === 'safety' ? safetyLabels[item.step - 1] : say(item.label)}</span>
        </li>;
      })}
    </ol>
    <p className="mt-1.5 text-xs text-muted">{kind === 'safety' ? `${say("Margem de segurança descrita:")} ${safetyLabels[step - 1].toLowerCase()}.` : `${say(ladder[step - 1].label)}: ${say(ladder[step - 1].hint).toLowerCase()}.`}</p>
  </figure>;
}

const alignmentText: Record<string, { label: string; text: string; tone: string }> = {
  aligned: { label: "Alinhados", text: "O que a pesquisa descreve e o que a comunidade relata apontam na mesma direção.", tone: 'text-success' },
  'partially aligned': { label: "Parcialmente alinhados", text: "Parte do que a comunidade relata tem apoio em estudos; outra parte ainda não foi testada.", tone: 'text-warning' },
  divergent: { label: "Divergentes", text: "Os relatos da comunidade vão além do que os estudos mostram.", tone: 'text-danger' },
};

/** Science versus community: published alignment, community-sourced tiers and consensus. */
export function AlignmentCard({ alignment, consensus, communityTiers, studiedTiers }: {
  alignment: string; consensus: string; communityTiers: number; studiedTiers: number;
}) {
  const say = useUiSay();
  const known = alignmentText[alignment.trim().toLowerCase()];
  if (!known && !consensus && !communityTiers && !studiedTiers) return null;
  return <section aria-labelledby="alinhamento" className="min-w-0 py-1">
    <h3 id="alinhamento" className="text-[11px] font-semibold uppercase text-muted">{say("Ciência e comunidade")}</h3>
    <dl className="mt-1 divide-y divide-border border-y border-border text-sm">
      <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 py-1.5"><dt className="text-[11px] uppercase text-muted">{say("Pesquisa")}</dt><dd className="font-mono">{studiedTiers} {studiedTiers === 1 ? say("faixa com origem em estudo") : say("faixas com origem em estudo")}</dd></div>
      <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 py-1.5"><dt className="text-[11px] uppercase text-muted">{say("Comunidade")}</dt><dd className="font-mono">{communityTiers} {communityTiers === 1 ? say("faixa relatada pela comunidade") : say("faixas relatadas pela comunidade")}</dd></div>
    </dl>
    {known ? <p className="mt-4 text-sm"><strong className={known.tone}>{say(known.label)}.</strong> <span className="text-muted">{say(known.text)}</span></p> : null}
    {consensus ? <p className="mt-3 border-l-2 border-info pl-3 text-xs leading-relaxed text-muted">{consensus}</p> : null}
  </section>;
}

const difficultyLabels: Record<string, string> = { beginner: "Leitura iniciante", intermediate: "Leitura intermediária", advanced: "Leitura avançada" };

/** Review date, reading level and cited ceiling as compact provenance badges. */
export function ReviewMeta({ reviewedAt, difficulty, ceiling, children }: {
  reviewedAt: string; difficulty: string; ceiling: string; children?: ReactNode;
}) {
  const say = useUiSay();
  const items = [
    reviewedAt ? `${say("Revisado em")} ${reviewedAt}` : '',
    difficultyLabels[difficulty] ? say(difficultyLabels[difficulty]) : '',
    ceiling ? `${say("Maior quantidade citada:")} ${GuideModel.pt(ceiling).replace(/,\s*maior valor citado$/u, '')}` : '',
  ].filter(Boolean);
  if (!items.length && !children) return null;
  return <ul className="flex flex-wrap gap-2 text-[11px] text-muted" aria-label={say("Sobre esta ficha")}>
    {items.map((item) => <li key={item} className="rounded-full border border-border bg-background/50 px-3 py-1">{item}</li>)}
    {children}
  </ul>;
}
