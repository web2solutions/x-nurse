/** 010/FR-005. Validate ownership before starting a service or migrating a database. */
export default class PortOffset {
  static local(value: string | undefined): number {
    if (!value) throw new Error('E2E_PORT_OFFSET is required so this run owns its database and ports (XNU-277).');
    // Reserve room for the highest server port and the largest isolated suite shift.
    if (!/^(?:0|[1-9]\d*)$/u.test(value) || Number(value) > 65535 - 8788 - 200) {
      throw new Error('E2E_PORT_OFFSET must be a decimal integer from 0 through 56547.');
    }
    return Number(value);
  }
}
