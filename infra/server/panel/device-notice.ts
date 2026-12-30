import { safeText } from './safe-text.ts';
import type { Words } from './site-notice.ts';

export type DeviceEvent = { kind: 'added' | 'removed'; name: string; at: number };

const moment = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});

/** 047/FR-007: what the owner reads when a device can open the panel, or can no more. No key. */
export default class DeviceNotice {
  static read(value: unknown): DeviceEvent | null {
    const { kind, name, at } = Object(value) as Partial<Record<keyof DeviceEvent, unknown>>;
    return (kind === 'added' || kind === 'removed') && typeof name === 'string' && name !== ''
      && name.length <= 60 && Number.isSafeInteger(at) ? { kind, name, at: at as number } : null;
  }

  static words({ kind, name, at }: DeviceEvent): Words {
    const device = safeText(name.replace(/[\r\n]/gu, ' '), 60);
    const when = moment.format(at);
    return kind === 'added' ? {
      subject: 'Um aparelho novo entra no painel do servidor',
      text: `O aparelho "${device}" foi cadastrado em ${when} e entra no painel sem senha.\n\n`
        + 'Se não foi você, abra "Minha conta" no painel, remova o aparelho e troque a senha.\n',
    } : {
      subject: 'Um aparelho saiu do painel do servidor',
      text: `O aparelho "${device}" foi removido em ${when} e não entra mais no painel.\n\n`
        + 'Se não foi você, troque a senha em "Minha conta" no painel.\n',
    };
  }
}
