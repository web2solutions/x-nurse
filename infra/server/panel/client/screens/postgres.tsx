import { useMemo, useState } from 'react';
import { hierarchy, treemap } from 'd3-hierarchy';
import type { PlanView } from '../../plans.ts';
import type { QueryView, TableView } from '../../views.ts';
import Summary from '../components/UI/summary.tsx';
import { useInvestigation } from '../components/UI/navigation.ts';
import { reasonOf } from '../../advice.ts';
import { RangePicker, TimeChart, useRange } from '../chart.tsx';
import { useAsk, useLive, useNow } from '../live.ts';
import {
  ActionButton, Card, Chip, Empty, Loading, Number, Numbers,
} from '../parts.tsx';
import {
  bytes, decimal, lasting, many, moment, percent, speed, whole,
} from '../words.ts';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../kit.ts';
import { Choice } from '../components/UI/controls.tsx';

/** The size of each table, as an area. The table below has the same numbers. */
function Sizes({ tables }: { tables: readonly TableView[] }) {
  const [chosen, setChosen] = useState<TableView | null>(null);
  const places = useMemo(() => {
    const root = hierarchy<{ children?: readonly TableView[] } | TableView>({
      children: tables,
    }).sum((each) => ('bytes' in each ? each.bytes : 0));
    return treemap<{ children?: readonly TableView[] } | TableView>()
      .size([100, 100])
      .paddingInner(0.4)(root)
      .leaves();
  }, [tables]);
  const shown = chosen ?? tables[0];
  return (
    <>
      <div className="sizes">
        {places.map((leaf) => {
          const table = leaf.data as TableView;
          return (
            <button
              key={table.name}
              type="button"
              aria-label={`${table.name}: ${bytes(table.bytes)}`}
              aria-pressed={shown?.name === table.name}
              style={{
                left: `${leaf.x0}%`,
                top: `${leaf.y0}%`,
                width: `${leaf.x1 - leaf.x0}%`,
                height: `${leaf.y1 - leaf.y0}%`,
              }}
              onPointerEnter={() => setChosen(table)}
              onFocus={() => setChosen(table)}
              onClick={() => setChosen(table)}
            >
              {leaf.x1 - leaf.x0 > 18 && leaf.y1 - leaf.y0 > 16 ? <span>{table.name}</span> : null}
            </button>
          );
        })}
      </div>
      {shown ? (
        <p>
          <strong>{shown.name}</strong>: {bytes(shown.bytes)}, {many(shown.rows, 'linha', 'linhas')}
          , {whole(shown.dead)} apagadas à espera de limpeza
          {shown.cleanedAt ? `, limpa em ${moment(shown.cleanedAt)}` : ''}.
        </p>
      ) : null}
    </>
  );
}

function Query({ query, onClose }: { query: QueryView; onClose: () => void }) {
  const { value: plan, problem, busy } = useAsk<PlanView>({ kind: 'plan', id: query.id });
  const first = reasonOf(query);
  const { text, fix } = plan ?? first;
  return (
    <Summary title={`${query.verb} ${query.tables.join(', ') || 'o banco'}`} onClose={onClose}>
      <div className="stack">
        <div className="cause">
          <p>
            <strong>Por que é lenta.</strong> {busy ? 'Perguntando ao PostgreSQL…' : text}
          </p>
          <p>
            <strong>Como corrigir.</strong> {busy ? '—' : fix}
          </p>
        </div>
        {problem ? (
          <p className="subtle">{problem} A explicação acima vem só das medidas.</p>
        ) : null}
        <Numbers>
          <Number
            label="Cada vez"
            value={speed(query.meanMs)}
            note={`a pior levou ${speed(query.maxMs)}`}
          />
          <Number label="Vezes" value={whole(query.calls)} />
          <Number label="Do tempo do banco" value={percent(query.sharePercent)} />
          <Number
            label="Traz"
            value={many(query.rowsEach, 'linha', 'linhas')}
            note={`lendo ${bytes(query.blocksEach * 8192)}`}
          />
        </Numbers>
        {plan ? (
          <section>
            <h3>O caminho que o PostgreSQL escolheu</h3>
            <ol className="plan">
              {plan.steps.map((step, index) => (
                <li key={`${step.words}${index}`} style={{ marginLeft: step.depth * 16 }}>
                  <span className="mini">
                    <i
                      data-tone={step.sharePercent >= 40 ? 'warn' : 'calm'}
                      style={{ width: `${step.sharePercent}%` }}
                    />
                  </span>
                  <strong>{step.words}</strong> {step.detail}{' '}
                  <span className="subtle">
                    {many(step.rows, 'linha', 'linhas')}, {percent(step.sharePercent)} do custo
                  </span>
                </li>
              ))}
            </ol>
            <p className="subtle">É uma previsão: nada foi executado de novo.</p>
          </section>
        ) : null}
        <details>
          <summary>Ver a consulta</summary>
          <pre className="whole">{query.text}</pre>
        </details>
      </div>
    </Summary>
  );
}

