import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as KeyPress,
  type PointerEvent as Pointer,
  type ReactNode,
} from 'react';
import { bisector, max } from 'd3-array';
import { scaleLinear, scaleTime, type ScaleLinear } from 'd3-scale';
import { area, curveMonotoneX, line } from 'd3-shape';
import type {
  HistoryView, Mark, Point, UptimeView,
} from '../history.ts';
import { useAsk, useLive, useNow } from './live.ts';
import { Loading, Tabs } from './parts.tsx';
import ChartData from './components/UI/chart-data.ts';
import {
  bytes, dayOf, exact, lasting, moment, serviceNames, short, uptimeWords,
} from './words.ts';
import {
  Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from './kit.ts';

/** The lines of the scale, each with words of its own. Bytes count by 1024. */
function ticksOf(
  scale: ScaleLinear<number, number>,
  format: (value: number) => string,
): number[] {
  const [, most = 1] = scale.domain();
  const unit = format === bytes && most >= 1 ? 1024 ** Math.floor(Math.log2(most) / 10) : 1;
  return scaleLinear([0, most / unit], [0, 1])
    .ticks(3)
    .map((tick) => tick * unit)
    .filter((tick, index, all) => index === 0 || format(tick) !== format(all[index - 1]!));
}

/** In this order for every chart, and checked for color blindness on the color of the card. */
export const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)'] as const;
const dashes = ['', '8 4', '2 4'];

const minute = 60_000;
export const ranges = [
  { value: '15', name: '15 min' },
  { value: '60', name: '1 h' },
  { value: '360', name: '6 h' },
  { value: '1440', name: '24 h' },
  { value: '10080', name: '7 dias' },
  { value: '43200', name: '30 dias' },
  { value: '129600', name: '90 dias' },
] as const;
export type RangeValue = (typeof ranges)[number]['value'];

export type Series = { key: string; name: string };
export type Zoom = { from: number; to: number } | null;

/** 040/FR-024: one period for every chart of the panel, kept in this browser. */
const rangeListeners = new Set<() => void>();
const rangeNow = (): RangeValue => {
  try {
    const kept = window.localStorage.getItem('xnurse-panel-range');
    const value = kept === null ? '60' : JSON.parse(kept) as unknown;
    return ranges.find((each) => each.value === value)?.value ?? '60';
  } catch {
    return '60';
  }
};
export function useRange(): [RangeValue, (value: RangeValue) => void] {
  const value = useSyncExternalStore((listener) => {
    rangeListeners.add(listener);
    return () => rangeListeners.delete(listener);
  }, rangeNow);
  return [value, (next) => {
    try {
      window.localStorage.setItem('xnurse-panel-range', JSON.stringify(next));
    } catch {
      // Without a place to keep it, the period stays as it was.
    }
    rangeListeners.forEach((listener) => listener());
  }];
}

export function RangePicker({
  value,
  onChange,
}: {
  value: RangeValue;
  onChange: (value: RangeValue) => void;
}) {
  return <Tabs label="Período" options={ranges} value={value} onChange={onChange} />;
}

const usualHeight = 180;
const margin = {
  top: 12,
  right: 12,
  bottom: 24,
  left: 56,
};
const nearest = bisector<number, number>((at) => at).center;
const tableRows = 50;
const markWords: Readonly<Record<Mark['kind'], (text: string) => string>> = {
  release: (text) => `Versão ${short(text)}`,
  return: (text) => `Volta para ${short(text)}`,
  incident: (text) => `${serviceNames[text] ?? text} caiu`,
};

function useSize(): [React.RefObject<HTMLDivElement | null>, number, number] {
  const box = useRef<HTMLDivElement>(null);
  const [[width, tall], setSize] = useState([0, 0]);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize([entry!.contentRect.width, entry!.contentRect.height]));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return [box, width, tall];
}

