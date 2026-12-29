import { useMemo, useState } from 'react';
import Summary from '../components/UI/summary.tsx';
import { useInvestigation } from '../components/UI/navigation.ts';
import type { ProcessDetail, ProcessRow } from '../../processes.ts';
import type { ServiceKey, UnitView } from '../../services.ts';
import { RangePicker, TimeChart, useRange } from '../chart.tsx';
import {
  useAsk, useLive, useNow, useSources,
} from '../live.ts';
import {
  ActionButton,
  Card,
  Chip,
  Empty,
  Loading,
  Number,
  Numbers,
  type ActionWords,
} from '../parts.tsx';
import {
  bytes, decimal, lasting, many, moment, percent, serviceNames, whole,
} from '../words.ts';
import { LogReader } from './logs.tsx';
import type { LogSource } from '../../log-sources.ts';
import CpuPanel from '../components/UI/cpu-panel.tsx';

const restart = (action: ActionWords['action'], name: string, does: string): ActionWords => ({
  action,
  name: 'Reiniciar',
  title: `Reiniciar ${name}?`,
  does,
  done: `${name}: reiniciado.`,
});
const actions: Partial<Record<ServiceKey, { on: ActionWords[]; off: ActionWords[] }>> = {
  api: {
    on: [
      {
        action: 'reload-api',
        name: 'Reiniciar',
        title: 'Reiniciar a API?',
        does: 'Entra uma instância nova antes de a antiga sair. Ninguém perde a conexão.',
        done: 'API reiniciada, sem derrubar conexões.',
      },
      {
        action: 'stop-api',
        name: 'Parar',
        title: 'Parar a API?',
        does: 'Ninguém entra na conta nem salva dados até você iniciar de novo. Um deploy também a inicia.',
        done: 'API parada.',
      },
    ],
    off: [
      {
        action: 'start-api',
        name: 'Iniciar',
        title: 'Iniciar a API?',
        does: 'Ela volta a atender em alguns segundos.',
        done: 'API iniciada.',
        quiet: false,
      },
    ],
  },
  site: {
    on: [
      {
        action: 'reload-site',
        name: 'Reiniciar',
        title: 'Reiniciar o site?',
        does: 'As páginas prontas continuam no ar durante a troca.',
        done: 'Site reiniciado, sem derrubar conexões.',
      },
      {
        action: 'stop-site',
        name: 'Parar',
        title: 'Parar o site?',
        does: 'As páginas prontas continuam abrindo. As que ainda não têm arquivo e os endereços antigos, sem idioma, dão erro. Nada novo é publicado, e um deploy não o inicia: só você.',
        done: 'Site parado.',
      },
    ],
    off: [
      {
        action: 'start-site',
        name: 'Iniciar',
        title: 'Iniciar o site?',
        does: 'Ele volta a gerar e atualizar as páginas.',
        done: 'Site iniciado.',
        quiet: false,
      },
    ],
  },
  nginx: {
    on: [
      {
        action: 'nginx-reload',
        name: 'Recarregar',
        title: 'Recarregar o nginx?',
        does: 'Ele lê os arquivos de novo, sem derrubar conexões.',
        done: 'nginx recarregado, sem derrubar conexões.',
      },
    ],
    off: [],
  },
  cache: {
    on: [
      restart(
        'restart-cache',
        'o Redis',
        'As respostas prontas somem e são feitas de novo. A API continua, um pouco mais lenta por instantes.',
      ),
    ],
    off: [],
  },
  mail: {
    on: [restart('restart-mail', 'o e-mail', 'As mensagens da fila continuam nela.')],
    off: [],
  },
  guard: {
    on: [restart('restart-guard', 'o fail2ban', 'Os endereços fechados continuam fechados.')],
    off: [],
  },
  data: {
    on: [restart('restart-data', 'o pg-view', 'Só a aba Dados para por alguns segundos.')],
    off: [],
  },
};
const logOf: Partial<Record<ServiceKey, LogSource>> = {
  api: 'api',
  site: 'site',
  database: 'database',
  nginx: 'nginx',
  cache: 'cache',
  mail: 'mail',
  guard: 'guard',
  firewall: 'system',
  panel: 'panel',
  agent: 'panel',
  outside: 'panel',
  data: 'data',
};

