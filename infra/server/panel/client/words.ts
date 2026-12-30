import type { Cause, OriginKind } from '../origins.ts';

export type Tone = 'good' | 'warn' | 'bad' | 'calm';

/** A mark keeps only the start of a commit, and the history keeps all of it. */
export const sameCommit = (one: string | null, other: string | null): boolean => (
  one !== null && other !== null && one.length >= 7 && other.length >= 7
  && (one.startsWith(other) || other.startsWith(one)));
export const short = (commit: string | null | undefined): string => commit?.slice(0, 8) ?? 'nenhuma';
export const whole = (value: number): string => Math.round(value).toLocaleString('pt-BR');
export const decimal = (value: number, places = 1): string => (
  value.toLocaleString('pt-BR', { minimumFractionDigits: places, maximumFractionDigits: places }));
export const percent = (value: number | null | undefined, places = 0): string => (
  value === null || value === undefined ? '—' : `${decimal(value, places)}%`);

/** An uptime never rounds up to a perfect one. */
export function uptimeWords(value: number | null): string {
  if (value === null) {
    return '—';
  }
  return value === 100 ? '100%' : `${decimal(Math.min(99.99, Math.floor(value * 100) / 100), 2)}%`;
}

export function bytes(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const step = value < 1 ? 0 : Math.min(units.length - 1, Math.floor(Math.log2(value) / 10));
  return `${decimal(value / 1024 ** step, step === 0 ? 0 : 1)} ${units[step]}`;
}

export const speed = (ms: number): string => (
  ms < 1000 ? `${whole(Math.max(0, ms))} ms` : `${decimal(ms / 1000)} s`);

export function lasting(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) {
    return `${seconds} s`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} dias`;
}

/** For what takes minutes, where the seconds matter. */
export function spent(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  return seconds < 3600 ? `${Math.floor(seconds / 60)} min${seconds % 60 === 0 ? '' : ` ${seconds % 60} s`}` : lasting(ms);
}

export const moment = (at: number): string => new Date(at).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});
export const exact = (at: number): string => new Date(at).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
export const dayOf = (at: number): string => (
  new Date(at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }));
export const many = (count: number, one: string, more: string): string => (
  `${whole(count)} ${count === 1 ? one : more}`);

const names = new Intl.DisplayNames(['pt-BR'], { type: 'region' });
export function countryOf(code: string | null): string {
  try {
    return code ? names.of(code) ?? code : 'País desconhecido';
  } catch {
    return 'País desconhecido';
  }
}

export const causes: Readonly<Record<Cause, { name: string; means: string; tone: Tone }>> = {
  fine: { name: 'Certo', means: 'A página abriu.', tone: 'good' },
  probe: { name: 'Robô procurando brecha', means: 'Pediu arquivos secretos ou programas que não temos. O nginx recusou sem gastar o site.', tone: 'calm' },
  'gave-up': { name: 'Visitante desistiu', means: 'Fechou antes da resposta. Costuma ser página lenta.', tone: 'warn' },
  'broken-link': { name: 'Link quebrado nosso', means: 'Uma página nossa leva a um endereço que não existe.', tone: 'bad' },
  'not-found': { name: 'Endereço errado', means: 'Digitou errado, ou veio de um link antigo de fora.', tone: 'calm' },
  limited: { name: 'Pediu demais', means: 'Passou do limite de pedidos do nginx.', tone: 'warn' },
  refused: { name: 'Sem permissão', means: 'A API pediu para entrar, ou recusou o acesso. É esperado.', tone: 'calm' },
  entry: { name: 'Entrada recusada', means: 'Senha ou código errado.', tone: 'calm' },
  'too-large': { name: 'Arquivo grande demais', means: 'O envio passou do tamanho máximo.', tone: 'warn' },
  late: { name: 'Sem resposta a tempo', means: 'O serviço demorou mais que o limite.', tone: 'bad' },
  failed: { name: 'Falha nossa', means: 'O serviço respondeu com erro.', tone: 'bad' },
};
export const kinds: Readonly<Record<OriginKind, { name: string; more: string; tone: Tone }>> = {
  person: { name: 'Pessoa', more: 'Pessoas', tone: 'good' },
  robot: { name: 'Robô', more: 'Robôs', tone: 'calm' },
  attack: { name: 'Ataque', more: 'Ataques', tone: 'bad' },
  own: { name: 'Servidor', more: 'O próprio servidor', tone: 'calm' },
};
export const serviceNames: Readonly<Record<string, string>> = {
  site: 'Site', app: 'Aplicativo', api: 'API', office: 'Backoffice', panel: 'Painel', server: 'Servidor', nginx: 'nginx', database: 'PostgreSQL', cache: 'Redis', mail: 'E-mail do servidor', guard: 'Proteção de acesso', firewall: 'Firewall', data: 'pg-view', agent: 'Agente do painel', outside: 'Ligação com Linear e GitHub',
};
