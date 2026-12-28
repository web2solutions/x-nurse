import { Fragment, type CSSProperties, type ReactNode } from 'react';
import type { GuideInsights } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { siteSay } from '../lib/site-say';
import {
  compoundFamily, domainColor, dossierOrder, type CompoundFamily, type DossierWidget,
} from '../lib/compound-domain';
import { accentOf } from '../lib/domain-guides';

type Classification = NonNullable<GuideInsights['classification']>;

export type CompoundDossierProps = {
  type: string;
  productClass: string | null;
  route: string;
  frequency: string;
  halfLife: string;
  cycleMinWeeks: number | null;
  cycleMaxWeeks: number | null;
  maxEfficacyWeeks: number | null;
  weeklyDecayFactor: number | null;
  pctRequired: boolean;
  ancillaryRequired: boolean;
  leanMassMaleLb: number | null;
  leanMassFemaleLb: number | null;
  fatLossMaleLb: number | null;
  fatLossFemaleLb: number | null;
  trialCount: number;
  trialsWithArms: number;
  classification: Classification | null;
};

const familyName: Record<CompoundFamily, string> = {
  oral: 'Oral',
  injectable: 'Injetável',
  nor: '19-nor',
  prohormone: 'Pró-hormônio',
  sarm: 'SARM',
  support: 'Suporte',
  steroid: 'Esteroide',
  supply: 'Controle de danos',
};

const foodLabel = {
  'with-food': 'Com alimento',
  fasting: 'Em jejum',
  either: 'Com ou sem alimento',
} as const;

const contraindicationLabel = {
  hypersensitivity: 'Hipersensibilidade',
  pregnancy: 'Gravidez',
  lactation: 'Lactação',
  hepatic: 'Insuficiência hepática grave',
} as const;

function span(min: number | null, max: number | null): string {
  if (min === null && max === null) return '';
  if (min !== null && max !== null && min !== max) return `${min}–${max}`;
  return String(min ?? max);
}

function amount(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

function Cell({ label, value, testId }: { label: string; value: string; testId?: string }) {
  if (!value) return null;
  return (
    <div className="rounded-xl border border-border p-4" data-testid={testId}>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-mono text-lg text-foreground">{value}</p>
    </div>
  );
}

function Chips({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="rounded-xl border border-border p-4">
      <p className="text-xs text-muted">{label}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item} className="rounded-full border border-border px-2 py-0.5 text-sm">{item}</li>
        ))}
      </ul>
    </div>
  );
}

function Flags({ pct, ancillary, locale }: { pct: boolean; ancillary: boolean; locale: Locale }) {
  const marks = [
    ['PCT', pct],
    [siteSay(locale, 'Auxiliar'), ancillary],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-3 sm:col-span-2" data-testid="compound-flags">
      {marks.map(([name, on]) => (
        <div key={name} className="rounded-xl border border-border p-4" data-state={on ? 'on' : 'off'}>
          <p className="text-xs text-muted">{name}</p>
          <p className="mt-1 text-lg">{on ? siteSay(locale, 'exigido') : siteSay(locale, 'não exigido')}</p>
        </div>
      ))}
    </div>
  );
}

