'use client';

import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@x-nurse/ui';

export type LabVial = { slug: string; name: string; mg: number };

/**
 * H1: a live dose lab on the home. The vial comes from the published presentation; water and
 * quantity are the visitor's own and start at neutral example values, never at a cited dose.
 * Everything is computed in the browser.
 */
export function DoseLab({ vials }: { vials: LabVial[] }) {
  // Starts on a neutral 5 mg example; picking a published presentation replaces it.
  const [picked, setPicked] = useState<LabVial | null>(null);
  const [mg, setMg] = useState(5);
  const [water, setWater] = useState(2);
  const [amount, setAmount] = useState(100);
  const perMl = mg / water;
  const ml = amount / 1000 / perMl;
  const units = ml * 100;
  const valid = [perMl, ml, units].every((v) => Number.isFinite(v) && v > 0);
  const fill = Math.min(units, 100);
  return (
    <div className="public-surface grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_1.1fr]">
      <div className="min-w-0 space-y-5">
        {vials.length ? (
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted">Apresentação publicada</p>
            <div role="radiogroup" aria-label="Escolher apresentação" className="mt-2 flex flex-wrap gap-1.5">
              {vials.map((v) => (
                <button key={v.slug} type="button" role="radio" aria-checked={picked?.slug === v.slug} onClick={() => { setPicked(v); setMg(v.mg); }} className={cn('rounded-full border px-3 py-1 text-xs', picked?.slug === v.slug ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted hover:text-foreground')}>
                  {v.name}
                  {' · '}
                  {v.mg.toLocaleString('pt-BR')}
                  {' mg'}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <label className="block text-sm">
          <span className="flex justify-between"><span>Conteúdo do laboratório</span><span className="font-mono text-primary">{mg.toLocaleString('pt-BR')} mg</span></span>
          <input type="range" min={1} max={50} step={1} value={mg} onChange={(e) => { setMg(Number(e.target.value)); setPicked(null); }} className="mt-2 w-full accent-[var(--color-primary)]" aria-label="Massa no frasco do laboratório (mg)" />
        </label>
        <label className="block text-sm">
          <span className="flex justify-between"><span>Diluente</span><span className="font-mono text-primary">{water.toLocaleString('pt-BR')} mL</span></span>
          <input type="range" min={0.5} max={5} step={0.5} value={water} onChange={(e) => setWater(Number(e.target.value))} className="mt-2 w-full accent-[var(--color-primary)]" aria-label="Diluente do laboratório (mL)" />
        </label>
        <label className="block text-sm">
          <span className="flex justify-between"><span>Quantidade de exemplo</span><span className="font-mono text-primary">{amount.toLocaleString('pt-BR')} mcg</span></span>
          <input type="range" min={10} max={2000} step={10} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="mt-2 w-full accent-[var(--color-primary)]" aria-label="Quantidade de exemplo do laboratório (mcg)" />
        </label>
        <p className="text-xs text-muted">Valores de exemplo para ver a conta. Não é recomendação.</p>
      </div>
      <div className="min-w-0" aria-live="polite">
        {valid ? (
          <>
            <p className="text-sm text-muted">Na seringa U-100</p>
            <p className="public-display font-mono text-5xl font-semibold text-primary tabular-nums">{units.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}<span className="ml-1 text-lg text-muted">U</span></p>
            <svg viewBox="0 0 320 60" className="mt-4 w-full" aria-hidden>
              <rect x="20" y="18" width="260" height="24" rx="5" fill="none" stroke="currentColor" strokeOpacity="0.35" />
              <rect x="21" y="19" width={(258 * fill) / 100} height="22" rx="4" fill="var(--color-primary, #4265f9)" fillOpacity="0.35" className="transition-[width] duration-300 motion-reduce:transition-none" />
              <rect x={21 + (258 * fill) / 100} y="14" width="6" height="32" rx="2" fill="var(--color-primary, #4265f9)" className="transition-[x] duration-300 motion-reduce:transition-none" />
              <line x1="280" y1="30" x2="312" y2="30" stroke="currentColor" strokeOpacity="0.5" strokeWidth="2" />
              {Array.from({ length: 11 }, (_, i) => <line key={i} x1={20 + i * 26} y1="42" x2={20 + i * 26} y2={i % 5 === 0 ? 52 : 48} stroke="currentColor" strokeOpacity="0.4" />)}
            </svg>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted">Concentração</dt><dd className="font-mono">{perMl.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mg/mL</dd></div>
              <div><dt className="text-xs text-muted">Volume</dt><dd className="font-mono">{ml.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} mL</dd></div>
            </dl>
            {units > 100 ? <p className="mt-2 text-xs text-warning">Passa de uma seringa de 100 U.</p> : null}
          </>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-3 text-sm">
          <Link href="/calculadoras" className="text-primary hover:underline">Mais calculadoras</Link>
          {picked ? <Link href={`/peptideos/${picked.slug}`} className="text-primary hover:underline">Ficha de {picked.name}</Link> : null}
        </div>
      </div>
    </div>
  );
}

export type GoalOption = {
  slug: string; name: string; href: string; total: number; strong: number;
};

/** H3: pick a goal (category) and see how many sheets match before opening the catalog. */
export function GoalFinder({ goals }: { goals: GoalOption[] }) {
  const [goal, setGoal] = useState<GoalOption | null>(null);
  const [strongOnly, setStrongOnly] = useState(false);
  if (!goals.length) return null;
  const pool = strongOnly ? goal?.strong : goal?.total;
  const count = pool ?? 0;
  const href = goal ? `${goal.href}?categoria=${goal.slug}${strongOnly ? '&evidencia=A' : ''}` : '';
  return (
    <div className="public-surface p-5 sm:p-7">
      <div role="radiogroup" aria-label="Objetivo" className="flex flex-wrap gap-1.5">
        {goals.map((g) => (
          <button key={g.slug} type="button" role="radio" aria-checked={goal?.slug === g.slug} onClick={() => setGoal(g)} className={cn('rounded-full border px-3 py-1.5 text-sm', goal?.slug === g.slug ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted hover:text-foreground')}>{g.name}</button>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={strongOnly} onChange={(e) => setStrongOnly(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />
          Só evidência A
        </label>
        <p aria-live="polite" className="text-sm">
          {goal ? (
            <>
              <span className="font-mono text-lg text-foreground">{count}</span>
              {' '}
              {count === 1 ? 'ficha' : 'fichas'} em {goal.name}
            </>
          ) : <span className="text-muted">Escolha um objetivo para ver as fichas.</span>}
        </p>
        {goal && count ? <Link href={href} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Ver fichas</Link> : null}
      </div>
    </div>
  );
}
