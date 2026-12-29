import type { TopicName } from '../../../live.ts';
import { useNow, useSources } from '../../live.ts';
import { exact, lasting } from '../../words.ts';

const labels: Readonly<Record<TopicName, string>> = {
  host: 'Recursos do servidor',
  processes: 'Instâncias',
  services: 'Estado dos serviços',
  release: 'Versão e publicação',
  database: 'PostgreSQL',
  backup: 'Última cópia',
  backups: 'Cópias do banco',
  nginx: 'Tráfego e nginx',
  load: 'Testes de carga',
  cache: 'Cache',
  pages: 'Páginas',
  jobs: 'Tarefas',
  mailWaiting: 'Fila de e-mail',
  units: 'Serviços',
  table: 'Processos',
  uptime: 'Disponibilidade',
  marks: 'Versões e incidentes',
  origins: 'Origens de acesso',
  problems: 'Problemas',
  faults: 'Erros da API',
  ci: 'CI',
};

/** The top-level report includes the global outage/navigation consumers on every screen. */
export default function SourceState({ topics }: { topics: readonly TopicName[] }) {
  const sources = useSources();
  const now = useNow();
  const participating = [...new Set<TopicName>(['uptime', 'units', 'problems', ...topics])];
  const failed = participating.filter((topic) => sources[topic]?.state !== 'current');
  return (
    <details className="source-state" open={failed.some((topic) => sources[topic] !== undefined)}>
      <summary>
        {failed.length === 0 ? 'Fontes atualizadas'
          : `${failed.length} ${failed.length === 1 ? 'fonte aguardando' : 'fontes aguardando'} atualização`}
      </summary>
      <dl className="source-list">
        {participating.map((topic) => {
          const source = sources[topic];
          return (
            <div key={topic} data-tone={source?.state === 'current' ? 'good' : 'warn'}>
              <dt>{labels[topic]}</dt>
              <dd>{!source ? 'Carregando' : {
                current: 'Atualizada',
                stale: 'Dado anterior · coleta falhou',
                unavailable: 'Indisponível · sem leitura válida',
              }[source.state]}</dd>
              <dd className="subtle">
                {source?.lastValidAt
                  ? `${exact(source.lastValidAt)} · há ${lasting(Math.max(0, now - source.lastValidAt))}`
                  : 'Ainda sem leitura válida'}
              </dd>
              {source?.error ? <dd className="subtle">{source.error}</dd> : null}
            </div>
          );
        })}
      </dl>
    </details>
  );
}
