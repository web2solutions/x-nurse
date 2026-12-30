import {
  useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import {
  Check, ChevronsUp, Copy, Pause, Play, X,
} from 'lucide-react';
import { cn } from 'cn';
import type { ErrorRecord, LogRecord, TraceRecord } from '../../../faults.ts';
import { logSources, type LogSource } from '../../../log-sources.ts';
import type { LogLevel, LogLine, LogView } from '../../../logs.ts';
import { Button } from '../../kit.ts';
import { live, useAsk, useLive } from '../../live.ts';
import { Nothing, Waiting } from '../../shell/shells.tsx';
import {
  exact, moment, short, speed, whole,
} from '../../words.ts';
import { State } from './state.tsx';

const shownLive = 1000;
const steps = {
  query: 'Consulta', call: 'Chamada', mail: 'E-mail', case: 'Regra',
} as const;

/** 038/FR-015: the steps of one request, with the slowest and the one that failed. */
export function Trace({ code }: { code: string }) {
  const { value, problem, busy } = useAsk<LogRecord[]>({ kind: 'trace', code });
  const trace = value?.find((each): each is TraceRecord => each.kind === 'trace');
  const errors = value?.filter((each): each is ErrorRecord => each.kind === 'error') ?? [];
  const slowest = trace?.steps.reduce((most, step) => Math.max(most, step.ms), 0) ?? 0;
  const total = Math.max(1, trace?.ms ?? 1);
  return (
    <section aria-label="Passo a passo" className="grid gap-3 text-[13px]">
      {busy && !value ? <Waiting rows={3} /> : null}
      {problem ? <p className="text-muted-foreground">{problem}</p> : null}
      {trace ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong>{trace.route}</strong>
          <State tone={trace.status >= 500 ? 'bad' : 'good'}>{String(trace.status)}</State>
          <span className="tabular-nums">{speed(trace.ms)}</span>
          <span className="text-muted-foreground">versão {short(trace.version)}</span>
        </p>
      ) : null}
      {errors.map((error) => (
        <div key={`${error.at}${error.place}`} className="grid gap-1 rounded-lg bg-bad/10 p-3 ring-1 ring-bad/30">
          <strong>{error.name} <code className="text-bad">{error.code}</code></strong>
          <p>{error.message}</p>
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{error.place}</p>
          {error.causes.map((cause) => <p key={`${cause.name}${cause.place}`} className="text-xs text-muted-foreground [overflow-wrap:anywhere]">Causa: {cause.name} {cause.code}. {cause.message} {cause.place}</p>)}
        </div>
      ))}
      {trace && trace.steps.length === 0 ? <p className="text-muted-foreground">Respondeu sem consultar nada.</p> : null}
      {trace && trace.steps.length > 0 ? (
        <ol className="grid gap-1">
          {trace.steps.map((step, index) => {
            const bad = step.code !== null;
            return (
              <li key={`${step.startMs}${index}`} className="grid gap-1 rounded-md px-2 py-1.5 odd:bg-muted/50 sm:grid-cols-[72px_minmax(0,1.3fr)_minmax(80px,1fr)_90px] sm:items-center sm:gap-3">
                <span className="text-xs text-muted-foreground">{steps[step.what]}</span>
                <code className="text-xs [overflow-wrap:anywhere]">{step.name}</code>
                <span aria-hidden="true" className="relative h-2 rounded-full bg-muted">
                  <i className={cn('absolute h-full rounded-full', (bad && 'bg-bad') || (step.ms === slowest && 'bg-warn') || 'bg-chart-1')} style={{ left: `${(step.startMs / total) * 100}%`, width: `${Math.max(1, (step.ms / total) * 100)}%` }} />
                </span>
                <span className={cn('text-xs tabular-nums sm:text-right', bad && 'text-bad')}>{speed(step.ms)}{bad ? <span className="block">falhou: {step.code}</span> : null}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {trace && trace.more > 0 ? <p className="text-muted-foreground">E mais {trace.more} passos.</p> : null}
    </section>
  );
}

type Read = { level: LogLine['level']; main: string; status: number | null; ms: number | null; code: string | null; data: Record<string, unknown> | null };
/** The API writes JSON, and the others write words. Both become the same columns. */
export function readLine(line: LogLine): Read {
  const plain: Read = {
    level: line.level, main: line.text, status: null, ms: null, code: null, data: null,
  };
  const start = line.text.indexOf('{"');
  if (start < 0) return plain;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(line.text.slice(start)) as Record<string, unknown>;
  } catch {
    return plain;
  }
  const text = (name: string) => (typeof data[name] === 'string' ? data[name] : '');
  const number = (name: string) => (typeof data[name] === 'number' ? data[name] : null);
  const status = number('status');
  const isError = data.kind === 'error';
  return {
    level: isError || (status !== null && status >= 500) ? 'error' : line.level,
    main: isError ? [text('name'), text('message'), text('route')].filter(Boolean).join(' · ')
      : [text('route') || [text('method'), text('path')].filter(Boolean).join(' '), text('message')].filter(Boolean).join(' · ') || line.text,
    status,
    ms: number('ms'),
    code: /^[\w-]{8,64}$/u.test(text('request')) ? text('request') : null,
    data,
  };
}

export function Copied({ text, label = 'Copiar' }: { text: string; label?: string }) {
  // A browser can refuse the clipboard, and then the button says so.
  const [done, setDone] = useState<'yes' | 'no' | null>(null);
  useEffect(() => {
    const timer = done ? setTimeout(() => setDone(null), 1500) : undefined;
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <Button size="xs" variant="outline" onClick={() => { navigator.clipboard.writeText(text).then(() => setDone('yes'), () => setDone('no')); }}>
      {done === 'yes' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{(done === 'yes' && 'Copiado') || (done === 'no' && 'Não copiou') || label}
    </Button>
  );
}

/** One line, whole: its fields, the steps of its request, and what the program wrote. */
export function LineDetail({ line, source, onClose }: { line: LogLine; source: LogSource; onClose: () => void }) {
  const read = readLine(line);
  const fields = Object.entries(read.data ?? {}).filter(([, value]) => value !== null && typeof value !== 'object');
  return (
    <section aria-label="Linha escolhida" className="flex min-h-0 flex-col border-t bg-card">
      <header className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2">
        <h2 className="text-sm font-medium">{logSources[source].name}, {line.at ? exact(line.at) : 'sem hora'}</h2>
        <State tone={(read.level === 'error' && 'bad') || (read.level === 'warning' && 'warn') || 'calm'}>{{ error: 'Erro', warning: 'Aviso', info: 'Informação' }[read.level]}</State>
        <span className="ml-auto flex gap-1.5"><Copied text={line.text} label="Copiar linha" /><Button size="icon-sm" variant="ghost" aria-label="Fechar linha" onClick={onClose}><X aria-hidden="true" /></Button></span>
      </header>
      <div className="grid min-h-0 flex-1 gap-4 overflow-auto px-4 pb-4 lg:grid-cols-2">
        <div className="grid min-w-0 content-start gap-3">
          {fields.length > 0 ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
              {fields.map(([name, value]) => <div key={name} className="contents"><dt className="text-xs">{name}</dt><dd className="text-[13px] font-normal [overflow-wrap:anywhere]">{String(value)}</dd></div>)}
            </dl>
          ) : null}
          <pre className="whole text-xs">{read.data ? JSON.stringify(read.data, null, 2) : line.text}</pre>
        </div>
        <div className="min-w-0">{read.code ? <><h3 className="mb-2">Passos deste pedido</h3><Trace code={read.code} /></> : <p className="text-[13px] text-muted-foreground">Esta linha não pertence a um pedido.</p>}</div>
      </div>
    </section>
  );
}

type Shown = { line: LogLine; read: Read; count: number };

/**
 * 040/FR-015, FR-029: the lines of one log. It follows the new ones, or stands at one moment with the chosen line
 * in the middle.
 */
export function LogLines({
  source, find = '', level = 'all', moment: at = null, span, chosen = null, onChoose, tools, job,
}: {
  source: LogSource;
  find?: string;
  level?: LogLevel;
  /** Stands here, and does not follow. */
  moment?: number | null;
  span?: number | undefined;
  /** The place of the line to show, in its log. */
  chosen?: string | null;
  onChoose?: ((line: LogLine) => void) | undefined;
  tools?: ReactNode;
  /** One scheduled job. It is read again, and not followed. */
  job?: string;
}) {
  const [gap, setGap] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [before, setBefore] = useState<string | null>(null);
  const [older, setOlder] = useState<LogLine[]>([]);
  const [fresh, setFresh] = useState<LogLine[]>([]);
  const [following, setFollowing] = useState(at === null);
  const box = useRef<HTMLDivElement>(null);
  const placed = useRef<string | null>(null);
  const { release, processes } = useLive('release', 'processes');
  const { value, busy, problem } = useAsk<LogView>({
    kind: 'log', source, find, level, before, around: at, ...(span === undefined || at === null ? {} : { span }), ...(job === undefined ? {} : { job }),
  }, revision);
  const stream = at === null && job === undefined;
  useEffect(() => {
    setBefore(null);
    setOlder([]);
    setFresh([]);
    setGap(null);
    setFollowing(at === null);
    placed.current = null;
    if (!stream) return undefined;
    return live.tail(source, (lines) => setFresh((former) => [...former, ...lines].slice(-shownLive)), setGap);
  }, [source, find, level, at, job, revision]);
  const lines = useMemo((): Shown[] => {
    const seen = new Set<string>();
    const wanted = (line: LogLine) => (level === 'all' || line.level === 'error' || line.level === level)
      && line.text.toLowerCase().includes(find.trim().toLowerCase());
    const all = [
      ...(value?.lines ?? []),
      ...older,
      ...fresh.filter(wanted),
    ].filter(({ id }) => !seen.has(id) && Boolean(seen.add(id)));
    return all.slice(-shownLive).reduce<Shown[]>((former, line) => {
      const list = former;
      const last = list.at(-1);
      // Lines that read the same, one after the other, are one line with their number.
      // The chosen one always stands alone.
      const read = readLine(line);
      if (last && line.id !== chosen && last.line.id !== chosen && last.read.level === read.level
        && last.read.main === read.main && last.read.status === read.status) {
        list[list.length - 1] = { line, read, count: last.count + 1 };
      } else {
        list.push({ line, read, count: 1 });
      }
      return list;
    }, []);
  }, [value, older, fresh, level, find, chosen]);
  /** An old address has no place of its line, so the nearest one with its words stands for it. */
  const target = useMemo(() => {
    if (at === null) return chosen;
    const exactly = lines.find(({ line }) => line.id === chosen);
    if (exactly || lines.length === 0) return exactly?.line.id ?? null;
    return lines.map(({ line }) => ({
      id: line.id,
      far: Math.abs((line.at ?? 0) - at) + (line.text.includes(find) ? 0 : 1e9),
    }))
      .reduce((best, each) => (each.far < best.far ? each : best)).id;
  }, [lines, chosen, at, find]);
  // 040/AC-015.2: what a former version wrote is no problem of now.
  const starts = (processes ?? []).filter((each) => each.service === source && each.startedAt)
    .map(({ startedAt }) => startedAt!);
  const began = (source === 'api' || source === 'site') && starts.length > 0 ? Math.min(...starts) : null;
  const old = began === null ? 0 : lines.filter(({ line }) => line.at !== null && line.at < began).length;
  const mark = began !== null && old > 0 ? (
    <p className="my-1 border-y border-ring bg-primary/10 px-4 py-1.5 font-sans text-xs text-foreground">
      {old === lines.length
        ? `O programa em uso começou em ${moment(began)} (versão ${short(release?.current)}) e não escreveu nada. Acima, só o que veio antes dele.`
        : `Acima, o que veio antes. Abaixo, o programa em uso, desde ${moment(began)} (versão ${short(release?.current)}).`}
    </p>
  ) : null;
  useEffect(() => {
    if (!box.current) return;
    if (following) {
      box.current.scrollTop = box.current.scrollHeight;
    } else if (target !== null && placed.current !== target) {
      const row = [...box.current.querySelectorAll<HTMLElement>('[data-line]')].find((each) => each.dataset.line === target);
      if (row) {
        // Only the log moves. `scrollIntoView` would also move the page.
        const space = box.current.getBoundingClientRect();
        const place = row.getBoundingClientRect();
        box.current.scrollTop += place.top - space.top - (space.height - place.height) / 2;
        placed.current = target;
      }
    }
  }, [lines, following, target, old]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-1.5 text-xs text-muted-foreground">
        <span aria-live="polite">{whole(lines.reduce((sum, { count }) => sum + count, 0))} linhas{lines[0]?.line.at ? `, desde ${moment(lines[0].line.at)}` : ''}{at !== null && value?.more ? '. Só as mais perto deste momento' : ''}</span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {tools}
          {value?.more && at === null ? (
            <Button variant="outline" size="xs" disabled={busy} onClick={() => { setFollowing(false); setOlder([...(value.lines ?? []), ...older]); setBefore(value.lines[0]?.id ?? null); }}><ChevronsUp aria-hidden="true" />Linhas mais antigas</Button>
          ) : null}
          {stream ? <Button variant={following ? 'secondary' : 'outline'} size="xs" aria-pressed={following} onClick={() => setFollowing(!following)}>{following ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}{following ? 'Pausar' : 'Seguir ao vivo'}</Button> : null}
        </span>
      </div>
      {gap ? <div role="status" className="mx-4 mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-warn/10 px-3 py-2 text-[13px]"><p className="mr-auto">{gap}</p><Button size="xs" onClick={() => setRevision(revision + 1)}>Reler o histórico disponível</Button></div> : null}
      <div
        ref={box}
        role="log"
        aria-label={`Log de ${logSources[source].name}`}
        aria-busy={busy}
        tabIndex={0}
        className="min-h-40 flex-1 overflow-auto border-t bg-background/60 py-1 font-mono text-xs leading-5 max-lg:max-h-[60vh]"
        onWheel={({ deltaY }) => { if (following && deltaY < 0) setFollowing(false); }}
      >
        {problem ? <Nothing title={problem} /> : null}
        {busy && lines.length === 0 ? <div className="p-4"><Waiting /></div> : null}
        {!busy && !problem && lines.length === 0 ? <Nothing title={find || level !== 'all' ? 'Nenhuma linha assim' : 'Nada escrito aqui'}>{at === null ? 'As linhas novas aparecem sozinhas.' : 'Não há linhas perto deste momento.'}</Nothing> : null}
        {lines.map(({ line, read, count }, index) => (
          <div key={line.id}>
            {index === old ? mark : null}
            <button
              type="button"
              data-line={line.id}
              data-old={index < old || undefined}
              aria-current={line.id === target && target !== null ? 'true' : undefined}
              disabled={!onChoose}
              onClick={() => onChoose?.(line)}
              className={cn(
                'line grid w-full grid-cols-[auto_1fr_auto] items-baseline gap-3 border-l-2 border-transparent px-4 text-left text-foreground enabled:cursor-pointer enabled:hover:bg-muted',
                read.level === 'error' && 'border-bad bg-bad/5',
                read.level === 'warning' && 'border-warn',
                index < old && 'border-transparent bg-transparent text-muted-foreground',
                'aria-[current]:border-ring aria-[current]:bg-primary/25',
              )}
            >
              <time className="text-muted-foreground tabular-nums">{line.at ? exact(line.at).slice(-8) : '        '}</time>
              <span className={cn('min-w-0', onChoose ? 'truncate' : '[overflow-wrap:anywhere]')}>{read.main}</span>
              <span className="flex gap-2 tabular-nums">
                {read.status === null ? null : <span className={read.status >= 500 ? 'text-bad' : 'text-muted-foreground'}>{read.status}</span>}
                {read.ms === null ? null : <span className="text-muted-foreground">{speed(read.ms)}</span>}
                {count > 1 ? <span className="rounded bg-muted px-1.5 font-sans">×{whole(count)}</span> : null}
              </span>
            </button>
          </div>
        ))}
        {old === lines.length ? mark : null}
      </div>
    </div>
  );
}
