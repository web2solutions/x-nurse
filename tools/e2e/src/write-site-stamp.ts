import SiteBuildStamp from './site-build-stamp.ts';

export type StampEnv = Record<string, string | undefined>;

/** Writes the compiled public origins after a production site build (024/FR-005). */
export default class WriteSiteStamp {
  static origins(env: StampEnv): {
    api: string;
    web: string;
    site: string;
    backoffice: string;
  } {
    return {
      api: env.NEXT_PUBLIC_API_URL ?? '',
      web: env.NEXT_PUBLIC_APP_URL ?? '',
      site: env.NEXT_PUBLIC_SITE_URL ?? '',
      backoffice: env.BACKOFFICE_ORIGIN ?? '',
    };
  }

  static execute(root: string, env: StampEnv): void {
    const origins = WriteSiteStamp.origins(env);
    if (!origins.api || origins.api !== env.API_ORIGIN || !origins.web
      || !origins.site || !origins.backoffice) {
      throw new Error(
        'Site build stamp needs matching API_ORIGIN and NEXT_PUBLIC_API_URL, NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_SITE_URL and BACKOFFICE_ORIGIN.',
      );
    }
    new SiteBuildStamp(root).write(origins);
  }
}

if (import.meta.main) {
  try {
    WriteSiteStamp.execute(process.cwd(), process.env);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
