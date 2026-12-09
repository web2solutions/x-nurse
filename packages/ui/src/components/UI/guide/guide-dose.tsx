'use client';

import { DoseParser, GuideModel, type GuideScalar, type Objective, type Tier } from '../../../guide-model';
import { usePhase } from './guide-sync';
import { SyringeArt, syringeFor } from './syringe';

const n = GuideModel.number;

/** The published worked example (vial, water, cited amount) drawn on a syringe: replaces raw JSON. */
export function CitedSyringe({ syringe }: { syringe: Record<string, GuideScalar> }) {
  const read = (key: string) => String(syringe[key] ?? '').trim();
  const units = Number(read('units').replace(',', '.'));
  const target = read('targetMcg');
  const unitLabel = read('targetUnit') || 'mcg';
  const rows = [
    ['Frasco', read('vial')], ['Água', read('ml') ? `${read('ml')} mL` : ''],
    ['Concentração', read('concentration')], ['Quantidade citada', target ? `${target} ${unitLabel}` : ''],
    ['Marca na seringa', Number.isFinite(units) && units > 0 ? `${n(units, 1)} unidades` : ''],
    ['Doses por frasco', read('dosesPerVial')],
  ].filter(([, value]) => value);
  if (!rows.length) return null;
  return <figure className="guide-panel" data-testid="cited-syringe">
    <figcaption className="text-sm font-semibold">Exemplo de volume do registro</figcaption>
    <p className="mt-1 text-xs text-muted">Ilustração do exemplo publicado. Não preenche a calculadora.</p>
    {Number.isFinite(units) && units > 0 ? <div className="mt-4"><SyringeArt units={units} capacity={syringeFor(units)} label={`Seringa marcada em ${n(units, 1)} unidades`} /></div> : null}
    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
      {rows.map(([label, value]) => <div key={label}><dt className="text-[11px] text-muted">{label}</dt><dd className="font-mono">{value}</dd></div>)}
    </dl>
  </figure>;
}

type MatrixRow = { tier: Tier; units: number | null; ml: number | null; perVial: number | null; days: number | null };

function matrix(tiers: Tier[], vialMg: number | null, waterMl: number | null): MatrixRow[] {
  return tiers.map((tier) => {
    const mcg = tier.dose ? (tier.dose.min.mcg + tier.dose.max.mcg) / 2 : null;
    if (!mcg || !vialMg || !waterMl) return { tier, units: null, ml: null, perVial: null, days: null };
    const ml = mcg / ((vialMg * 1000) / waterMl);
    const perVial = Math.floor((vialMg * 1000) / mcg);
    const perDay = GuideModel.perDay(tier.frequency);
    return { tier, units: ml * 100, ml, perVial, days: perDay ? Math.floor(perVial / perDay) : null };
  });
}

/**
 * Each published phase against the published presentation: mL, syringe mark, doses per vial and
 * how long one vial lasts. Arithmetic on stored fields only; the phase is shared with the page.
 */
