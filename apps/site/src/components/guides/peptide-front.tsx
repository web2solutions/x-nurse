'use client';

import { Button, cn } from '@x-nurse/ui';
import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import {
  AtlasCredit, DomainStage, PropArt, ganttOf, type Look, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { useEffect, useMemo, useState } from 'react';
import { useSiteSay } from '../site-locale-provider';
import {
  emptyReading, readPeptide, textOf, type PeptideEffect, type PeptideMoment,
} from './peptide-reading';
import { useOnDemand } from './use-on-demand';

const known: Record<string, typeof emptyReading> = {};
const person: readonly Look[] = ['skin'];
const plain: readonly Look[] = [];

type Tab = 'efeitos' | 'linha';

const stationsOf = (
  timeline: PeptideMoment[],
  expectation: string,
): PeptideMoment[] => {
  if (timeline.length) return timeline;
  if (expectation) return [{ label: '', text: expectation, span: null }];
  return [];
};

const viewOf = (effect: PeptideEffect | undefined, chosen: number | null) => {
  if (chosen === null || !effect) {
    return { system: null, framed: false, looks: person };
  }
  if (effect.system) return { system: effect.system, framed: true, looks: plain };
  return { system: null, framed: false, looks: person };
};

function EffectsPoster({
  color, effects, chosen,
}: {
  color: string;
  effects: PeptideEffect[];
  chosen: number | null;
}) {
  const view = viewOf(effects[chosen ?? -1], chosen);
  return (
    <PropArt
      prop={{
        kind: 'signals',
        color,
        places: effects.map((effect) => effect.place),
        lit: chosen !== null && effects[chosen]?.place ? chosen : null,
        wide: true,
      }}
      system={view.system}
      looks={view.looks}
      className="size-full p-2"
    />
  );
}

function EffectsStage({
  effects, color, compact, chosen, onPick,
}: {
  effects: PeptideEffect[];
  color: string;
  compact: boolean;
  chosen: number | null;
  onPick: (index: number | null) => void;
}) {
  const say = useSiteSay();
  const spec = useMemo<SceneSpec>(() => ({
    kind: 'effects',
    color,
    places: effects.map((effect) => effect.place),
    labels: effects.map((effect) => effect.text),
  }), [color, effects]);
  if (!effects.length) {
    return <p className="mt-2 text-sm text-muted">{say('Efeitos esperados não publicados.')}</p>;
  }
  const at = chosen;
  const view = viewOf(at === null ? undefined : effects[at], at);
  const last = effects.length - 1;
  const step = compact ? 'size-11' : 'size-9';
  const stage = (
    <DomainStage
      spec={spec}
      label={say('Efeitos esperados')}
      selected={at}
      onPick={onPick}
      nameOf={() => ''}
      system={view.system}
      framed={view.framed}
      looks={view.looks}
      fade={false}
      controls="below"
      className={compact ? 'h-[28rem]' : 'h-full min-h-0'}
      poster={(
        <EffectsPoster color={color} effects={effects} chosen={chosen} />
      )}
    />
  );
  const sentence = at === null ? null : (
    <p className={cn('leading-relaxed', compact ? 'text-base' : 'text-sm')} aria-live="polite">{effects[at]?.text}</p>
  );
  const pager = effects.length > 1 ? (
    <div
      className="flex flex-wrap items-center justify-center gap-1"
      role="group"
      tabIndex={0}
      aria-label={say('Efeitos publicados')}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' && at !== null && at > 0) onPick(at - 1);
        if (event.key === 'ArrowRight' && (at === null || at < last)) onPick(at === null ? 0 : at + 1);
      }}
    >
      <button
        type="button"
        className={cn('grid place-items-center rounded-full border border-border', step)}
        aria-label={say('Efeito anterior')}
        disabled={at === null || at === 0}
        onClick={() => { if (at !== null) onPick(at - 1); }}
      >
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      {effects.map((effect, index) => (
        <button
          key={`${index}-${effect.text}`}
          type="button"
          className={cn('grid place-items-center rounded-full', step)}
          aria-label={`${say('Efeito')} ${index + 1} ${say('de')} ${effects.length}`}
          aria-current={index === chosen ? 'true' : undefined}
          onClick={() => onPick(index)}
        >
          <span
            className={cn(
              'size-2 rounded-full',
              index === at ? 'bg-[var(--domain)]' : 'bg-border',
            )}
          />
        </button>
      ))}
      <button
        type="button"
        className={cn('grid place-items-center rounded-full border border-border', step)}
        aria-label={say('Próximo efeito')}
        disabled={at === last}
        onClick={() => onPick(at === null ? 0 : at + 1)}
      >
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </div>
  ) : null;
  const credit = <AtlasCredit />;
  if (compact) {
    return (
      <div className="mt-1 grid gap-2">
        {stage}
        {sentence}
        {pager}
        {credit}
      </div>
    );
  }
  return (
    <div className="mt-1 grid h-full min-h-0 flex-1 grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)] gap-3">
      {stage}
      <div className="grid min-w-0 content-start gap-3">
        {sentence}
        {pager}
        {credit}
      </div>
    </div>
  );
}