function Unit({ unit, onOpen }: { unit: UnitView; onOpen: () => void }) {
  const now = useNow();
  const on = unit.state === 'active';
  const words = actions[unit.key];
  return (
    <tr>
      <td>
        <button type="button" className="link" onClick={onOpen}>
          {serviceNames[unit.key]}
        </button>
        <span className="subtle">{unit.unit}</span>
      </td>
      <td>
        <Chip tone={on ? 'good' : 'bad'}>{on ? 'No ar' : 'Parado'}</Chip>
      </td>
      <td>{on && unit.since ? lasting(now - unit.since) : '—'}</td>
      <td>{percent(unit.cpuPercent, 1)}</td>
      <td>{bytes(unit.memoryBytes)}</td>
      <td>{bytes(unit.cacheBytes)}</td>
      <td>{unit.restarts}</td>
      <td>
        <div className="row">
          {(on ? words?.on : (words?.off ?? words?.on))?.map((each) => (
            <ActionButton key={each.action} words={each} />
          ))}
        </div>
      </td>
    </tr>
  );
}

const states: Readonly<Record<string, string>> = {
  R: 'trabalhando',
  S: 'esperando',
  D: 'esperando o disco',
  Z: 'terminou e ficou',
  T: 'pausado',
  I: 'livre',
};

