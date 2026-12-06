import type { ConfirmationMailer } from '@x-nurse/application';

export type HttpPost = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Delivers mail to Mailpit, the mail server of local development and CI (docker-compose.yml).
 * Production refuses to start with this transport (ApiConfig).
 */
export default class MailpitMailer implements ConfirmationMailer {
  readonly #endpoint: string;

  readonly #from: string;

  readonly #post: HttpPost;

  constructor(baseUrl: string, from: string, post: HttpPost) {
    this.#endpoint = `${baseUrl.replace(/\/$/u, '')}/api/v1/send`;
    this.#from = from;
    this.#post = post;
  }

  async sendConfirmation(to: string, link: string): Promise<void> {
    const response = await this.#post(this.#endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        From: { Email: this.#from, Name: 'x-nurse' },
        To: [{ Email: to }],
        Subject: 'Confirme seu e-mail',
        Text: `Abra este link para confirmar seu e-mail no x-nurse:\n\n${link}\n\nO link vale por 24 horas.`,
      }),
    });
    if (!response.ok) {
      throw new Error(`Mail delivery failed with HTTP ${response.status}`);
    }
  }
}
