import { useEffect, useState } from 'react';
import type { Cause, OriginKind } from '../../origins.ts';
import type {
  OriginRow, RequestAsk, RequestRow, RequestsView,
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
  Dialog,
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

type Filter = Omit<RequestAsk, 'from' | 'before'> & { minutes: number; at: number | null };
const all: Filter = {
  host: null,
  cause: null,
  origin: null,
  network: null,
  text: '',
  minutes: 1440,
  at: null,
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
    minutes: at ? 3 : globalThis.Number(values.get('tempo') ?? all.minutes),
    at: at ? globalThis.Number(at) : null,
  };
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
  const { value, problem } = useAsk<OriginRow>({ kind: 'origin', network }, again);
  const [closing, setClosing] = useState(false);
  const [hours, setHours] = useState<'1' | '24' | '168' | '720'>('24');
  const now = useNow();
  const shut = value?.until !== null && value !== null && value.until! > now;
  if (closing) {
    return (
      <Confirm
        title={`Fechar ${network}?`}
        action="origin-close"
        settings={{ network, hours: globalThis.Number(hours) }}
        button="Fechar endereço"
        done={`${network} está fechado no firewall.`}
        does="Ele deixa de conectar em todos os seus endereços. Se for uma rede com muita gente, todos ali perdem o acesso."
        onClose={(reply) => {
          setClosing(false);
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
    <Dialog title={`Origem ${network}`} onClose={onClose}>
      {problem ? <Empty>{problem}</Empty> : null}
      {value ? (
        <div className="stack">
          <div className="row">
            <Chip tone={value.kind === null ? 'calm' : kinds[value.kind].tone}>
              {value.kind === null ? 'Sem classificação HTTP' : kinds[value.kind].name}
            </Chip>
            {value.verified ? <Chip tone="good">Buscador verificado</Chip> : null}
            {value.owner ? <Chip tone="good">É você</Chip> : null}
            {shut ? <Chip tone="bad">Fechado até {moment(value.until!)}</Chip> : null}
          </div>
          <Numbers>
            <Number label="País" value={countryOf(value.country)} />
            <Number
              label="Pedidos"
              value={whole(value.requests)}
              note={`${whole(value.errors)} sem página`}
            />
            <Number label="Primeira visita" value={moment(value.firstAt)} />
            <Number label="Última visita" value={moment(value.lastAt)} />
          </Numbers>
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
          <div className="row end">
            <button type="button" className="quiet" onClick={onFilter}>
              Ver os pedidos dele
            </button>
            {shut || value.kind === 'attack' ? (
              <button
                type="button"
                className="quiet"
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
              </button>
            ) : null}
            {shut || value.owner ? null : (
              <button type="button" onClick={() => setClosing(true)}>
                Fechar no firewall
              </button>
            )}
          </div>
        </div>
      ) : null}
      {!value && !problem ? <Loading /> : null}
    </Dialog>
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
    <Dialog wide title={`${row.method} ${row.path}`} onClose={onClose}>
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
              <button type="button" className="link" onClick={onOrigin}>
                {row.address}
              </button>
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
    </Dialog>
  );
}

export default function Access() {
  const { origins } = useLive('origins');
  const now = useNow();
  const [range, setRange] = useRange();
  const [filter, setFilter] = useState<Filter>(() => filterOf(window.location.hash));
  const [before, setBefore] = useState<number[]>([]);
  const [row, setRow] = useState<RequestRow | null>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  const [text, setText] = useState(filter.text);
  const [again, setAgain] = useState(0);
  // The list stays still while it is read: it is brought again by a button, and not under the
  // finger.
  const [opened, setOpened] = useState(() => Date.now());
  useEffect(() => {
    const change = () => {
      if (window.location.hash.startsWith('#acessos?')) {
        setFilter(filterOf(window.location.hash));
        setBefore([]);
      }
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const change = (part: Partial<Filter>) => {
    setFilter({ ...filter, at: null, ...part });
    setBefore([]);
  };
  const from = filter.at === null ? opened - filter.minutes * 60_000 : filter.at - 60_000;
  const { minutes: passed, at: since, ...asked } = filter;
  const {
    value: found,
    busy,
    problem,
  } = useAsk<RequestsView>(
    {
      kind: 'requests',
      ...asked,
      from: Math.round(from),
      before: before.at(-1) ?? null,
    },
    again,
  );
  if (!origins) {
    return <Loading />;
  }
  const kindOf = (kind: OriginKind) => origins.kinds.find((each) => each.kind === kind);
  const mostCountry = origins.countries[0]?.requests ?? 1;
  return (
    <>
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
                <button
                  type="button"
                  className="link big"
                  onClick={() => change({ origin: kind, cause: null, minutes: 1440 })}
                >
                  {whole(kindOf(kind)?.origins ?? 0)}
                </button>
              }
              note={many(kindOf(kind)?.requests ?? 0, 'pedido', 'pedidos')}
            />
          ))}
          <Number
            label="Fechados agora"
            value={<span className="big">{whole(origins.closed.length)}</span>}
            note="No firewall"
          />
        </Numbers>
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
          chip={
            <Chip tone={origins.attacks.length > 0 ? 'warn' : 'good'}>
              {origins.attacks.length > 0
                ? many(origins.attacks.length, 'origem', 'origens')
                : 'Nenhum'}
            </Chip>
          }
        >
          {origins.attacks.length === 0 ? (
            <Empty>Ninguém atingiu os sinais de ataque.</Empty>
          ) : (
            <ul className="lines">
              {origins.attacks.slice(0, 8).map((each) => (
                <li key={each.network}>
                  <button type="button" onClick={() => setOrigin(each.network)}>
                    <strong>{each.network}</strong>
                    <span>
                      {countryOf(each.country)}, há {lasting(now - each.lastAt)}
                    </span>
                    <span className="subtle">{each.reasons.slice(0, 2).join('; ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Fechados no firewall">
          {origins.closed.length === 0 ? (
            <Empty>Nenhum endereço fechado agora.</Empty>
          ) : (
            <ul className="lines">
              {origins.closed.slice(0, 8).map((each) => (
                <li key={`${each.by}${each.network}`}>
                  <button type="button" onClick={() => setOrigin(each.network)}>
                    <strong>{each.network}</strong>
                    <span>
                      {each.until
                        ? `Abre em ${lasting(each.until - now)}`
                        : `Pela regra ${each.by}`}
                    </span>
                    <span className="subtle">{countryOf(each.country)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="De onde vêm os pedidos">
          <ul className="bars">
            {origins.countries.map((each) => (
              <li key={each.country}>
                <span>{countryOf(each.country)}</span>
                <i style={{ width: `${(each.requests / mostCountry) * 100}%` }} />
                <strong>{whole(each.requests)}</strong>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card
        title="Pedidos"
        wide
        tools={
          <button
            type="button"
            className="small"
            onClick={() => {
              setOpened(Date.now());
              setBefore([]);
              setAgain(again + 1);
            }}
          >
            Buscar os mais novos
          </button>
        }
      >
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
            <input
              type="search"
              value={text}
              placeholder="Caminho, endereço, programa ou código"
              onChange={({ target }) => setText(target.value)}
            />
          </label>
          <label>
            Endereço
            <select
              value={filter.host ?? ''}
              onChange={({ target }) => change({ host: target.value || null })}
            >
              <option value="">Todos</option>
              {Object.values(siteNames).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Quem
            <select
              value={filter.origin ?? ''}
              onChange={({ target }) => change({ origin: (target.value || null) as OriginKind | null })
              }
            >
              <option value="">Todos</option>
              {(['person', 'robot', 'attack'] as const).map((kind) => (
                <option key={kind} value={kind}>
                  {kinds[kind].more}
                </option>
              ))}
            </select>
          </label>
          <label>
            Período
            <select
              value={filter.at === null ? filter.minutes : 'moment'}
              onChange={({ target }) => {
                setOpened(Date.now());
                change({ minutes: globalThis.Number(target.value) });
              }}
            >
              {filter.at === null ? null : (
                <option value="moment">Perto de {moment(filter.at)}</option>
              )}
              {[
                [15, '15 min'],
                [60, '1 hora'],
                [1440, '24 horas'],
                [10_080, '7 dias'],
                [43_200, '30 dias'],
              ].map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Procurar</button>
        </form>
        {filter.network ? (
          <p className="row">
            <Chip tone="calm">Só {filter.network}</Chip>
            <button type="button" className="small" onClick={() => change({ network: null })}>
              Tirar
            </button>
          </p>
        ) : null}
        <div className="chips" role="group" aria-label="Por que não abriu a página">
          <button
            type="button"
            aria-pressed={filter.cause === null}
            onClick={() => change({ cause: null })}
          >
            Todos
          </button>
          <button
            type="button"
            aria-pressed={filter.cause === 'errors'}
            onClick={() => change({ cause: 'errors' })}
          >
            Sem página
          </button>
          {(found?.causes ?? []).map(({ cause, count }) => (
            <button
              key={cause}
              type="button"
              aria-pressed={filter.cause === cause}
              title={causes[cause].means}
              onClick={() => change({ cause })}
            >
              {causes[cause].name} <strong>{whole(count)}</strong>
            </button>
          ))}
        </div>
        {filter.cause !== null && filter.cause !== 'errors' ? (
          <p className="hint">{causes[filter.cause].means}</p>
        ) : null}
        {problem ? <Empty>{problem}</Empty> : null}
        {found?.rows.length === 0 ? <Empty>Nenhum pedido assim neste período.</Empty> : null}
        <div className="scroll" aria-busy={busy}>
          {found && found.rows.length > 0 ? (
            <table className="requests">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Pedido</th>
                  <th>Resultado</th>
                  <th>Tempo</th>
                  <th>Origem</th>
                </tr>
              </thead>
              <tbody>
                {found.rows.map((each) => (
                  <tr key={each.id}>
                    <td>{exact(each.at)}</td>
                    <td>
                      <button type="button" className="link breakable" onClick={() => setRow(each)}>
                        {each.method} {each.path}
                      </button>
                      <span className="subtle">{each.host}</span>
                    </td>
                    <td>
                      <Chip tone={causes[each.cause].tone}>
                        {each.status} {causes[each.cause].name}
                      </Chip>
                    </td>
                    <td>{speed(each.ms)}</td>
                    <td>
                      <button
                        type="button"
                        className="link"
                        onClick={() => setOrigin(each.network)}
                      >
                        {each.address}
                      </button>
                      <span className="subtle">
                        {each.kind === null ? 'Sem classificação histórica' : kinds[each.kind].name}, {countryOf(each.country)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
        <div className="row end">
          <span className="subtle">{found ? many(found.total, 'pedido', 'pedidos') : ''}</span>
          <button
            type="button"
            className="quiet"
            disabled={before.length === 0}
            onClick={() => setBefore(before.slice(0, -1))}
          >
            Mais novos
          </button>
          <button
            type="button"
            className="quiet"
            disabled={!found?.more}
            onClick={() => setBefore([...before, found!.rows.at(-1)!.id])}
          >
            Mais antigos
          </button>
        </div>
      </Card>
      {row ? (
        <RequestDetail
          row={row}
          onClose={() => setRow(null)}
          onOrigin={() => {
            setOrigin(row.network);
            setRow(null);
          }}
        />
      ) : null}
      {origin ? (
        <Origin
          network={origin}
          onClose={() => setOrigin(null)}
          onFilter={() => {
            change({ ...all, network: origin, minutes: 43_200 });
            setOrigin(null);
          }}
        />
      ) : null}
    </>
  );
}
