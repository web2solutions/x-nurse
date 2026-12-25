// Test-only clock for 008/AC-015.4. The running API reads Date; this preload
// pins that clock so a meal can be logged at 02:30 UTC without changing product code.
const at = process.env.E2E_FROZEN_NOW;
if (at) {
  const frozen = Date.parse(at);
  if (Number.isNaN(frozen)) {
    throw new Error(`E2E_FROZEN_NOW is not an instant: ${at}`);
  }
  const RealDate = Date;
  class FrozenDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(frozen);
      } else {
        super(...args);
      }
    }

    static now() {
      return frozen;
    }
  }
  globalThis.Date = FrozenDate;
}
