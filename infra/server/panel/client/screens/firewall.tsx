import { useEffect, useState } from 'react';
import {
  Ban, Clock3, Globe, History, ShieldCheck, ShieldOff, ShieldQuestion, Radar,
} from 'lucide-react';
import { networkAsked } from '../../guard-address.ts';
import type { EventGroup, EventRow } from '../../action-journal.ts';
import type { OriginInvestigation, OriginListView, OriginRow } from '../../requests.ts';
import { useRange } from '../chart.tsx';
import WorldMap from '../components/charts/world-map.tsx';
import { AppliedFilters, searched } from '../components/widgets/applied.tsx';
import { Kpi } from '../components/widgets/kpi.tsx';
import { DeedButton } from '../components/widgets/menu.tsx';
import { State } from '../components/widgets/state.tsx';
import {
  BarCell, DataTable, FacetMenu, SearchField, type Column,
} from '../components/widgets/table.tsx';
import { textOf, Timeline } from '../components/widgets/timeline.tsx';
import {
  block, open, periods,
} from '../deeds.ts';
import {
  Button, Input, NativeSelect, NativeSelectOption,
} from '../kit.ts';
import {
  useAsk, useLive, useNow, usePages,
} from '../live.ts';
import { listPeriods } from '../shell/period.ts';
import { hrefOf, usePart, useTab } from '../shell/route.ts';
import {
  Bar, Kpis, Nothing, Panel, Views, Waiting,
} from '../shell/shells.tsx';
import {
  countryOf, exact, kinds, lasting, many, moment, whole,
} from '../words.ts';
import {
  isShut, originCountry, originMenu, originName, originReasons,
} from './access/origins.tsx';
import { BlockTools, OriginWindow, useHappened } from './access/windows.tsx';

const minute = 60_000;
const day = 86_400_000;
const endsSoon = (until: number | null, now: number): boolean => (
  until !== null && until > now && until - now <= 60 * minute);
const untilOf = (row: OriginRow): number | null => row.enforcement.reduce<number | null>((last, { until }) => (
  until === null ? last : Math.max(last ?? 0, until)), null);
const byOf = (row: OriginRow): string => [...new Set(row.enforcement.map(({ by }) => (by === 'painel' ? 'Painel' : `fail2ban: ${by}`)))].join(', ')
  || (row.closedBy && (row.closedBy === 'painel' ? 'Painel' : row.closedBy)) || '—';

/** The last decisions about an address, the newest first. */
function Decided() {
  const { events } = useLive('events');
  if (!events) return <Waiting />;
  const shown = events.filter(({ kind, what }) => kind === 'closed' || kind === 'reopened' || what.startsWith('origin-')).slice(0, 15);
  return shown.length === 0 ? <Nothing title="Nada aconteceu ainda" /> : <Timeline events={shown} />;
}

const lengthOf = (period: string): number | null => (
  listPeriods.some(({ value }) => value === period) ? Number(period) * minute : null);
/** The start of a period, which moves once a minute and starts the list again only then. */
function useSince(period: string): number | null {
  const length = lengthOf(period);
  const now = useNow();
  const [start, setStart] = useState({ period, at: now });
  // The list stays still while it is read, so only a new choice moves it.
  if (start.period !== period) setStart({ period, at: now });
  return length === null ? null : (start.period === period ? start.at : now) - length;
}

