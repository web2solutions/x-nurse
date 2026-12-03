import { openOffice } from './office';

export const backofficeTitle = 'x-nurse backoffice';

export function renderBackoffice(): string {
  return openOffice().html();
}
