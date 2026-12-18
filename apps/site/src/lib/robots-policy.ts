export type RobotsPolicy = {
  rules: { userAgent: string; allow?: string; disallow?: string | string[] };
  sitemap?: string;
};

/** Public robots. The hosted preview asks crawlers to stay out; the product site does not. */
export function robotsPolicy(env: Record<string, string | undefined>): RobotsPolicy {
  if (env.APP_ENV === 'preview') {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  const site = env.NEXT_PUBLIC_SITE_URL ?? 'http://127.0.0.1:3100';
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/internal', '/p', '/convite'] },
    sitemap: `${site}/sitemap.xml`,
  };
}