/** One press does or undoes it, and it is recorded (040/FR-027). */
function BlockForm() {
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  const [hours, setHours] = useState<number>(24);
  const network = networkAsked(text);
  const { value, busy } = useAsk<OriginInvestigation>(network === null ? null : { kind: 'origin', network });
  const wrong = text.trim() !== '' && network === null;
  const shut = value ? isShut(value) : false;
  const words = (wrong && 'Escreva o IP inteiro: quatro números com pontos, ou um IPv6 como 2001:db8::1.')
    || (network === null && 'Escreva um IP. O painel mostra quem é antes de você bloquear.')
    || (busy && 'Procurando quem é…')
    || (value?.owner && 'Este é o seu endereço. Não pode ser bloqueado.')
    || (shut && `${network} já está bloqueado. Bloquear de novo muda o prazo.`)
    || (value && `${value.kind ? kinds[value.kind].name : 'Sem classe'}, ${countryOf(value.country)}: ${many(value.requests, 'pedido', 'pedidos')}, ${value.lastAt ? `o último em ${moment(value.lastAt)}` : 'nenhum recente'}.`)
    || `${network} nunca visitou o site.`;
  return (
    <form
      aria-label="Bloquear um endereço"
      className="flex flex-wrap items-start gap-2 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
      onSubmit={(event) => event.preventDefault()}
    >
      <span className="grid min-w-56 flex-1 gap-1 sm:max-w-72">
        <Input aria-label="Endereço IP" aria-describedby="who" aria-invalid={wrong || undefined} placeholder="IP do visitante" autoComplete="off" spellCheck={false} value={text} onChange={({ target }) => setText(target.value)} className="h-9 font-mono" />
      </span>
      <Input aria-label="Motivo, se quiser" placeholder="Motivo (opcional)" maxLength={200} value={reason} onChange={({ target }) => setReason(target.value)} className="h-9 min-w-40 flex-1 sm:max-w-80" />
      <span className="flex h-9 items-center gap-2 text-[13px] text-muted-foreground">
        por
        <NativeSelect aria-label="Bloquear por quanto tempo" value={hours} onChange={({ target }) => setHours(Number(target.value))}>
          {periods.map(({ hours: each, name }) => <NativeSelectOption key={each} value={each}>
            {name}
          </NativeSelectOption>)}
        </NativeSelect>
      </span>
      <DeedButton deed={block([network ?? ''], hours, reason)} variant="destructive" size="default" disabled={network === null || value?.owner === true}>Bloquear</DeedButton>
      <p id="who" role="status" className={`basis-full text-[13px] ${wrong || value?.owner ? 'text-warn' : 'text-muted-foreground'}`}>
        {words}{network?.endsWith('/64') ? ` Em IPv6 o bloqueio pega a rede inteira do visitante: ${network}.` : ''}
      </p>
    </form>
  );
}

