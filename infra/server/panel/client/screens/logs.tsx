import {
  useEffect, useState, type FormEvent,
} from 'react';
import {
  Bell, Clock, Database, Download, Fingerprint, Globe, Mail, MonitorCog, Radio, Rocket, ServerCog,
  ShieldCheck, Table2, Zap, type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import type { FaultView } from '../../faults.ts';
import { logSources, type LogSource } from '../../log-sources.ts';
import type {
  LogLevel, LogLine, LogShape, LogView,
} from '../../logs.ts';
import { useInvestigation } from '../components/UI/navigation.ts';
import Summary from '../components/UI/summary.tsx';
import {
  Copied, LineDetail, LogLines, Trace,
} from '../components/widgets/log.tsx';
import { AppliedFilters, searched } from '../components/widgets/applied.tsx';
import { State } from '../components/widgets/state.tsx';
import { DataTable, SearchField, type Column } from '../components/widgets/table.tsx';
import { Button, Input } from '../kit.ts';
import {
  live, useAsk, useLive, useNow,
} from '../live.ts';
import { usePart, useTab, type Tab } from '../shell/route.ts';
import {
  Bar, Help, Nothing, Sheet, Split, Views, Waiting,
} from '../shell/shells.tsx';
import {
  exact, lasting, moment, short, whole,
} from '../words.ts';

const icons: Readonly<Record<LogSource, LucideIcon>> = {
  api: Zap,
  site: Globe,
  release: Rocket,
  jobs: Clock,
  database: Database,
  nginx: ServerCog,
  cache: Radio,
  mail: Mail,
  guard: ShieldCheck,
  panel: MonitorCog,
  data: Table2,
  system: Bell,
};
const about: Readonly<Record<LogSource, string>> = {
  api: 'Conta, dados e regras', site: 'Páginas públicas', release: 'Passos de cada versão', jobs: 'Lembretes, limpezas, cópia', database: 'Avisos do banco', nginx: 'Erros da porta de entrada', cache: 'Redis', mail: 'Fila de saída', guard: 'Bloqueios do fail2ban', panel: 'Este painel', data: 'Tela Dados', system: 'Entradas por SSH e atualizações',
};
const names = Object.keys(logSources) as LogSource[];
const hour = 3_600_000;

/** How many errors each log had in the last hour. Asked one at a time, while this screen is open. */
function useErrors(): Partial<Record<LogSource, number>> {
  const [counts, setCounts] = useState<Partial<Record<LogSource, number>>>({});
  useEffect(() => {
    let open = true;
    const read = async () => {
      const to = Date.now();
      // One source at a time: the server reads a whole hour of each log.
      await names.reduce(async (former, source) => {
        await former;
        if (!open) return;
        const told = await live.ask({
          kind: 'log-shape', source, from: to - hour, to,
        });
        if (open && told.ok) {
          const errors = (told.value as LogShape).bars.reduce((sum, { error }) => sum + error, 0);
          setCounts((before) => ({ ...before, [source]: errors }));
        }
      }, Promise.resolve());
    };
    read();
    const timer = setInterval(read, 120_000);
    return () => {
      open = false;
      clearInterval(timer);
    };
  }, []);
  return counts;
}

const windows = [{ value: '1', name: '1 h' }, { value: '6', name: '6 h' }, { value: '24', name: '24 h' }] as const;
/** The time as the field of the browser writes it, in the place of the owner. */
const fieldOf = (at: number): string => new Date(at - new Date(at).getTimezoneOffset() * 60_000)
  .toISOString().slice(0, 16);

/** Where the lines are in time. A bar opens its moment. */
function Shape({ source, at, onPick }: {
  source: LogSource;
  at: number | null;
  onPick: (at: number, span: number) => void
}) {
  const [asked, setLength] = usePart('janela', '1');
  const now = useNow();
  const length = Number(windows.find(({ value }) => value === asked)?.value ?? '1') * hour;
  const end = at !== null && at < now - length ? at + length / 2 : Math.floor(now / 60_000) * 60_000 + 60_000;
  const { value } = useAsk<LogShape>({
    kind: 'log-shape', source, from: end - length, to: end,
  });
  const most = Math.max(1, ...(value?.bars ?? []).map((bar) => bar.error + bar.warning + bar.info));
  return (
    <div className="shrink-0 px-4 pb-1">
      <div role="group" aria-label="Linhas no tempo" className="flex h-12 items-end gap-px">
        {value?.bars.map((bar) => {
          const count = bar.error + bar.warning + bar.info;
          const here = at !== null && at >= bar.at && at < bar.at + value.stepMs;
          return (
            <button
              key={bar.at}
              type="button"
              aria-label={`${exact(bar.at)}: ${count} linhas, ${bar.error} erros`}
              title={`${exact(bar.at)}: ${count} linhas, ${bar.error} erros`}
              className={cn('flex h-full min-w-0 flex-1 cursor-pointer flex-col justify-end rounded-t-sm hover:bg-muted', here && 'bg-primary/30')}
              onClick={() => onPick(
                Math.round(bar.at + value.stepMs / 2),
                Math.max(1000, Math.round(value.stepMs / 2)),
              )}
            >
              {([['error', 'bg-bad'], ['warning', 'bg-warn'], ['info', 'bg-chart-1/60']] as const).map(([level, color]) => (
                bar[level] > 0 ? <span key={level} className={cn('block w-full', color)} style={{ height: `${Math.max(4, (Math.log1p(bar[level]) / Math.log1p(most)) * 100)}%` }} /> : null))}
            </button>
          );
        })}
      </div>
      <p className="flex items-center justify-between pt-1 text-[11px] text-muted-foreground"><span>{moment(end - length)}</span><Views label="Tempo do gráfico" value={String(length / hour)} onChange={setLength} options={windows} /><span>{moment(end)}</span></p>
    </div>
  );
}

const levels = [{ value: 'all', name: 'Tudo' }, { value: 'warning', name: 'Avisos' }, { value: 'error', name: 'Erros' }] as const;

function Lines() {
  const investigation = useInvestigation();
  const target = investigation.target?.kind === 'log' ? investigation.target : null;
  const [asked, setAsked] = usePart('de');
  const [text, setText] = usePart('texto');
  const [level, setLevel] = usePart('nivel', 'all');
  const [at, setAt] = usePart('em');
  const [span, setSpan] = usePart('trecho');
  const [typed, setTyped] = useState(text);
  const [listed, setListed] = useState(false);
  const now = useNow();
  const errors = useErrors();
  const source = target?.source ?? names.find((name) => name === asked) ?? 'api';
  const written = at === '' ? null : Number(at);
  const place = target ? target.at : written;
  // The words of an address help to find its line, and hide none of the ones around it.
  const find = target ? target.find : text;
  const { value } = useAsk<LogView>(target?.at != null ? {
    kind: 'log', source, find: '', level: 'all', before: null, around: target.at,
  } : null);
  const [picked, setPicked] = useState<LogLine | null>(null);
  const line = target ? (picked && picked.id === target.line && picked)
    || value?.lines.find(({ id }) => id === target.line)
    || value?.lines.find((each) => each.at === target.at && each.text.includes(target.find)) || null : null;
  useEffect(() => setTyped(text), [text]);
  const leave = () => {
    investigation.close();
    setAt('');
    setSpan('');
  };
  const params = new URLSearchParams({
    source, find: target ? '' : text, level: target ? 'all' : level, ...(place === null ? {} : { from: String(Math.max(0, place - (Number(span) || 30_000))), to: String(place + (Number(span) || 30_000)) }),
  });
  return (
    <Split
      label="Logs"
      open={!listed}
      onBack={() => setListed(true)}
      list={(
        <ul className="min-h-0 flex-1 overflow-auto p-2">
          {names.map((name) => {
            const Icon = icons[name];
            const count = errors[name] ?? 0;
            return (
              <li key={name}>
                <button type="button" aria-current={name === source ? 'true' : undefined} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-muted/60 aria-[current]:bg-muted" onClick={() => { if (target) investigation.close(); setAsked(name); setAt(''); setSpan(''); setListed(false); }}>
                  <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{logSources[name].name}</span><span className="block truncate text-xs text-muted-foreground">{about[name]}</span></span>
                  {count > 0 ? <span title="Erros na última hora" className="rounded-full bg-bad/10 px-2 py-0.5 text-xs text-bad tabular-nums"><span className="sr-only">Erros na última hora: </span>{whole(count)}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    >
      <form role="search" className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2" onSubmit={(event: FormEvent) => { event.preventDefault(); if (target) investigation.close(); setAt(''); setText(typed); }}>
        <SearchField label="Procurar no log" className="min-w-44 sm:max-w-none" value={typed} onChange={(next) => { setTyped(next); if (next === '') setText(''); }} />
        <Button type="submit" variant="outline" size="sm">Procurar</Button>
        <Input
          type="datetime-local"
          aria-label="Ir para um dia e hora"
          title="Ir para um dia e hora"
          className="h-8 w-48 text-[13px]"
          min={fieldOf(now - 30 * 24 * hour)}
          max={fieldOf(now)}
          value={place === null ? '' : fieldOf(place)}
          onChange={({ target: { value: next } }) => {
            const when = Date.parse(next);
            if (Number.isNaN(when)) { leave(); return; }
            if (target) investigation.close();
            setAt(String(when));
            setSpan(String(30 * 60_000));
          }}
        />
        <div role="group" aria-label="Mostrar" className="flex rounded-lg bg-muted p-0.5">
          {levels.map(({ value: each, name }) => <Button key={each} size="xs" variant={level === each ? 'outline' : 'ghost'} aria-pressed={level === each} onClick={() => setLevel(each)}>{name}</Button>)}
        </div>
        <Button asChild variant="outline" size="icon-sm"><a href={`/logs/exportar?${params}`} download aria-label="Baixar histórico completo" title="Baixar 30 dias, com esta busca"><Download aria-hidden="true" /></a></Button>
        <Help>
          Senhas, chaves, e-mails e parâmetros de links já saem escondidos. A tela guarda as últimas 1.000
          linhas. O arquivo tem os 30 dias retidos, com a busca e o nível escolhidos.
        </Help>
      </form>
      <AppliedFilters
        applied={[
          ...(level === 'all' || target ? [] : [{ name: 'Mostra', value: levels.find(({ value: each }) => each === level)?.name ?? level, onClear: () => setLevel('all') }]),
          ...(place === null ? [] : [{ name: 'Momento', value: `perto de ${exact(place)}`, onClear: leave }]),
          ...(target ? [] : searched(text, () => { setTyped(''); setText(''); })),
        ]}
      />
      <Shape
        source={source}
        at={place}
        onPick={(next, wide) => { if (target) investigation.close(); setAt(String(next)); setSpan(String(wide)); }}
      />
      <LogLines
        source={source}
        find={target ? '' : find}
        level={target ? 'all' : level as LogLevel}
        moment={place}
        span={span === '' ? undefined : Number(span)}
        chosen={target?.line ?? line?.id ?? null}
        tools={place === null ? null : <Button size="xs" onClick={leave}><Radio aria-hidden="true" />Voltar ao vivo</Button>}
        onChoose={(next) => {
          setPicked(next);
          investigation.open({
            screen: 'logs', kind: 'log', source, find: '', at: next.at, line: next.id,
          });
        }}
      />
      {target && line ? <div className="flex min-h-0 flex-col lg:h-[42%] lg:shrink-0"><LineDetail line={line} source={source} onClose={leave} /></div> : null}
      {target && target.at === null ? <p className="border-t p-4 text-[13px] text-muted-foreground">Este aviso não guardou a hora da linha. Acima estão as mais novas.</p> : null}
    </Split>
  );
}

function Faults() {
  const { faults } = useLive('faults');
  const now = useNow();
  const investigation = useInvestigation();
  const columns: Column<FaultView>[] = [
    {
      key: 'name', name: 'Erro', value: ({ name }) => name, className: 'max-w-md', cell: (fault) => <span className="grid"><span className="flex items-center gap-2 font-medium">{fault.name}{fault.incidentAt ? <State tone="bad">Incidente</State> : null}</span><span className="truncate text-xs text-muted-foreground">{fault.message}</span></span>,
    },
    {
      key: 'route', name: 'Rota', value: ({ route }) => route, cell: ({ route }) => <code className="text-xs">{route}</code>, from: 'md',
    },
    {
      key: 'count', name: 'Vezes', value: ({ count }) => count, right: true, cell: ({ count }) => <span className="tabular-nums">{whole(count)}</span>,
    },
    {
      key: 'last', name: 'Última', value: ({ lastAt }) => lastAt, cell: ({ lastAt }) => <span title={exact(lastAt)}>há {lasting(now - lastAt)}</span>,
    },
    {
      key: 'first', name: 'Surgiu', value: ({ firstAt }) => firstAt, cell: (fault) => <span title={exact(fault.firstAt)}>{moment(fault.firstAt)}<span className="block text-xs text-muted-foreground">versão {short(fault.firstVersion)}</span></span>, from: 'lg',
    },
    {
      key: 'place', name: 'No código', value: ({ place }) => place, cell: ({ place }) => <span className="flex items-center gap-2"><code className="text-xs [overflow-wrap:anywhere]">{place}</code><Copied text={place} /></span>, from: 'xl',
    },
    { key: 'request', name: 'Pedido', cell: (fault) => (fault.requests[0] ? <Button size="xs" variant="outline" onClick={() => investigation.open({ screen: 'logs', kind: 'trace', code: fault.requests[0]! })}>Passos</Button> : '—') },
  ];
  if (!faults) return <div className="p-4"><Waiting rows={6} /></div>;
  return (
    <Sheet>
      <DataTable name="erros-api" label="Erros da API" rows={faults} columns={columns} keyOf={({ key }) => key} find={(fault) => `${fault.name} ${fault.message} ${fault.route} ${fault.code}`} search="Procurar erro ou rota" order={{ key: 'last', down: true }} facets={[{ key: 'state', name: 'Situação', of: ({ incidentAt }) => (incidentAt ? 'Incidente' : 'Sem incidente') }]} empty={<Nothing title="Nenhum erro guardado">A API ainda não falhou desde que os erros são contados.</Nothing>} />
    </Sheet>
  );
}

function Request() {
  const investigation = useInvestigation();
  const open = investigation.target?.kind === 'trace' ? investigation.target.code : null;
  const [code, setCode] = useState(open ?? '');
  const right = /^[\w-]{8,64}$/u.test(code.trim());
  return (
    <div className="grid content-start gap-4 overflow-auto p-4">
      <form className="flex max-w-2xl flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); if (right) investigation.open({ screen: 'logs', kind: 'trace', code: code.trim() }); }}>
        <Input aria-label="Código que o cliente viu na tela" placeholder="Código que o cliente viu na tela" className="max-w-md flex-1 font-mono" value={code} onChange={({ target }) => setCode(target.value)} />
        <Button type="submit" disabled={!right}>Abrir pedido</Button>
      </form>
      {open ? <div className="max-w-5xl rounded-xl bg-card p-4 ring-1 ring-foreground/10"><h2 className="mb-3 text-sm font-medium">Passo a passo <code>{open}</code></h2><Trace key={open} code={open} /></div>
        : <Nothing icon={<Fingerprint />} title="Um código abre o pedido inteiro">Ele aparece na tela de erro do site e do aplicativo. Mostra cada consulta, o tempo dela e o que falhou, por 30 dias.</Nothing>}
    </div>
  );
}

export default function Logs() {
  const { faults } = useLive('faults');
  const tab = useTab(['linhas', 'erros', 'pedido'] as const);
  const investigation = useInvestigation();
  const tabs: Tab<'linhas' | 'erros' | 'pedido'>[] = [
    { key: 'linhas', name: 'Linhas' },
    {
      key: 'erros', name: 'Erros da API', count: faults?.length, tone: faults?.some(({ incidentAt }) => incidentAt) ? 'bad' : undefined,
    },
    { key: 'pedido', name: 'Achar pedido' },
  ];
  return (
    <>
      <Bar screen="logs" tabs={tabs} tab={tab} />
      {tab === 'linhas' ? <Lines /> : null}
      {tab === 'erros' ? <Faults /> : null}
      {tab === 'pedido' ? <Request /> : null}
      {investigation.target?.kind === 'trace' && tab !== 'pedido' ? <Summary title="Pedido" onClose={investigation.close}><Trace code={investigation.target.code} /></Summary> : null}
    </>
  );
}
