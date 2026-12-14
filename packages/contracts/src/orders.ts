import { z } from 'zod';
import { daySchema } from './progress';

/** Order and spending contracts (012/FR-030..FR-033; 001/FR-034, FR-035, FR-042). */

export const orderStates = ['open', 'in_transit', 'received', 'cancelled'] as const;

export const orderItemInputSchema = z.object({
  productSlug: z.string().min(1).max(120),
  quantity: z.number().positive().max(10_000),
  /** Milligrams in one unit, so receiving can size the arriving item. Zero when unknown. */
  contentMg: z.number().min(0).max(1_000_000)
    .default(0),
  costUsd: z.number().min(0).max(1_000_000),
});

export const newOrderSchema = z.object({
  orderedOn: daySchema,
  notes: z.string().trim().max(500)
    .default(''),
  items: z.array(orderItemInputSchema).min(1).max(20),
});

export const orderItemSchema = z.object({
  id: z.string(),
  productName: z.string(),
  quantity: z.number(),
  contentMg: z.number(),
  costUsd: z.number(),
  inventoryItemId: z.string().nullable(),
});

export const orderSchema = z.object({
  id: z.string(),
  orderedOn: daySchema,
  state: z.enum(orderStates),
  notes: z.string(),
  amountUsd: z.number(),
  items: z.array(orderItemSchema),
  createdAt: z.string(),
});

export const orderListSchema = z.object({ orders: z.array(orderSchema) });

export const moneySchema = z.object({ usd: z.number(), brl: z.number().nullable() });

export const rateViewSchema = z.object({
  rate: z.number(),
  hour: z.string(),
  source: z.enum(['automatic', 'manual']),
});

export const spendingSchema = z.object({
  month: moneySchema,
  year: moneySchema,
  months: z.array(z.object({ month: z.string(), usd: z.number(), brl: z.number().nullable() })),
  rate: rateViewSchema.nullable(),
});

export const currentRateSchema = z.object({ rate: rateViewSchema.nullable() });

export type NewOrder = z.input<typeof newOrderSchema>;
export type Order = z.infer<typeof orderSchema>;
export type Spending = z.infer<typeof spendingSchema>;
export type RateView = z.infer<typeof rateViewSchema>;

export const orderPaths = {
  orders: '/v1/app/orders',
  ship: '/v1/app/orders/:id/ship',
  receive: '/v1/app/orders/:id/receive',
  cancel: '/v1/app/orders/:id/cancel',
  spending: '/v1/app/spending',
  rate: '/v1/app/exchange-rate',
} as const;