function Closed({ onOpen }: { onOpen: (network: string) => void }) {
  const now = useNow();
  const { origins } = useLive('origins');
  const again = useHappened();
  const [chosen, setChosen] = useState<string[]>([]);
  const [period, setPeriod] = usePart('periodo', 'agora');
  const [end, setEnd] = usePart('prazo');
  const since = useSince(period);
  const {
    rows: read, total, busy, problem, more,
  } = usePages<OriginRow>({
    kind: 'origin-list', mode: 'closed', before: null, ...(since === null ? {} : { from: since }),
  }, again * 1000 + (origins?.closedTotal ?? 0));
  const ending = end === 'logo';
  // The filter looks at every address, and not only at the first page.
  useEffect(() => { if (ending && more && !busy && !problem) more(); });
  const rows = ending ? read.filter((row) => endsSoon(untilOf(row), now)) : read;
  const shut = read.filter((row) => chosen.includes(row.network) && isShut(row)).map(({ network }) => network);
  const counts: Record<string, number> = {};
  rows.forEach(({ country }) => { if (country) counts[country] = (counts[country] ?? 0) + 1; });
  const columns: readonly Column<OriginRow>[] = [
    originName, originCountry,
    {
      key: 'by', name: 'Quem bloqueou', from: 'md', value: byOf, cell: (row) => <span className="text-muted-foreground">{byOf(row)}</span>,
    },
    { ...originReasons, name: 'Motivo' },
    ...(since === null ? [] : [{
      key: 'closed', name: 'Bloqueado', value: ({ closedAt }: OriginRow) => closedAt ?? null, cell: ({ closedAt }: OriginRow) => (closedAt ? <span className="whitespace-nowrap" title={exact(closedAt)}>{moment(closedAt)}</span> : '—'),
    }]),
    // An opened address starts its count again, so the count belongs to the ones that are blocked now.
    ...(since === null ? [{
      key: 'times', name: 'Vezes', from: 'xl' as const, right: true, value: ({ times }: OriginRow) => times, cell: ({ times }: OriginRow) => <span className="tabular-nums">{whole(times)}</span>,
    }] : []),
    {
      key: 'until',
      name: 'Volta a abrir',
      value: untilOf,
      cell: (row) => {
        const until = untilOf(row);
        if (!isShut(row)) return <State tone="calm">Já aberto</State>;
        return until === null ? <span className="text-muted-foreground">Sem prazo informado</span> : <BarCell share={Math.min(100, ((until - now) / (30 * day)) * 100)}><span title={moment(until)}>em {lasting(until - now)}</span></BarCell>;
      },
    },
    originMenu,
  ];
  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-1 xl:grid-cols-[1fr_340px]">
      <Panel title={since === null ? 'Bloqueados agora' : 'Bloqueados no período'} icon={<Ban />} flush className="max-lg:min-h-96" note={total === null ? undefined : many(total, 'endereço', 'endereços')} topics={['origins']}>
        <div className="flex h-full min-h-0 flex-col">
          <DataTable
            name="bloqueados"
            label="Endereços bloqueados"
            rows={rows}
            columns={columns}
            keyOf={({ network }) => network}
            key={since === null ? 'now' : 'period'}
            applied={ending ? [{ name: 'Volta a abrir', value: 'em até 1 h', onClear: () => setEnd('') }] : []}
            order={since === null ? { key: 'until', down: false } : { key: 'closed', down: true }}
            prefix={(
              <>
                <Views label="Bloqueados quando" value={since === null ? 'agora' : period} onChange={(next) => { setChosen([]); setPeriod(next); }} options={[{ value: 'agora', name: 'Agora' }, ...listPeriods]} />
              </>
            )}
            find={(row) => `${row.network} ${countryOf(row.country)} ${byOf(row)} ${row.reasons.join(' ')}`}
            search="IP, país ou motivo"
            facets={[{ key: 'by', name: 'Quem bloqueou', of: byOf }, { key: 'country', name: 'País', of: ({ country }) => countryOf(country) }]}
            onOpen={({ network }) => onOpen(network)}
            chosen={chosen}
            onChoose={setChosen}
            actions={(keys) => (
              <>
                {shut.length > 0 ? <DeedButton deed={open(shut)} variant="default">Desbloquear</DeedButton> : null}
                <DeedButton deed={block(keys, 168)}>Bloquear por 7 dias</DeedButton>
              </>
            )}
            tools={more ? <Button variant="outline" size="sm" disabled={busy} onClick={more}>Trazer mais 100</Button> : null}
            empty={busy ? <div className="p-4"><Waiting /></div> : <Nothing icon={<ShieldCheck />} title={problem ?? (since === null && !ending ? 'Ninguém bloqueado agora' : 'Ninguém assim')}>{problem ? null : 'O painel bloqueia sozinho quem ataca, e a proteção de acesso quem erra a senha muitas vezes.'}</Nothing>}
          />
        </div>
      </Panel>
      <div className="grid min-h-0 gap-3 max-xl:hidden xl:grid-rows-[auto_1fr]">
        <Panel title="De onde são" icon={<Globe />}>
          <WorldMap least={190} counts={counts} attacks={Object.keys(counts)} unit={['bloqueado', 'bloqueados']} />
          <p className="mt-1 text-xs text-muted-foreground">{Object.entries(counts).sort((one, other) => other[1] - one[1]).slice(0, 4).map(([code, count]) => `${countryOf(code)} ${count}`)
            .join(' · ') || 'Nenhum país conhecido.'}</p>
        </Panel>
        <Panel title="Últimas decisões" icon={<History />} topics={['events']}><Decided /></Panel>
      </div>
    </div>
  );
}