function SpanTip({
  label, text, color, className, left,
}: {
  label: string;
  text: string;
  color: string;
  className?: string;
  left?: string;
}) {
  return (
    <div
      role="tooltip"
      className={cn(
        'absolute top-full z-20 mt-1 rounded-md border border-border',
        'bg-elevated px-3 py-2 shadow-xl',
        className,
      )}
      style={left ? { left } : undefined}
    >
      {label ? (
        <p className="text-xs font-semibold leading-none" style={{ color }}>{label}</p>
      ) : null}
      <p className={cn('text-sm leading-snug', label && 'mt-1')}>{text}</p>
    </div>
  );
}

function TimelineStage({
  stations, color, compact, chosen, onPick,
}: {
  stations: PeptideMoment[];
  color: string;
  compact: boolean;
  chosen: number | null;
  onPick: (index: number | null) => void;
}) {
  const say = useSiteSay();
  const [zoom, setZoom] = useState(1);
  const [tip, setTip] = useState<number | null>(null);
  if (!stations.length) {
    return <p className="mt-2 text-sm text-muted">{say('Linha do tempo não publicada.')}</p>;
  }
  const chart = ganttOf(stations);
  const span = Math.max(chart.end - chart.start, 1);
  const bar = compact ? 8 : 10;
  const columns = 'grid-cols-[auto_minmax(0,1fr)_1.75rem]';
  return (
    <div
      className={cn('grid min-w-0 gap-1.5', compact ? 'mt-1' : 'mt-2')}
      data-stage="timeline"
    >
      <ol
        className="grid min-w-0 content-start"
        aria-label={say('Prazos publicados')}
        style={{ gap: `${0.25 * zoom}rem` }}
      >
        {stations.map((station, index) => {
          const row = chart.rows[index] ?? { kind: 'untimed' as const };
          const left = row.kind === 'span' ? ((row.from - chart.start) / span) * 100 : 0;
          const raw = row.kind === 'span' ? ((row.to - row.from) / span) * 100 : 0;
          const width = row.kind === 'span' && !row.mark ? Math.max(raw, 8) : 0;
          const tipLeft = `min(${Math.min(Math.max(left, 0), 42)}%, max(0px, calc(100% - min(26rem, 100%))))`;
          const open = tip === index;
          const pick = () => {
            setTip(index);
            onPick(index === chosen ? null : index);
          };
          return (
            <li
              key={`${index}-${station.label}-${station.text}`}
              data-timeline-timing={row.kind}
              className={cn(
                'relative grid items-center gap-2 border-l-2 py-0.5 pl-2',
                columns,
                index === chosen ? 'border-[var(--domain)]' : 'border-transparent',
              )}
              onMouseEnter={() => setTip(index)}
              onMouseLeave={() => setTip((current) => (current === index ? null : current))}
            >
              {station.label || row.kind === 'untimed' ? (
                <span data-timeline-label className="flex items-center gap-2 whitespace-nowrap text-sm font-medium leading-none">
                  {station.label}
                  {row.kind === 'untimed' ? (
                    <button
                      type="button"
                      data-timeline-untimed
                      className="grid size-7 shrink-0 place-items-center rounded-full"
                      aria-pressed={index === chosen}
                      aria-label={station.label || say('Prazo publicado')}
                      onClick={pick}
                      onFocus={() => setTip(index)}
                    >
                      <span className="size-2 rounded-full" style={{ background: color }} />
                    </button>
                  ) : null}
                </span>
              ) : <span />}
              <div className="relative min-w-0" data-timeline-axis={row.kind === 'span' ? '' : undefined}>
                {row.kind === 'span' ? <button
                  type="button"
                  className="relative block w-full rounded-full bg-[#243044]"
                  style={{ height: bar * zoom }}
                  aria-pressed={index === chosen}
                  aria-label={station.label || say('Prazo publicado')}
                  onClick={pick}
                  onFocus={() => setTip(index)}
                >
                  {row.mark ? (
                    <span
                      className={cn(
                        'absolute top-1/2 size-2 rounded-full',
                        '-translate-x-1/2 -translate-y-1/2',
                      )}
                      style={{
                        left: `clamp(0.3rem, ${left}%, calc(100% - 0.3rem))`,
                        background: color,
                      }}
                    />
                  ) : (
                    <span
                      className="absolute inset-y-0 rounded-full"
                      style={{
                        left: `min(${left}%, calc(100% - max(${width}%, 1.75rem)))`,
                        width: `max(${width}%, 1.75rem)`,
                        background: color,
                      }}
                    />
                  )}
                </button> : null}
                {open && !compact ? (
                  <SpanTip
                    label={station.label}
                    text={station.text}
                    color={color}
                    className="w-[min(26rem,100%)]"
                    left={tipLeft}
                  />
                ) : null}
              </div>
              <button
                type="button"
                className="grid size-7 place-items-center rounded-full text-muted"
                aria-label={`${say('Texto de')} ${station.label || say('prazo publicado')}`}
                aria-expanded={open}
                onClick={pick}
              >
                <Info className="size-3.5" aria-hidden />
              </button>
              {open && compact ? (
                <SpanTip
                  label={station.label}
                  text={station.text}
                  color={color}
                  className="left-0 right-0"
                />
              ) : null}
              {open ? null : <span className="sr-only">{station.text}</span>}
            </li>
          );
        })}
      </ol>
      {chart.unit ? (
        <p className={cn('grid items-center gap-2 pl-2 text-xs text-muted', columns)}>
          <span />
          <span className="flex justify-between">
            <span>{Math.round(chart.start)}</span>
            <span>{Math.round(chart.end)}</span>
          </span>
          <span />
        </p>
      ) : null}
      <div className="flex justify-end gap-2" role="group" aria-label={say('Câmera')}>
        <button
          type="button"
          className="grid size-7 place-items-center rounded-full border border-border"
          aria-label={say('Afastar')}
          onClick={() => setZoom((value) => Math.max(1, value / 1.25))}
        >
          −
        </button>
        <button
          type="button"
          className="grid size-7 place-items-center rounded-full border border-border"
          aria-label={say('Aproximar')}
          onClick={() => setZoom((value) => Math.min(1.8, value * 1.25))}
        >
          +
        </button>
        <button
          type="button"
          className="grid size-7 place-items-center rounded-full border border-border"
          aria-label={say('Voltar a câmera')}
          onClick={() => { setZoom(1); onPick(null); }}
        >
          ↺
        </button>
      </div>
    </div>
  );
}