export function DoseMatrix({ tiers, vialMg, waterMl }: { tiers: Tier[]; vialMg: number | null; waterMl: number | null }) {
  const { phase, setPhase } = usePhase();
  const rows = matrix(tiers, vialMg, waterMl);
  if (!rows.length) return null;
  const current = rows[Math.min(phase, rows.length - 1)];
  const computed = rows.some((row) => row.units !== null);
  return <div data-testid="dose-matrix">
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Fase para a matriz de volume">
      {rows.map(({ tier }, index) => <button type="button" role="radio" key={tier.key} aria-checked={index === phase} onClick={() => setPhase(index)}
        className="min-h-10 rounded-xl border border-border px-3 text-xs font-medium text-muted transition hover:border-accent aria-checked:border-accent aria-checked:bg-accent/10 aria-checked:text-foreground">
        {tier.label}{tier.community ? <span className="ml-1.5 text-[10px] text-info">comunidade</span> : null}
      </button>)}
    </div>
    <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
      <div>
        <p className="text-xs text-muted">{current.tier.label} · quantidade citada</p>
        <p className="mt-1 font-mono text-3xl font-semibold">{current.tier.doseText || '—'}</p>
        <p className="mt-2 text-xs text-muted">{[current.tier.frequency, current.tier.route, current.tier.duration].filter(Boolean).join(' · ')}</p>
        {current.units !== null ? <div className="mt-4"><SyringeArt units={current.units} capacity={syringeFor(current.units)} label={`${current.tier.label}: marca de ${n(current.units, 1)} unidades`} /></div> : null}
      </div>
      {computed ? <div><ul className="grid gap-2 md:hidden" aria-label="Volume por fase">{rows.map((row, index) => <li key={row.tier.key}>
        <button type="button" onClick={() => setPhase(index)} aria-pressed={index === phase} className="grid w-full grid-cols-4 gap-2 rounded-xl border border-border p-3 text-left text-xs aria-pressed:border-accent/50 aria-pressed:bg-accent/5">
          <span className="col-span-4 font-medium">{row.tier.label}</span>
          {([['mL', row.ml === null ? '—' : n(row.ml, 3)], ['Unid.', row.units === null ? '—' : n(row.units, 1)], ['Doses', row.perVial ?? '—'], ['Dura', row.days === null ? '—' : `${row.days} d`]] as const).map(([name, value]) => <span key={name}><span className="block text-[10px] text-muted">{name}</span><span className="font-mono">{value}</span></span>)}
        </button></li>)}</ul>
      <table className="hidden w-full text-left text-xs md:table">
        <caption className="mb-2 text-left text-[11px] text-muted">Com {n(vialMg ?? 0)} mg em {n(waterMl ?? 0)} mL, como no preparo descrito.</caption>
        <thead><tr className="text-muted"><th scope="col" className="py-2 pr-3 font-medium">Fase</th><th scope="col" className="py-2 pr-3 font-medium">mL</th><th scope="col" className="py-2 pr-3 font-medium">Unidades</th><th scope="col" className="py-2 pr-3 font-medium">Doses/frasco</th><th scope="col" className="py-2 font-medium">Frasco dura</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.tier.key} className={`border-t border-border ${index === phase ? 'bg-accent/5' : ''}`}>
          <th scope="row" className="py-2 pr-3 font-medium">{row.tier.label}</th>
          <td className="py-2 pr-3 font-mono">{row.ml === null ? '—' : n(row.ml, 3)}</td>
          <td className="py-2 pr-3 font-mono">{row.units === null ? '—' : n(row.units, 1)}</td>
          <td className="py-2 pr-3 font-mono">{row.perVial ?? '—'}</td>
          <td className="py-2 font-mono">{row.days === null ? '—' : `${row.days} dias`}</td>
        </tr>)}</tbody>
      </table></div> : <p className="text-xs text-muted">O registro não traz frasco e diluente suficientes para converter as faixas em volume.</p>}
    </div>
  </div>;
}

/** Published ranges on one log axis: phases, objectives and the cited ceiling. */
export function DoseSpectrum({ tiers, objectives, ceiling }: { tiers: Tier[]; objectives: Objective[]; ceiling: string }) {
  const { phase } = usePhase();
  const top = DoseParser.range(GuideModel.pt(ceiling).replace(/,.*$/u, ''));
  const bars = [
    ...tiers.flatMap((tier, index) => tier.dose ? [{ key: tier.key, label: tier.label, range: tier.dose, kind: 'phase' as const, index }] : []),
    ...objectives.flatMap((item, index) => item.dose ? [{ key: `o-${index}`, label: item.objective, range: item.dose, kind: 'objective' as const, index }] : []),
  ];
  if (bars.length < 2) return null;
  const values = bars.flatMap((bar) => [bar.range.min.mcg, bar.range.max.mcg]).concat(top ? [top.max.mcg] : []);
  const low = Math.log10(Math.min(...values) * 0.7);
  const high = Math.log10(Math.max(...values) * 1.3);
  const x = (mcg: number) => ((Math.log10(mcg) - low) / (high - low)) * 100;
  return <figure data-testid="dose-spectrum">
    <figcaption className="text-sm font-semibold">Espectro das quantidades citadas</figcaption>
    <p className="mt-1 text-xs text-muted">Eixo logarítmico. Cada barra vai do menor ao maior valor publicado.</p>
    <ul className="mt-4 space-y-2.5">
      {bars.map((bar) => {
        const left = x(bar.range.min.mcg);
        const width = Math.max(1.5, x(bar.range.max.mcg) - left);
        const on = bar.kind === 'phase' && bar.index === phase;
        return <li key={bar.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 text-xs">
          <span className={`truncate ${on ? 'font-semibold text-foreground' : 'text-muted'}`} title={bar.label}>{bar.label}</span>
          <span className="relative h-6 rounded-full bg-border/50">
            <span className={`absolute top-1 h-4 rounded-full ${bar.kind === 'phase' ? 'bg-accent' : 'bg-info'} ${on ? 'ring-2 ring-foreground' : 'opacity-80'}`} style={{ left: `${left}%`, width: `${width}%` }} />
            <span className="sr-only">{bar.range.raw}</span>
          </span>
        </li>;
      })}
    </ul>
    {top ? <p className="mt-3 text-xs text-muted">Maior valor citado no registro: <strong className="font-mono text-warning">{DoseParser.format(top.max.mcg)}</strong></p> : null}
    <div className="mt-2 flex justify-between pl-[calc(9rem+0.75rem)] font-mono text-[10px] text-subtle" aria-hidden>
      <span>{DoseParser.format(10 ** low)}</span><span>{DoseParser.format(10 ** high)}</span>
    </div>
  </figure>;
}
