const limit = 80;

/**
 * A short device description from the user agent recorded at sign-in (018/NFR-002).
 * An unrecognized agent is shown truncated. No new fingerprint is collected.
 */
export default class DeviceLabel {
  static of(userAgent: string): string {
    const raw = userAgent.trim();
    if (raw === '') {
      return 'Dispositivo desconhecido';
    }
    const device = DeviceLabel.#device(raw);
    const browser = DeviceLabel.#browser(raw);
    if (device === null && browser === null) {
      return raw.length <= limit ? raw : `${raw.slice(0, limit - 1)}…`;
    }
    return [device, browser].filter((part) => part !== null).join(' · ');
  }

  static #device(agent: string): string | null {
    if (/iPhone/u.test(agent)) return 'iPhone';
    if (/iPad/u.test(agent)) return 'iPad';
    if (/Android/u.test(agent)) return 'Android';
    if (/Macintosh|Mac OS X/u.test(agent)) return 'Mac';
    if (/Windows/u.test(agent)) return 'Windows';
    if (/Linux/u.test(agent)) return 'Linux';
    return null;
  }

  static #browser(agent: string): string | null {
    if (/Edg\//u.test(agent)) return 'Edge';
    if (/Firefox\//u.test(agent)) return 'Firefox';
    if (/Chrome\//u.test(agent) || /CriOS\//u.test(agent)) return 'Chrome';
    if (/Safari\//u.test(agent)) return 'Safari';
    return null;
  }
}