function ProcessWindow({
  row,
  table,
  onClose,
  onOpen,
}: {
  row: ProcessRow;
  table: readonly ProcessRow[];
  onClose: () => void;
  onOpen: (pid: number) => void;
}) {
  const { value, problem } = useAsk<ProcessDetail>({
    kind: 'process', pid: row.pid, startedAt: row.startedAt,
  });
  const now = useNow();
  const fresh = table.find(({ pid, startedAt }) => pid === row.pid && startedAt === row.startedAt);
  const shown = fresh ?? row;
  const parent = table.find(({ pid }) => pid === row.parent);
  const children = table.filter((each) => each.parent === row.pid);
  const unit = Object.entries({
    'xnurse-api.service': 'api',
    'xnurse-site.service': 'site',
    'nginx.service': 'nginx',
    'redis-server.service': 'cache',
    'fail2ban.service': 'guard',
    'postgresql@16-main.service': 'database',
    'xnurse-pg-view.service': 'data',
    'xnurse-panel.service': 'panel',
    'xnurse-panel-agent.service': 'panel',
  } as Record<string, LogSource>).find(([name]) => name === row.unit)?.[1];
  return (
    <Summary wide title={`${shown.name} (${shown.pid})`} onClose={onClose}>
      <div className="stack">
        {fresh ? null : (
          <p className="hint">Este processo já terminou. Os números são os últimos.</p>
        )}
        <p>
          <code className="breakable">{shown.command || shown.name}</code>
        </p>
        <Numbers>
          <Number label="Processador" value={percent(shown.cpuPercent, 1)} note="de um núcleo" />
          <Number
            label="Memória"
            value={bytes(shown.memoryBytes)}
            note={value?.ownBytes ? `${bytes(value.ownBytes)} só dele` : undefined}
          />
          <Number
            label="No ar há"
            value={lasting(now - shown.startedAt)}
            note={moment(shown.startedAt)}
          />
          <Number
            label="Estado"
            value={states[shown.state] ?? shown.state}
            note={many(shown.threads, 'linha de execução', 'linhas de execução')}
          />
          <Number label="Usuário" value={shown.user} />
          <Number label="Serviço" value={shown.unit ?? 'Nenhum'} />
          <Number label="Leu do disco" value={bytes(value?.readBytes)} />
          <Number label="Gravou no disco" value={bytes(value?.writeBytes)} />
          <Number
            label="Arquivos abertos"
            value={value ? whole(value.open.count) : '—'}
            note={value?.open.most ? `de ${whole(value.open.most)}` : undefined}
          />
        </Numbers>
        {problem ? <Empty>{problem}</Empty> : null}
        <div className="row">
          {parent ? (
            <button type="button" className="quiet" onClick={() => onOpen(parent.pid)}>
              Quem iniciou: {parent.name}
            </button>
          ) : null}
          {children.map((each) => (
            <button key={each.pid} type="button" className="quiet" onClick={() => onOpen(each.pid)}>
              Iniciou: {each.name} {each.pid}
            </button>
          ))}
        </div>
        <details>
          <summary>Conexões ({value?.connections.length ?? 0})</summary>
          <div className="scroll" role="region" aria-label="Conexões do processo" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Aqui</th>
                  <th>Do outro lado</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {value?.connections.map((each, index) => (
                  <tr key={`${each.local}${each.remote}${index}`}>
                    <td>{each.protocol}</td>
                    <td>{each.local}</td>
                    <td>{each.remote}</td>
                    <td>{each.state}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <details>
          <summary>Arquivos ({value?.open.files.length ?? 0})</summary>
          <ul className="plain">
            {value?.open.files.map((file) => (
              <li key={file} className="breakable">
                <code>{file}</code>
              </li>
            ))}
          </ul>
        </details>
        {unit ? (
          <details>
            <summary>Log do serviço</summary>
            <LogReader first={unit} only />
          </details>
        ) : null}
        <p className="subtle">
          As variáveis de ambiente nunca aparecem aqui, porque guardam senhas.
        </p>
      </div>
    </Summary>
  );
}

type Order = 'cpuPercent' | 'memoryBytes' | 'startedAt';

function Tree({ rows, onOpen }: { rows: readonly ProcessRow[]; onOpen: (pid: number) => void }) {
  const [find, setFind] = useState('');
  const [order, setOrder] = useState<Order>('memoryBytes');
  const [tree, setTree] = useState(true);
  const [kernel, setKernel] = useState(false);
  const wanted = find.trim().toLowerCase();
  const shown = useMemo(() => {
    const visible = rows.filter(
      (row) => (kernel || !row.kernel)
        && (wanted === ''
          || `${row.pid} ${row.name} ${row.command} ${row.user} ${row.unit ?? ''}`
            .toLowerCase()
            .includes(wanted)),
    );
    const sorted = [...visible].sort((one, other) => other[order] - one[order]);
    if (!tree || wanted !== '') {
      return sorted.map((row) => ({ row, depth: 0 }));
    }
    const known = new Set(visible.map(({ pid }) => pid));
    const children = Map.groupBy(sorted, (row) => (known.has(row.parent) ? row.parent : 0));
    const walk = (parent: number, depth: number): { row: ProcessRow; depth: number }[] => (
      (children.get(parent) ?? []).flatMap((row) => [{ row, depth }, ...walk(row.pid, depth + 1)]));
    return walk(0, 0);
  }, [rows, wanted, order, tree, kernel]);
  const most = Math.max(...rows.map(({ memoryBytes }) => memoryBytes), 1);
  const heading = (key: Order, name: string) => (
    <th aria-sort={order === key ? 'descending' : 'none'}>
      <button type="button" onClick={() => setOrder(key)}>
        {name}
      </button>
    </th>
  );
  return (
    <Card title={`Processos (${shown.length})`} wide>
      <div className="filters" role="search">
        <label>
          Procurar processo
          <input
            type="search"
            value={find}
            placeholder="Nome, número, usuário ou serviço"
            onChange={({ target }) => setFind(target.value)}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={tree}
            onChange={({ target }) => setTree(target.checked)}
          />
          Quem iniciou quem
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={kernel}
            onChange={({ target }) => setKernel(target.checked)}
          />
          Mostrar os do Linux
        </label>
      </div>
      <div className="scroll tall">
        <table id="processes">
          <thead>
            <tr>
              <th>Processo</th>
              {heading('cpuPercent', 'CPU')}
              {heading('memoryBytes', 'Memória')}
              {heading('startedAt', 'Início')}
              <th>Usuário</th>
              <th>Serviço</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ row, depth }) => (
              <tr key={row.pid}>
                <td style={{ paddingLeft: 8 + depth * 18 }}>
                  <button type="button" className="link" onClick={() => onOpen(row.pid)}>
                    {row.name}
                  </button>{' '}
                  <span className="subtle">{row.pid}</span>
                  <span className="subtle cut">{row.command}</span>
                </td>
                <td>{percent(row.cpuPercent, 1)}</td>
                <td>
                  <span className="mini">
                    <i style={{ width: `${(row.memoryBytes / most) * 100}%` }} />
                  </span>
                  {bytes(row.memoryBytes)}
                </td>
                <td>{moment(row.startedAt)}</td>
                <td>{row.user}</td>
                <td>{row.unit?.replace('.service', '') ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 ? <Empty>Nenhum processo assim.</Empty> : null}
    </Card>
  );
}

export default function Server() {
  const {
    host, units, table, processes,
  } = useLive('host', 'units', 'table', 'processes');
  const [range, setRange] = useRange();
  const sources = useSources();
  const investigation = useInvestigation();
  const processTarget = investigation.target?.kind === 'process' ? investigation.target : null;
  const serviceKey = investigation.target?.kind === 'service' ? investigation.target.service : null;
  const measure = investigation.target?.kind === 'host' && investigation.target.screen === 'servidor'
    ? investigation.target.measure : null;
  const rows = table ?? [];
  const open = processTarget ? rows.find((row) => row.pid === processTarget.pid
    && row.startedAt === processTarget.startedAt) : null;
  const service = units?.find((unit) => unit.key === serviceKey);
  const find = (pid: number) => {
    const row = rows.find((each) => each.pid === pid);
    if (row) {
      investigation.open({
        screen: 'servidor', kind: 'process', pid: row.pid, startedAt: row.startedAt,
      });
    }
  };
  return (
    <>
      <Card title="Serviços" wide>
        <div className="scroll" role="region" aria-label="Tabela de serviços" tabIndex={0}>
          <table id="services">
            <thead>
              <tr>
                <th>Serviço</th>
                <th>Estado</th>
                <th>No ar há</th>
                <th>CPU</th>
                <th>Memória do programa</th>
                <th>Cache de arquivos</th>
                <th>Reinícios</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {units?.map((unit) => (
                <Unit key={unit.key} unit={unit} onOpen={() => investigation.open({
                  screen: 'servidor', kind: 'service', service: unit.key,
                })} />
              ))}
            </tbody>
          </table>
        </div>
        <p className="subtle">
          Memória do programa é o que o serviço ocupa de verdade. Cache de arquivos é o que o Linux
          guarda para abrir mais rápido, e devolve sozinho quando alguém precisa.
        </p>
        {!units ? <Empty>Os serviços estão sem leitura. Os recursos e processos continuam abaixo.</Empty> : null}
      </Card>
      {host ? <><CpuPanel cpus={host.cpus} average={host.cpuPercent} range={range} />
      <Card title="Uso" wide tools={<RangePicker value={range} onChange={setRange} />}>
        <Numbers>
          <Number
            label="Fila de trabalho"
            value={decimal(host.load[0] ?? 0, 2)}
            note={`${host.cpus?.filter(({ endedAt }) => endedAt === null).length ?? host.perCore.length} CPUs lógicas disponíveis`}
          />
          <Number
            label="Memória dos programas"
            value={bytes(host.memory.usedBytes)}
            note={`de ${bytes(host.memory.totalBytes)}`}
          />
          <Number
            label="Cache de arquivos"
            value={bytes(host.memory.cacheBytes)}
            note="Livre para quem precisar"
          />
          <Number
            label="Recebendo"
            value={host.network ? `${bytes(host.network.inPerSecond)}/s` : '—'}
          />
          <Number
            label="Enviando"
            value={host.network ? `${bytes(host.network.outPerSecond)}/s` : '—'}
          />
          <Number
            label="Instâncias do produto"
            value={processes?.filter(({ status }) => status === 'online').length ?? '—'}
          />
        </Numbers>
        <div className="charts">
          <TimeChart
            title="Memória do programa, por serviço"
            range={range}
            format={bytes}
            series={[
              { key: 'unit.api.own', name: 'API' },
              { key: 'unit.site.own', name: 'Site' },
              { key: 'unit.database.own', name: 'PostgreSQL' },
              { key: 'unit.cache.own', name: 'Redis' },
            ]}
          />
          <TimeChart
            title="Rede por segundo"
            range={range}
            format={bytes}
            series={[
              { key: 'net.out', name: 'Enviado' },
              { key: 'net.in', name: 'Recebido' },
            ]}
          />
          <TimeChart
            title="Processador por serviço"
            range={range}
            format={(value) => `${decimal(value)}%`}
            series={[
              { key: 'unit.api.cpu', name: 'API' },
              { key: 'unit.site.cpu', name: 'Site' },
              { key: 'unit.database.cpu', name: 'PostgreSQL' },
              { key: 'unit.cache.cpu', name: 'Redis' },
            ]}
          />
        </div>
      </Card>
      </> : <Card title="Uso" wide><Empty>Os recursos do servidor estão sem leitura.
        Os serviços e processos continuam disponíveis.</Empty></Card>}
      {table ? <Tree rows={rows} onOpen={find} /> : <Card title="Processos" wide>
        <Empty>A lista de processos está sem leitura. As outras fontes continuam disponíveis.</Empty>
      </Card>}
      {open ? (
        <ProcessWindow
          key={open.pid}
          row={open}
          table={rows}
          onClose={investigation.close}
          onOpen={find}
        />
      ) : null}
      {service ? (
        <Summary wide title={serviceNames[service.key]!} onClose={investigation.close}>
          <Numbers>
            <Number label="Unidade" value={service.unit} />
            <Number label="Estado" value={service.state} />
            <Number label="Reinícios" value={whole(service.restarts)} />
            <Number label="Processo" value={service.pid || 'Sem processo ativo'} />
          </Numbers>
          <div className="charts">
            <TimeChart
              title="Processador"
              range={range}
              format={(value) => `${decimal(value)}%`}
              series={[{ key: `unit.${service.key}.cpu`, name: 'Processador' }]}
            />
            <TimeChart
              title="Memória"
              range={range}
              format={bytes}
              series={[
                { key: `unit.${service.key}.own`, name: 'Memória do programa' },
                { key: `unit.${service.key}.files`, name: 'Cache de arquivos' },
              ]}
            />
          </div>
          <LogReader first={logOf[service.key] ?? 'system'} only />
        </Summary>
      ) : null}
      {processTarget && !open ? <Summary title={`Processo ${processTarget.pid}`} onClose={investigation.close}>
        <Empty>{processTarget.startedAt === null
          ? 'Esta ocorrência não registrou o início do processo. Selecione um processo atual na tabela para conferir a identidade.'
          : 'Este processo terminou, a lista está sem leitura ou o número já pertence a outro processo. O painel preserva a identidade original.'}</Empty>
      </Summary> : null}
      {serviceKey && !service ? <Summary title={serviceNames[serviceKey] ?? 'Serviço'} onClose={investigation.close}>
        {!units && !sources.units ? <Loading />
          : <Empty>Este serviço não está na leitura atual. Confira o estado da fonte.</Empty>}
      </Summary> : null}
      {measure ? <Summary title={{
        cpu: 'Processador', memory: 'Memória', disk: 'Disco', network: 'Rede',
      }[measure]} onClose={investigation.close}>
        <RangePicker value={range} onChange={setRange} />
        <TimeChart title="Histórico do recurso" range={range}
          format={measure === 'network' ? bytes : (value) => `${decimal(value)}%`}
          series={measure === 'network' ? [{ key: 'net.in', name: 'Recebido' }, { key: 'net.out', name: 'Enviado' }]
            : [{ key: measure, name: { cpu: 'Processador', memory: 'Memória', disk: 'Disco' }[measure] }]} />
      </Summary> : null}
    </>
  );
}
