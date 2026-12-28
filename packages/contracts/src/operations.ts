import { z } from 'zod';

/** Scheduled work and the exchange rate (003/FR-019, FR-020). */
export const operationsPaths = {
  adminJobs: '/v1/admin/jobs',
  adminJobRerun: '/v1/admin/jobs/:job/rerun',
  adminRates: '/v1/admin/exchange-rates',
  /** The backoffice read of the site refresh queue (003/FR-029). */
  adminSiteRefresh: '/v1/admin/site-refresh',
  /** The generated pages of the site: their state, and a generation by hand (039/FR-003). */
  adminSitePages: '/v1/admin/site-pages',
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

/** One signed call from the API to the site (002/FR-024, 039/FR-003). */
export const siteCallSchema = z.union([
  /** The instance forgets its reads. It forgets them when the call ends, and not before. */
  z.object({ tags: z.array(z.string().min(1).max(256)) }).strict(),
  /** Makes the pages of changed content, in a call of its own after every instance forgot. */
  z.object({ changed: z.array(z.string().min(1).max(256)) }).strict(),
  /** `all`, or the address of one page. */
  z.object({ generate: z.union([z.literal('all'), z.string().regex(/^\//u).max(300)]) }).strict(),
  z.object({ state: z.literal(true) }).strict(),
]);

const pageRunSchema = z.object({
  reason: z.string(), done: z.number().int(), total: z.number().int(), startedAt: z.string(),
});

/** What the site says about its generated pages; `kept` is false where it makes none. */
export const sitePagesSchema = z.union([
  z.object({ kept: z.literal(false) }),
  z.object({
    kept: z.literal(true),
    complete: z.boolean(),
    pages: z.number().int(),
    running: pageRunSchema.nullable(),
    last: z.object({
      reason: z.string(), pages: z.number().int(), seconds: z.number(), finishedAt: z.string(),
    }).nullable(),
    lastFullAt: z.string().nullable(),
    failures: z.array(z.object({ path: z.string(), reason: z.string() })),
    /** Every address that has a page. */
    addresses: z.array(z.string()),
  }),
]);

/** Clears the cache of the reads, and makes pages again (039/FR-003). */
export const sitePagesActionSchema = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('all') }).strict(),
  z.object({ scope: z.literal('cache') }).strict(),
  z.object({ scope: z.literal('page'), path: z.string().regex(/^\//u).max(300) }).strict(),
]);

export type SiteCall = z.infer<typeof siteCallSchema>;
export type SitePagesView = z.infer<typeof sitePagesSchema>;
export type SitePagesAction = z.infer<typeof sitePagesActionSchema>;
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