function Suspects({ onOpen }: { onOpen: (network: string) => void }) {
  const now = useNow();
  const { origins } = useLive('origins');
  const again = useHappened();
  const [chosen, setChosen] = useState<string[]>([]);
  const [list, setList] = usePart('lista', 'todos');
  const [period, setPeriod] = usePart('periodo', 'tudo');
  const since = useSince(period);
  const attacks = usePages<OriginRow>({
    kind: 'origin-list', mode: 'attacks', before: null, ...(since === null ? {} : { from: since }),
  }, again * 1000 + (origins?.attacksTotal ?? 0));
  const near = (origins?.suspects ?? []).filter(({ network, lastAt }) => (since === null || lastAt >= since)
    && !attacks.rows.some((row) => row.network === network));
  const rows = [...(list === 'attacks' ? [] : near), ...attacks.rows];
  const free = rows.filter((row) => chosen.includes(row.network) && !isShut(row) && !row.owner)
    .flatMap(({ closeTarget }) => closeTarget ?? []);
  return (
    <Panel title="Suspeitos" icon={<Radar />} flush className="min-h-0 flex-1" topics={['origins']} help="Cada sinal soma pontos por 10 minutos: procurar arquivos secretos, mandar código no endereço, usar um programa de ataque. Com 20 pontos a origem é um ataque e o painel bloqueia sozinho. Pedir muito não é sinal: uma academia inteira pode usar um só IP.">
      <div className="flex h-full min-h-0 flex-col">
        <DataTable
          name="suspeitos"
          label="Origens suspeitas"
          rows={rows}
          keyOf={({ network }) => network}
          order={{ key: 'score', down: true }}
          find={(row) => `${row.network} ${countryOf(row.country)} ${row.reasons.join(' ')} ${row.agent}`}
          search="IP, país ou sinal"
          applied={list === 'attacks' ? [{ name: 'Lista', value: 'só ataques confirmados', onClear: () => setList('todos') }] : []}
          prefix={<><Views label="Vistos quando" value={since === null ? 'tudo' : period} onChange={(next) => { setChosen([]); setPeriod(next); }} options={[{ value: 'tudo', name: 'Tudo' }, ...listPeriods]} /><FacetMenu name="Lista" chosen={list === 'attacks' ? ['attacks'] : []} onChange={(next) => setList(next.length > 0 ? 'attacks' : 'todos')} options={[{ value: 'attacks', name: 'Só ataques confirmados', count: attacks.total ?? undefined }]} /></>}
          onOpen={({ network }) => onOpen(network)}
          chosen={chosen}
          onChoose={setChosen}
          actions={() => (free.length > 0 ? <BlockTools networks={free} /> : <span className="text-muted-foreground">Já estão bloqueados</span>)}
          tools={attacks.more ? <Button variant="outline" size="sm" disabled={attacks.busy} onClick={attacks.more}>Trazer mais 100</Button> : null}
          columns={[
            originName, originCountry,
            {
              key: 'state', name: 'Situação', value: (row) => (isShut(row) ? 'Bloqueado' : row.kind ?? ''), cell: (row) => <State tone={(isShut(row) && 'good') || (row.kind === 'attack' ? 'bad' : 'warn')}>{(isShut(row) && 'Bloqueado') || (row.kind === 'attack' ? 'Ataque, solto' : 'Perto do limite')}</State>,
            },
            {
              key: 'score', name: 'Pontos', from: 'sm', value: ({ score }) => score, cell: ({ score }) => <BarCell share={(score / 20) * 100} tone={(score >= 20 && 'bad') || (score >= 10 && 'warn') || 'calm'}>{whole(score)} de 20</BarCell>,
            },
            originReasons,
            {
              key: 'requests', name: 'Pedidos', from: 'md', right: true, value: ({ requests }) => requests, cell: ({ requests }) => <span className="tabular-nums">{whole(requests)}</span>,
            },
            {
              key: 'last', name: 'Visto', from: 'md', value: ({ lastAt }) => lastAt, cell: ({ lastAt }) => <span className="whitespace-nowrap text-muted-foreground">há {lasting(now - lastAt)}</span>,
            },
            originMenu,
          ]}
          empty={attacks.busy ? <div className="p-4"><Waiting /></div> : <Nothing icon={<ShieldCheck />} title={attacks.problem ?? 'Ninguém deu sinal de ataque'} />}
        />
      </div>
    </Panel>
  );
}

