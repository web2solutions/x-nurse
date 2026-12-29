import { useState } from 'react';
import Summary from '../components/UI/summary.tsx';
import { useInvestigation } from '../components/UI/navigation.ts';
import { loadProblems } from '../../advice.ts';
import type { Snapshot } from '../../metrics.ts';
import { mostVisitors, stepSeconds, type LoadSize } from '../../load-sizes.ts';
import type { CiJob, CiRun, CiView } from '../../outside.ts';
import type { LoadEnd, LoadRun, LoadStep } from '../../views.ts';
import { useAsk, useLive, useNow } from '../live.ts';
import {
  ActionButton,
  Card,
  Chip,
  Confirm,
  Empty,
  Loading,
  Number,
  Numbers,
  Tabs,
} from '../parts.tsx';
import {
  decimal, lasting, moment, percent, speed, whole, type Tone,
} from '../words.ts';
import {
  Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../kit.ts';
import { Choice, TextButton } from '../components/UI/controls.tsx';

const ends: Readonly<Record<LoadEnd, readonly [string, Tone]>> = {
  done: ['Aguentou tudo', 'good'],
  limit: ['Achou o limite', 'warn'],
  stopped: ['Parado por você', 'warn'],
  busy: ['Não começou', 'warn'],
  broken: ['Interrompido', 'bad'],
};
const ci: Readonly<Record<CiRun['state'], readonly [string, Tone]>> = {
  waiting: ['Na fila', 'calm'],
  running: ['Rodando', 'warn'],
  good: ['Passou', 'good'],
  bad: ['Falhou', 'bad'],
  cancelled: ['Cancelado', 'calm'],
};
const pace = ({ requests, seconds }: LoadStep) => (seconds > 0 ? requests / seconds : 0);

/** A bar for each step: its height is the time of nineteen in twenty answers. */
function Steps({ run }: { run: LoadRun }) {
  const most = Math.max(...run.steps.map(({ slowMs }) => slowMs), 1000);
  return (
    <ol className="ladder" aria-label="Degraus do teste">
      {run.steps.map((step) => (
        <li
          key={step.visitors}
          title={`${step.visitors} visitantes: 95% em até ${speed(step.slowMs)}`}
        >
          <strong>{speed(step.slowMs)}</strong>
          <i
            data-tone={step.held ? 'good' : 'bad'}
            style={{ height: `${Math.max(2, (step.slowMs / most) * 120)}px` }}
          />
          <span>{whole(step.visitors)}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * 040/FR-014: a run of the CI, in the centre of the panel. GitHub lets nobody show its own page
 * inside another.
 */
export function CiWindow({
  view,
  onClose,
}: {
  view: CiView | undefined;
  onClose: () => void;
}) {
  const investigation = useInvestigation();
  const chosen = investigation.target?.kind === 'ci-run' ? investigation.target.id : null;
  const setChosen = (next: string | null) => {
    if (next === null) investigation.close();
    else investigation.open({ screen: 'carga', kind: 'ci-run', id: next });
  };
  const now = useNow();
  const {
    value: jobs,
    problem,
    busy,
  } = useAsk<CiJob[]>(chosen ? { kind: 'ci-run', id: chosen } : null, view?.at ?? 0);
  const run = view?.runs.find((each) => each.id === chosen);
  const fallbackTitle = chosen ? `Execução do CI ${chosen}` : 'Execuções do CI';
  let refreshNote = 'Os metadados do CI estão sem leitura. O detalhe usa o identificador desta execução.';
  if (view) {
    refreshNote = view.key ? 'Atualiza a cada 10 segundos.'
      : 'Sem a chave do GitHub, atualiza a cada 2 minutos e meio, que é o limite dele.';
  }
  return (
    <Summary title={run?.name ?? fallbackTitle} onClose={onClose}>
      {!chosen ? (
        <>
          {view?.problem ? <Empty>{view.problem}</Empty> : null}
          {!view ? <Empty>A lista do CI está sem leitura.</Empty> : null}
          <ul className="lines">
            {view?.runs.map((each) => (
              <li key={each.id}>
                <Choice type="button" onClick={() => setChosen(each.id)}>
                  <strong>{each.name}</strong>
                  <Chip tone={ci[each.state][1]}>{ci[each.state][0]}</Chip>
                  <span>{each.title}</span>
                  <span className="subtle">
                    {each.branch}, {moment(each.at)}, {lasting((each.endedAt ?? now) - each.at)}
                  </span>
                </Choice>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="stack">
          <div className="row">
            <Button variant="outline" size="sm" type="button" onClick={() => setChosen(null)}>
              Todas as execuções
            </Button>
            {run ? <Chip tone={ci[run.state][1]}>{ci[run.state][0]}</Chip> : null}
            {run ? (
              <a href={run.url} target="_blank" rel="noopener">
                Abrir no GitHub
              </a>
            ) : null}
          </div>
          {run ? (
            <p>
              {run.title}
              <br />
              <span className="subtle">
                {run.branch}, começou em {moment(run.at)}, {lasting((run.endedAt ?? now) - run.at)}
              </span>
            </p>
          ) : null}
          {problem ? <Empty>{problem}</Empty> : null}
          {busy && !jobs ? <Loading /> : null}
          {jobs?.map((job) => (
            <details key={job.url} open={job.state === 'running' || job.state === 'bad'}>
              <summary>
                {job.name} <Chip tone={ci[job.state][1]}>{ci[job.state][0]}</Chip>
                {job.seconds === null ? '' : ` ${lasting(job.seconds * 1000)}`}
              </summary>
              <ol className="timeline">
                {job.steps.map((step, index) => (
                  <li key={`${step.name}${index}`}>
                    <Chip tone={ci[step.state][1]}>{ci[step.state][0]}</Chip>
                    <span>{step.name}</span>
                    <time>{step.seconds === null ? '' : lasting(step.seconds * 1000)}</time>
                  </li>
                ))}
              </ol>
            </details>
          ))}
        </div>
      )}
      <p className="subtle">
        {refreshNote}
      </p>
    </Summary>
  );
}

function Start({ onClose }: { onClose: (how: 'server' | 'ci' | null) => void }) {
  const { ci: view } = useLive('ci');
  const [how, setHow] = useState<'server' | 'ci'>('server');
  const [size, setSize] = useState<LoadSize>({ visitors: 40, seconds: 20 });
  const ready = view?.stress === true && view.key;
  const steps = Math.ceil(Math.log2(size.visitors / 5)) + 1;
  return (
    <Confirm
      title="Testar quantos visitantes o servidor aguenta"
      action={how === 'server' ? 'load-start' : 'ci-start'}
      settings={size}
      button="Começar"
      done={
        how === 'server'
          ? 'O teste começou.'
          : 'O GitHub recebeu o pedido. A execução aparece em instantes.'
      }
      onClose={(reply) => onClose(reply ? how : null)}
    >
      <p>
        Visitantes de mentira abrem o site, o app e a API de dentro do servidor. Começa com 5 e
        dobra a cada degrau. Para sozinho se as páginas ficarem lentas.
      </p>
      <h3>Até quantos ao mesmo tempo</h3>
      <Tabs
        label="Visitantes"
        value={String(size.visitors)}
        onChange={(value) => setSize({ ...size, visitors: globalThis.Number(value) })}
        options={mostVisitors.map((each) => ({ value: String(each), name: whole(each) }))}
      />
      <h3>Quanto dura cada degrau</h3>
      <Tabs
        label="Duração"
        value={String(size.seconds)}
        onChange={(value) => setSize({ ...size, seconds: globalThis.Number(value) })}
        options={stepSeconds.map((each) => ({ value: String(each), name: `${each} s` }))}
      />
      <p className="hint">
        Leva cerca de {lasting(steps * size.seconds * 1000)}. Quem visita agora pode sentir lentidão
        nos degraus altos.
      </p>
      <h3>Por onde começar</h3>
      <Tabs
        label="Por onde"
        value={how}
        onChange={setHow}
        options={[
          { value: 'server', name: 'Direto no servidor' },
          { value: 'ci', name: 'Pelo CI do GitHub' },
        ]}
      />
      {how === 'ci' && !ready ? (
        <p className="hint">
          {(!view && 'Perguntando ao GitHub…')
            || (!view?.stress
              && 'O teste ainda não está na main, e o GitHub só mostra o que está lá. Comece direto no servidor: o resultado é o mesmo.')
            || 'Falta a chave do GitHub neste servidor. Comece direto no servidor: o resultado é o mesmo.'}
        </p>
      ) : null}
    </Confirm>
  );
}

function LoadInvestigation({ at, onClose }:{ at:number;onClose:()=>void }) {
  const { value, problem, busy } = useAsk<LoadRun>({ kind: 'load-run', at });
  return <Summary title="Execução do teste de carga" onClose={onClose}>{problem ? <Empty>{problem}</Empty> : null}{!value && busy ? <Loading/> : null}{!value && !busy && !problem ? <Empty>Esta execução não está mais no histórico retido.</Empty> : null}{value ? <div className="stack">
<p>{moment(value.at)} · {whole(value.visitors)} visitantes · {value.seconds} s</p>
<Chip tone={value.end ? ends[value.end][1] : 'calm'}>{value.end ? ends[value.end][0] : 'Em andamento'}</Chip>
<Steps run={value}/>
<div className="scroll">
<Table>
<TableHeader>
<TableRow>
<TableHead>Visitantes</TableHead>
<TableHead>Pedidos/s</TableHead>
<TableHead>50% em até</TableHead>
<TableHead>95% em até</TableHead>
<TableHead>Falhas</TableHead>
<TableHead>CPU</TableHead>
<TableHead>Memória</TableHead>
</TableRow>
</TableHeader>
<TableBody>{value.steps.map((step) => <TableRow key={step.visitors}>
<TableCell>{whole(step.visitors)}</TableCell>
<TableCell>{decimal(pace(step))}</TableCell>
<TableCell>{speed(step.halfMs)}</TableCell>
<TableCell>{speed(step.slowMs)}</TableCell>
<TableCell>{whole(step.failed)}</TableCell>
<TableCell>{percent(step.cpuPercent)}</TableCell>
<TableCell>{percent(step.memoryPercent)}</TableCell>
</TableRow>)}</TableBody>
</Table>
</div>
</div> : null}</Summary>;
}

export default function Load() {
  const { load, ci: view } = useLive('load', 'ci');
  const investigation = useInvestigation();
  const selected = investigation.target?.kind === 'load' ? investigation.target.at : null;
  const [starting, setStarting] = useState(false);
  const [open, setOpen] = useState<{ id: string | null } | null>(() => (investigation.target?.kind === 'ci-run' ? { id: investigation.target.id } : null));
  const run = load?.now ?? load?.history[0] ?? null;
  const [problem] = load ? loadProblems({ load } as Snapshot) : [];
  const held = run?.steps.filter((step) => step.held).at(-1);
  const step = run?.steps.at(-1);
  const [word, tone] = (load?.now && ['Em andamento', 'warn' as Tone])
    || (run?.end && ends[run.end]) || ['Nenhum teste', 'calm' as Tone];
  return (
    <>
      <Card
        title="Quantos visitantes aguenta"
        wide
        chip={<Chip tone={tone as Tone}>{word}</Chip>}
        tools={
          load?.now ? (
            <ActionButton
              words={{
                action: 'load-stop',
                name: 'Parar o teste',
                title: 'Parar o teste?',
                does: 'Os degraus já feitos continuam guardados.',
                done: 'Teste de carga parado.',
              }}
            />
          ) : (
            <Button type="button" disabled={!load} onClick={() => setStarting(true)}>
              Começar um teste
            </Button>
          )
        }
      >
        {run === null ? (
          <Empty>
            {load ? 'Nenhum teste ainda. Ele mostra quantas pessoas cabem ao mesmo tempo e o que limita.'
              : 'Os testes de carga estão sem leitura. O CI continua disponível abaixo.'}
          </Empty>
        ) : (
          <>
            {problem ? (
              <div className="cause">
                <p>
                  <strong>{problem.text}</strong>
                </p>
                <p>{problem.fix}</p>
              </div>
            ) : null}
            <Numbers>
              <Number
                label="Aguenta"
                value={held ? whole(held.visitors) : '—'}
                note="visitantes ao mesmo tempo"
              />
              <Number
                label="Último degrau"
                value={step ? `${whole(step.visitors)} de ${whole(run.visitors)}` : '—'}
              />
              <Number label="Ritmo" value={step ? `${decimal(pace(step))} por s` : '—'} />
              <Number label="95% das respostas em até" value={step ? speed(step.slowMs) : '—'} />
              <Number
                label="Processador"
                value={step ? percent(step.cpuPercent) : '—'}
                note={step ? `${percent(step.ownPercent)} do próprio teste` : undefined}
              />
            </Numbers>
            <Steps run={run} />
            <details>
              <summary>Ver os números de cada degrau</summary>
              <div className="scroll">
                <Table id="load-steps">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Visitantes</TableHead>
                      <TableHead>Pedidos por s</TableHead>
                      <TableHead>Metade em até</TableHead>
                      <TableHead>95% em até</TableHead>
                      <TableHead>Site</TableHead>
                      <TableHead>App</TableHead>
                      <TableHead>API</TableHead>
                      <TableHead>Falhas</TableHead>
                      <TableHead>Memória</TableHead>
                      <TableHead>Resultado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {run.steps.map((each) => (
                      <TableRow key={each.visitors}>
                        <TableCell>{whole(each.visitors)}</TableCell>
                        <TableCell>{decimal(pace(each))}</TableCell>
                        <TableCell>{speed(each.halfMs)}</TableCell>
                        <TableCell>{speed(each.slowMs)}</TableCell>
                        <TableCell>{speed(each.parts.site)}</TableCell>
                        <TableCell>{speed(each.parts.app)}</TableCell>
                        <TableCell>{speed(each.parts.api)}</TableCell>
                        <TableCell>{whole(each.failed)}</TableCell>
                        <TableCell>{percent(each.memoryPercent)}</TableCell>
                        <TableCell>
                          <Chip tone={each.held ? 'good' : 'bad'}>
                            {each.held ? 'Aguentou' : 'Não aguentou'}
                          </Chip>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          </>
        )}
      </Card>
      <Card title="Testes anteriores" wide>
        {load === undefined ? <Empty>Histórico de carga sem leitura.</Empty> : null}
        {load?.history.length === 0 ? (
          <Empty>Nenhum ainda.</Empty>
        ) : null}
        {load && load.history.length > 0 ? (
          <div className="scroll">
            <Table id="load-history">
              <TableHeader>
                <TableRow>
                  <TableHead>Quando</TableHead>
                  <TableHead>Aguentou</TableHead>
                  <TableHead>95% em até</TableHead>
                  <TableHead>Fim</TableHead>
                  <TableHead>Começou</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {load.history.map((each) => {
                  const best = each.steps.filter((one) => one.held).at(-1);
                  return (
                    <TableRow key={each.at}>
                      <TableCell>
<TextButton type="button" onClick={() => investigation.open({ screen: 'carga', kind: 'load', at: each.at })}>{moment(each.at)}</TextButton>
</TableCell>
                      <TableCell>{best ? whole(best.visitors) : '—'}</TableCell>
                      <TableCell>{best ? speed(best.slowMs) : '—'}</TableCell>
                      <TableCell>
                        {each.end ? <Chip tone={ends[each.end][1]}>{ends[each.end][0]}</Chip> : '—'}
                      </TableCell>
                      <TableCell>
                        {each.job ? (
                          <TextButton
                            type="button"
                            onClick={() => {
                              setOpen({ id: null });
                              investigation.open({ screen: 'carga', kind: 'ci-run', id: each.job! });
                            }}
                          >
                            No CI
                          </TextButton>
                        ) : (
                          'No painel'
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </Card>
      <Card
        title="CI"
        wide
        tools={
          <Button variant="outline"
            type="button"
            disabled={!view}
            onClick={() => setOpen({ id: null })}
          >
            Ver as execuções
          </Button>
        }
      >
        {!view ? <Loading /> : null}
        {view?.problem ? <Empty>{view.problem}</Empty> : null}
        <ul className="lines">
          {view?.runs.slice(0, 4).map((each) => (
            <li key={each.id}>
              <Choice type="button" onClick={() => {
                setOpen({ id: null });
                investigation.open({ screen: 'carga', kind: 'ci-run', id: each.id });
              }}>
                <strong>{each.name}</strong>
                <Chip tone={ci[each.state][1]}>{ci[each.state][0]}</Chip>
                <span>{each.title}</span>
                <span className="subtle">{moment(each.at)}</span>
              </Choice>
            </li>
          ))}
        </ul>
      </Card>
      {selected !== null ? <LoadInvestigation key={selected} at={selected} onClose={investigation.close}/> : null}
      {starting ? (
        <Start
          onClose={(how) => {
            setStarting(false);
            if (how === 'ci') {
              setOpen({ id: null });
            }
          }}
        />
      ) : null}
      {open || investigation.target?.kind === 'ci-run' ? <CiWindow view={view} onClose={() => { setOpen(null); investigation.close(); }} /> : null}
    </>
  );
}
