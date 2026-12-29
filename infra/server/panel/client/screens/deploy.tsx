import type { ReleaseEvent, ReleaseView } from '../../release.ts';
import Summary from '../components/UI/summary.tsx';
import { useInvestigation } from '../components/UI/navigation.ts';
import { useAsk, useLive, useNow } from '../live.ts';
import {
  ActionButton, Card, Chip, Empty, Loading, Number, Numbers,
} from '../parts.tsx';
import { translate, waiting } from '../release-words.ts';
import {
  lasting, moment, short, type Tone,
} from '../words.ts';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../kit.ts';
import { TextButton } from '../components/UI/controls.tsx';

function resultOf({ code, kind }: ReleaseEvent): readonly [string, Tone] {
  if (code === 0) {
    return [kind === 'return' ? 'Voltou' : 'Instalada', 'good'];
  }
  return code === 4 ? ['Fora do ar', 'bad'] : ['Falhou', 'bad'];
}

type ReleaseEvidence = { entry: ReleaseEvent; steps: ReleaseView['steps']; coverage: { from:number | null;to:number | null;complete:boolean } };
function ReleaseInvestigation({ at, commit, onClose }:{ at:number;commit:string | null;onClose:()=>void }) {
  const { value, problem, busy } = useAsk<ReleaseEvidence>({ kind: 'release-run', at, commit });
  return <Summary title="Execução do deploy" onClose={onClose}>{problem ? <Empty>{problem}</Empty> : null}{!value && busy ? <Loading/> : null}{!value && !busy && !problem ? <Empty>Esta execução não está mais no histórico retido.</Empty> : null}{value ? <div className="stack">
<p>
<code>{value.entry.commit}</code> · {moment(value.entry.at)}</p>
<Chip tone={resultOf(value.entry)[1]}>{resultOf(value.entry)[0]}</Chip>
<p>{lasting(value.entry.seconds * 1000)}</p>
<p>{translate(value.entry.text)}</p>
<h3>Passos registrados</h3>{value.steps.length === 0 ? <Empty>Não há passos retidos desta execução.</Empty> : <ol className="timeline">{value.steps.map((step, index) => <li key={`${step.at}:${index}`}>
<time>{moment(step.at)}</time>
<span>{translate(step.text)}</span>
</li>)}</ol>}{!value.coverage.complete ? <p className="hint">Cobertura parcial: somente a evidência ainda retida é exibida.</p> : null}</div> : null}</Summary>;
}

