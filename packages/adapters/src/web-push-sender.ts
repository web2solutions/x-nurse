import { setVapidDetails, sendNotification } from 'web-push';
import type { ActiveDevice, PushSender } from '@x-nurse/application';

export type VapidConfig = {
  subject: string;
  publicKey: string;
  privateKey: string;
};

type SendImpl = (device: ActiveDevice, payload: string) => Promise<{ statusCode: number }>;

/**
 * The web-push sender (001/FR-047; 002/FR-011): one notification per device, VAPID-signed.
 * A 404 or 410 from the push service means the address is gone — the job marks it invalid
 * (decision 0019). Any other failure is thrown so the tick counts a failure and retries the
 * dose next time instead of burning the registration.
 */
export default class WebPushSender implements PushSender {
  readonly #sendImpl: SendImpl;

  constructor(vapid: VapidConfig, sendImpl?: SendImpl) {
    setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    this.#sendImpl = sendImpl ?? WebPushSender.#defaultSend;
  }

  async send(
    device: ActiveDevice,
    payload: { title: string; body: string },
  ): Promise<'delivered' | 'invalid'> {
    try {
      await this.#sendImpl(device, JSON.stringify(payload));
      return 'delivered';
    } catch (error) {
      const { statusCode } = (error as { statusCode?: number });
      if (statusCode === 404 || statusCode === 410) {
        return 'invalid';
      }
      throw error;
    }
  }

  static async #defaultSend(
    device: ActiveDevice,
    payload: string,
  ): Promise<{ statusCode: number }> {
    return sendNotification(
      { endpoint: device.endpoint, keys: device.keys },
      payload,
      { TTL: 3600 },
    );
  }
}
