'use client';

import { Button, cn } from '@x-nurse/ui';
import { Info } from 'lucide-react';
import {
  DomainStage, PropArt, ganttOf, type SceneSpec,
} from '@x-nurse/ui/scenes';
import {
  useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { useSiteLocale, useSiteSay } from '../site-locale-provider';
import {
  emptyReading, readPeptide, textOf, type PeptideEffect, type PeptideMoment,
} from './peptide-reading';
import { useOnDemand } from './use-on-demand';
import { PeptideHuman } from './peptide-human';
import { PeptideEvolution, usePeptideEvolution } from './peptide-evolution';

const known: Record<string, typeof emptyReading> = {};
type Tab = 'efeitos' | 'linha';

/** Preserve the published anatomical view while the character keeps its pose for the return. */
function InternalEffectStage({
  effects, chosen, color, onPick,
}: {
  effects: PeptideEffect[];
  chosen: number;
  color: string;
  onPick: (index: number | null) => void;
}) {
  const say = useSiteSay();
  const system = effects[chosen]?.system ?? null;
  const spec = useMemo<SceneSpec>(() => ({
    kind: 'effects',
    color,
    places: effects.map((effect) => effect.place),
    labels: effects.map((effect) => effect.text),
  }), [color, effects]);
  return (
    <div className="absolute inset-0" data-internal-effect data-system={system}>
      <DomainStage
        spec={spec}
        label={say('Efeitos esperados')}
        selected={chosen}
        onPick={onPick}
        nameOf={() => ''}
        system={system}
        framed
        fade={false}
        controls="below"
        className="h-full min-h-0"
        poster={<PropArt
          prop={{
            kind: 'signals', color, places: effects.map((effect) => effect.place), lit: chosen, wide: true,
          }}
          system={system}
          className="size-full p-2"
        />}
      />
    </div>
  );
}

const stationsOf = (
  timeline: PeptideMoment[],
  expectation: string,
): PeptideMoment[] => {
  if (timeline.length) return timeline;
  if (expectation) return [{ label: '', text: expectation, span: null }];
  return [];
};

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
  slug, value, color, compact, tab, onTab, introduction, navigation, status, filters,
}: {
  slug: string;
  value: typeof emptyReading;
  color: string;
  compact: boolean;
  tab: Tab;
  onTab: (tab: Tab) => void;
  introduction?: ReactNode;
  navigation?: ReactNode;
  status?: ReactNode;
  filters?: ReactNode;
}) {
  const say = useSiteSay();
  const [effectAt, setEffectAt] = useState<number | null>(0);
  const [effectChosen, setEffectChosen] = useState(false);
  const [stationAt, setStationAt] = useState<number | null>(null);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);
  const evolution = usePeptideEvolution(slug, value.bodyTimeline, compact);
  const locale = useSiteLocale();
  const selectedEffect = effectAt === null ? undefined : value.effects[effectAt];
  const internal = effectChosen && tab === 'efeitos' && selectedEffect?.system && effectAt !== null;
  const selectEffect = (index: number | null) => {
    setEffectAt(index);
    setEffectChosen(index !== null);
  };
  const stepEffect = (by: -1 | 1) => {
    if (!value.effects.length) return;
    const from = effectAt ?? (by === 1 ? -1 : 0);
    selectEffect((from + by + value.effects.length) % value.effects.length);
  };
  const stations = evolution.selected
    ? evolution.selected.frames.map((item) => ({
      label: item.label[locale],
      text: item.text[locale],
      span: item.span,
    }))
    : stationsOf(value.timeline, value.expectation);
  useEffect(() => { setEffectAt(0); setEffectChosen(false); setStationAt(null); }, [value]);
  return (
    <div
      className={cn(
        'grid h-full min-h-0 min-w-0',
        compact
          ? 'grid-cols-[minmax(0,.72fr)_minmax(0,1.28fr)] gap-3'
          : 'grid-cols-[minmax(16rem,.8fr)_minmax(0,1.8fr)] gap-5',
      )}
      data-testid="peptide-front"
    >
      <div className="relative z-10 grid min-h-0 min-w-0 content-start gap-4 overflow-y-auto pr-2">
        {filters ? <details data-peptide-filters className="min-w-0 text-sm">
          <summary className="w-fit cursor-pointer py-2 font-semibold">
            {locale === 'en' ? 'Choose a peptide' : 'Escolher peptídeo'}
          </summary>
          <div className="mt-2 min-w-0">{filters}</div>
        </details> : null}
        {introduction}
        {status}
        <PeptideEvolution evolution={evolution} />
        <div ref={setControls} data-human-controls hidden={Boolean(internal)} />
        {navigation}
        <div role="tablist" aria-label={say('Leitura publicada')} className="flex flex-wrap gap-2">
          {([
            ['efeitos', 'Efeitos esperados'], ['linha', 'Linha do tempo'],
          ] as const).map(([id, label]) => <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={cn('min-h-10 rounded-full border px-4 text-sm font-semibold', tab === id ? 'border-[var(--domain)]' : 'border-border')}
            onClick={() => onTab(id)}
          >{say(label)}</button>)}
        </div>
        {tab === 'efeitos' ? <div className="grid gap-1" data-view="efeitos"
          role="group" tabIndex={0} aria-label={say('Efeitos publicados')}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget
              || event.ctrlKey || event.metaKey || event.altKey) return;
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault();
              stepEffect(event.key === 'ArrowLeft' ? -1 : 1);
            }
          }}>
          {value.effects.map((effect, index) => <button
            key={`${index}-${effect.text}`}
            type="button"
            aria-label={`${say('Efeito')} ${index + 1} ${say('de')} ${value.effects.length}`}
            aria-current={effectAt === index ? 'true' : undefined}
            className={cn('min-h-11 border-l-2 py-2 pl-3 text-left text-sm leading-snug', effectAt === index ? 'border-[var(--domain)] text-foreground' : 'border-transparent text-muted')}
            onClick={() => selectEffect(index)}
          >{effect.text}</button>)}
          {selectedEffect ? <p className="sr-only" aria-live="polite">
            {selectedEffect.text}
          </p> : null}
        </div> : <TimelineStage
          stations={stations}
          color={color}
          compact={compact}
          chosen={evolution.selected ? Math.round(evolution.position) : stationAt}
          onPick={(at) => {
            if (evolution.selected) evolution.seek(at ?? 0);
            else setStationAt(at);
          }}
        />}
        {evolution.selected && (value.timeline.length > 0 || value.expectation) ? (
          <details className="min-w-0 text-sm" data-published-timeline>
            <summary className="w-fit cursor-pointer py-2 font-semibold">
              {locale === 'en' ? 'Published timeline' : 'Linha do tempo publicada'}
            </summary>
            <ol className="grid gap-3 pt-2">
              {stationsOf(value.timeline, value.expectation).map((item, index) => (
                <li key={`${index}-${item.label}`} className="grid gap-1">
                  {item.label ? <p className="font-semibold">{item.label}</p> : null}
                  <p className="text-muted">{item.text}</p>
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </div>
      <div className="relative h-full min-h-0 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--domain)]"
        role={internal ? undefined : 'application'} tabIndex={internal ? undefined : 0}
        aria-label={internal ? undefined : `${say('Efeitos esperados')}. ${say('Setas escolhem e aproximam, Esc volta.')}`}
        onKeyDown={(event) => {
          if (internal || event.target !== event.currentTarget
            || event.ctrlKey || event.metaKey || event.altKey) return;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            stepEffect(event.key === 'ArrowLeft' ? -1 : 1);
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            event.currentTarget.querySelector('iframe')?.contentWindow?.postMessage({
              type: 'peptide-human-command', command: 'zoom', value: event.key === 'ArrowUp' ? 1 : -1,
            }, window.location.origin);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            selectEffect(null);
            event.currentTarget.querySelector('iframe')?.contentWindow?.postMessage({
              type: 'peptide-human-command', command: 'view', value: 'body',
            }, window.location.origin);
          }
        }}>
        <PeptideHuman controlsTarget={controls}
          active={!internal}
          className={cn('h-full min-h-0', internal && 'invisible pointer-events-none')}
          scene={evolution.scene} age={evolution.age} onAgeChange={evolution.setAge} />
        {internal ? <InternalEffectStage effects={value.effects} chosen={effectAt}
          color={color} onPick={selectEffect} /> : null}
      </div>
    </div>
  );
}

/** The open tab of the published effects or of the published timeline. */
export function PeptideFront({
  slug, compound, color, compact = false, introduction, navigation, filters,
}: {
  slug: string;
  compound?: string;
  color: string;
  compact?: boolean;
  introduction?: ReactNode;
  navigation?: ReactNode;
  filters?: ReactNode;
}) {
  const say = useSiteSay();
  const { value, failed, retry } = useOnDemand(slug, readPeptide, known);
  const [tab, setTab] = useState<Tab>('efeitos');
  let status: ReactNode = null;
  if (failed) {
    status = (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <p>{say('Não foi possível carregar o texto deste peptídeo.')}</p>
        <Button variant="outline" className="h-11" onClick={retry}>{say('Tentar de novo')}</Button>
      </div>
    );
  } else if (!value) {
    status = (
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
      slug={compound ?? slug}
      value={value ?? emptyReading}
      color={color}
      compact={compact}
      tab={tab}
      onTab={setTab}
      status={status}
      filters={filters}
      {...(introduction ? { introduction } : {})}
      {...(navigation ? { navigation } : {})}
    />
  );
}

export { textOf };
