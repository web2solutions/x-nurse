import type { SiteBuildOrigins } from './site-build-stamp.ts';
import SiteBuildStamp from './site-build-stamp.ts';

/** Production browser suites refuse a site build compiled for other origins (024/AC-005.1). */
export default function assertProductionSiteStamp(origins: SiteBuildOrigins): void {
  if (process.env.E2E_SITE_PRODUCTION !== '1') return;
  new SiteBuildStamp(process.cwd()).assertMatch({
    api: origins.api,
    web: origins.web,
    site: origins.site,
    backoffice: origins.backoffice,
  });
}
