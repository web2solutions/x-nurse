import type { TopicName } from '../../live.ts';
import { toneFill } from '../components/widgets/state.tsx';
import {
  Button, Popover, PopoverContent, PopoverTrigger,
} from '../kit.ts';
import { useConnection, useNow, useSources } from '../live.ts';
import { exact, lasting } from '../words.ts';

const labels: Readonly<Record<TopicName, string>> = {
  host: 'Recursos do servidor', processes: 'Instâncias', services: 'Estado dos serviços', release: 'Versão e publicação', database: 'PostgreSQL', backup: 'Última cópia', backups: 'Cópias do banco', nginx: 'Tráfego e nginx', load: 'Testes de carga', cache: 'Redis', pages: 'Páginas', jobs: 'Tarefas', mailWaiting: 'Fila de e-mail', units: 'Serviços', table: 'Processos', uptime: 'Disponibilidade', marks: 'Versões e quedas', events: 'Acontecimentos', origins: 'Origens de acesso', problems: 'Problemas', faults: 'Erros da API', ci: 'CI',
};
const words = {
  live: ['Ao vivo', 'good'], waiting: ['Conectando', 'warn'], lost: ['Sem conexão, tentando de novo', 'bad'], unavailable: ['O servidor não responde', 'bad'],
} as const;

/** The menu and the notice of an outage need three sources on every screen. */
const participating = (topics: readonly TopicName[]) => (
  [...new Set<TopicName>(['uptime', 'units', 'problems', ...topics])]);

/** 040/FR-017: each source once, with its last good reading and what went wrong. */
export function SourceList({ topics }: { topics: readonly TopicName[] }) {
  const sources = useSources();
  const now = useNow();
  return (
    <ul className="divide-y">
      {participating(topics).map((topic) => {
        const source = sources[topic];
        const good = source?.state === 'current';
        return (
          <li key={topic} className="grid gap-0.5 px-3 py-2 text-[13px]">
            <span className="flex items-center justify-between gap-2">{labels[topic]}<span className={good ? 'text-xs text-good' : 'text-xs text-warn'}>{(!source && 'Carregando') || (good && 'Atual') || (source?.state === 'stale' ? 'Parada' : 'Sem leitura')}</span></span>
            {source?.lastValidAt && !good ? <span className="text-xs text-muted-foreground">Última: {exact(source.lastValidAt)}, há {lasting(Math.max(0, now - source.lastValidAt))}</span> : null}
            {source?.error ? <span className="text-xs text-muted-foreground">{source.error}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Whether the numbers are of now, and which source is not. It replaces the block that was on every screen. */
export default function Freshness({ topics }: { topics: readonly TopicName[] }) {
  const connection = useConnection();
  const sources = useSources();
  const [name, tone] = words[connection];
  const all = participating(topics);
  const failed = all.filter((topic) => sources[topic] && sources[topic].state !== 'current');
  const partial = connection === 'live' && failed.length > 0;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={partial ? `${name}, com ${failed.length} sem leitura. Ver as fontes` : `${name}. Ver as fontes`}>
          <span aria-hidden="true" className={`size-2 rounded-full ${toneFill[partial ? 'warn' : tone]}`} />
          <span id="stream" role="status" className="max-sm:sr-only">{name}</span>
          {partial ? <span className="text-xs text-warn">{failed.length} sem leitura</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-80 gap-0 overflow-auto p-0">
        <p className="border-b px-3 py-2 font-medium">Fontes desta tela</p>
        <SourceList topics={all} />
      </PopoverContent>
    </Popover>
  );
}