function LoadedFront({
  value, color, compact, tab, onTab,
}: {
  value: typeof emptyReading;
  color: string;
  compact: boolean;
  tab: Tab;
  onTab: (tab: Tab) => void;
}) {
  const say = useSiteSay();
  const stations = stationsOf(value.timeline, value.expectation);
  const [effectAt, setEffectAt] = useState<number | null>(0);
  const [stationAt, setStationAt] = useState<number | null>(null);
  useEffect(() => { setEffectAt(0); setStationAt(null); }, [value]);
  const unpublished = !value.effects.length && !stations.length;
  return (
    <div className={cn('grid min-w-0', compact ? 'gap-1' : 'h-full min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-2')} data-testid="peptide-front">
      {unpublished ? (
        <>
          <p className="text-sm text-muted">{say('Efeitos esperados não publicados.')}</p>
          <p className="text-sm text-muted">{say('Linha do tempo não publicada.')}</p>
        </>
      ) : (
        <>
          <div role="tablist" aria-label={say('Leitura publicada')} className="flex gap-2">
            {([
              ['efeitos', 'Efeitos esperados'],
              ['linha', 'Linha do tempo'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={cn(
                  'inline-flex items-center rounded-full border px-3 text-sm font-semibold',
                  compact ? 'min-h-11' : '!min-h-9',
                  tab === id ? 'border-[var(--domain)]' : 'border-border',
                )}
                onClick={() => onTab(id)}
              >
                {say(label)}
              </button>
            ))}
          </div>
          {tab === 'efeitos' ? (
            <section
              className={cn(
                'min-w-0 rounded-2xl border border-border bg-background/40',
                compact ? 'p-1.5' : 'flex min-h-0 flex-col p-2',
              )}
              data-view="efeitos"
            >
              <EffectsStage
                effects={value.effects}
                color={color}
                compact={compact}
                chosen={effectAt}
                onPick={setEffectAt}
              />
            </section>
          ) : (
            <section
              className={cn(
                'min-w-0 rounded-2xl border border-border bg-background/40',
                compact ? 'p-1.5' : 'p-3',
              )}
              data-view="linha"
            >
              <TimelineStage
                stations={stations}
                color={color}
                compact={compact}
                chosen={stationAt}
                onPick={setStationAt}
              />
            </section>
          )}
          <p className="text-xs leading-relaxed text-muted">
            {say('O catálogo descreve estes efeitos. Não é uma previsão individual.')}
          </p>
        </>
      )}
    </div>
  );
}

/** The open tab of the published effects or of the published timeline. */
export function PeptideFront({
  slug, color, compact = false,
}: {
  slug: string;
  color: string;
  compact?: boolean;
}) {
  const say = useSiteSay();
  const { value, failed, retry } = useOnDemand(slug, readPeptide, known);
  const [tab, setTab] = useState<Tab>('efeitos');
  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <p>{say('Não foi possível carregar o texto deste peptídeo.')}</p>
        <Button variant="outline" className="h-11" onClick={retry}>{say('Tentar de novo')}</Button>
      </div>
    );
  }
  if (!value) {
    return (
      <div
        aria-busy="true"
        className={cn(
          'animate-pulse rounded-xl bg-border/50 motion-reduce:animate-none',
          compact ? 'h-28' : 'h-40',
        )}
      />
    );
  }
  return (
    <LoadedFront
      value={value}
      color={color}
      compact={compact}
      tab={tab}
      onTab={setTab}
    />
  );
}

export { textOf };
