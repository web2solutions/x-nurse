import { Toasts } from '@x-nurse/ui';

/** The backoffice toast store (009/FR-008, XNU-45); one viewport is mounted at the app root. */
export const officeToasts = new Toasts();

function english(): boolean {
  return (typeof document === 'undefined' ? 'pt' : document.documentElement.lang)
    .toLowerCase().startsWith('en');
}

/**
 * The session ended — by the operator's own button or by the 30-minute server window
 * (003/FR-002). The toast survives the route change to the sign-in screen because the
 * viewport lives at the app root, so the operator always learns why they are back there.
 */
export function sessionEndedToast(expired: boolean): void {
  const en = english();
  let title = en ? 'Session ended.' : 'Sessão encerrada.';
  let description = '';
  if (expired) {
    title = en ? 'Session ended after 30 minutes without action.' : 'Sessão encerrada após 30 minutos sem ação.';
    description = en ? 'Sign in again to keep working.' : 'Entre novamente para continuar.';
  }
  officeToasts.push({ tone: expired ? 'failure' : 'info', title, description });
}
