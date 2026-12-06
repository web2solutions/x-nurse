import { z } from 'zod';

/** GET /v1/health: the API is up and reaches Postgres (S0, AGENTS.md section 9). */
export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  database: z.enum(['ok', 'unavailable']),
  migration: z.string().nullable(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
