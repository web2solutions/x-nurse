import Summary from '../components/UI/summary.tsx';
import EvidenceLocation from '../../evidence.ts';
import { useInvestigation } from '../components/UI/navigation.ts';
import {
  Empty,
  Card, Chip, Meter,
} from '../parts.tsx';
import type { UptimeView } from '../../history.ts';
import {
  RangePicker, TimeChart, UptimeBars, UptimeNumbers, useRange,
} from '../chart.tsx';
import { Button, Card as KitCard, CardContent } from '../kit.ts';
import { useLive, useNow } from '../live.ts';
import {
  appsOf, servicesOf, share, type ServiceCard,
} from '../states.ts';
import {
  bytes, many, percent, whole,
} from '../words.ts';

function Service({
  card,
  view,
  now,
}: {
  card: ServiceCard;
  view: UptimeView | null | undefined;
  now: number;
}) {
  return (
    <article aria-label={card.name}>
      <KitCard className="h-full"><CardContent className="service">
      <header className="card-head">
        <h3>{card.name}</h3>
        <Chip tone={card.state[1]}>{card.state[0]}</Chip>
      </header>
      <p className="subtle">{card.what}</p>
      {card.address ? (
        <a href={card.address} target="_blank" rel="noopener">
          {card.address.replace('https://', '').replace(/\/$/u, '')}
        </a>
      ) : null}
      {card.lines.map((words) => (
        <p key={words}>{words}</p>
      ))}
      {card.errors ? (
        <a className="count" href={`#acessos?causa=errors&host=${card.errors.host}&tempo=15`}>
          {many(card.errors.count, 'pedido sem página', 'pedidos sem página')}: ver cada um
        </a>
      ) : null}
      {view ? (
        <>
          <UptimeBars view={view} name={card.name} />
          <UptimeNumbers view={view} now={now} />
        </>
      ) : null}
      <a className="more" href={card.target ? EvidenceLocation.href(card.target) : `#${card.screen}`} aria-label={`Abrir ${card.name}`}>
        Abrir
      </a>
      </CardContent></KitCard>
    </article>
  );
}

export default function Overview() {
  const investigation = useInvestigation();
  const selectedPath = investigation.target?.kind === 'page' ? investigation.target.path : null;
  const state = useLive(
    'host',
    'nginx',
    'uptime',
    'release',
    'processes',
    'services',
    'database',
    'cache',
    'pages',
    'backup',
    'jobs',
    'mailWaiting',
    'problems',
  );
  const now = useNow();
  const [range, setRange] = useRange();
  const apps = appsOf(state, now);
  const services = servicesOf(state, now);
  const down = [...apps, ...services].filter(({ state: [, tone] }) => tone === 'bad');
  const partial = [...apps, ...services].some(({ state: [label] }) => label === 'Sem leitura');
  const waiting = (state.problems?.tickets ?? []).filter(
    (ticket) => ticket.present && ticket.state !== 'muted',
  );
  const { host } = state;
  const disk = host?.disks[0];
  const waitingNote = waiting.length === 0 ? 'Nenhum problema aberto.' : waiting[0]!.text;
  return (
    <>
      <section
        className="hero"
        aria-label="Agora"
        data-tone={(down.length > 0 && 'bad') || ((waiting.length > 0 || partial) && 'warn') || 'good'}
      >
        <div>
          <h2>
            {(down.length > 0 && `${down.map(({ name }) => name).join(', ')}: precisa de você`)
              || (waiting.length > 0 && 'Tudo no ar, com pontos a corrigir')
              || (partial && 'Visão parcial: há fontes sem leitura')
              || 'Tudo no ar'}
          </h2>
          <p>{partial ? 'Os dados disponíveis continuam abaixo. Confira o estado das fontes.'
            : waitingNote}</p>
        </div>
        {waiting.length > 0 ? (
          <Button asChild>
            <a href="#problemas">Ver {many(waiting.length, 'problema', 'problemas')}</a>
          </Button>
        ) : null}
      </section>
      <Card title="Uso do servidor" wide tools={<RangePicker value={range} onChange={setRange} />}>
        {host && disk ? <div className="meters">
          {host.cpuPercent === null ? <div className="meter">
            <strong>Processador</strong><p className="subtle">Aguardando duas leituras válidas.</p>
          </div> : <Meter
            label="Processador"
            percent={host.cpuPercent}
            words={percent(host.cpuPercent)}
          />}
          <Meter
            label="Memória"
            percent={share(host.memory.usedBytes, host.memory.totalBytes)}
            words={`${bytes(host.memory.usedBytes)} de ${bytes(host.memory.totalBytes)}`}
          />
          <Meter
            label="Disco"
            percent={share(disk.usedBytes, disk.totalBytes)}
            words={`${bytes(disk.usedBytes)} de ${bytes(disk.totalBytes)}`}
          />
        </div> : <Empty>Os recursos do servidor estão sem leitura. As outras fontes continuam disponíveis.</Empty>}
        <div className="charts">
          <TimeChart
            title="Processador, memória e disco"
            range={range}
            top={100}
            format={(value) => `${Math.round(value)}%`}
            series={[
              { key: 'cpu', name: 'Processador' },
              { key: 'memory', name: 'Memória' },
              { key: 'disk', name: 'Disco' },
            ]}
          />
          <TimeChart
            title="Pedidos por minuto"
            range={range}
            format={whole}
            series={[
              { key: 'asked.all', name: 'Todos' },
              { key: 'asked.errors', name: 'Sem página' },
            ]}
            onOpen={{
              name: 'Clique para ver os pedidos',
              go: (at) => {
                window.location.hash = `acessos?em=${at}`;
              },
            }}
          />
        </div>
      </Card>
      <h2 className="group">Abertos ao público</h2>
      <div className="cards">
        {apps.length === 0 ? <Empty>Os endereços estão sem leitura do nginx.</Empty> : null}
        {apps.map((card) => (
          <Service key={card.key} card={card} view={state.uptime?.[card.key]} now={now} />
        ))}
      </div>
      <h2 className="group">Por trás</h2>
      <div className="cards">
        {services.map((card) => (
          <Service key={card.key} card={card} view={state.uptime?.[card.key]} now={now} />
        ))}
      </div>
      {selectedPath ? <Summary title={selectedPath} onClose={investigation.close}>
        {state.pages?.failures.some((page) => page.path === selectedPath)
          ? <ul className="lines">{state.pages.failures.filter((page) => page.path === selectedPath).map((page) => <li key={page.path}><strong>{page.path}</strong><span>{page.reason}</span></li>)}</ul>
          : <Empty>Não há falha ativa desta página na leitura atual.
            A ocorrência original permanece em Problemas.</Empty>}
      </Summary> : null}
    </>
  );
}
