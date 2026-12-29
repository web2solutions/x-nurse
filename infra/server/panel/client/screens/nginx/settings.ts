import {
  fields, siteNames, type NginxSettings, type SiteKey,
} from '../../../nginx-settings.ts';
import type { Deed } from '../../shell/toasts.tsx';
import { many, whole } from '../../words.ts';

export const names: Readonly<Record<SiteKey, string>> = {
  site: 'Site e aplicativo', api: 'API', office: 'Backoffice', panel: 'Painel',
};
export const fieldOf = (key: string) => fields.find((each) => each.key === key)!;
export const withUnit = (key: string, value: number | boolean): string => (typeof value === 'boolean'
  ? (value && 'ligada') || 'desligada' : `${whole(value)}${fieldOf(key).unit ? ` ${fieldOf(key).unit}` : ''}`);
export const labelOf = (key: string): string => (key.endsWith('.maintenance')
  ? `Manutenção em ${siteNames[key.split('.')[0] as SiteKey]}`
  : `${fieldOf(key).label}${key.startsWith('general.') ? '' : `, ${names[key.split('.')[0] as SiteKey]}`}`);

export type Stage = { key: string; name: string; does: string; fields: readonly string[] };
/** The fields in the order in which a request meets them (040/FR-028). */
export const stages: readonly Stage[] = [
  {
    key: 'chegada', name: 'Chegada', does: 'Quantas conexões abrir ao mesmo tempo.', fields: ['general.visitor', 'general.server'],
  },
  {
    key: 'ritmo', name: 'Ritmo', does: 'Quantos pedidos cada visitante faz.', fields: ['general.pages', 'site.burst', 'office.burst', 'general.api', 'api.burst', 'general.entry', 'api.entry'],
  },
  {
    key: 'envio', name: 'Envio', does: 'O que o visitante manda, e em quanto tempo.', fields: ['general.size', 'api.upload', 'general.header', 'general.body'],
  },
  {
    key: 'servico', name: 'Serviço', does: 'Quanto esperar a API e o site.', fields: ['general.connect', 'general.answer', 'site.fails', 'site.rest'],
  },
  {
    key: 'resposta', name: 'Resposta', does: 'Como a resposta volta ao visitante.', fields: ['general.send', 'general.keepalive'],
  },
];

/** What a value means for one visitor, by its numbers. */
export function effectOf(key: string, settings: NginxSettings): string {
  const value = Number(settings[key]);
  const of = (name: string) => Number(settings[name]);
  switch (key) {
    case 'general.visitor': return `A mesma rede abre até ${whole(value)} conexões. Um navegador usa perto de 6: cabem ${whole(Math.floor(value / 6))} pessoas juntas.`;
    case 'general.server': return `Cabem perto de ${whole(Math.floor(value / 6))} navegadores ao mesmo tempo no servidor.`;
    case 'general.pages': case 'site.burst': return `Até ${whole(of('site.burst') + 1)} pedidos de uma vez, depois ${whole(of('general.pages'))} por segundo.`;
    case 'office.burst': return `Até ${whole(value + 1)} pedidos de uma vez, depois ${whole(of('general.pages'))} por segundo.`;
    case 'general.api': case 'api.burst': return `Até ${whole(of('api.burst') + 1)} pedidos de uma vez, depois ${whole(of('general.api'))} por segundo.`;
    case 'general.entry': case 'api.entry': return `${many(of('api.entry') + 1, 'tentativa seguida', 'tentativas seguidas')}, depois uma a cada ${whole(Math.max(1, 60 / of('general.entry')))} s.`;
    case 'general.size': return `Um pedido acima de ${value} MB recebe erro.`;
    case 'api.upload': return `Uma foto ou exame acima de ${value} MB é recusado.`;
    case 'general.header': return `Quem abre a conexão e não pede nada sai em ${value} s.`;
    case 'general.body': return `Um envio que para por ${value} s é cortado.`;
    case 'general.connect': return `Se uma instância não atende em ${value} s, tenta a outra.`;
    case 'general.answer': return `Uma resposta que passa de ${value} s vira erro.`;
    case 'site.fails': return `${many(value, 'erro seguido tira', 'erros seguidos tiram')} a instância da fila por ${of('site.rest')} s.`;
    case 'site.rest': return `A instância com erro descansa ${value} s antes de tentar de novo.`;
    case 'general.send': return `Quem para de receber por ${value} s perde a conexão.`;
    default: return `O próximo clique em até ${value} s não abre conexão nova.`;
  }
}

/** Who feels a change of each field. */
export const whoOf = (key: string): string => ((key.startsWith('office') && 'Backoffice')
  || ((key.startsWith('api') || key === 'general.api' || key === 'general.entry') && 'Aplicativo e API')
  || ((key === 'site.burst' || key === 'site.maintenance') && 'Site')
  || (key === 'general.pages' && 'Site e Backoffice') || 'Todos os endereços');

export const changesOf = (before: NginxSettings, after: NginxSettings): string[] => (
  Object.keys(after).filter((key) => after[key] !== before[key]));

/** Writes the values, and knows how to put the former ones back. */
export function settingsDeed(before: NginxSettings, after: NginxSettings, name?: string): Deed {
  const changed = changesOf(before, after);
  const words = name ?? `Mudar ${changed.length === 1 ? labelOf(changed[0]!) : many(changed.length, 'valor', 'valores')} do nginx`;
  const deed = (
    expected: NginxSettings,
    next: NginxSettings,
    title: string,
    done: string,
  ): Deed => ({
    action: 'nginx-settings', name: title, doing: 'O nginx testa os valores…', done, effect: 'O servidor testa antes de usar. Se o nginx recusar, nada muda.', settings: { expected, next },
  });
  return {
    ...deed(before, after, words, 'Valores do nginx salvos e em uso.'),
    undo: deed(after, before, 'Voltar aos valores de antes', 'Os valores de antes voltaram.'),
  };
}
