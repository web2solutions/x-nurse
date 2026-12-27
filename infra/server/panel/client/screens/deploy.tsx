import type { ReleaseEvent } from '../../release.ts';
import { useLive, useNow } from '../live.ts';
import {
  ActionButton, Card, Chip, Empty, Loading, Number, Numbers,
} from '../parts.tsx';
import { translate, waiting } from '../release-words.ts';
import {
  lasting, moment, short, type Tone,
} from '../words.ts';

function resultOf({ code, kind }: ReleaseEvent): readonly [string, Tone] {
  if (code === 0) {
    return [kind === 'return' ? 'Voltou' : 'Instalada', 'good'];
  }
  return code === 4 ? ['Fora do ar', 'bad'] : ['Falhou', 'bad'];
}

export default function Deploy() {
  const { release } = useLive('release');
  const now = useNow();
  if (!release) {
    return <Loading />;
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
            <table id="releases">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Versão</th>
                  <th>Resultado</th>
                  <th>Levou</th>
                  <th>Final</th>
                </tr>
              </thead>
              <tbody>
                {history.map((event) => (
                  <tr key={event.at}>
                    <td>{moment(event.at)}</td>
                    <td>
                      <a
                        href={`https://github.com/web2solutions/x-nurse/commit/${event.commit}`}
                        target="_blank"
                        rel="noopener"
                      >
                        {short(event.commit)}
                      </a>
                    </td>
                    <td>
                      <Chip tone={resultOf(event)[1]}>{resultOf(event)[0]}</Chip>
                    </td>
                    <td>{event.seconds} s</td>
                    <td>{translate(event.text)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