function QueryInvestigation({ id, onClose }: { id: string; onClose: () => void }) {
  const { value, problem, busy } = useAsk<QueryView>({ kind: 'query', id });
  return value ? <Query query={value} onClose={onClose} /> : <Summary title={`Consulta ${id}`} onClose={onClose}>{problem ? <Empty>{problem}</Empty> : null}{busy ? <Loading /> : null}{!busy && !problem ? <Empty>Esta consulta não está mais nas estatísticas retidas do PostgreSQL.</Empty> : null}</Summary>;
}

export default function Postgres() {
  const { database, backups } = useLive('database', 'backups');
  const now = useNow();
  const [range, setRange] = useRange();
  const investigation = useInvestigation();
  const queryId = investigation.target?.kind === 'query' ? investigation.target.id : null;
  const slow = database?.queries?.slow ?? [];
  const used = database
    ? database.connections.active + database.connections.idle + database.connections.held
    : 0;
  const latest = backups?.[0];
  const backupTone = () => {
    if (backups === undefined) return 'warn';
    return latest && now - latest.at < 2 * 86_400_000 ? 'good' : 'bad';
  };
  const backupLabel = () => {
    if (backups === undefined) return 'Sem leitura';
    return latest ? `Última há ${lasting(now - latest.at)}` : 'Nenhuma';
  };
  return (
    <>
      {database === undefined ? <Card title="PostgreSQL" wide>
        <Empty>As métricas do PostgreSQL estão sem leitura. As cópias continuam disponíveis abaixo.</Empty>
      </Card> : null}
      {database === null ? (
        <Card title="PostgreSQL" wide chip={<Chip tone="bad">Não responde</Chip>}>
          <p>
            Sem ele ninguém entra na conta. O site continua com as páginas prontas. Veja o log em
            Servidor.
          </p>
        </Card>
      ) : null}
      {database ? (
        <>
          <Card
            title={`PostgreSQL ${database.version}`}
            wide
            chip={<Chip tone="good">No ar há {lasting(now - database.startedAt)}</Chip>}
            tools={<RangePicker value={range} onChange={setRange} />}
          >
            <Numbers>
              <Number
                label="Conexões"
                value={`${used} de ${database.connections.most}`}
                note={`${database.connections.active} trabalhando agora`}
              />
              <Number
                label="Leituras da memória"
                value={percent(database.cachePercent, 1)}
                note="O resto veio do disco"
              />
              <Number
                label="Transações"
                value={
                  database.commitsPerSecond === null
                    ? '—'
                    : `${decimal(database.commitsPerSecond)} por s`
                }
                note={
                  database.rollbacksPerSecond
                    ? `${decimal(database.rollbacksPerSecond)} desfeitas`
                    : 'Nenhuma desfeita'
                }
              />
              <Number
                label="Tamanho"
                value={bytes(database.sizeBytes)}
                note={`mais ${bytes(database.walBytes)} de registro`}
              />
              <Number
                label="Esperando outra gravação"
                value={database.blocked}
                note={
                  database.longestSeconds > 0
                    ? `A mais longa roda há ${database.longestSeconds} s`
                    : 'Nenhuma consulta longa'
                }
              />
            </Numbers>
            <div className="charts">
              <TimeChart
                title="Conexões"
                range={range}
                format={whole}
                series={[
                  { key: 'database.connections', name: 'Abertas' },
                  { key: 'database.active', name: 'Trabalhando' },
                ]}
              />
              <TimeChart
                title="Transações por segundo"
                range={range}
                format={(value) => decimal(value)}
                series={[{ key: 'database.commits', name: 'Transações' }]}
              />
            </div>
          </Card>
          <Card
            title="Consultas lentas"
            wide
            chip={
              <Chip tone={slow.length > 0 ? 'warn' : 'good'}>
                {slow.length > 0 ? slow.length : 'Nenhuma'}
              </Chip>
            }
            tools={
              <ActionButton
                words={{
                  action: 'queries-reset',
                  name: 'Medir de novo',
                  title: 'Começar a medição de novo?',
                  does: 'Zera as contagens de todas as consultas. Use depois de uma correção.',
                  done: 'A medição das consultas começou de novo.',
                }}
              />
            }
          >
            {slow.length === 0 ? (
              <Empty>
                Nenhuma entre {whole(database.queries?.seen ?? 0)} consultas medidas
                {database.queries ? ` desde ${moment(database.queries.since)}` : ''}.
              </Empty>
            ) : (
              <ul className="lines">
                {slow.map((query) => (
                  <li key={query.id}>
                    <Choice type="button" onClick={() => investigation.open({ screen: 'postgresql', kind: 'query', id: query.id })}>
                      <strong>
                        {query.verb} {query.tables.join(', ') || 'o banco'}
                      </strong>
                      <span>
                        {speed(query.meanMs)} cada vez, {many(query.calls, 'vez', 'vezes')}
                      </span>
                      <span className="subtle">Ver a causa e a correção</span>
                    </Choice>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="cards two">
            <Card title="Maiores tabelas">
              <Sizes tables={database.tables} />
            </Card>
          </div>
        </>
      ) : null}
      <Card
        title="Cópias do banco"
        wide
        chip={
          <Chip tone={backupTone()}>
            {backupLabel()}
          </Chip>
        }
        tools={
          <ActionButton
            words={{
              action: 'backup',
              name: 'Fazer cópia agora',
              title: 'Fazer uma cópia agora?',
              does: 'Leva alguns segundos e não para o produto. A cópia é cifrada antes de ir para o disco.',
              done: 'Cópia do banco feita.',
              quiet: false,
            }}
            disabled={!database}
          />
        }
      >
        {backups === undefined ? <Empty>As cópias estão sem leitura.
          As métricas do banco continuam disponíveis.</Empty> : null}
        {backups?.length === 0 ? (
          <Empty>Ainda não há cópia. Todo dia às 3h uma é feita sozinha.</Empty>
        ) : null}
        {backups && backups.length > 0 ? (
          <div className="scroll">
            <Table id="backups">
              <TableHeader>
                <TableRow>
                  <TableHead>Quando</TableHead>
                  <TableHead>Tamanho</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {backups.map((each) => (
                  <TableRow key={each.at}>
                    <TableCell>{moment(each.at)}</TableCell>
                    <TableCell>{bytes(each.bytes)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </Card>
      {queryId ? <QueryInvestigation key={queryId} id={queryId} onClose={investigation.close} /> : null}
      {investigation.target?.kind === 'backup' ? <Summary title="Cópias do banco" onClose={investigation.close}>
        {backups === undefined ? <Empty>A fonte de cópias está sem leitura.</Empty> : null}
        {backups?.length === 0 ? <Empty>Nenhuma cópia retida disponível.</Empty> : null}
        {backups ? <ul className="lines">{backups.map((copy) => <li key={copy.at}><span>{moment(copy.at)}</span><strong>{bytes(copy.bytes)}</strong></li>)}</ul> : null}
      </Summary> : null}
    </>
  );
}
