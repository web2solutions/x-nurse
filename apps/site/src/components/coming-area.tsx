'use client';

import { useAddress } from '../lib/address';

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
  const area = areas[useAddress().de ?? ''];
  return area ? `${area} está a caminho` : 'Esta página está a caminho';
}
