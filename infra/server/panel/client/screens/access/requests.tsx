import { useEffect, useState } from 'react';
import { RefreshCw, SearchX } from 'lucide-react';
import type { Cause, CauseGroup, OriginKind } from '../../../origins.ts';
import type { RequestAsk, RequestRow, RequestsView } from '../../../requests.ts';
import { siteNames } from '../../../nginx-settings.ts';
import { ranges, useRange } from '../../chart.tsx';
import Country from '../../components/UI/country.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import { searched, type Applied } from '../../components/widgets/applied.tsx';
import { ActionMenu } from '../../components/widgets/menu.tsx';
import { State } from '../../components/widgets/state.tsx';
import {
  BarCell, DataTable, FacetMenu, Pager, SearchField, type Column,
} from '../../components/widgets/table.tsx';
import { block } from '../../deeds.ts';
import { Button } from '../../kit.ts';
import { useAsk, useLive } from '../../live.ts';
import { hrefOf, paramsOf, useHash } from '../../shell/route.ts';
import {
  Help, Nothing, Sheet, Waiting,
} from '../../shell/shells.tsx';
import {
  causes, countryOf, exact, kinds, many, moment, speed, whole,
} from '../../words.ts';

const groupNames: Readonly<Partial<Record<string, string>>> = { errors: 'Todo erro', ours: 'Culpa nossa' } satisfies Record<CauseGroup, string>;
const people = ['person', 'robot', 'attack', 'own'] as const;
/** The words of the address, so that a number of any screen opens its own requests (040/FR-026). */
const names = ['host', 'causa', 'quem', 'origem', 'path', 'pais', 'q', 'tempo', 'em', 'de', 'ate'] as const;
type Name = (typeof names)[number];
type Asked = Omit<RequestAsk, 'from' | 'before' | 'to' | 'snapshot'>;

function filterOf(hash: string): {
  asked: Asked;
  time: number | null;
  at: number | null;
  from: number | null;
  to: number | null
} {
  const params = paramsOf(hash);
  const number = (name: Name) => (/^\d+$/u.test(params.get(name) ?? '') ? Number(params.get(name)) : null);
  const cause = params.get('causa');
  const who = params.get('quem');
  return {
    asked: {
      host: params.get('host'),
      cause: cause === 'errors' || cause === 'ours' || (cause !== null && cause in causes) ? cause as Cause | CauseGroup : null,
      origin: people.some((each) => each === who) ? who as OriginKind : null,
      network: params.get('origem'),
      text: params.get('q') ?? '',
      path: params.get('path'),
      country: /^[A-Z]{2}$/u.test(params.get('pais') ?? '') ? params.get('pais') : null,
    },
    time: number('tempo'),
    at: number('em'),
    from: number('de'),
    to: number('ate'),
  };
}

function go(part: Partial<Record<Name, string | number | null>>): void {
  const params = paramsOf(window.location.hash);
  names.forEach((name) => {
    if (part[name] === undefined) return;
    if (part[name] === null || part[name] === '') params.delete(name);
    else params.set(name, String(part[name]));
  });
  params.set('aba', 'pedidos');
  window.location.hash = `acessos?${params}`;
}

const columns = (slowest: number, onOrigin: (network: string) => void): readonly Column<RequestRow>[] => [
  {
    key: 'at', name: 'Hora', cell: (row) => <time className="text-muted-foreground tabular-nums">{exact(row.at)}</time>, value: (row) => exact(row.at), className: 'whitespace-nowrap',
  },
  {
    key: 'result', name: 'Resultado', cell: (row) => <State tone={causes[row.cause].tone}>{`${row.status} ${causes[row.cause].name}`}</State>, value: (row) => `${row.status} ${causes[row.cause].name}`,
  },
  {
    key: 'asked', name: 'Pedido', opens: true, className: 'max-w-[34rem]', value: (row) => `${row.method} ${row.path}`, cell: (row) => <span className="block truncate" title={`${row.method} ${row.path}`}><span className="text-xs text-muted-foreground">{row.method}</span> {row.path}</span>,
  },
  {
    key: 'host', name: 'Endereço', from: 'xl', cell: (row) => <span className="text-muted-foreground">{row.host}</span>, value: (row) => row.host,
  },
  {
    key: 'ms', name: 'Tempo', from: 'sm', value: (row) => row.ms, cell: (row) => <BarCell share={(row.ms / slowest) * 100} tone={(row.ms >= 3000 && 'bad') || (row.ms >= 1000 && 'warn') || 'calm'}>{speed(row.ms)}</BarCell>,
  },
  {
    key: 'origin', name: 'Origem', from: 'md', value: (row) => row.address, cell: (row) => <span className="flex items-center gap-2"><Country code={row.country} /><button type="button" className="cursor-pointer tabular-nums hover:underline" onClick={() => onOrigin(row.network)}>{row.address}</button></span>,
  },
  {
    key: 'who', name: 'Quem', from: 'lg', value: (row) => (row.kind ? kinds[row.kind].name : ''), cell: (row) => <span className={row.kind === 'attack' ? 'text-bad' : 'text-muted-foreground'}>{row.kind ? kinds[row.kind].name : 'Sem classe'}</span>,
  },
];

