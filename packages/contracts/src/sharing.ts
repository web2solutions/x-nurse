import { z } from 'zod';
import { daySchema } from './progress';

/** Sharing contracts (012/FR-040..FR-042; 001/FR-030, FR-045). */

export const protocolLinkSchema = z.object({
  id: z.string(),
  protocolId: z.string(),
  protocolName: z.string(),
  token: z.string(),
  active: z.boolean(),
  createdAt: z.string(),
});

export const calendarTokenSchema = z.object({
  token: z.string(),
  active: z.boolean(),
  createdAt: z.string(),
});

export const sharingViewSchema = z.object({
  links: z.array(protocolLinkSchema),
  calendar: calendarTokenSchema.nullable(),
});

export const sharedLinkSchema = z.object({ link: protocolLinkSchema });

export const sharedCalendarSchema = z.object({ calendar: calendarTokenSchema });

/** What a protocol link releases (012/FR-040): name, substance, dose, frequency, and times.
 * Free-text fields (description, notes) never leave the session (012/NFR-002). */
export const publicProtocolSchema = z.object({
  name: z.string(),
  substance: z.object({
    product: z.string(),
    doseMg: z.number().nullable(),
    frequency: z.string(),
    times: z.array(z.string()),
    weekdays: z.array(z.number()),
    intervalDays: z.number().nullable(),
  }),
  startedOn: daySchema.nullable(),
  plannedEnd: daySchema.nullable(),
});

/** The calendar token feed (001/FR-045): time, substance, dose, and member. */
export const publicCalendarSchema = z.object({
  days: z.array(z.object({
    day: daySchema,
    doses: z.array(z.object({
      time: z.string(),
      substance: z.string(),
      doseMg: z.number(),
      member: z.string(),
    })),
  })),
});

export type SharingView = z.infer<typeof sharingViewSchema>;
export type CalendarToken = z.infer<typeof calendarTokenSchema>;
export type ProtocolLink = z.infer<typeof protocolLinkSchema>;
export type PublicProtocol = z.infer<typeof publicProtocolSchema>;
export type PublicCalendar = z.infer<typeof publicCalendarSchema>;

export const sharingPaths = {
  view: '/v1/app/sharing',
  shareProtocol: '/v1/app/protocols/:id/share',
  revokeLink: '/v1/app/sharing/links/:id/revoke',
  calendar: '/v1/app/sharing/calendar',
  revokeCalendar: '/v1/app/sharing/calendar/revoke',
  publicProtocol: '/v1/public/protocol-links/:token',
  publicCalendar: '/v1/public/calendar/:token',
} as const;
