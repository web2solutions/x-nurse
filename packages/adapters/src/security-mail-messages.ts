import type { AuthMailMessage } from './auth-mail-messages';

export default class SecurityMailMessages {
  static alert(alert: 'failure_burst' | 'renewal_reuse', reference: string): AuthMailMessage {
    return {
      subject: alert === 'failure_burst' ? 'Tentativas de acesso recusadas' : 'Reutilização de sessão',
      text: `Referência do evento: ${reference}`,
    };
  }
}
