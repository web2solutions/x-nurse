import type { AuthMailer } from '@x-nurse/application';

export type HttpPost = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Delivers mail to Mailpit, the mail server of local development and CI (docker-compose.yml).
 * Production refuses to start with this transport (ApiConfig).
 */
export default class MailpitMailer implements AuthMailer {
  readonly #endpoint: string;

  readonly #from: string;

  readonly #post: HttpPost;

  constructor(baseUrl: string, from: string, post: HttpPost) {
    this.#endpoint = `${baseUrl.replace(/\/$/u, '')}/api/v1/send`;
    this.#from = from;
    this.#post = post;
  }

  async sendConfirmation(to: string, link: string): Promise<void> {
    await this.#send(to, 'Confirme seu e-mail', `Abra este link para confirmar seu e-mail no x-nurse:

${link}

O link vale por 24 horas.`);
  }

  async sendRecovery(to: string, link: string): Promise<void> {
    await this.#send(to, 'Recupere sua senha', `Abra este link para definir uma nova senha no x-nurse:

${link}

O link vale por 1 hora e só pode ser usado uma vez. Se você não pediu a troca, ignore este e-mail.`);
  }

  /** The notice of 002/FR-028: it carries no secret and no link that signs anyone in. */
  async sendPasswordChangedNotice(to: string): Promise<void> {
    await this.#send(to, 'Sua senha mudou', `A senha da sua conta x-nurse foi alterada e todas as sessões anteriores terminaram.

Se não foi você, peça uma nova recuperação de senha imediatamente e avise o suporte.`);
  }

  async #send(to: string, subject: string, text: string): Promise<void> {
    const response = await this.#post(this.#endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        From: { Email: this.#from, Name: 'x-nurse' },
        To: [{ Email: to }],
        Subject: subject,
        Text: text,
      }),
    });
    if (!response.ok) {
      throw new Error(`Mail delivery failed with HTTP ${response.status}`);
    }
  }
}
