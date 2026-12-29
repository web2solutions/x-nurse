import { useState } from 'react';
import {
  Ban, CircleHelp, Clock3, Fingerprint, ListTree,
} from 'lucide-react';
import type {
  OriginEventsView, OriginInvestigation, RequestRow,
} from '../../../requests.ts';
import { useInvestigation } from '../../components/UI/navigation.ts';
import Country from '../../components/UI/country.tsx';
import Summary from '../../components/UI/summary.tsx';
import { Copied, Trace } from '../../components/widgets/log.tsx';
import { DeedButton } from '../../components/widgets/menu.tsx';
import { State, toneText } from '../../components/widgets/state.tsx';
import { block, open, periods } from '../../deeds.ts';
import {
  Button, NativeSelect, NativeSelectOption,
} from '../../kit.ts';
import { useAsk, useLive, useSources } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import { Nothing, Waiting } from '../../shell/shells.tsx';
import {
  bytes, causes, countryOf, exact, kinds, moment, speed, whole,
} from '../../words.ts';

/** Grows when something happened, or when the rules lose or recover their reading. A window then asks again. */
export function useHappened(): number {
  const { events, origins } = useLive('events', 'origins');
  const { origins: source } = useSources();
  const [seen, setSeen] = useState({ id: '', count: 0 });
  const id = `${events?.[0]?.id ?? ''} ${source?.state ?? ''} ${origins?.closedTotal ?? 0}`;
  if (id !== seen.id) setSeen({ id, count: seen.count + 1 });
  return seen.count;
}

/** For how long, and the button that does it. */
export function BlockTools({ networks, size = 'sm', first = 24 }: { networks: readonly string[]; size?: 'sm' | 'default'; first?: number }) {
  const [hours, setHours] = useState<number>(first);
  return (
    <span className="flex items-center gap-1.5">
      <NativeSelect aria-label="Bloquear por" size={size} value={hours} onChange={({ target }) => setHours(Number(target.value))}>
        {periods.map(({ hours: each, name }) => <NativeSelectOption key={each} value={each}>
          {name}
        </NativeSelectOption>)}
      </NativeSelect>
      <DeedButton deed={block(networks, hours)} variant="destructive" size={size}>Bloquear</DeedButton>
    </span>
  );
}

