import { useState } from 'react';
import {
  Ban, Clock3, Globe, History, ShieldCheck, ShieldOff, ShieldQuestion, Radar,
} from 'lucide-react';
import { networkAsked } from '../../guard-address.ts';
import type { OriginInvestigation, OriginRow } from '../../requests.ts';
import { useRange } from '../chart.tsx';
import WorldMap from '../components/charts/world-map.tsx';
import { Kpi } from '../components/widgets/kpi.tsx';
import { DeedButton } from '../components/widgets/menu.tsx';
import { State } from '../components/widgets/state.tsx';
import {
  BarCell, DataTable, FacetMenu, type Column,
} from '../components/widgets/table.tsx';
import { Timeline } from '../components/widgets/timeline.tsx';
import {
  block, open, periods,
} from '../deeds.ts';
import { Button, Input } from '../kit.ts';
import {
  useAsk, useLive, useNow, usePages,
} from '../live.ts';
import { hrefOf, usePart, useTab } from '../shell/route.ts';
import {
  Bar, Kpis, Nothing, Panel, Waiting,
} from '../shell/shells.tsx';
import {
  countryOf, kinds, lasting, many, moment, whole,
} from '../words.ts';
import {
  isShut, originCountry, originMenu, originName, originReasons,
} from './access/origins.tsx';
import { BlockTools, OriginWindow, useHappened } from './access/windows.tsx';

const day = 86_400_000;
const untilOf = (row: OriginRow): number | null => row.enforcement.reduce<number | null>((last, { until }) => (
  until === null ? last : Math.max(last ?? 0, until)), null);
const byOf = (row: OriginRow): string => [...new Set(row.enforcement.map(({ by }) => (by === 'painel' ? 'Painel' : `fail2ban: ${by}`)))].join(', ') || '—';

/** One address, and what a block of it does, before the click (040/FR-028). */
function Decided({ all = false }: { all?: boolean }) {
  const { events } = useLive('events');
  if (!events) return <Waiting />;
  const shown = all ? events : events.filter(({ kind, what }) => kind === 'closed' || kind === 'reopened' || what.startsWith('origin-')).slice(0, 15);
  return shown.length === 0 ? <Nothing title="Nada aconteceu ainda" /> : <Timeline events={shown} long={all} />;
}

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
      <span role="group" aria-label="Por quanto tempo" className="flex h-9 items-center rounded-lg bg-muted px-0.5">
        {periods.map(({ hours: each, name }) => <Button key={each} type="button" size="sm" variant={each === hours ? 'secondary' : 'ghost'} aria-pressed={each === hours} className={each === hours ? 'bg-background shadow-sm' : 'text-muted-foreground'} onClick={() => setHours(each)}>{name}</Button>)}
      </span>
      <Input aria-label="Motivo, se quiser" placeholder="Motivo (opcional)" maxLength={200} value={reason} onChange={({ target }) => setReason(target.value)} className="h-9 min-w-40 flex-1 sm:max-w-80" />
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
  const {
    rows, total, busy, problem, more,
  } = usePages<OriginRow>({ kind: 'origin-list', mode: 'closed', before: null }, again * 1000 + (origins?.closedTotal ?? 0));
  const counts: Record<string, number> = {};
  rows.forEach(({ country }) => { if (country) counts[country] = (counts[country] ?? 0) + 1; });
  const columns: readonly Column<OriginRow>[] = [
    originName, originCountry,
    {
      key: 'by', name: 'Quem bloqueou', from: 'md', value: byOf, cell: (row) => <span className="text-muted-foreground">{byOf(row)}</span>,
    },
    { ...originReasons, name: 'Motivo' },
    {
      key: 'times', name: 'Vezes', from: 'xl', right: true, value: ({ times }) => times, cell: ({ times }) => <span className="tabular-nums">{whole(times)}</span>,
    },
    {
      key: 'until',
      name: 'Volta a abrir',
      value: untilOf,
      cell: (row) => {
        const until = untilOf(row);
        return until === null ? <span className="text-muted-foreground">Sem prazo informado</span> : <BarCell share={Math.min(100, ((until - now) / (30 * day)) * 100)}><span title={moment(until)}>em {lasting(until - now)}</span></BarCell>;
      },
    },
    originMenu,
  ];
  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-1 xl:grid-cols-[1fr_340px]">
      <Panel title="Bloqueados agora" icon={<Ban />} flush className="max-lg:min-h-96" note={total === null ? undefined : many(total, 'endereço', 'endereços')} topics={['origins']}>
        <div className="flex h-full min-h-0 flex-col">
          <DataTable
            name="bloqueados"
            label="Endereços bloqueados"
            rows={rows}
            columns={columns}
            keyOf={({ network }) => network}
            order={{ key: 'until', down: false }}
            find={(row) => `${row.network} ${countryOf(row.country)} ${byOf(row)} ${row.reasons.join(' ')}`}
            search="IP, país ou motivo"
            facets={[{ key: 'by', name: 'Quem bloqueou', of: byOf }, { key: 'country', name: 'País', of: ({ country }) => countryOf(country) }]}
            onOpen={({ network }) => onOpen(network)}
            chosen={chosen}
            onChoose={setChosen}
            actions={(keys) => (
              <>
                <DeedButton deed={open(keys)} variant="default">Desbloquear</DeedButton>
                <DeedButton deed={block(keys, 168)}>Manter por 7 dias</DeedButton>
              </>
            )}
            tools={more ? <Button variant="outline" size="sm" disabled={busy} onClick={more}>Trazer mais 100</Button> : null}
            empty={busy ? <div className="p-4"><Waiting /></div> : <Nothing icon={<ShieldCheck />} title={problem ?? 'Ninguém bloqueado agora'}>{problem ? null : 'O painel bloqueia sozinho quem ataca, e a proteção de acesso quem erra a senha muitas vezes.'}</Nothing>}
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
  const attacks = usePages<OriginRow>({ kind: 'origin-list', mode: 'attacks', before: null }, again * 1000 + (origins?.attacksTotal ?? 0));
  const near = (origins?.suspects ?? []).filter(({ network }) => !attacks.rows.some((row) => row.network === network));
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
          prefix={<FacetMenu name="Lista" chosen={list === 'attacks' ? ['attacks'] : []} onChange={(next) => setList(next.length > 0 ? 'attacks' : 'todos')} options={[{ value: 'attacks', name: 'Só ataques confirmados', count: attacks.total ?? undefined }]} />}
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

