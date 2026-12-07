import type { ConfirmationMode } from './ports';

/** Ports of the group's own settings (XNU-81, 001/FR-003, decision 0010). */

export type GroupSettings = {
  name: string;
  timeZone: string;
  confirmationMode: ConfirmationMode;
};

export interface GroupStore {
  /** The group's settings, or null when the caller's group has no row. */
  settings(groupId: string): Promise<GroupSettings | null>;
  save(groupId: string, settings: GroupSettings): Promise<void>;
}
