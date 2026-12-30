import type { ActionName } from '../actions.ts';
import type { ServiceKey } from '../services.ts';
import type { Deed } from './shell/toasts.tsx';
import { many, short } from './words.ts';

/** 040/FR-027: the words of every action of the panel, with what it does to who visits the site. */
const restart = (action: ActionName, name: string, effect: string): Deed => ({
  action, name: `Reiniciar ${name}`, doing: `Reiniciando ${name}…`, done: `${name}: reiniciado.`, effect,
});
const startApi: Deed = {
  action: 'start-api', name: 'Iniciar a API', doing: 'Iniciando a API…', done: 'API iniciada.', effect: 'Volta a atender em alguns segundos.',
};
const startSite: Deed = {
  action: 'start-site', name: 'Iniciar o site', doing: 'Iniciando o site…', done: 'Site iniciado.', effect: 'Volta a gerar e atualizar as páginas.',
};
export const stopApi: Deed = {
  action: 'stop-api', name: 'Parar a API', doing: 'Parando a API…', done: 'API parada.', effect: 'Ninguém entra na conta nem salva dados até você iniciar.', undo: startApi, heavy: true,
};
export const stopSite: Deed = {
  action: 'stop-site', name: 'Parar o site', doing: 'Parando o site…', done: 'Site parado.', effect: 'As páginas prontas continuam abrindo. Nada novo é publicado.', undo: startSite, heavy: true,
};

export const deeds = {
  backup: {
    action: 'backup', name: 'Copiar o banco agora', doing: 'Copiando o banco…', done: 'Cópia do banco pronta.', effect: 'O site continua no ar. Leva alguns segundos.',
  },
  nginx: {
    action: 'nginx-reload', name: 'Recarregar o nginx', doing: 'Recarregando o nginx…', done: 'nginx recarregado, sem derrubar conexões.', effect: 'Lê os arquivos de novo. Ninguém perde a conexão.',
  },
  queries: {
    action: 'queries-reset', name: 'Zerar as medidas', doing: 'Zerando as medidas…', done: 'Contagem zerada.', effect: 'As consultas são contadas de novo a partir de agora.',
  },
  loadStop: {
    action: 'load-stop', name: 'Parar o teste', doing: 'Parando o teste…', done: 'Teste parado.', effect: 'Guarda os degraus que já terminaram.',
  },
} as const satisfies Record<string, Deed>;

const updateOn: Deed = {
  action: 'update-on', name: 'Ligar o deploy automático', doing: 'Ligando…', done: 'Deploy automático ligado.', effect: 'O que entra na main instala sozinho.',
};
const updateOff: Deed = {
  action: 'update-off', name: 'Pausar o deploy automático', doing: 'Pausando…', done: 'Deploy automático pausado.', effect: 'Nada instala até você ligar de novo.',
};
export const automatic = (on: boolean): Deed => (on
  ? { ...updateOn, undo: updateOff } : { ...updateOff, undo: updateOn });

export const release = (commit: string | null | undefined): Deed => ({
  action: 'release', name: 'Instalar a versão nova', doing: 'Começando a instalação…', done: 'Instalação começou. Siga os passos em Deploy.', effect: `Entra ${short(commit)}. Copia o banco, ensaia e troca sem derrubar.`,
});
export const giveBack = (commit: string | null | undefined): Deed => ({
  action: 'return', name: 'Voltar à versão anterior', doing: 'Voltando…', done: 'A versão anterior está no ar.', effect: `Volta ${short(commit)}. Os dados continuam como estão.`, heavy: true,
});

const words = (networks: readonly string[]) => (networks.length === 1 ? networks[0]! : many(networks.length, 'endereço', 'endereços'));
const given = (networks: readonly string[]) => (networks.length === 1
  ? { network: networks[0] }
  : { networks: [...networks] });
export const periods = [
  { hours: 1, name: '1 hora' }, { hours: 24, name: '1 dia' }, { hours: 168, name: '7 dias' }, { hours: 720, name: '30 dias' },
] as const;
export const open = (networks: readonly string[]): Deed => ({
  action: 'origin-open', name: `Desbloquear ${words(networks)}`, doing: `Desbloqueando ${words(networks)}…`, done: `${words(networks)}: desbloqueado.`, effect: 'Volta a alcançar o site agora.', settings: given(networks), undo: undefined,
});
export const block = (networks: readonly string[], hours: number, reason = ''): Deed => {
  const time = periods.find((each) => each.hours === hours)?.name ?? `${hours} h`;
  return {
    action: 'origin-close', name: `Bloquear ${words(networks)}`, doing: `Bloqueando ${words(networks)}…`, done: `${words(networks)}: bloqueado por ${time}.`, effect: `Não alcança mais nada neste servidor por ${time}.`, settings: { ...given(networks), hours, ...(reason.trim() === '' ? {} : { reason: reason.trim() }) }, undo: open(networks), undoPart: open,
  };
};

/** What the owner can do with each service, by its state. */
export function deedsOf(key: ServiceKey, on: boolean): Deed[] {
  const found: Partial<Record<ServiceKey, Deed[]>> = {
    api: on ? [{
      action: 'reload-api', name: 'Reiniciar a API', doing: 'Reiniciando a API…', done: 'API reiniciada, sem derrubar conexões.', effect: 'Entra uma instância nova antes de a antiga sair.',
    }, stopApi] : [startApi],
    site: on ? [{
      action: 'reload-site', name: 'Reiniciar o site', doing: 'Reiniciando o site…', done: 'Site reiniciado, sem derrubar conexões.', effect: 'As páginas continuam no ar durante a troca.',
    }, stopSite] : [startSite],
    nginx: on ? [deeds.nginx] : [],
    cache: [restart('restart-cache', 'Redis', 'As respostas prontas são feitas de novo. A API fica mais lenta por instantes.')],
    mail: [restart('restart-mail', 'E-mail', 'As mensagens da fila continuam nela.')],
    guard: [restart('restart-guard', 'Proteção de acesso', 'Quem está bloqueado continua bloqueado.')],
    data: [restart('restart-data', 'pg-view', 'Só a tela Dados para por alguns segundos.')],
  };
  return found[key] ?? [];
}
