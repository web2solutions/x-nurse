import { z } from 'zod';

/** Injection-site contracts (001/FR-022, FR-044; decision 0019 item 18, XNU-175). */

export const injectionSiteSchema = z.object({
  id: z.string(),
  code: z.string(),
  label: z.string(),
  /** The member who added it; null for one of the eight initial system sites. */
  memberId: z.string().nullable(),
});

export const injectionSiteListSchema = z.object({ sites: z.array(injectionSiteSchema) });

export const addInjectionSiteSchema = z.object({
  label: z.string().trim().min(1).max(60),
});

/** A confirmation may follow the suggestion with a site, or ignore it (001/FR-022). */
export const confirmDoseSchema = z.object({
  siteId: z.string().uuid().nullable().optional(),
});

export const injectionSitePaths = {
  sites: '/v1/app/injection-sites',
} as const;

export type InjectionSite = z.infer<typeof injectionSiteSchema>;