const groups = [
  { value: 'all', name: 'Tudo' }, { value: 'guard', name: 'Bloqueios' }, { value: 'actions', name: 'Suas ações' }, { value: 'releases', name: 'Versões' }, { value: 'incidents', name: 'Quedas' }, { value: 'backups', name: 'Cópias' },
] as const satisfies readonly { value: EventGroup; name: string }[];

/** 040/FR-032: all that happened, by period, by kind, and by day. */
function Happened() {
  const { events } = useLive('events');
  const [period, setPeriod] = usePart('periodo', '10080');
  const [kind, setKind] = usePart('tipo', 'all');
  const [text, setText] = usePart('procura');
  const group = groups.find(({ value }) => value === kind)?.value ?? 'all';
  const chosen = lengthOf(period) === null ? '10080' : period;
  const from = useSince(chosen)!;
  const {
    rows, total, busy, problem, more,
  } = usePages<EventRow>({
    kind: 'happened', group, from, to: from + lengthOf(chosen)! + day, before: null,
  }, events?.[0]?.at ?? 0);
  const wanted = text.trim().toLowerCase();
  const shown = rows.filter((event) => wanted === '' || textOf(event).toLowerCase().includes(wanted));
  // A match can be older than the rows that came, so the search ends only when no more are left.
  const searching = wanted !== '' && shown.length === 0 && more !== null && !problem;
  useEffect(() => { if (searching && !busy) more?.(); });
  const days = new Map<string, EventRow[]>();
  shown.forEach((event) => {
    const name = new Date(event.at).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    days.set(name, [...(days.get(name) ?? []), event]);
  });
  return (
    <Panel title="Tudo que aconteceu" icon={<History />} flush className="min-h-0 flex-1" topics={['events']} note={total === null ? undefined : many(total, 'registro', 'registros')}>
      <div className="flex h-full min-h-0 flex-col">
        <div role="search" aria-label="Filtros do histórico" className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
          <Views label="Período do histórico" value={chosen} onChange={setPeriod} options={listPeriods} />
          <Views label="O que mostrar" value={group} onChange={setKind} options={groups} />
          <SearchField label="IP, versão ou ação" value={text} onChange={setText} />
        </div>
        <AppliedFilters
          applied={[
            ...(group === 'all' ? [] : [{ name: 'Mostra', value: groups.find(({ value }) => value === group)!.name, onClear: () => setKind('all') }]),
            ...searched(text, () => setText('')),
          ]}
          note={wanted === '' ? undefined : `${shown.length} de ${rows.length}${more ? ' trazidos' : ''}`}
        />
        <div role="region" aria-label="Histórico por dia" tabIndex={0} className="min-h-0 flex-1 overflow-auto px-4 py-3">
          {[...days].map(([name, list]) => (
            <section key={name} aria-label={name} className="mb-5">
              <h3 className="mb-2.5 flex items-baseline gap-2 text-[13px] font-medium first-letter:uppercase">{name}<span className="text-xs font-normal text-muted-foreground">{many(list.length, 'registro', 'registros')}</span></h3>
              <Timeline events={list} long />
            </section>
          ))}
          {shown.length === 0 && (busy || searching) ? <Waiting /> : null}
          {shown.length === 0 && !busy && !searching ? (
            <Nothing icon={<History />} title={problem ?? (rows.length > 0 ? 'Nada com esta busca' : 'Nada neste período')}>
              {!problem && rows.length > 0 ? <Button variant="outline" size="sm" onClick={() => setText('')}>Mostrar tudo do período</Button> : null}
              {!problem && rows.length === 0 ? 'Aumente o período, ou mostre tudo.' : null}
            </Nothing>
          ) : null}
          {more ? <Button variant="outline" size="sm" disabled={busy} onClick={more}>Trazer mais antigos</Button> : null}
        </div>
      </div>
    </Panel>
  );
}

