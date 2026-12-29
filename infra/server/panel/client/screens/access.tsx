import { useEffect, useRef, useState } from 'react';
import type { Cause, OriginKind } from '../../origins.ts';
import type {
  OriginInvestigation, RequestAsk, RequestRow, RequestsView, OriginEventsView, OriginListView,
} from '../../requests.ts';
import { siteNames } from '../../nginx-settings.ts';
import { RangePicker, TimeChart, useRange } from '../chart.tsx';
import {
  live, useAsk, useLive, useNow,
} from '../live.ts';
import {
  Card,
  Chip,
  Confirm,
  Empty,
  Loading,
  Number,
  Numbers,
  say,
  Tabs,
} from '../parts.tsx';
import {
  bytes,
  causes,
  countryOf,
  exact,
  kinds,
  lasting,
  many,
  moment,
  speed,
  whole,
} from '../words.ts';
import { Trace } from './logs.tsx';
import Summary from '../components/UI/summary.tsx';
import Country from '../components/UI/country.tsx';
import { useInvestigation } from '../components/UI/navigation.ts';
import {
  Button, Input, NativeSelect, NativeSelectOption, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../kit.ts';
import { Choice, TextButton } from '../components/UI/controls.tsx';

type Filter = Omit<RequestAsk, 'from' | 'before' | 'to' | 'snapshot'> & {
  minutes: number; at: number | null; start: number | null;
  end: number | null; country: string | null;
};
const all: Filter = {
  host: null,
  cause: null,
  origin: null,
  network: null,
  text: '',
  minutes: 1440,
  at: null,
  path: null,
  start: null,
  end: null,
  country: null,
};

/** The address of the screen says what it shows, so that a count can open its own requests. */
function filterOf(hash: string): Filter {
  const values = new URLSearchParams(hash.split('?')[1] ?? '');
  const cause = values.get('causa');
  const at = values.get('em');
  return {
    ...all,
    host: values.get('host'),
    cause: cause === 'errors' || (cause !== null && cause in causes) ? (cause as Cause) : null,
    network: values.get('origem'),
    origin: ['person', 'robot', 'attack', 'own'].includes(values.get('quem') ?? '') ? values.get('quem') as OriginKind : null,
    text: values.get('q') ?? '',
    path: values.get('path'),
    country: /^[A-Z]{2}$/u.test(values.get('pais') ?? '') ? values.get('pais') : null,
    start: /^\d+$/u.test(values.get('de') ?? '') ? globalThis.Number(values.get('de')) : null,
    end: /^\d+$/u.test(values.get('ate') ?? '') ? globalThis.Number(values.get('ate')) : null,
    minutes: at ? 3 : globalThis.Number(values.get('tempo') ?? all.minutes),
    at: at ? globalThis.Number(at) : null,
  };
}

function OriginHistory({ network, revision }: { network: string; revision: number }) {
  const [before, setBefore] = useState<number | null>(null);
  const [older, setOlder] = useState<OriginEventsView['rows']>([]);
  useEffect(() => { setBefore(null); setOlder([]); }, [network, revision]);
  const { value, busy, problem } = useAsk<OriginEventsView>({ kind: 'origin-events', network, before }, revision);
  const labels = {
    classified: 'Classificação', closed: 'Bloqueio', reopened: 'Reabertura', failed: 'Ação não concluída',
  } as const;
  return <section className="stack" aria-label="Histórico da origem">
    <h3>Histórico de decisões</h3>
    {problem ? <Empty>{problem}</Empty> : null}
    {busy && !value ? <Loading /> : null}
    {!busy && value?.rows.length === 0 && older.length === 0 ? <p className="subtle">Nenhum evento registrado neste histórico.</p> : null}
    <ol className="timeline">{[...older, ...(value?.rows ?? [])].map((event) => <li key={event.id}><time>{exact(event.at)}</time><span><strong>{labels[event.action]}</strong> · {event.by}<br />{event.network !== network ? <><code>{event.network}</code><br /></> : null}{event.reasons.join('; ') || 'Sem motivo adicional registrado'}</span></li>)}</ol>
    {value?.more ? <Button type="button" disabled={busy} onClick={() => { setOlder([...older, ...value.rows]); setBefore(value.next); }}>Eventos mais antigos</Button> : null}
  </section>;
}

function Origin({
  network,
  onClose,
  onFilter,
}: {
  network: string;
  onClose: () => void;
  onFilter: () => void;
}) {
  const [again, setAgain] = useState(0);
  const { value, problem, busy } = useAsk<OriginInvestigation>({ kind: 'origin', network }, again);
  const [closing, setClosing] = useState<string | null>(null);
  const [hours, setHours] = useState<'1' | '24' | '168' | '720'>('24');
  const shut = (value?.enforcement.length ?? 0) > 0;
  if (closing) {
    return (
      <Confirm
        title={`Fechar ${closing}?`}
        action="origin-close"
        settings={{ network: closing, hours: globalThis.Number(hours) }}
        button="Fechar endereço"
        done={`${closing} está fechado no firewall.`}
        does="Ele deixa de conectar em todos os seus endereços. Se for uma rede com muita gente, todos ali perdem o acesso."
        onClose={(reply) => {
          setClosing(null);
          if (reply) {
            setAgain(again + 1);
          }
        }}
      >
        <Tabs
          label="Por quanto tempo"
          value={hours}
          onChange={setHours}
          options={[
            { value: '1', name: '1 hora' },
            { value: '24', name: '1 dia' },
            { value: '168', name: '7 dias' },
            { value: '720', name: '30 dias' },
          ]}
        />
      </Confirm>
    );
  }
  return (
    <Summary title={`Origem ${network}`} onClose={onClose}>
      {problem ? <Empty>{problem}</Empty> : null}
      {value ? (
        <div className="stack">
          <div className="row">
            <Button variant="outline" size="sm" type="button" disabled={busy} onClick={() => setAgain(again + 1)}>
              Atualizar detalhes
            </Button>
            <Chip tone={value.kind === null ? 'calm' : kinds[value.kind].tone}>
              {value.kind === null ? 'Sem classificação HTTP' : kinds[value.kind].name}
            </Chip>
            {value.verified ? <Chip tone="good">Buscador verificado</Chip> : null}
            {value.owner ? <Chip tone="good">É você</Chip> : null}
            {shut ? <Chip tone="bad">Bloqueio registrado</Chip> : null}
          </div>
          <Numbers>
            <Number label="País" value={<Country code={value.country} />} />
            <Number
              label="Pedidos acumulados"
              value={whole(value.requests)}
              note={`${whole(value.errors)} sem página`}
            />
            <Number label="Retidos no histórico" value={whole(value.retained.count)} />
            <Number label="Primeira visita" value={value.firstAt ? moment(value.firstAt) : 'Sem visita HTTP'} />
            <Number label="Última visita" value={value.lastAt ? moment(value.lastAt) : 'Sem visita HTTP'} />
          </Numbers>
          {value.enforcementStatus?.state === 'unavailable' ? <p className="hint" role="status">
            As regras estão sem atualização. {value.enforcementStatus.at === null
            ? 'Ainda não há leitura válida do firewall.'
            : `Última leitura válida: ${exact(value.enforcementStatus.at)}.`}
            {' '}A lista anterior foi preservada.
          </p> : null}
          {value.enforcement.length > 0 ? <section aria-label="Regras de bloqueio atuais">
            <h3>Regras de bloqueio atuais</h3>
            <ul>{value.enforcement.map((rule) => <li key={`${rule.by}:${rule.network}`}>
              {rule.network} · {rule.by} · {rule.until === null ? 'Prazo não informado pela regra' : `até ${moment(rule.until)}`}
            </li>)}</ul>
          </section> : null}
          <p className="subtle breakable">{value.agent || 'Não disse que programa usa.'}</p>
          {value.reasons.length > 0 ? (
            <div>
              <h3>Por que o painel desconfiou</h3>
              <ul>
                {value.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <OriginHistory network={network} revision={again} />
          <div className="row end">
            <Button variant="outline" type="button" onClick={onFilter}>
              Ver os pedidos dele
            </Button>
            {shut || value.kind === 'attack' ? (
              <Button variant="outline"
                type="button"
                onClick={async () => {
                  const reply = await live.act('origin-open', { network });
                  say(
                    reply.ok ? `${network} pode conectar de novo.` : reply.message,
                    reply.ok ? 'good' : 'bad',
                  );
                  setAgain(again + 1);
                }}
              >
                Abrir de novo
              </Button>
            ) : null}
            {shut || value.owner ? null : (
              <Button type="button" disabled={value.closeTarget === null}
                title={value.closeTarget === null ? 'O bloqueio manual deste endereço não está disponível.' : undefined}
                onClick={() => setClosing(value.closeTarget)}>
                Fechar no firewall
              </Button>
            )}
          </div>
        </div>
      ) : null}
      {!value && !problem && busy ? <Loading /> : null}
      {!value && !problem && !busy ? <Empty>Nenhuma evidência retida desta origem.</Empty> : null}
    </Summary>
  );
}

function RequestDetail({
  row,
  onClose,
  onOrigin,
}: {
  row: RequestRow;
  onClose: () => void;
  onOrigin: () => void;
}) {
  return (
    <Summary wide title={`${row.method} ${row.path}`} onClose={onClose}>
      <div className="stack">
        <div className="row">
          <Chip tone={causes[row.cause].tone}>{causes[row.cause].name}</Chip>
          <span>{causes[row.cause].means}</span>
        </div>
        <Numbers>
          <Number label="Resposta" value={row.status} />
          <Number label="Quando" value={exact(row.at)} />
          <Number
            label="Tempo total"
            value={speed(row.ms)}
            note={
              row.serviceMs === null
                ? 'Respondido pelo nginx, sem usar o serviço'
                : `${speed(row.serviceMs)} no serviço`
            }
          />
          <Number label="Tamanho" value={bytes(row.bytes)} />
          <Number label="Endereço pedido" value={row.host} />
          <Number label="Veio de" value={row.from || 'Entrada direta'} />
          <Number
            label="Origem"
            value={
              <TextButton type="button" onClick={onOrigin}>
                {row.address}
              </TextButton>
            }
            note={`${row.kind === null ? 'Sem classificação histórica' : kinds[row.kind].name}, ${countryOf(row.country)}`}
          />
        </Numbers>
        <p className="subtle breakable">{row.agent || 'Não disse que programa usa.'}</p>
        {row.code ? (
          <Trace code={row.code} />
        ) : (
          <p className="subtle">
            Este pedido não chegou à API, então não há passos para mostrar. Os parâmetros do link
            não são guardados.
          </p>
        )}
      </div>
    </Summary>
  );
}

function OriginList({ mode, onClose, onOrigin }: { mode: 'attacks' | 'closed'; onClose: () => void; onOrigin: (network: string) => void }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const { value, problem, busy } = useAsk<OriginListView>({ kind: 'origin-list', mode, before: cursors.at(-1) ?? null });
  return <Summary title={mode === 'attacks' ? 'Todas as origens classificadas' : 'Todos os bloqueios atuais'} onClose={onClose}>
    {problem ? <Empty>{problem}</Empty> : null}
    {busy && !value ? <Loading /> : null}
    {value ? <p>{many(value.total, 'origem', 'origens')} · classificação não é confirmação de invasão.</p> : null}
    <ul className="lines">{value?.rows.map((origin) => <li key={origin.network}><Choice type="button" onClick={() => onOrigin(origin.network)}><strong>{origin.network}</strong><Country code={origin.country} /><span>{origin.kind === null ? 'Sem classificação registrada' : kinds[origin.kind].name}</span><span>{origin.reasons.join('; ') || 'Sem motivo adicional'}</span></Choice></li>)}</ul>
    {value?.rows.length === 0 ? <Empty>Nenhuma origem neste recorte.</Empty> : null}
    <div className="row end"><Button type="button" variant="outline" size="sm" disabled={busy || cursors.length === 0} onClick={() => setCursors(cursors.slice(0, -1))}>Anteriores</Button><Button type="button" variant="outline" size="sm" disabled={busy || !value?.more} onClick={() => { if (value?.next) setCursors([...cursors, value.next]); }}>Próximas</Button></div>
  </Summary>;
}

function RequestInvestigation({
  id, onClose, onOrigin,
}: { id: number; onClose: () => void; onOrigin: (network: string) => void }) {
  const { value, problem, busy } = useAsk<RequestRow>({ kind: 'request', id });
  return value ? <RequestDetail row={value} onClose={onClose} onOrigin={() => onOrigin(value.network)} />
    : <Summary title={`Pedido ${id}`} onClose={onClose}>{busy ? <Loading /> : <Empty>{problem || 'Pedido fora do histórico retido.'}</Empty>}</Summary>;
}

export default function Access() {
  const { origins } = useLive('origins');
  const investigation = useInvestigation();
  const origin = investigation.target?.kind === 'origin' ? investigation.target.network : null;
  const list = investigation.target?.kind === 'origin-list' ? investigation.target.list : null;
  const requestId = investigation.target?.kind === 'request' ? investigation.target.id : null;
  const setOrigin = (network: string | null) => (network === null ? investigation.close() : investigation.open({ screen: 'acessos', kind: 'origin', network }));
  const now = useNow();
  const [range, setRange] = useRange();
  const [filter, setFilter] = useState<Filter>(() => filterOf(window.location.hash));
  const [before, setBefore] = useState<number[]>([]);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const filterKey = useRef(JSON.stringify(filter));
  const [text, setText] = useState(filter.text);
  const [again, setAgain] = useState(0);
  // The list stays still while it is read: it is brought again by a button, and not under the
  // finger.
  const [opened, setOpened] = useState(() => Date.now());
  useEffect(() => {
    const change = () => {
      if (window.location.hash.startsWith('#acessos')) {
        const next = filterOf(window.location.hash);
        const key = JSON.stringify(next);
        if (key !== filterKey.current) {
          setFilter(next);
          setText(next.text);
          setBefore([]);
          setSnapshot(null);
          filterKey.current = key;
        }
      }
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const change = (part: Partial<Filter>) => {
    const next = {
      ...filter, at: null, start: null, end: null, ...part,
    };
    const params = new URLSearchParams();
    if (next.host) params.set('host', next.host);
    if (next.cause) params.set('causa', next.cause);
    if (next.origin) params.set('quem', next.origin);
    if (next.network) params.set('origem', next.network);
    if (next.path) params.set('path', next.path);
    if (next.country) params.set('pais', next.country);
    if (next.text) params.set('q', next.text);
    params.set('tempo', String(next.minutes));
    if (next.at !== null) params.set('em', String(next.at));
    if (next.start !== null) params.set('de', String(next.start));
    if (next.end !== null) params.set('ate', String(next.end));
    window.location.hash = `acessos?${params}`;
    setFilter(next); filterKey.current = JSON.stringify(next); setSnapshot(null);
    setBefore([]);
  };
  const from = filter.start ?? (filter.at === null ? opened - filter.minutes * 60_000 : filter.at - 60_000);
  const to = filter.end ?? (filter.at === null ? opened + 1 : filter.at + 60_000);
  const {
    minutes: passed, at: since, start, end, ...asked
  } = filter;
  const validPeriod = globalThis.Number.isSafeInteger(from) && globalThis.Number.isSafeInteger(to)
    && from >= 0 && to > from;
  const {
    value: found,
    busy,
    problem,
  } = useAsk<RequestsView>(
    validPeriod ? {
      kind: 'requests',
      ...asked,
      from: Math.round(from),
      to: Math.round(to),
      snapshot,
      before: before.at(-1) ?? null,
    } : null,
    again,
  );
  useEffect(() => { if (found?.snapshot) setSnapshot(found.snapshot); }, [found?.snapshot]);
  const kindOf = (kind: OriginKind) => origins?.kinds.find((each) => each.kind === kind);
  const mostCountry = origins?.countries[0]?.requests ?? 1;
  return (
    <>
      {origins ? <>
      <Card
        title="Quem acessou em 24 horas"
        wide
        chip={
          <Chip tone={origins.guarded ? 'good' : 'bad'}>
            {origins.guarded ? 'Firewall ligado às regras' : 'Regras sem firewall'}
          </Chip>
        }
        tools={<RangePicker value={range} onChange={setRange} />}
      >
        <Numbers>
          {(['person', 'robot', 'attack'] as const).map((kind) => (
            <Number
              key={kind}
              label={kinds[kind].more}
              value={
                <TextButton className="big"
                  type="button"
                  onClick={() => change({ origin: kind, cause: null, minutes: 1440 })}
                >
                  {whole(kindOf(kind)?.origins ?? 0)}
                </TextButton>
              }
              note={many(kindOf(kind)?.requests ?? 0, 'pedido', 'pedidos')}
            />
          ))}
          <Number
            label="Fechados agora"
            value={<span className="big">{whole(origins.closedTotal)}</span>}
            note="No firewall"
          />
        </Numbers>
        {origins.unknownRequests > 0 ? <p className="hint">{many(origins.unknownRequests, 'pedido sem classificação histórica', 'pedidos sem classificação histórica')}. Esses pedidos continuam disponíveis na lista.</p> : null}
        <TimeChart
          title="Pedidos por minuto"
          range={range}
          format={whole}
          series={[
            { key: 'asked.all', name: 'Todos' },
            { key: 'asked.errors', name: 'Sem página' },
            { key: 'asked.failed', name: 'Falha nossa' },
          ]}
          onOpen={{ name: 'Clique para ver os pedidos', go: (at) => change({ at }) }}
        />
      </Card>
      <div className="cards two">
        <Card
          title="Ataques"
          tools={<Button variant="outline" size="sm" type="button" onClick={() => investigation.open({ screen: 'acessos', kind: 'origin-list', list: 'attacks' })}>Ver todas as origens</Button>}
          chip={
            <Chip tone={origins.attacks.length > 0 ? 'warn' : 'good'}>
              {origins.attacksTotal > 0
                ? many(origins.attacksTotal, 'origem', 'origens')
                : 'Nenhum'}
            </Chip>
          }
        >
          {origins.attacks.length === 0 ? (
            <Empty>Ninguém atingiu os sinais de ataque.</Empty>
          ) : (
            <ul className="lines">
              {origins.attacks.map((each) => (
                <li key={each.network}>
                  <Choice type="button" onClick={() => setOrigin(each.network)}>
                    <strong>{each.network}</strong>
                    <span>
                      <Country code={each.country} />, há {lasting(now - each.lastAt)}
                    </span>
                    <span className="subtle">{each.reasons.slice(0, 2).join('; ')}</span>
                  </Choice>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Fechados no firewall" tools={<Button variant="outline" size="sm" type="button" onClick={() => investigation.open({ screen: 'acessos', kind: 'origin-list', list: 'closed' })}>Ver todos</Button>}>
          {origins.closed.length === 0 ? (
            <Empty>Nenhum endereço fechado agora.</Empty>
          ) : (
            <ul className="lines">
              {origins.closed.map((each) => (
                <li key={`${each.by}${each.network}`}>
                  <Choice type="button" onClick={() => setOrigin(each.network)}>
                    <strong>{each.network}</strong>
                    <span>
                      {each.until
                        ? `Abre em ${lasting(each.until - now)}`
                        : `Pela regra ${each.by}`}
                    </span>
                    <span className="subtle"><Country code={each.country} /></span>
                  </Choice>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="De onde vêm os pedidos">
          <ul className="bars">
            {origins.countries.map((each) => (
              <li key={each.country}>
                <TextButton type="button" onClick={() => change({ country: each.country, minutes: 1440 })}><Country code={each.country} /></TextButton>
                <i style={{ width: `${(each.requests / mostCountry) * 100}%` }} />
                <strong>{whole(each.requests)}</strong>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      </> : <Card title="Origens de acesso"><Empty>
        Aguardando a fonte de origens. A busca de pedidos continua disponível.
      </Empty></Card>}
      <Card
        title="Pedidos"
        wide
        tools={
          <Button variant="outline" size="sm"
            type="button"
            onClick={() => {
              setOpened(Date.now());
              setSnapshot(null);
              setBefore([]);
              setAgain(again + 1);
            }}
          >
            Buscar os mais novos
          </Button>
        }
      >
<p className="subtle">{validPeriod ? `${moment(from)} até ${moment(to)} · término excluído · fuso ${Intl.DateTimeFormat().resolvedOptions().timeZone}` : 'Período inválido. Escolha um intervalo válido.'}</p>
        {found ? <section aria-label="Cobertura do histórico" className="hint">
          <p>{found.coverage.from === null || found.coverage.to === null
            ? 'Nenhum registro retido neste recorte.'
            : `Registros encontrados de ${exact(found.coverage.from)} até ${exact(found.coverage.to)}. Retenção de até 180 dias; o início dos registros não comprova cobertura contínua.`}</p>
          {found.recovery ? <details><summary>Recuperação dos arquivos anteriores</summary>
            <p>{whole(found.recovery.finished)} de {whole(found.recovery.files)} arquivos lidos até o fim ·{' '}
              {whole(found.recovery.imported)} pedidos recuperados ·{' '}
              {whole(found.recovery.duplicates)} repetições identificadas.</p>
            {found.recovery.files > found.recovery.finished ? <p>
              Leitura em andamento. Novos registros aparecerão ao buscar os mais novos.
            </p> : null}
            {found.recovery.files === 0 ? <p>
              Nenhum arquivo anterior foi recuperado. Isso não comprova ausência de acessos anteriores.
            </p> : null}
            {found.recovery.gaps + found.recovery.ambiguous + found.recovery.malformed > 0 ? <p role="status">Histórico parcial: {whole(found.recovery.gaps)} lacunas de leitura, {whole(found.recovery.ambiguous)} registros antigos ambíguos e {whole(found.recovery.malformed)} linhas inválidas. Os arquivos de origem foram preservados.</p> : null}
          </details> : null}
        </section> : null}
        {filter.path ? <p className="hint">Caminho exato: {filter.path}</p> : null}
        {filter.country ? <p className="row"><Country code={filter.country} /><Button variant="outline" size="sm" type="button" onClick={() => change({ country: null })}>Tirar país</Button></p> : null}
        <form
          className="filters"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            change({ text });
          }}
        >
          <label>
            Procurar
            <Input
              type="search"
              value={text}
              placeholder="Caminho, endereço, programa ou código"
              onChange={({ target }) => setText(target.value)}
            />
          </label>
          <label>
            Endereço
            <NativeSelect
              value={filter.host ?? ''}
              onChange={({ target }) => change({ host: target.value || null })}
            >
              <NativeSelectOption value="">Todos</NativeSelectOption>
              {Object.values(siteNames).map((name) => (
                <NativeSelectOption key={name}>{name}</NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label>
            Quem
            <NativeSelect
              value={filter.origin ?? ''}
              onChange={({ target }) => change({ origin: (target.value || null) as OriginKind | null })
              }
            >
              <NativeSelectOption value="">Todos</NativeSelectOption>
              {(['person', 'robot', 'attack'] as const).map((kind) => (
                <NativeSelectOption key={kind} value={kind}>
                  {kinds[kind].more}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label>
            Período
            <NativeSelect
              value={filter.at === null ? filter.minutes : 'moment'}
              onChange={({ target }) => {
                setOpened(Date.now());
                change({ minutes: globalThis.Number(target.value) });
              }}
            >
              {filter.at === null ? null : (
                <NativeSelectOption value="moment">Perto de {moment(filter.at)}</NativeSelectOption>
              )}
              {[
                [15, '15 min'],
                [60, '1 hora'],
                [1440, '24 horas'],
                [10_080, '7 dias'],
                [43_200, '30 dias'],
                [129_600, '90 dias'],
                [259_200, '180 dias'],
              ].map(([value, name]) => (
                <NativeSelectOption key={value} value={value}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <Button type="submit">Procurar</Button>
        </form>
        {filter.network ? (
          <p className="row">
            <Chip tone="calm">Só {filter.network}</Chip>
            <Button variant="outline" size="sm" type="button" onClick={() => change({ network: null })}>
              Tirar
            </Button>
          </p>
        ) : null}
        <div className="chips" role="group" aria-label="Por que não abriu a página">
          <Button variant="outline" size="sm"
            type="button"
            aria-pressed={filter.cause === null}
            onClick={() => change({ cause: null })}
          >
            Todos
          </Button>
          <Button variant="outline" size="sm"
            type="button"
            aria-pressed={filter.cause === 'errors'}
            onClick={() => change({ cause: 'errors' })}
          >
            Sem página
          </Button>
          {(found?.causes ?? []).map(({ cause, count }) => (
            <Button variant="outline" size="sm"
              key={cause}
              type="button"
              aria-pressed={filter.cause === cause}
              title={causes[cause].means}
              onClick={() => change({ cause })}
            >
              {causes[cause].name} <strong>{whole(count)}</strong>
            </Button>
          ))}
        </div>
        {filter.cause !== null && filter.cause !== 'errors' ? (
          <p className="hint">{causes[filter.cause].means}</p>
        ) : null}
        {problem ? <Empty>{problem}</Empty> : null}
        {found?.rows.length === 0 ? <Empty>Nenhum pedido assim neste período.</Empty> : null}
        <div className="scroll" aria-busy={busy}>
          {found && found.rows.length > 0 ? (
            <Table className="requests">
              <TableHeader>
                <TableRow>
                  <TableHead>Hora</TableHead>
                  <TableHead>Pedido</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Tempo</TableHead>
                  <TableHead>Origem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {found.rows.map((each) => (
                  <TableRow key={each.id}>
                    <TableCell>{exact(each.at)}</TableCell>
                    <TableCell>
                      <TextButton className="breakable" type="button" onClick={() => investigation.open({ screen: 'acessos', kind: 'request', id: each.id })}>
                        {each.method} {each.path}
                      </TextButton>
                      <span className="subtle">{each.host}</span>
                    </TableCell>
                    <TableCell>
                      <Chip tone={causes[each.cause].tone}>
                        {each.status} {causes[each.cause].name}
                      </Chip>
                    </TableCell>
                    <TableCell>{speed(each.ms)}</TableCell>
                    <TableCell>
                      <TextButton
                        type="button"
                        onClick={() => setOrigin(each.network)}
                      >
                        {each.address}
                      </TextButton>
                      <span className="subtle">
                        {each.kind === null ? 'Sem classificação histórica' : kinds[each.kind].name}, <Country code={each.country} />
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
        </div>
        <div className="row end">
          <span className="subtle">{found ? many(found.total, 'pedido', 'pedidos') : ''}</span>
          <Button variant="outline"
            type="button"
            disabled={before.length === 0}
            onClick={() => setBefore(before.slice(0, -1))}
          >
            Mais novos
          </Button>
          <Button variant="outline"
            type="button"
            disabled={!found?.more}
            onClick={() => setBefore([...before, found!.rows.at(-1)!.id])}
          >
            Mais antigos
          </Button>
        </div>
      </Card>
      {list ? <OriginList mode={list} onClose={investigation.close} onOrigin={setOrigin} /> : null}
      {requestId !== null ? (
        <RequestInvestigation key={requestId} id={requestId}
          onClose={investigation.close} onOrigin={setOrigin} />
      ) : null}
      {origin ? (
        <Origin
          key={origin}
          network={origin}
          onClose={() => setOrigin(null)}
          onFilter={() => {
            change({ ...all, network: origin, minutes: 259_200 });
          }}
        />
      ) : null}
    </>
  );
}
