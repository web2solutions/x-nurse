import { writeOperationalLog } from '@x-nurse/domain';

type Alert = 'failure_burst' | 'renewal_reuse';
type Sender = (alert: Alert, reference: string) => Promise<void>;
type Fields = { address: string; accountId: string; reference: string };

/** 002/FR-032. A failed notification must not change the authentication result. */
export default class RecordSecurityEvent {
  readonly #send: Sender;

  constructor(send: Sender) {
    this.#send = send;
  }

  async record(
    write: (line: string) => void,
    correlationId: string,
    fields: Fields,
    event: string,
    alert?: Alert,
  ): Promise<void> {
    const log = (message: string) => {
      write(JSON.stringify(writeOperationalLog({ message, correlationId, fields })));
    };
    log(event);
    if (alert) {
      try {
        await this.#send(alert, fields.reference);
      } catch {
        log('security_alert_failed');
      }
    }
  }
}