/** Lines are cut where nothing was measured, so a silence never looks like a value. */
const pieces = (points: readonly Point[], stepMs: number): Point[][] => points.reduce<Point[][]>((all, point) => {
  const former = all.at(-1)?.at(-1);
  if (former && point[0] - former[0] <= stepMs * 2.5) {
    all.at(-1)!.push(point);
  } else {
    all.push([point]);
  }
  return all;
}, []);

/**
 * 040/FR-003: one chart of the kept measures. The pointer or the arrows read a value, a drag
 * enlarges, and the table has the same numbers.
 */
export function TimeChart({
  title,
  series,
  range,
  format,
  top,
  note,
  onOpen,
  fill = false,
  tools,
}: {
  title: string;
  tools?: ReactNode;
  /** Takes the height that its region has. */
  fill?: boolean;
  series: readonly Series[];
  range: RangeValue;
  format: (value: number) => string;
  /** The end of the scale, for a value that has one. */
  top?: number;
  note?: string;
  /** What a click on a moment opens. */
  onOpen?: { name: string; go: (at: number) => void };
}) {
  const now = useNow();
  const { marks = [] } = useLive('marks');
  const [box, width, tall] = useSize();
  const height = fill ? Math.max(120, Math.floor(tall)) : usualHeight;
  const [zoom, setZoom] = useState<Zoom>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [place, setPlace] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const [tablePage, setTablePage] = useState(0);
  const [frozen, setFrozen] = useState<Zoom>(null);
  const [hidden, setHidden] = useState<readonly string[]>([]);
  const clip = useId();
  const length = Number(range) * minute;
  // The end moves once in a minute, which is how often a new point exists.
  const end = Math.floor(now / minute) * minute + minute;
  const { from, to } = zoom ?? frozen ?? { from: end - length, to: end };
  useEffect(() => {
    setZoom(null);
    setFrozen(null);
    setTablePage(0);
  }, [range]);
  const { value: history, busy } = useAsk<HistoryView>({
    kind: 'history',
    keys: series.map(({ key }) => key),
    from,
    to,
  });
  const shown = series.filter(({ key }) => !hidden.includes(key));
  const lines = useMemo(
    () => shown.map((each) => ({
      ...each,
      color: colors[series.indexOf(each) % colors.length]!,
      dash: dashes[Math.floor(series.indexOf(each) / colors.length) % dashes.length],
      points: history?.lines[each.key] ?? [],
    })),
    [history, hidden, series],
  );
  const x = scaleTime([from, to], [margin.left, Math.max(margin.left + 1, width - margin.right)]);
  const most = top ?? Math.max(max(lines, (each) => max(each.points, (point) => point[1])) ?? 0, 1e-9);
  const y = scaleLinear([0, most], [height - margin.bottom, margin.top]);
  if (top === undefined) {
    y.nice(4);
  }
  const data = useMemo(() => new ChartData(lines), [lines]);
  const all = data.times;
  const pages = data.pages(tableRows);
  const currentPage = Math.min(tablePage, pages - 1);
  const at = place === null || all.length === 0
    ? null
    : all[Math.max(0, Math.min(all.length - 1, place))] ?? null;
  const timeAt = (event: Pointer<SVGSVGElement>) => {
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left;
    return Math.max(from, Math.min(to, x.invert(left).getTime()));
  };
  const onMove = (event: Pointer<SVGSVGElement>) => {
    const when = timeAt(event);
    setPlace(all.length === 0 ? null : nearest([...all], when));
    if (drag) {
      setDrag({ ...drag, to: when });
    }
  };
  const onUp = (event: Pointer<SVGSVGElement>) => {
    if (drag) {
      const [start, stop] = [drag.from, timeAt(event)].sort((one, other) => one - other) as [
        number,
        number,
      ];
      setDrag(null);
      // Less than a few points is a click and not a part of the chart.
      if (x(stop) - x(start) > 12) {
        setZoom({ from: Math.round(start), to: Math.round(Math.max(stop, start + 5 * minute)) });
      } else if (at !== null) {
        onOpen?.go(at);
      }
    }
  };
  const onKey = (event: KeyPress) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (move !== undefined) {
      event.preventDefault();
      setPlace(Math.max(0, Math.min(all.length - 1, (place ?? all.length) + move)));
    } else if ((event.key === '+' || event.key === '=') && at !== null) {
      const part = (to - from) / 4;
      setZoom({
        from: Math.round(Math.max(from, at - part)),
        to: Math.round(Math.min(to, at + part)),
      });
    } else if ((event.key === '-' || event.key === 'Escape') && zoom) {
      event.stopPropagation();
      setZoom(null);
    } else if (event.key === 'Enter' && at !== null) {
      onOpen?.go(at);
    }
  };
  const seen = marks.filter((mark) => mark.at >= from && mark.at <= to);
  const last = lines.map((each) => ({ ...each, last: each.points.at(-1) }));
  const reading = at !== null && place !== null;
  return (
    <figure className={fill ? 'chart filled' : 'chart'} aria-busy={busy}>
      <figcaption>
        <div className="chart-head">
          <h3 className={fill ? 'sr-only' : undefined}>{title}</h3>
          <div className="legend">
            {last.length === 1 && series.length === 1 ? (
              <strong>{last[0]!.last ? format(last[0]!.last[1]) : '—'}</strong>
            ) : (
              series.map((each, index) => (
                <Button variant="ghost" size="sm" className="key"
                  key={each.key}
                  type="button"
                  aria-pressed={!hidden.includes(each.key)}
                  title={hidden.includes(each.key) ? 'Mostrar' : 'Esconder'}
                  onClick={() => setHidden(
                    hidden.includes(each.key)
                      ? hidden.filter((key) => key !== each.key)
                      : [...hidden, each.key],
                  )
                  }
                >
                  <svg width="24" height="10" viewBox="0 0 24 10" aria-hidden="true">
                    <line
                      x1="0" x2="24" y1="5" y2="5" stroke={colors[index % colors.length]}
                      strokeWidth="2" strokeDasharray={dashes[Math.floor(index / colors.length) % dashes.length]}
                    />
                  </svg>
                  {each.name}
                </Button>
              ))
            )}
          </div>
          <div className="tools">
            {tools}
            {zoom ? (
              <Button variant="outline" size="sm" type="button" onClick={() => setZoom(null)}>
                Ver tudo
              </Button>
            ) : null}
            <Button variant="outline" size="sm"
              type="button"
              aria-pressed={table}
              onClick={() => {
                setTable(!table);
                setFrozen(table ? null : { from, to });
                setTablePage(0);
              }}
            >
              {table ? 'Gráfico' : 'Tabela'}
            </Button>
          </div>
        </div>
        {note ? <p className="subtle">{note}</p> : null}
        <p className="sr-only">
          De {new Date(from).toLocaleString('pt-BR')} até {new Date(to).toLocaleString('pt-BR')}
          {' · '}{Intl.DateTimeFormat().resolvedOptions().timeZone}. O término não está incluído.
        </p>
      </figcaption>
      <div ref={box} className="plot">
        {table ? (
          <div>
          <div className="scroll" role="region" aria-label={`Tabela de ${title}`} tabIndex={0}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hora</TableHead>
                  {lines.map((each) => (
                      <TableHead key={each.key} scope="col">
                        {each.name}<span className="subtle">Média e pico</span>
                      </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.page(currentPage, tableRows).map((when) => (
                    <TableRow key={when}>
                      <TableCell>{moment(when)}</TableCell>
                      {lines.map((each) => {
                        const point = data.at(each.key, when);
                        return (
                          <TableCell key={each.key}>
                            {point ? (
                              <>
                                <span>{format(point[1])}</span>
                                <span className="subtle">Pico {format(point[2])}</span>
                              </>
                            ) : '—'}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="row end" aria-label={`Paginação de ${title}`}>
            <span className="subtle" aria-live="polite">
              {all.length} instantes · página {currentPage + 1} de {pages}
            </span>
            <Button variant="outline" size="sm"
              type="button"
              disabled={currentPage === 0}
              onClick={() => setTablePage(currentPage - 1)}
            >Mais novos</Button>
            <Button variant="outline" size="sm"
              type="button"
              disabled={currentPage + 1 >= pages}
              onClick={() => setTablePage(currentPage + 1)}
            >Mais antigos</Button>
          </div>
          </div>
        ) : (
          <>
            {width > 0 ? (
              <svg
                width={width}
                height={height}
                role="application"
                aria-label={`${title}. Setas leem os valores, mais aproxima, menos volta.`}
                tabIndex={0}
                onPointerMove={onMove}
                onPointerLeave={() => {
                  if (!drag) {
                    setPlace(null);
                  }
                }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const when = timeAt(event);
                  setPlace(all.length === 0 ? null : nearest([...all], when));
                  setDrag({ from: when, to: when });
                }}
                onPointerUp={onUp}
                onPointerCancel={() => setDrag(null)}
                onDoubleClick={() => setZoom(null)}
                onKeyDown={onKey}
                onBlur={() => setPlace(null)}
              >
                <clipPath id={clip}>
                  <rect
                    x={margin.left}
                    y={0}
                    width={Math.max(0, width - margin.left - margin.right)}
                    height={height}
                  />
                </clipPath>
                {ticksOf(y, format).map((tick) => (
                  <g key={tick}>
                    <line
                      className="grid"
                      x1={margin.left}
                      x2={width - margin.right}
                      y1={y(tick)}
                      y2={y(tick)}
                    />
                    <text
                      className="axis"
                      x={margin.left - 8}
                      y={y(tick)}
                      dy="0.32em"
                      textAnchor="end"
                    >
                      {format(tick)}
                    </text>
                  </g>
                ))}
                {x.ticks(Math.max(2, Math.floor(width / 110))).map((tick) => (
                  <text
                    key={tick.getTime()}
                    className="axis"
                    x={x(tick)}
                    y={height - 6}
                    textAnchor="middle"
                  >
                    {to - from > 3 * 86_400_000
                      ? dayOf(tick.getTime())
                      : tick.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </text>
                ))}
                <g clipPath={`url(#${clip})`}>
                  {seen.map((mark) => (
                    <line
                      key={`${mark.at}${mark.kind}`}
                      className={`mark ${mark.kind}`}
                      x1={x(mark.at)}
                      x2={x(mark.at)}
                      y1={margin.top}
                      y2={height - margin.bottom}
                    />
                  ))}
                  {lines.map((each) => pieces(each.points, history?.stepMs ?? minute).map((part) => (
                      <g key={`${each.key}${part[0]![0]}`}>
                        {lines.length === 1 ? (
                          <path
                            fill={each.color}
                            opacity={0.12}
                            d={
                              area<Point>(
                                (point) => x(point[0]),
                                y(0),
                                (point) => y(Math.min(point[1], y.domain()[1]!)),
                              ).curve(curveMonotoneX)(part) ?? ''
                            }
                          />
                        ) : null}
                        <path
                          fill="none"
                          stroke={each.color}
                          strokeWidth={2}
                          strokeDasharray={each.dash}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d={
                            line<Point>(
                              (point) => x(point[0]),
                              (point) => y(Math.min(point[1], y.domain()[1]!)),
                            ).curve(curveMonotoneX)(part) ?? ''
                          }
                        />
                        {part.length === 1 ? (
                          <circle cx={x(part[0]![0])} cy={y(part[0]![1])} r={3} fill={each.color} />
                        ) : null}
                      </g>
                  )))}
                  {drag ? (
                    <rect
                      className="picked"
                      x={Math.min(x(drag.from), x(drag.to))}
                      width={Math.abs(x(drag.to) - x(drag.from))}
                      y={margin.top}
                      height={height - margin.top - margin.bottom}
                    />
                  ) : null}
                  {reading ? (
                    <g>
                      <line
                        className="cross"
                        x1={x(at)}
                        x2={x(at)}
                        y1={margin.top}
                        y2={height - margin.bottom}
                      />
                      {lines.map((each) => {
                        const point = data.at(each.key, at);
                        return point ? (
                          <circle
                            key={each.key}
                            className="dot"
                            cx={x(point[0])}
                            cy={y(Math.min(point[1], y.domain()[1]!))}
                            r={4.5}
                            fill={each.color}
                          />
                        ) : null;
                      })}
                    </g>
                  ) : null}
                </g>
              </svg>
            ) : null}
            {history && all.length === 0 ? (
              <p className="over">
                Ainda não há medidas neste período. Elas começam na instalação do painel.
              </p>
            ) : null}
            {history === null && busy ? (
              <div className="over">
                <Loading />
              </div>
            ) : null}
            {reading ? (
              <div
                className="tip"
                role="status"
                style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}
              >
                <span>{exact(at)}</span>
                {lines.map((each) => {
                  const point = data.at(each.key, at);
                  return (
                    <div key={each.key}>
                      <i style={{ background: each.color }} />
                      <strong>{point ? format(point[1]) : '—'}</strong>
                      <span>
                        {each.name}
                        {point && history!.stepMs > minute ? `, pico ${format(point[2])}` : ''}
                      </span>
                    </div>
                  );
                })}
                {seen
                  .filter((mark) => Math.abs(x(mark.at) - x(at)) < 6)
                  .map((mark) => (
                    <span key={mark.at}>{markWords[mark.kind](mark.text)}</span>
                  ))}
                {onOpen ? <span>{onOpen.name}</span> : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </figure>
  );
}

/**
 * 040/FR-004: a bar for each day. The words of a day come with the pointer, the keyboard, or a
 * touch.
 */
export function UptimeBars({ view, name }: { view: UptimeView; name: string }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const day = chosen === null ? null : view.days[chosen]!;
  return (
    <div className="uptime">
      <div
        className="days"
        role="slider"
        tabIndex={0}
        aria-label={`Dias de ${name}`}
        aria-valuemin={0}
        aria-valuemax={view.days.length - 1}
        aria-valuenow={chosen ?? view.days.length - 1}
        aria-valuetext={
          day
            ? `${dayOf(day.at)}: ${day.percent === null ? 'sem medida' : uptimeWords(day.percent)}`
            : 'Use as setas para ler cada dia'
        }
        onKeyDown={(event) => {
          const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          if (move) {
            event.preventDefault();
            setChosen(
              Math.max(0, Math.min(view.days.length - 1, (chosen ?? view.days.length) + move)),
            );
          }
        }}
        onPointerLeave={() => setChosen(null)}
        onBlur={() => setChosen(null)}
      >
        {view.days.map(({ at, percent }, index) => (
          <i
            key={at}
            onPointerEnter={() => setChosen(index)}
            data-now={index === chosen || undefined}
            data-tone={
              (percent === null && 'none')
              || (percent! >= 99.9 && 'good')
              || (percent! >= 98 && 'warn')
              || 'bad'
            }
          />
        ))}
      </div>
      <p className="subtle">
        {day
          ? `${dayOf(day.at)}: ${day.percent === null ? 'sem medida' : uptimeWords(day.percent)}`
          : `90 dias. Conta desde ${moment(view.since)}`}
      </p>
    </div>
  );
}

export function UptimeNumbers({ view, now }: { view: UptimeView; now: number }) {
  return (
    <>
      <dl className="four">
        {(['1', '7', '30', '90'] as const).map((days) => (
          <div key={days}>
            <dt>{days === '1' ? '24 h' : `${days} dias`}</dt>
            <dd>{uptimeWords(view.percent[days])}</dd>
          </div>
        ))}
      </dl>
      <p className="subtle">
        {view.up
          ? `No ar há ${lasting(now - view.from)}. `
          : `Fora do ar há ${lasting(now - view.from)}. `}
        {view.lastFailure
          ? `Última queda: ${moment(view.lastFailure.from)}, durou ${lasting(view.lastFailure.to - view.lastFailure.from)}.`
          : 'Nenhuma queda registrada.'}
      </p>
    </>
  );
}
