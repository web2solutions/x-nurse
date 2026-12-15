import { z } from 'zod';

/** Group feed, alert preference, and device contracts (001/FR-025, FR-047; 002/FR-011; XNU-62). */

export const alertsPaths = {
  /** The group's facts of one local day, derived on read (001/FR-025). */
  feed: '/v1/feed',
  /** The account's alert preference: on or off, a local window, and the lead (001/FR-047). */
  preference: '/v1/alerts/preference',
  /** The VAPID public key the PushManager subscribes with; null when push is off. */
  pushKey: '/v1/alerts/push-key',
  /** The account's device registrations (002/FR-011). */
  devices: '/v1/devices',
  device: '/v1/devices/:id',
  /** The device-alerts tick pg_cron calls with the job secret (001/FR-047). */
  jobDeviceAlerts: '/v1/jobs/device-alerts',
} as const;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const alertPreferenceSchema = z.object({
  enabled: z.boolean(),
  windowStart: time,
  windowEnd: time,
  leadMinutes: z.number().int().min(1).max(240),
});

export const feedFactSchema = z.object({
  kind: z.enum(['protocol_started', 'dose_confirmed', 'item_reconstituted', 'expiry', 'low_stock']),
  at: z.string(),
  refId: z.string(),
  name: z.string(),
  detail: z.string(),
});

export const feedSchema = z.object({ facts: z.array(feedFactSchema) });

export const deviceSchema = z.object({
  id: z.string(),
  platform: z.enum(['web', 'fcm', 'apns']),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  invalidAt: z.string().nullable(),
});

export const deviceListSchema = z.object({ devices: z.array(deviceSchema) });

export const registerDeviceSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(512), auth: z.string().min(1).max(512) }),
  platform: z.enum(['web', 'fcm', 'apns']),
});

export const pushKeySchema = z.object({ publicKey: z.string().nullable() });

/** The tick's tally (001/FR-047): sent, failed, skipped, invalidated, swept. */
export const deviceAlertRunSchema = z.object({
  affected: z.number().int(),
  failures: z.number().int(),
  skipped: z.number().int(),
  invalid: z.number().int(),
  swept: z.number().int(),
});

export const feedQuerySchema = z.object({ day });

export type AlertPreferenceView = z.infer<typeof alertPreferenceSchema>;
export type FeedFactView = z.infer<typeof feedFactSchema>;
export type FeedView = z.infer<typeof feedSchema>;
export type DeviceItemView = z.infer<typeof deviceSchema>;
export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;
export type DeviceAlertRunView = z.infer<typeof deviceAlertRunSchema>;
