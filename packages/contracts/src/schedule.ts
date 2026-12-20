import { z } from 'zod';
import { injectionSiteSchema } from './injection-site';

/** Protocol and dose contracts (XNU-81, XNU-116, XNU-119, XNU-175, 001/FR-010, FR-011). */

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

/** A window end is exclusive; '24:00' is allowed only there, never as a start (001/FR-038). */
const windowStart = time;
const windowEnd = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/u);

/** A routine window of the group or of one member (001/FR-038, decision 0019 item 20). */
export const routineWindowSchema = z.object({
  id: z.string(),
  /** Null on the group's own windows; set on a member override. */
  memberId: z.string().nullable(),
  name: z.string().trim().min(1).max(40),
  startsAt: windowStart,
  endsAt: windowEnd,
  position: z.number().int().min(0),
});

/** The whole window set of one scope; the position is the array order (001/FR-038). */
export const saveWindowsSchema = z.object({
  windows: z.array(z.object({
    name: z.string().trim().min(1).max(40),
    startsAt: windowStart,
    endsAt: windowEnd,
  })).max(8),
});

/** The GET windows response; both save routes answer the same shape without `own`. */
export const windowsListSchema = z.object({
  windows: z.array(routineWindowSchema),
  own: z.boolean().default(false),
});

/** The answer of a window confirm or reject: decided doses and the ones left pending. */
export const windowDecisionSchema = z.object({
  decided: z.number().int().min(0),
  left: z.number().int().min(0),
});
const frequency = z.enum([
  'daily',
  'twice_a_day',
  'weekly',
  'every_two_weeks',
  'alternate_days',
  'every_n_days',
  'as_needed',
  '2_per_week',
  '3_per_week',
  '4_per_week',
  '5_per_week',
  '6_per_week',
]);
const weekdays = z.array(z.number().int().min(0).max(6)).max(6);

/** One ordered titration phase of a member's use (001/FR-016, AC-016.1). */
export const titrationPhaseSchema = z.object({
  doseMg: z.number().positive().max(1_000_000),
  /** Phase 1 ends after this many taken doses; null leaves the end to endOn. */
  endAfterDoses: z.number().int().min(1).nullable()
    .default(null),
  /** The last phase ends on this local day; null leaves the phase open. */
  endOn: day.nullable().default(null),
});
export type TitrationPhase = z.infer<typeof titrationPhaseSchema>;

/** Dose adjustment reasons (012/FR-004, 001/FR-017). */
export const adjustmentReasons = [
  'titration_up',
  'titration_down',
  'side_effect',
  'tolerance',
  'optimization',
  'manual',
] as const;

export const newProtocolSchema = z.object({
  itemId: z.string().min(1).max(64),
  doseMg: z.number().positive().max(1_000_000),
  frequency,
  weekday: z.number().int().min(0).max(6)
    .nullable()
    .optional(),
  weekdays: weekdays.optional(),
  intervalDays: z.number().int().min(1).max(366)
    .nullable()
    .optional(),
  times: z.array(time).max(2),
  /** 001/FR-016: ordered titration phases of the member's use; absent means a single dose. */
  phases: z.array(titrationPhaseSchema).max(2).optional(),
  state: z.enum(['draft', 'active']).optional(),
  /** The routine window the protocol points at; null derives it from the dose time (FR-038). */
  windowId: z.string().min(1).max(64)
    .nullable()
    .optional(),
  /**
   * 001/FR-026: the reason the person confirmed a free-text proposal with. Recorded as the
   * first adjustment of the new protocol (previous dose null); absent keeps the create
   * silent, as the plain form has no reason.
   */
  reason: z.enum(adjustmentReasons).optional(),
  reasonNote: z.string().trim().max(280).nullable()
    .optional(),
});

export const protocolSchema = z.object({
  id: z.string(),
  productId: z.string(),
  itemId: z.string(),
  name: z.string(),
  doseMg: z.number().nullable(),
  frequency,
  weekday: z.number().nullable(),
  weekdays: weekdays.default([]),
  intervalDays: z.number().int().nullable().default(null),
  times: z.array(time),
  phases: z.array(titrationPhaseSchema).default([]),
  state: z.enum(['draft', 'active', 'paused', 'completed']),
  startedOn: day,
  endedOn: day.nullable(),
  memberId: z.string().nullable(),
  memberEmail: z.string().nullable(),
  kind: z.enum(['explicit', 'ad-hoc']),
  description: z.string().default(''),
  notes: z.string().nullable().default(null),
  plannedEnd: day.nullable().default(null),
  windowId: z.string().nullable().default(null),
});

/** The protocol detail fields of 012/FR-001. */
export const editProtocolDetailSchema = z.object({
  description: z.string().trim().max(500)
    .default(''),
  notes: z.string().trim().max(1000).nullable()
    .optional(),
  plannedEnd: day.nullable()
    .optional(),
});

export const adherenceSchema = z.object({
  scheduled: z.number().int().min(0),
  taken: z.number().int().min(0),
  skipped: z.number().int().min(0),
  percentage: z.number().min(0).max(100),
  /** Days the linked item's remaining lasts at the current daily dose; null when unknown. */
  daysLeft: z.number().nullable(),
});

export const adjustmentSchema = z.object({
  id: z.string(),
  previousDoseMg: z.number().nullable(),
  newDoseMg: z.number().nullable(),
  previousFrequency: z.string().nullable(),
  newFrequency: z.string().nullable(),
  reason: z.enum(adjustmentReasons),
  note: z.string().nullable(),
  effectiveOn: day,
  createdAt: z.string(),
});

