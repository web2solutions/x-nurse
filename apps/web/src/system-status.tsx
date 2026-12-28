import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { say } from './say';

/** Shows whether the API reaches the database, read live from GET /v1/health. */
export function SystemStatus() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.health(), retry: false });
  let text = say('Verificando o servidor…');
  let tone = 'bg-subtle';
  if (health.isError) {
    text = say('Servidor indisponível');
    tone = 'bg-danger';
  } else if (health.data?.database === 'ok') {
    text = say('Servidor e banco de dados conectados');
    tone = 'bg-success';
  } else if (health.data?.database === 'unmigrated') {
    text = say('Banco de dados sem migrações');
    tone = 'bg-danger';
  } else if (health.data) {
    text = say('Banco de dados indisponível');
    tone = 'bg-danger';
  }
  return (
    <p role="status" data-testid="system-status" className="flex items-center justify-center gap-2 text-xs text-subtle">
      <span className={`${'size-2 rounded-full '}${tone}`} aria-hidden />
      {text}
    </p>
  );
}