/** 040/FR-010, FR-027: who does not reach the server, who is near it, and the way to change it. */
export default function Firewall() {
  const tab = useTab(['bloqueados', 'suspeitos', 'historico'] as const);
  const { origins, units } = useLive('origins', 'units');
  const now = useNow();
  const [range] = useRange();
  const [origin, setOrigin] = usePart('origem');
  const unit = units?.find(({ key }) => key === 'firewall');
  const on = unit?.state === 'active' && origins?.guarded !== false;
  const hour = Math.floor(now / (10 * minute)) * 10 * minute;
  const { value: past } = useAsk<OriginListView>({
    kind: 'origin-list', mode: 'closed', from: hour - day, before: null,
  }, useHappened());
  const recent = past?.total ?? 0;
  const soon = origins?.opening;
  const suspects = origins?.suspects.length ?? 0;
  const known = unit && origins;
  return (
    <>
      <Bar
        screen="firewall"
        tab={tab}
        tabs={[
          { key: 'bloqueados', name: 'Bloqueados', count: origins?.closedTotal },
          {
            key: 'suspeitos', name: 'Suspeitos', count: suspects > 0 ? suspects : undefined, tone: 'warn',
          },
          { key: 'historico', name: 'Histórico' },
        ]}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4 lg:overflow-hidden">
        {tab === 'historico' ? null : (
          <Kpis>
            <Kpi range={range} icon={on || !known ? <ShieldCheck /> : <ShieldOff />} label="Firewall" href={hrefOf('servidor', { aba: 'servicos', evidencia: 'service', servico: 'firewall' })} value={(!known && '—') || (on ? 'Ligado' : 'Desligado')} note={on ? 'só o site está aberto' : undefined} tone={known && !on ? 'bad' : 'good'}><span className="mt-auto text-xs text-muted-foreground">{known && !on ? 'Rode o setup do servidor de novo: as regras voltam com ele.' : 'Portas do banco e do Redis fechadas para fora.'}</span></Kpi>
            <Kpi range={range} icon={<Ban />} label="Bloqueados agora" href={hrefOf('firewall', { aba: 'bloqueados' })} value={origins ? whole(origins.closedTotal) : '—'}><span className="mt-auto text-xs text-muted-foreground">Não alcançam nenhuma porta.</span></Kpi>
            <Kpi range={range} icon={<History />} label="Bloqueados em 24 h" href={hrefOf('firewall', { aba: 'bloqueados', periodo: 1440 })} value={(past && (recent > 0 ? `+${whole(recent)}` : '0')) ?? '—'}><span className="mt-auto text-xs text-muted-foreground">Pelo painel, sozinho ou por você.</span></Kpi>
            <Kpi range={range} icon={<Clock3 />} label="Voltam a abrir em 1 h" href={hrefOf('firewall', { aba: 'bloqueados', prazo: 'logo' })} value={soon ? whole(soon.total) : '—'}><span className="mt-auto truncate text-xs text-muted-foreground">{soon?.first ? `${soon.first.network} em ${lasting(Math.max(0, soon.first.until - now))}` : 'Nenhum prazo perto do fim.'}</span></Kpi>
            <Kpi range={range} icon={<ShieldQuestion />} label="Suspeitos" href={hrefOf('firewall', { aba: 'suspeitos' })} value={whole(suspects)} tone={suspects > 0 ? 'warn' : 'calm'}><span className="mt-auto text-xs text-muted-foreground">Deram sinais, sem chegar ao limite.</span></Kpi>
          </Kpis>
        )}
        {tab === 'bloqueados' ? <><BlockForm /><Closed onOpen={setOrigin} /></> : null}
        {tab === 'suspeitos' ? <Suspects onOpen={setOrigin} /> : null}
        {tab === 'historico' ? <Happened /> : null}
      </div>
      {origin ? <OriginWindow key={origin} network={origin} onClose={() => setOrigin('')} /> : null}
    </>
  );
}