export default function Deploy() {
  const { release } = useLive('release');
  const investigation = useInvestigation();
  const selected = investigation.target?.kind === 'release' ? investigation.target : null;
  const now = useNow();
  if (!release) {
    return <><Card title="Versão e publicação" wide>
      <Empty>A publicação está sem leitura. Os detalhes retidos continuam acessíveis pelo link.</Empty>
    </Card>{selected?.at !== null && selected?.at !== undefined
      ? <ReleaseInvestigation at={selected.at} commit={selected.commit}
          onClose={investigation.close} /> : null}</>;
  }
  const {
    current, former, since, automatic, newest, running, history, steps,
  } = release;
  const [state, tone, words] = newest === null
    ? ['Sem consulta', 'warn' as Tone, 'O servidor consulta o GitHub a cada minuto.']
    : waiting[newest.state];
  return (
    <>
      <Card
        title="Versão em uso"
        wide
        chip={<Chip tone={running ? 'warn' : tone}>{running ? 'Instalando' : state}</Chip>}
      >
        <Numbers>
          <Number
            label="Em uso"
            value={<code id="deploy-current">{short(current)}</code>}
            note={
              current
                ? `há ${lasting(now - (since ?? now))}`
                : 'O primeiro deploy ainda não aconteceu'
            }
          />
          <Number
            label="Na main"
            value={<code>{short(newest?.commit)}</code>}
            note={newest ? `Consultada em ${moment(newest.at)}` : undefined}
          />
          <Number label="Anterior" value={<code>{short(former)}</code>} note="Pronta para voltar" />
          <Number label="Deploy automático" value={automatic ? 'Ligado' : 'Pausado'} />
        </Numbers>
        <p>
          {running ? `Instalando ${short(running.commit)} há ${lasting(now - running.at)}.` : words}
        </p>
        <div className="row">
          <ActionButton
            words={{
              action: 'release',
              name: 'Instalar agora',
              title: 'Instalar a versão mais nova?',
              does: 'Entra agora, mesmo com o deploy pausado. As conexões abertas não caem, a não ser que a versão use outro Bun: aí o produto para por alguns segundos.',
              done: 'Deploy iniciado. Acompanhe os passos.',
              quiet: false,
            }}
            disabled={running !== null}
          />
          <ActionButton
            words={{
              action: 'return',
              name: 'Voltar à anterior',
              title: `Voltar para ${short(former)}?`,
              does: 'A versão atual não entra de novo sozinha. Os dados do banco não mudam.',
              done: 'A versão anterior está em uso.',
            }}
            disabled={former === null || running !== null}
          />
          <ActionButton
            words={
              automatic
                ? {
                  action: 'update-off',
                  name: 'Pausar deploy',
                  title: 'Pausar o deploy automático?',
                  does: 'As versões novas da main esperam até você instalar.',
                  done: 'Deploy automático pausado.',
                }
                : {
                  action: 'update-on',
                  name: 'Ligar deploy',
                  title: 'Ligar o deploy automático?',
                  does: 'Cada versão aprovada da main entra sozinha, sem derrubar conexões.',
                  done: 'Deploy automático ligado.',
                }
            }
          />
        </div>
      </Card>
      <Card title="Passos do último deploy" wide>
        {steps.length === 0 ? (
          <Empty>Nenhum passo registrado.</Empty>
        ) : (
          <ol className="timeline">
            {steps
              .slice()
              .reverse()
              .map((step, index) => (
                <li key={`${step.at}${index}`}>
                  <time>{moment(step.at)}</time>
                  <span>{translate(step.text)}</span>
                </li>
              ))}
          </ol>
        )}
      </Card>
      <Card title="Versões anteriores" wide>
        {history.length === 0 ? (
          <Empty>Nenhuma ainda.</Empty>
        ) : (
          <div className="scroll">
            <Table id="releases">
              <TableHeader>
                <TableRow>
                  <TableHead>Quando</TableHead>
                  <TableHead>Versão</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Levou</TableHead>
                  <TableHead>Final</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((event) => (
                  <TableRow key={event.at}>
                    <TableCell>
<TextButton type="button" onClick={() => investigation.open({
  screen: 'deploy', kind: 'release', at: event.at, commit: event.commit,
})}>{moment(event.at)}</TextButton>
</TableCell>
                    <TableCell>
                      <a
                        href={`https://github.com/web2solutions/x-nurse/commit/${event.commit}`}
                        target="_blank"
                        rel="noopener"
                      >
                        {short(event.commit)}
                      </a>
                    </TableCell>
                    <TableCell>
                      <Chip tone={resultOf(event)[1]}>{resultOf(event)[0]}</Chip>
                    </TableCell>
                    <TableCell>{event.seconds} s</TableCell>
                    <TableCell>{translate(event.text)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      {selected?.at !== null && selected?.at !== undefined ? <ReleaseInvestigation key={`${selected.at}:${selected.commit}`} at={selected.at} commit={selected.commit} onClose={investigation.close} /> : null}
      {selected && selected.at === null ? <Summary title="Ocorrência do deploy" onClose={investigation.close}>
        <Empty>O horário desta ocorrência não foi registrado. Abra uma execução no histórico
          para consultar a evidência exata.</Empty>
      </Summary> : null}
    </>
  );
}
