import type { DeviceAlertRun } from './device-alerts';

export type DeviceAlertPart = { run(): Promise<DeviceAlertRun> };

/** One call of the device-alerts job: doses, then meals and water (001/FR-047, 014/FR-061). */
export default class DeviceAlertTick implements DeviceAlertPart {
  readonly #parts: readonly DeviceAlertPart[];

  constructor(parts: readonly DeviceAlertPart[]) {
    this.#parts = parts;
  }

  async run(): Promise<DeviceAlertRun> {
    return this.#parts.reduce<Promise<DeviceAlertRun>>(async (previous, part) => {
      const total = await previous;
      const one = await part.run();
      return {
        affected: total.affected + one.affected,
        failures: total.failures + one.failures,
        skipped: total.skipped + one.skipped,
        invalid: total.invalid + one.invalid,
        swept: total.swept + one.swept,
      };
    }, Promise.resolve({
      affected: 0, failures: 0, skipped: 0, invalid: 0, swept: 0,
    }));
  }
}