function Rates({ rows, locale }: { rows: [string, number | null][]; locale: Locale }) {
  const filled = rows.filter((row): row is [string, number] => row[1] !== null);
  if (!filled.length) return null;
  return (
    <table className="w-full text-sm sm:col-span-2" data-testid="compound-rates">
      <caption className="mb-2 text-left text-xs text-muted">{siteSay(locale, 'lb por semana')}</caption>
      <tbody>
        {filled.map(([label, value]) => (
          <tr key={label} className="border-t border-border">
            <th className="py-2 text-left font-normal text-muted">{siteSay(locale, label)}</th>
            <td className="py-2 text-right font-mono">{amount(value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function hasChips(klass: Classification | null): boolean {
  if (!klass) return false;
  return klass.mesh.length + klass.ghs.length + klass.contraindications.length > 0
    || klass.atc !== null
    || klass.target !== null;
}

function ChipSet({ klass, locale }: { klass: Classification | null; locale: Locale }) {
  if (!hasChips(klass) || !klass) return null;
  return (
    <div className="grid gap-3 sm:col-span-2">
      <Chips label="MeSH" items={klass.mesh} />
      <Chips label="GHS" items={klass.ghs} />
      <Cell label="ATC" value={klass.atc ?? ''} />
      <Cell label={siteSay(locale, 'Alvo')} value={klass.target ?? ''} />
      <Chips
        label={siteSay(locale, 'Contraindicações')}
        items={klass.contraindications.map((kind) => siteSay(locale, contraindicationLabel[kind]))}
      />
    </div>
  );
}

function widgets(
  props: CompoundDossierProps,
  family: CompoundFamily,
  locale: Locale,
): Record<DossierWidget, ReactNode> {
  const klass = props.classification;
  const weeks = span(props.cycleMinWeeks, props.cycleMaxWeeks);
  const phase = klass?.maxPhase ?? null;
  const showTrials = props.trialCount > 0 || phase !== null;
  return {
    class: (
      <div className="rounded-xl border border-border p-4 sm:col-span-2" data-testid="compound-class">
        <p className="text-xs text-muted">{siteSay(locale, familyName[family])}</p>
        <p className="mt-1 text-lg">{props.productClass ?? siteSay(locale, familyName[family])}</p>
      </div>
    ),
    cycle: <Cell label={siteSay(locale, 'Semanas de ciclo')} value={weeks} testId="compound-cycle" />,
    horizon: (
      <Cell
        label={siteSay(locale, 'Horizonte')}
        value={props.maxEfficacyWeeks === null ? '' : `${props.maxEfficacyWeeks} sem`}
        testId="compound-horizon"
      />
    ),
    rates: (
      <Rates rows={[
        ['Massa magra, homens', props.leanMassMaleLb],
        ['Massa magra, mulheres', props.leanMassFemaleLb],
        ['Gordura, homens', props.fatLossMaleLb],
        ['Gordura, mulheres', props.fatLossFemaleLb],
      ]}
        locale={locale}
      />
    ),
    decay: (
      <Cell
        label={siteSay(locale, 'Decaimento semanal')}
        value={props.weeklyDecayFactor === null ? '' : amount(props.weeklyDecayFactor)}
      />
    ),
    route: (
      <>
        <Cell label={siteSay(locale, 'Via')} value={props.route} testId="compound-route" />
        <Cell label={siteSay(locale, 'Frequência')} value={props.frequency} />
      </>
    ),
    halfLife: <Cell label={siteSay(locale, 'Meia-vida')} value={props.halfLife} testId="compound-half-life" />,
    flags: <Flags pct={props.pctRequired} ancillary={props.ancillaryRequired} locale={locale} />,
    trials: showTrials ? (
      <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3" data-testid="compound-trials">
        {props.trialCount > 0 ? <Cell label={siteSay(locale, 'Ensaios')} value={String(props.trialCount)} /> : null}
        {props.trialCount > 0 ? <Cell label={siteSay(locale, 'Com braço')} value={String(props.trialsWithArms)} /> : null}
        <Cell label={siteSay(locale, 'Fase')} value={phase === null ? '' : String(phase)} />
      </div>
    ) : null,
    chips: <ChipSet klass={klass} locale={locale} />,
    food: <Cell label={siteSay(locale, 'Alimento')} value={klass?.food ? siteSay(locale, foodLabel[klass.food]) : ''} testId="compound-food" />,
  };
}

/** One compound page: the recorded class chooses the order, each fact keeps its own cell. */
export function CompoundDossier({
  locale = 'pt', ...props
}: CompoundDossierProps & { locale?: Locale }) {
  const family = compoundFamily(props.type, props.productClass);
  const cells = widgets(props, family, locale);
  const color = domainColor(props.type);
  return (
    <section
      id="ficha"
      className="grid gap-3 rounded-3xl border border-[color-mix(in_srgb,var(--domain)_35%,var(--color-border))] p-4 sm:grid-cols-2"
      style={color ? { '--domain': accentOf(color) } as CSSProperties : undefined}
      data-domain={props.type}
      data-compound-domain={family}
      data-testid="compound-dossier"
      aria-label={siteSay(locale, 'Ficha do composto')}
    >
      {dossierOrder(family).map((key) => (
        <Fragment key={key}>{cells[key]}</Fragment>
      ))}
    </section>
  );
}
