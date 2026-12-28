import type { UptimeView } from '../../history.ts';
import {
  RangePicker, TimeChart, UptimeBars, UptimeNumbers, useRange,
} from '../chart.tsx';
import { useLive, useNow } from '../live.ts';
import {
  appsOf, servicesOf, share, type ServiceCard,
} from '../states.ts';
import {
  Card, Chip, Loading, Meter,
} from '../parts.tsx';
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
    <article className="card service" aria-label={card.name}>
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
      <a className="more" href={`#${card.screen}`} aria-label={`Abrir ${card.name}`}>
        Abrir
      </a>
    </article>
  );
}

export default function Overview() {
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
  if (apps.length === 0 || services.length === 0 || !state.host) {
    return <Loading />;
  }
  const down = [...apps, ...services].filter(({ state: [, tone] }) => tone === 'bad');
  const waiting = (state.problems?.tickets ?? []).filter(
    (ticket) => ticket.present && ticket.state !== 'muted',
  );
  const { host } = state;
  const disk = host.disks[0]!;
  return (
    <>
      <section
        className="hero"
        aria-label="Agora"
        data-tone={(down.length > 0 && 'bad') || (waiting.length > 0 && 'warn') || 'good'}
      >
        <div>
          <h2>
            {(down.length > 0 && `${down.map(({ name }) => name).join(', ')}: precisa de você`)
              || (waiting.length > 0 && 'Tudo no ar, com pontos a corrigir')
              || 'Tudo no ar'}
          </h2>
          <p>{waiting.length === 0 ? 'Nenhum problema aberto.' : waiting[0]!.text}</p>
        </div>
        {waiting.length > 0 ? (
          <a className="button" href="#problemas">
            Ver {many(waiting.length, 'problema', 'problemas')}
          </a>
        ) : null}
      </section>
      <Card title="Uso do servidor" wide tools={<RangePicker value={range} onChange={setRange} />}>
        <div className="meters">
          <Meter
            label="Processador"
            percent={host.cpuPercent ?? 0}
            words={percent(host.cpuPercent)}
          />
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
        </div>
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
    </>
  );
}
