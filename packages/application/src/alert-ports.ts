import type { AlertPreference } from '@x-nurse/domain';
import type { CustomerContext } from './inventory-ports';

/**
 * Ports of the group feed, the alert preferences, and the device registrations
 * (001/FR-025, FR-047; 002/FR-011; XNU-62).
 */

/** The five feed facts of 001/FR-025. */
export type FeedFactKind =
  'protocol_started' | 'dose_confirmed' | 'item_reconstituted' | 'expiry' | 'low_stock';

export type FeedFact = {
  kind: FeedFactKind;
  at: Date;
  /** The protocol, dose, or item the fact is about. */
  refId: string;
  /** The protocol or item name the screen shows. */
  name: string;
  /** A short complement: the dose amount, the expiry day, the remaining amount. */
  detail: string;
};

/** Raw rows the feed store reads so the use case derives the facts. */
export type FeedSource = {
  protocolsStarted: { id: string; name: string; createdAt: Date }[];
  dosesConfirmed: { id: string; name: string; doseMg: number; decidedAt: Date }[];
  itemsReconstituted: { id: string; name: string; at: Date }[];
  itemsExpiring: { id: string; name: string; expiresOn: string }[];
  itemsLow: { id: string; name: string; remainingMg: number }[];
};

export type DeviceView = {
  id: string;
  platform: string;
  createdAt: Date;
  lastSeenAt: Date;
  /** Marked invalid by a refused send; the job sweeps it 30 days later (decision 0019). */
  invalidAt: Date | null;
};

export type NewDevice = {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  platform: 'web' | 'fcm' | 'apns';
  at: Date;
};

export interface AlertsStore {
  /** The account's saved preference; null when the account never saved one. */
  preference(customer: CustomerContext): Promise<AlertPreference | null>;
  savePreference(customer: CustomerContext, preference: AlertPreference): Promise<void>;
  devices(customer: CustomerContext): Promise<DeviceView[]>;
  /** Re-registering the same endpoint refreshes the keys and clears any invalid mark. */
  registerDevice(customer: CustomerContext, device: NewDevice): Promise<void>;
  removeDevice(customer: CustomerContext, deviceId: string): Promise<void>;
  /** The raw group facts of one local day (001/FR-025). */
  feedSource(groupId: string, day: string, timeZone: string): Promise<FeedSource>;
}

export type EnabledPreference = AlertPreference & {
  accountId: string;
  groupId: string;
  /** The group's zone — the schedule lives in it (001/T-112). */
  timeZone: string;
};

export type DueDose = {
  id: string;
  groupId: string;
  dueOn: string;
  dueTime: string;
  doseMg: number;
};

export type ActiveDevice = {
  id: string;
  accountId: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  platform: string;
};

/** The job-side port; every method runs as the internal job role, outside any group. */
export interface DeviceAlertJobStore {
  enabledPreferences(): Promise<EnabledPreference[]>;
  /** Pending doses of the group due on one of the given local days. */
  pendingDoses(groupId: string, days: string[]): Promise<DueDose[]>;
  activeDevices(accountId: string): Promise<ActiveDevice[]>;
  sentDoseIds(accountId: string, doseIds: string[]): Promise<string[]>;
  recordSend(doseId: string, accountId: string, groupId: string, at: Date): Promise<void>;
  markInvalid(deviceId: string, at: Date): Promise<void>;
  /** Deletes registrations invalid for 30+ days (decision 0019); answers how many. */
  sweepInvalid(before: Date): Promise<number>;
}

/** What a device shows; the topic tells the worker which screen to open. No health data. */
export type PushMessage = { title: string; body: string; topic?: 'meal' | 'water' };

/** The push port: one send per device; 'invalid' when the service refuses the address. */
export interface PushSender {
  send(device: ActiveDevice, payload: PushMessage): Promise<'delivered' | 'invalid'>;
}