/** What the kept records cover, for who needs to be sure. */
function Coverage({ found }: { found: RequestsView }) {
  const { coverage, recovery } = found;
  return (
    <Help label="O que este histórico cobre">
      <p>{coverage.from === null || coverage.to === null ? 'Nenhum registro guardado neste recorte.' : `Registros de ${exact(coverage.from)} até ${exact(coverage.to)}.`} Os pedidos ficam guardados por até 180 dias.</p>
      {recovery && recovery.files > 0 ? <p className="mt-2">{whole(recovery.finished)} de {whole(recovery.files)} arquivos antigos lidos até o fim, com {whole(recovery.imported)} pedidos recuperados.</p> : null}
      {recovery && recovery.gaps + recovery.ambiguous + recovery.malformed > 0 ? <p className="mt-2 text-warn">Histórico parcial: {many(recovery.gaps, 'falha', 'falhas')} de leitura, {many(recovery.ambiguous, 'registro duvidoso', 'registros duvidosos')} e {many(recovery.malformed, 'linha inválida', 'linhas inválidas')}.</p> : null}
    </Help>
  );
}

export default function AccessRequests() {
  const hash = useHash();
  const investigation = useInvestigation();
  const { origins } = useLive('origins');
  const [range] = useRange();
  const {
    asked, time, at, from: start, to: end,
  } = filterOf(hash);
  const key = JSON.stringify([asked, time, at, start, end, range]);
  // The list stays still while it is read. A button brings the newest.
  const [view, setView] = useState({
    key, opened: Date.now(), before: [] as number[], snapshot: null as string | null,
  });
  const mine = view.key === key ? view : {
    key, opened: Date.now(), before: [], snapshot: null,
  };
  useEffect(() => { if (view.key !== key) setView(mine); }, [key]);
  const minutes = time ?? Number(range);
  const from = start ?? (at === null ? mine.opened - minutes * 60_000 : at - 60_000);
  const to = end ?? (at === null ? mine.opened + 1 : at + 60_000);
  const { value: found, busy, problem } = useAsk<RequestsView>(to > from && view.key === key ? {
    kind: 'requests', ...asked, from: Math.round(from), to: Math.round(to), snapshot: mine.snapshot, before: mine.before.at(-1) ?? null,
  } : null);
  const [text, setText] = useState(asked.text);
  useEffect(() => { setText(asked.text); }, [asked.text]);
  useEffect(() => {
    if (text === asked.text) return undefined;
    const timer = setTimeout(() => go({ q: text }), 350);
    return () => clearTimeout(timer);
  }, [text]);
  const single = (name: Name) => (chosen: string[]) => go({ [name]: chosen.at(-1) ?? null });
  const rows = found?.rows ?? [];
  const slowest = Math.max(1000, ...rows.map(({ ms }) => ms));
  const page = mine.before.length;
  const rangeName = ranges.find(({ value }) => value === range)?.name;
  const without = (...gone: Name[]) => () => go(Object.fromEntries(gone.map((name) => [name, null])));
  const causeName = asked.cause && (groupNames[asked.cause as CauseGroup] ?? causes[asked.cause as Cause].name);
  const applied: Applied[] = [
    ...(at === null ? [] : [{ name: 'Momento', value: `perto de ${moment(at)}`, onClear: without('em') }]),
    ...(start === null && end === null ? [] : [{ name: 'Período', value: `${moment(from)} a ${moment(to)}`, onClear: without('de', 'ate') }]),
    ...(time === null || at !== null || start !== null ? [] : [{ name: 'Período', value: `últimos ${time >= 1440 ? many(Math.round(time / 1440), 'dia', 'dias') : `${time} min`}`, onClear: without('tempo') }]),
    ...(causeName ? [{ name: 'Resultado', value: causeName, onClear: without('causa') }] : []),
    ...(asked.host ? [{ name: 'Endereço', value: asked.host, onClear: without('host') }] : []),
    ...(asked.origin ? [{ name: 'Quem', value: kinds[asked.origin].more, onClear: without('quem') }] : []),
    ...(asked.country ? [{ name: 'País', value: countryOf(asked.country), onClear: without('pais') }] : []),
    ...(asked.path ? [{ name: 'Caminho', value: asked.path, onClear: without('path') }] : []),
    ...(asked.network ? [{ name: 'Origem', value: asked.network, onClear: without('origem') }] : []),
    ...searched(asked.text, () => { setText(''); go({ q: null }); }),
  ];
  const filtered = applied.length > 0;
  return (
    <Sheet>
      <DataTable
        name="pedidos"
        label="Pedidos"
        rows={rows}
        keyOf={({ id }) => String(id)}
        columns={[...columns(slowest, (network) => investigation.open({ screen: 'acessos', kind: 'origin', network })), {
          key: 'more', name: 'Ações', right: true, cell: (row) => <ActionMenu name={row.address} deeds={row.kind === 'own' ? [] : [block([row.network], 24)]} ways={[{ name: 'Só pedidos desta origem', href: hrefOf('acessos', { aba: 'pedidos', origem: row.network, tempo: time }), icon: SearchX }]} />,
        }]}
        onOpen={(row) => investigation.open({ screen: 'acessos', kind: 'request', id: row.id })}
        applied={applied}
        onClear={() => { setText(''); go(Object.fromEntries(names.map((name) => [name, null]))); }}
        prefix={(
          <>
            <SearchField label="Caminho, IP, programa ou código" value={text} onChange={setText} />
            <FacetMenu single name="Resultado" chosen={asked.cause ? [asked.cause] : []} onChange={single('causa')} options={[{ value: 'errors', name: 'Todo erro' }, { value: 'ours', name: 'Culpa nossa' }, ...(found?.causes ?? []).map(({ cause, count }) => ({ value: cause, name: causes[cause].name, count }))]} />
            <FacetMenu single name="Endereço" chosen={asked.host ? [asked.host] : []} onChange={single('host')} options={Object.values(siteNames).map((value) => ({ value, name: value }))} />
            <FacetMenu single name="Quem" chosen={asked.origin ? [asked.origin] : []} onChange={single('quem')} options={people.slice(0, 3).map((value) => ({ value, name: kinds[value].more }))} />
            <FacetMenu single name="País" chosen={asked.country ? [asked.country] : []} onChange={single('pais')} options={(origins?.countries ?? []).filter(({ country }) => country).map(({ country, requests }) => ({ value: country, name: countryOf(country), count: requests }))} />
          </>
        )}
        tools={(
          <>
            {found ? <Coverage found={found} /> : null}
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setView({
              key, opened: Date.now(), before: [], snapshot: null,
            })}><RefreshCw aria-hidden="true" className={busy ? 'animate-spin motion-reduce:animate-none' : undefined} />Mais novos</Button>
          </>
        )}
        empty={busy || (!found && !problem) ? <div className="p-4"><Waiting rows={8} /></div> : <Nothing icon={<SearchX />} title={problem ?? 'Nenhum pedido assim'}>{problem ? null : `Nada neste período. Aumente o período no alto da tela${filtered ? ' ou tire um filtro' : ''}.`}</Nothing>}
        pager={(
          <Pager
            words={found ? `${found.total === 0 ? 'Nenhum pedido' : `Página ${page + 1} · ${many(found.total, 'pedido', 'pedidos')}`}${time === null && at === null && start === null ? ` em ${rangeName}` : ''}` : 'Lendo…'}
            first={page === 0 || busy}
            last={!found?.more || busy}
            onBack={() => setView({ ...mine, before: mine.before.slice(0, -1) })}
            onNext={() => setView({
              ...mine,
              snapshot: found!.snapshot,
              before: [...mine.before, found!.rows.at(-1)!.id],
            })}
          />
        )}
      />
    </Sheet>
  );
}