export const adjustmentListSchema = z.object({ adjustments: z.array(adjustmentSchema) });

export const editProtocolSchema = newProtocolSchema.extend({
  reason: z.enum(adjustmentReasons).optional(),
  reasonNote: z.string().trim().max(280).nullable()
    .optional(),
});

/** 001/FR-015 (AC-015.1): the member that receives the copied configuration. */
export const copyProtocolSchema = z.object({
  memberId: z.string().min(1),
});

export type CopyProtocol = z.input<typeof copyProtocolSchema>;

export const editDoseSchema = z.object({
  doseMg: z.number().positive().max(1_000_000),
  /** Stock in this slice is milligrams, so another unit is refused rather than mis-counted. */
  unit: z.literal('mg'),
  note: z.string().trim().max(280).nullable()
    .optional(),
});

export const batchSchema = z.object({
  itemId: z.string().min(1).max(64),
  amountsMg: z.array(z.number().positive().max(1_000_000)).min(2).max(20),
});

export const protocolListSchema = z.object({ protocols: z.array(protocolSchema) });

export const doseSchema = z.object({
  id: z.string(),
  protocolId: z.string(),
  itemId: z.string(),
  name: z.string(),
  dueOn: day,
  dueTime: time,
  doseMg: z.number(),
  state: z.enum(['pending', 'taken', 'rejected']),
  usageLogId: z.string().nullable(),
  origin: z.enum(['manual', 'automatic']).nullable(),
  note: z.string().nullable(),
  /**
   * The rotation suggestion of 001/FR-022 (decision 0019 item 18): the next site of the member's
   * sequence for the dose's product. Null on other endpoints and when the sequence is empty.
   */
  suggestedSite: injectionSiteSchema.nullable().default(null),
  /** The routine window the dose belongs to (FR-038); null keeps the end-of-day rule. */
  windowId: z.string().nullable().default(null),
  /** The member of the dose's cycle (decision 0011); null on doses of the caller's own cycles. */
  memberId: z.string().nullable().default(null),
  /** The combined injection the confirmation belongs to (FR-039); null when not part of one. */
  injectionGroupId: z.string().nullable().default(null),
});

/** `earlier` lists the doses assume mode closed in the last week (decision 0010). `windows`
 * names the windows of the day's doses, so the screen can group them (001/FR-038). */
export const todaySchema = z.object({
  day,
  doses: z.array(doseSchema),
  earlier: z.array(doseSchema),
  windows: z.array(routineWindowSchema).default([]),
});

export type NewProtocol = z.input<typeof newProtocolSchema>;
export type EditProtocol = z.input<typeof editProtocolSchema>;
export type Protocol = z.infer<typeof protocolSchema>;
export type ProtocolDetail = z.input<typeof editProtocolDetailSchema>;
export type Adherence = z.infer<typeof adherenceSchema>;
export type Adjustment = z.infer<typeof adjustmentSchema>;
export type AdjustmentReason = (typeof adjustmentReasons)[number];
export type Dose = z.infer<typeof doseSchema>;
/** The Agenda week (001/FR-052): seven local days, Monday through Sunday. */
export const weekSchema = z.object({
  today: day,
  timeZone: z.string().min(1),
  monday: day,
  windows: z.array(routineWindowSchema),
  days: z.array(z.object({
    day,
    doses: z.array(doseSchema),
  })).length(7),
});

export type Today = z.infer<typeof todaySchema>;
export type Week = z.infer<typeof weekSchema>;
export type RoutineWindow = z.infer<typeof routineWindowSchema>;
export type SaveWindows = z.input<typeof saveWindowsSchema>;

/**
 * 001/FR-026, NFR-004 (XNU-192): a free-text protocol proposal. It is produced in our own
 * process and is never saved on its own — the person's confirmation is the first write,
 * and it writes the confirmed fields, not the text.
 */
export const proposalSchema = z.object({
  saved: z.literal(false),
  dose: z.string().nullable(),
  unit: z.string().nullable(),
  frequency: frequency.nullable(),
  intervalDays: z.number().int().min(1).nullable(),
  weekdays,
  time: z.string().nullable(),
  ambiguities: z.array(z.string()),
});
export type Proposal = z.infer<typeof proposalSchema>;

export const proposeProtocolSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

export const schedulePaths = {
  protocols: '/v1/app/protocols',
  proposals: '/v1/app/protocols/proposals',
  protocol: '/v1/app/protocols/:id',
  detail: '/v1/app/protocols/:id/detail',
  adherence: '/v1/app/protocols/:id/adherence',
  adjustments: '/v1/app/protocols/:id/adjustments',
  pause: '/v1/app/protocols/:id/pause',
  resume: '/v1/app/protocols/:id/resume',
  complete: '/v1/app/protocols/:id/complete',
  reuse: '/v1/app/protocols/:id/reuse',
  copy: '/v1/app/protocols/:id/copy',
  today: '/v1/app/today',
  week: '/v1/app/schedule/week',
  dose: '/v1/app/doses/:id',
  confirm: '/v1/app/doses/:id/confirm',
  reject: '/v1/app/doses/:id/reject',
  undo: '/v1/app/doses/:id/undo',
  batch: '/v1/app/doses/batch',
  combinedInjection: '/v1/app/doses/combined-injection',
  windows: '/v1/app/windows',
  groupWindows: '/v1/app/group/windows',
  windowConfirm: '/v1/app/windows/:id/confirm',
  windowReject: '/v1/app/windows/:id/reject',
} as const;

export const batchResultSchema = z.object({
  deductedMg: z.number(),
  confirmed: z.boolean(),
});
