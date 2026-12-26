/**
 * Settings that keep a test API away from the services of the developer (XNU-411). The suites
 * inherit the shell and `.env`; there, SMTP_HOST would send test mail to a real queue, and
 * SITE_INTERNAL_URL would refresh another site. An empty value counts as not set in the API.
 */
export default class IsolatedServices {
  static of(site: string): Record<string, string> {
    return { SMTP_HOST: '', SMTP_PORT: '', SITE_INTERNAL_URL: site };
  }
}
