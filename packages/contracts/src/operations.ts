import { z } from 'zod';

/** Scheduled work and the exchange rate (003/FR-019, FR-020). */
export const operationsPaths = {
  adminJobs: '/v1/admin/jobs',
  adminJobRerun: '/v1/admin/jobs/:job/rerun',
  adminRates: '/v1/admin/exchange-rates',
  /** The backoffice read of the site refresh queue (003/FR-029). */
  adminSiteRefresh: '/v1/admin/site-refresh',
  /** The retry sweep pg_cron calls with the job secret (002/FR-024). */
  jobSiteRefresh: '/v1/jobs/site-refresh',
  /** The hourly PTAX refresh pg_cron calls with the job secret (002/FR-012). */
  jobExchangeRate: '/v1/jobs/exchange-rate',
} as const;

/** A public-content write reads as confirmed or pending by the site refresh (002/FR-024). */
export const siteRefreshStateSchema = z.enum(['confirmed', 'pending']);

/** The queue read behind the backoffice pending state (003/FR-029). */
export const siteRefreshStatusSchema = z.object({
  pending: z.number().int(),
  scopes: z.array(z.string()),
  lastSucceededAt: z.string().nullable(),
});

export type SiteRefreshStateView = z.infer<typeof siteRefreshStateSchema>;
export type SiteRefreshStatusView = z.infer<typeof siteRefreshStatusSchema>;

export const scheduledRunSchema = z.object({
  id: z.string(),
  job: z.string(),
  status: z.enum(['running', 'succeeded', 'partial', 'failed']),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  affected: z.number().int(),
  failures: z.number().int(),
  error: z.string().nullable(),
  triggeredByEmail: z.string().nullable(),
});

export const jobStatusSchema = z.object({
  job: z.string(),
  last: scheduledRunSchema.nullable(),
  recent: z.array(scheduledRunSchema),
});

export const jobListSchema = z.object({ jobs: z.array(jobStatusSchema) });

export const jobRerunSchema = jobListSchema.extend({ run: scheduledRunSchema });

export const exchangeRateSchema = z.object({
  effectiveHour: z.string(),
  source: z.enum(['automatic', 'manual']),
  rate: z.number().positive(),
  reason: z.string().nullable(),
  recordedAt: z.string(),
});

export const exchangeRatesSchema = z.object({
  current: exchangeRateSchema.nullable(),
  history: z.array(exchangeRateSchema),
});

/** A manual USD to BRL rate; the reason says why the automatic source is not used. */
export const manualRateSchema = z.object({
  rate: z.number().positive().lt(1000),
  reason: z.string().trim().min(10).max(500),
});

export type ScheduledRunView = z.infer<typeof scheduledRunSchema>;
export type JobStatusView = z.infer<typeof jobStatusSchema>;
export type JobRerunView = z.infer<typeof jobRerunSchema>;
export type ExchangeRateView = z.infer<typeof exchangeRateSchema>;
export type ExchangeRatesView = z.infer<typeof exchangeRatesSchema>;
export type ManualRateInput = z.infer<typeof manualRateSchema>;
