import { ApiFailure } from '@x-nurse/contracts';

type Translate = (pt: string, en: string) => string;

export type OfficeErrorView = {
  title: string;
  detail: string;
  next: string;
};

/** Turns a screen or API failure into an operator message. No stack, token, or health datum. */
export default class OfficeError {
  readonly #failure: unknown;

  readonly #t: Translate;

  constructor(failure: unknown, t: Translate) {
    this.#failure = failure;
    this.#t = t;
  }

  view(): OfficeErrorView {
    const t = this.#t;
    if (this.#failure instanceof ApiFailure) return this.#api(this.#failure);
    return {
      title: t('Esta tela falhou', 'This screen failed'),
      detail: t(
        'A tela não conseguiu continuar. O menu e a sessão seguem abertos.',
        'The screen could not continue. The menu and the session stay open.',
      ),
      next: t('Tente de novo. Se falhar outra vez, abra o painel.', 'Try again. If it fails again, open the dashboard.'),
    };
  }

  message(): string {
    const view = this.view();
    return `${view.detail} ${view.next}`;
  }

  #api(failure: ApiFailure): OfficeErrorView {
    const t = this.#t;
    if (failure.code === 'session_ended') {
      return {
        title: t('Sessão terminada', 'Session ended'),
        detail: t('Sua sessão terminou.', 'Your session ended.'),
        next: t('Entre de novo.', 'Sign in again.'),
      };
    }
    if (failure.code === 'role_denied') {
      return {
        title: t('Papel sem permissão', 'Role not allowed'),
        detail: t('Seu papel não permite esta leitura.', 'Your role does not allow this read.'),
        next: t('Abra uma área do seu menu.', 'Open an area from your menu.'),
      };
    }
    if (failure.code === 'not_found') {
      return {
        title: t('Registro não encontrado', 'Record not found'),
        detail: t('O registro pedido não está neste catálogo.', 'The requested record is not in this catalog.'),
        next: t('Volte à lista e abra outro registro.', 'Return to the list and open another record.'),
      };
    }
    if (failure.code === 'validation_failed') {
      return {
        title: t('Campos recusados', 'Fields refused'),
        detail: t('O servidor recusou os campos enviados.', 'The server refused the sent fields.'),
        next: t('Revise os campos destacados e salve de novo.', 'Review the highlighted fields and save again.'),
      };
    }
    return {
      title: t('Leitura falhou', 'Read failed'),
      detail: t('O backoffice não recebeu os dados desta tela.', 'The backoffice did not receive this screen data.'),
      next: t('Tente de novo. O menu continua disponível.', 'Try again. The menu stays available.'),
    };
  }
}
