import { LocalCalendar } from '@x-nurse/domain';
import type { GroupSettings, GroupStore } from './group-ports';
import type { CustomerContext } from './inventory-ports';

export type GroupSettingsResult =
  | { status: 'ok'; value: GroupSettings }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

/**
 * Reads and changes the group's name, time zone, and confirmation mode (001/FR-003, NFR-003,
 * decision 0010). Until members exist (001/FR-004) the signed-in account is the group's owner.
 */
export default class GroupSettingsEditor {
  readonly #store: GroupStore;

  constructor(store: GroupStore) {
    this.#store = store;
  }

  async read(customer: CustomerContext): Promise<GroupSettingsResult> {
    const settings = await this.#store.settings(customer.groupId);
    return settings ? { status: 'ok', value: settings } : { status: 'not_found' };
  }

  async change(customer: CustomerContext, input: GroupSettings): Promise<GroupSettingsResult> {
    const settings = { ...input, name: input.name.trim() };
    const fields = [
      ...(settings.name.length <= 80 ? [] : ['name']),
      ...(LocalCalendar.knows(settings.timeZone) ? [] : ['timeZone']),
    ];
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    if (!await this.#store.settings(customer.groupId)) {
      return { status: 'not_found' };
    }
    await this.#store.save(customer.groupId, settings);
    return { status: 'ok', value: settings };
  }
}