/** 040/FR-010, FR-027: who does not reach the server, who is near it, and the way to change it. */
export default function Firewall() {
  const tab = useTab(['bloqueados', 'suspeitos', 'historico'] as const);
  const { origins, units, events } = useLive('origins', 'units', 'events');
  const now = useNow();
  const [range] = useRange();
  const [origin, setOrigin] = usePart('origem');
  const unit = units?.find(({ key }) => key === 'firewall');
  const on = unit?.state === 'active' && origins?.guarded !== false;
  const recent = events?.filter(({ kind, at }) => kind === 'closed' && now - at < day).length ?? 0;
  const soon = origins?.closed.filter(({ until }) => until !== null && until - now < 3_600_000) ?? [];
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
            <Kpi range={range} icon={<Ban />} label="Bloqueados agora" href={hrefOf('firewall')} value={whole(origins?.closedTotal ?? 0)}><span className="mt-auto text-xs text-muted-foreground">Não alcançam nenhuma porta.</span></Kpi>
            <Kpi range={range} icon={<History />} label="Bloqueados em 24 h" href={hrefOf('firewall', { aba: 'historico' })} value={recent > 0 ? `+${whole(recent)}` : '0'}><span className="mt-auto text-xs text-muted-foreground">Pelo painel, sozinho ou por você.</span></Kpi>
            <Kpi range={range} icon={<Clock3 />} label="Voltam a abrir em 1 h" href={hrefOf('firewall')} value={whole(soon.length)}><span className="mt-auto truncate text-xs text-muted-foreground">{soon[0] ? `${soon[0].network} em ${lasting(soon[0].until! - now)}` : 'Nenhum prazo perto do fim.'}</span></Kpi>
            <Kpi range={range} icon={<ShieldQuestion />} label="Suspeitos" href={hrefOf('firewall', { aba: 'suspeitos' })} value={whole(suspects)} tone={suspects > 0 ? 'warn' : 'calm'}><span className="mt-auto text-xs text-muted-foreground">Deram sinais, sem chegar ao limite.</span></Kpi>
          </Kpis>
        )}
        {tab === 'bloqueados' ? <><BlockForm /><Closed onOpen={setOrigin} /></> : null}
        {tab === 'suspeitos' ? <Suspects onOpen={setOrigin} /> : null}
        {tab === 'historico' ? <Panel title="Tudo que aconteceu" icon={<History />} className="min-h-0 flex-1" topics={['events']} note="versões, quedas, bloqueios, cópias e as suas ações"><Decided all /></Panel> : null}
      </div>
      {origin ? <OriginWindow key={origin} network={origin} onClose={() => setOrigin('')} /> : null}
    </>
  );
}