const decisions = {
  classified: 'Classificado', closed: 'Bloqueado', reopened: 'Desbloqueado', failed: 'Não concluído',
} as const;
function Decisions({ network, again }: { network: string; again: number }) {
  const [before, setBefore] = useState<number | null>(null);
  const { value, busy, problem } = useAsk<OriginEventsView>({ kind: 'origin-events', network, before }, again);
  return (
    <section aria-label="Histórico da origem">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><Clock3 aria-hidden="true" className="size-4 text-muted-foreground" />O que já foi decidido</h3>
      {problem ? <p className="text-[13px] text-muted-foreground">{problem}</p> : null}
      {busy && !value ? <Waiting rows={2} /> : null}
      {value?.rows.length === 0 ? <p className="text-[13px] text-muted-foreground">Nada foi decidido sobre este endereço.</p> : null}
      <ol className="grid gap-2">
        {value?.rows.map((event) => (
          <li key={event.id} className="grid grid-cols-[7.5rem_1fr] gap-3 text-[13px]">
            <time className="text-xs text-muted-foreground tabular-nums">{exact(event.at)}</time>
            <span><strong>{decisions[event.action]}</strong> · {event.by}{event.network === network ? '' : ` · ${event.network}`}<br /><span className="text-muted-foreground">{event.reasons.join('; ') || 'Sem motivo registrado'}</span></span>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex gap-2">
        {before !== null ? <Button variant="outline" size="xs" onClick={() => setBefore(null)}>Mais novos</Button> : null}
        {value?.more ? <Button variant="outline" size="xs" disabled={busy} onClick={() => setBefore(value.next)}>Mais antigos</Button> : null}
      </div>
    </section>
  );
}

/** Everything about who asked: what it is, what it did, what was decided, and what to do. */
export function OriginWindow({ network, onClose }: { network: string; onClose: () => void }) {
  const again = useHappened();
  const { value, problem, busy } = useAsk<OriginInvestigation>({ kind: 'origin', network }, again);
  const shut = (value?.enforcement.length ?? 0) > 0;
  const kind = value?.kind ? kinds[value.kind] : null;
  return (
    <Summary
      title={`Origem ${network}`}
      onClose={onClose}
      context={value ? (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <State tone={kind?.tone ?? 'calm'}>{kind?.name ?? 'Sem classificação'}</State>
          {shut ? <State tone="bad">Bloqueado</State> : null}
          {value.verified ? <State tone="good">Buscador verificado</State> : null}
          {value.owner ? <State tone="good">É você</State> : null}
          <Country code={value.country} />
        </span>
      ) : undefined}
    >
      {problem ? <Nothing title="Sem leitura">{problem}</Nothing> : null}
      {!value && !problem && busy ? <Waiting /> : null}
      {!value && !problem && !busy ? <Nothing title="Nada guardado desta origem" /> : null}
      {value ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {shut || value.kind === 'attack' ? <DeedButton deed={open([network])} variant="default">Desbloquear</DeedButton> : null}
            {shut || value.owner || value.closeTarget === null ? null : <BlockTools networks={[value.closeTarget]} />}
            <Button asChild variant="outline" size="sm"><a href={hrefOf('acessos', { aba: 'pedidos', origem: network, tempo: 259_200 })}><ListTree aria-hidden="true" />Ver os pedidos dele</a></Button>
          </div>
          {value.owner ? <p className="text-[13px] text-muted-foreground">Este é o seu endereço. O painel recusa o bloqueio dele.</p> : null}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([['Pedidos', whole(value.requests)], ['Sem página', whole(value.errors)], ['Primeira visita', value.firstAt ? moment(value.firstAt) : '—'], ['Última visita', value.lastAt ? moment(value.lastAt) : '—']] as const).map(([label, words]) => (
              <div key={label} className="rounded-lg bg-muted/50 p-2.5"><dt className="text-xs">{label}</dt><dd>{words}</dd></div>
            ))}
          </dl>
          {value.enforcementStatus?.state === 'unavailable' ? <p role="status" className="text-[13px] text-warn">As regras estão sem leitura agora{value.enforcementStatus.at === null ? '' : `. A última foi em ${exact(value.enforcementStatus.at)}`}.</p> : null}
          {shut ? (
            <ul aria-label="Regras de bloqueio atuais" className="grid gap-1.5">
              {value.enforcement.map((rule) => <li key={`${rule.by}${rule.network}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-bad/40 px-3 py-2 text-[13px]"><Ban aria-hidden="true" className="size-4 text-bad" /><strong>{rule.network}</strong>pela regra {rule.by}<span className="ml-auto text-muted-foreground">{rule.until === null ? 'sem prazo informado' : `até ${moment(rule.until)}`}</span></li>)}
            </ul>
          ) : null}
          {value.reasons.length > 0 ? (
            <section><h3 className="mb-1.5 flex items-center gap-2 text-sm font-medium"><CircleHelp aria-hidden="true" className="size-4 text-muted-foreground" />Por que o painel desconfiou</h3>
              <ul className="grid gap-1 text-[13px]">{value.reasons.map((reason) => <li key={reason} className="[overflow-wrap:anywhere]">{reason}</li>)}</ul></section>
          ) : null}
          <section><h3 className="mb-1.5 flex items-center gap-2 text-sm font-medium"><Fingerprint aria-hidden="true" className="size-4 text-muted-foreground" />Programa que usa</h3>
            <p className="text-[13px] [overflow-wrap:anywhere] text-muted-foreground">{value.agent || 'Não disse.'}</p></section>
          <Decisions key={network} network={network} again={again} />
        </>
      ) : null}
    </Summary>
  );
}

function RequestBody({ row }: { row: RequestRow }) {
  const cause = causes[row.cause];
  const service = Math.min(row.ms, row.serviceMs ?? 0);
  const long = Math.max(1, row.ms);
  const investigation = useInvestigation();
  return (
    <>
      <p className="text-[13px]"><strong className={toneText[cause.tone]}>{cause.name}.</strong> {cause.means}</p>
      <section aria-label="Tempo do pedido" className="grid gap-2 rounded-lg border p-3">
        <div className="flex items-baseline justify-between"><span className="text-xs text-muted-foreground">Tempo total</span><strong className="text-lg tabular-nums">{speed(row.ms)}</strong></div>
        <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-full bg-muted"><i className="bg-chart-3" style={{ width: `${((long - service) / long) * 100}%` }} /><i className="bg-chart-1" style={{ width: `${(service / long) * 100}%` }} /></div>
        <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground"><span>nginx e rede: {speed(row.ms - service)}</span><span>{row.serviceMs === null ? 'O nginx respondeu sozinho, sem usar o serviço' : `Serviço: ${speed(row.serviceMs)}`}</span></p>
      </section>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([['Resposta', String(row.status)], ['Quando', exact(row.at)], ['Tamanho', bytes(row.bytes)], ['Veio de', row.from || 'Direto']] as const).map(([label, words]) => (
          <div key={label} className="rounded-lg bg-muted/50 p-2.5"><dt className="text-xs">{label}</dt><dd className="[overflow-wrap:anywhere]">{words}</dd></div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-[13px]">
        <Country code={row.country} /><strong>{row.address}</strong><span className="text-muted-foreground">{row.kind === null ? 'Sem classificação' : kinds[row.kind].name}</span>
        <Button variant="outline" size="xs" className="ml-auto" onClick={() => investigation.open({ screen: 'acessos', kind: 'origin', network: row.network })}>Tudo desta origem</Button>
      </div>
      <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">{row.agent || 'Não disse que programa usa.'}</p>
      {row.code ? <section className="grid gap-2"><h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">Passo a passo <code className="text-xs font-normal [overflow-wrap:anywhere]">{row.code}</code><Copied text={row.code} label="Copiar código" /></h3><Trace code={row.code} /></section> : <p className="text-[13px] text-muted-foreground">Não chegou à API, então não há passos. Os parâmetros do link não são guardados.</p>}
    </>
  );
}

export function RequestWindow({ id, onClose }: { id: number; onClose: () => void }) {
  const { value, problem, busy } = useAsk<RequestRow>({ kind: 'request', id });
  return (
    <Summary title={value ? `${value.method} ${value.path}` : `Pedido ${id}`} onClose={onClose} context={value ? <span className="flex flex-wrap gap-x-3"><State tone={causes[value.cause].tone}>{`${value.status} ${causes[value.cause].name}`}</State><span>{value.host}</span><span className="sr-only">{countryOf(value.country)}</span></span> : undefined}>
      {value ? <RequestBody row={value} /> : null}
      {!value && busy ? <Waiting /> : null}
      {!value && !busy ? <Nothing title="Pedido fora do histórico">{problem}</Nothing> : null}
    </Summary>
  );
}
