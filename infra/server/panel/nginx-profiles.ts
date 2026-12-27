import type { NginxSettings } from './nginx-settings.ts';

/** Values for one situation (040/FR-007). A field that is not here goes back to its first value. */
export type Profile = {
  key: 'normal' | 'event' | 'attack'; name: string; when: string; does: string; values: NginxSettings;
};

export const profiles: readonly Profile[] = [
  {
    key: 'normal',
    name: 'Dia normal',
    when: 'Quase sempre.',
    does: 'Folga para uma família ou empresa na mesma rede, e freio para quem insiste demais.',
    values: {},
  },
  {
    key: 'event',
    name: 'Evento ou divulgação',
    when: 'Antes de uma aula, um anúncio ou uma reportagem.',
    does: 'Aceita muita gente da mesma rede, como uma academia ou um evento, e mais visitantes no total.',
    values: {
      'general.pages': 60,
      'general.api': 60,
      'general.entry': 90,
      'general.visitor': 150,
      'general.server': 3000,
      'general.keepalive': 15,
      'site.burst': 240,
      'api.burst': 240,
      'api.entry': 40,
      'office.burst': 60,
    },
  },
  {
    key: 'attack',
    name: 'Sob ataque',
    when: 'Quando o site fica lento por pedidos em massa.',
    does: 'Corta cedo quem pede demais. Uma academia inteira na mesma rede pode ver erro: volte ao normal depois.',
    values: {
      'general.pages': 8,
      'general.api': 10,
      'general.entry': 10,
      'general.visitor': 20,
      'general.header': 5,
      'general.body': 8,
      'general.send': 10,
      'general.keepalive': 10,
      'site.burst': 30,
      'api.burst': 40,
      'api.entry': 5,
      'office.burst': 30,
    },
  },
];

/** Every value after a profile. Maintenance and the size of a file stay as the owner left them. */
export function apply(
  profile: Profile,
  defaults: NginxSettings,
  inUse: NginxSettings,
): NginxSettings {
  return Object.fromEntries(Object.entries({ ...defaults, ...inUse }).map(([key, value]) => {
    const kept = typeof value === 'boolean' || key === 'general.size' || key === 'api.upload';
    return [key, kept ? value : profile.values[key] ?? defaults[key]!];
  }));
}

/** The profile whose values are in use, or null when the owner made their own. */
export const profileOf = (defaults: NginxSettings, inUse: NginxSettings): Profile | null => (
  profiles.find((each) => Object.entries(apply(each, defaults, inUse))
    .every(([key, value]) => ({ ...defaults, ...inUse })[key] === value)) ?? null);
