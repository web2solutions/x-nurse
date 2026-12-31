import type { Folder } from '../../../webmail.ts';
import { live } from '../../live.ts';

export const folderNames: Readonly<Record<Folder, string>> = {
  inbox: 'Entrada', sent: 'Enviados', archive: 'Arquivo', spam: 'Spam', trash: 'Lixeira',
};
export const initialOf = (from: string): string => (
  (from.replace(/^[^\p{L}\p{N}]+/u, '')[0] ?? '?').toLocaleUpperCase('pt'));
export const nameOf = (from: string): string => from.replace(/\s*<[^<>]*>\s*$/u, '').replaceAll('"', '') || from;
export const sizeOf = (bytes: number): string => (bytes < 1_000_000
  ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1_048_576).toFixed(1).replace('.', ',')} MB`);
export const change = (ids: readonly string[], what: string) => (
  live.act('mail-change', { ids, what }));
