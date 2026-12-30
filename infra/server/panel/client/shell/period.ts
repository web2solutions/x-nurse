import type { PanelScreen } from '../../evidence.ts';
import { paramsOf } from './route.ts';

/**
 * 040/FR-032: the parts of the panel whose numbers and drawings follow the period of the header.
 * The others do not show it, so that a choice always changes what is on the screen.
 */
const dated: Readonly<Partial<Record<PanelScreen, readonly string[]>>> = {
  geral: [''],
  acessos: ['resumo', 'pedidos'],
  servidor: ['resumo', 'servicos'],
  postgresql: ['resumo'],
  nginx: ['trafego', 'enderecos'],
};
export const followsPeriod = (screen: PanelScreen, tab: string): boolean => (
  dated[screen]?.includes(tab) === true);

/** What a link can fix in the address in place of the period of the header. */
const fixed = ['tempo', 'em', 'de', 'ate'] as const;
export const hasOwnPeriod = (hash: string): boolean => {
  const params = paramsOf(hash);
  return hash.startsWith('#acessos') && fixed.some((name) => params.has(name));
};
/** A choice in the header wins over the period that a link had fixed. */
export function withoutOwnPeriod(hash: string): string {
  const params = paramsOf(hash);
  fixed.forEach((name) => params.delete(name));
  const [screen = '#geral'] = hash.split('?');
  return params.size === 0 ? screen : `${screen}?${params}`;
}

const minute = 60_000;
/** How long a reading stays: a long period costs more to count, and changes less in a minute. */
export const stepOf = (minutes: number): number => (
  Math.max(1, Math.min(10, Math.round(minutes / 288))) * minute);

/** The periods of a list that has its own, beside it. */
export const listPeriods = [
  { value: '60', name: '1 h' }, { value: '1440', name: '1 dia' }, { value: '10080', name: '7 dias' }, { value: '43200', name: '30 dias' }, { value: '129600', name: '90 dias' },
] as const;
