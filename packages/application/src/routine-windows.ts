import { RoutineWindows as rules } from '@x-nurse/domain';
import type { CustomerContext } from './inventory-ports';
import type {
  NewRoutineWindow, RoutineWindowRecord, RoutineWindowStore,
} from './schedule-ports';

export type WindowsResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'refused'; code: 'window_invalid' | 'windows_required' | 'owner_only' };

/**
 * The routine windows of a group and its members (001/FR-038, decision 0019 item 20). The
 * group's set is the default for every member; a member's own set replaces it for that member
 * (AC-038.3). An empty member set removes the override and returns the member to the group's.
 */
export default class RoutineWindows {
  readonly #store: RoutineWindowStore;

  constructor(store: RoutineWindowStore) {
    this.#store = store;
  }

  /** The windows ruling the signed-in member, and whether they are the member's own. */
  async list(customer: CustomerContext): Promise<{ windows: RoutineWindowRecord[]; own: boolean }> {
    const all = await this.#store.allWindows(customer.groupId);
    return {
      windows: rules.effective(all, customer.memberId),
      own: all.some((window) => window.memberId === customer.memberId),
    };
  }

  /** Replaces the signed-in member's own set; an empty list removes the override. */
  async saveOwn(
    customer: CustomerContext,
    windows: NewRoutineWindow[],
  ): Promise<WindowsResult<RoutineWindowRecord[]>> {
    if (rules.check(windows) === 'invalid') {
      return { status: 'refused', code: 'window_invalid' };
    }
    await this.#store.replaceWindows(customer.groupId, customer.memberId, windows);
    return { status: 'ok', value: (await this.list(customer)).windows };
  }

  /** Replaces the group's set (owner only). The group keeps at least one window. */
  async saveGroup(
    customer: CustomerContext,
    windows: NewRoutineWindow[],
  ): Promise<WindowsResult<RoutineWindowRecord[]>> {
    if (customer.role !== 'owner') {
      return { status: 'refused', code: 'owner_only' };
    }
    if (windows.length === 0) {
      return { status: 'refused', code: 'windows_required' };
    }
    if (rules.check(windows) === 'invalid') {
      return { status: 'refused', code: 'window_invalid' };
    }
    await this.#store.replaceWindows(customer.groupId, null, windows);
    return { status: 'ok', value: (await this.list(customer)).windows };
  }
}
