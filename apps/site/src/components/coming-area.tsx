'use client';

import { useAddress } from '../lib/address';
import { useSiteSay } from './site-locale-provider';

const areas: Record<string, string> = {
  guia: 'Guia',
  glossario: 'Glossário',
  noticias: 'Notícias',
  sobre: 'Sobre',
  afiliados: 'Afiliados',
  exercicios: 'Exercícios',
  programas: 'Programas',
};

/** The area the address names, or the page itself. */
export function ComingArea() {
  const say = useSiteSay();
  const area = areas[useAddress().de ?? ''];
  return area ? `${say(area)} ${say('está a caminho')}` : say('Esta página está a caminho');
}
