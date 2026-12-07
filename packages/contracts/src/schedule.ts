import { z } from 'zod';

/** Protocol and dose contracts (XNU-81, 001/FR-010, FR-011, FR-013, FR-018, FR-019). */

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const newProtocolSchema = z.object({
  itemId: z.string().min(1).max(64),
  doseMg: z.number().positive().max(1_000_000),
  frequency: z.enum(['daily', 'weekly']),
  weekday: z.number().int().min(0).max(6)
    .nullable()
    .optional(),
  times: z.array(time).min(1).max(2),
});

export const protocolSchema = z.object({
  id: z.string(),
  productId: z.string(),
  itemId: z.string(),
  name: z.string(),
  doseMg: z.number().nullable(),
  frequency: z.enum(['daily', 'weekly']),
  weekday: z.number().nullable(),
  times: z.array(time),
  state: z.enum(['draft', 'active', 'paused', 'completed']),
  startedOn: day,
  endedOn: day.nullable(),
  memberId: z.string().nullable(),
  memberEmail: z.string().nullable(),
  kind: z.enum(['explicit', 'ad-hoc']),
});

export const editProtocolSchema = newProtocolSchema;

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
});

/** `earlier` lists the doses assume mode closed in the last week (decision 0010). */
export const todaySchema = z.object({
  day, doses: z.array(doseSchema), earlier: z.array(doseSchema),
});

export type NewProtocol = z.input<typeof newProtocolSchema>;
export type Protocol = z.infer<typeof protocolSchema>;
export type Dose = z.infer<typeof doseSchema>;
export type Today = z.infer<typeof todaySchema>;

export const schedulePaths = {
  protocols: '/v1/app/protocols',
  protocol: '/v1/app/protocols/:id',
  pause: '/v1/app/protocols/:id/pause',
  resume: '/v1/app/protocols/:id/resume',
  complete: '/v1/app/protocols/:id/complete',
  today: '/v1/app/today',
  dose: '/v1/app/doses/:id',
  confirm: '/v1/app/doses/:id/confirm',
  reject: '/v1/app/doses/:id/reject',
  undo: '/v1/app/doses/:id/undo',
  batch: '/v1/app/doses/batch',
} as const;

export const batchResultSchema = z.object({
  deductedMg: z.number(),
  confirmed: z.boolean(),
});
