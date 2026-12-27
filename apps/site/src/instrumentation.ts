/** Runs once when the server starts. The pages are kept only where the host says where. */
export async function register(): Promise<void> {
  // The condition holds the import: Next also builds this file for a runtime without files, and
  // it leaves out only what is inside a condition like this one.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const directory = process.env.SITE_PAGES_DIR?.trim();
    if (directory) {
      const { startSitePages } = await import('./lib/pages/site-pages');
      // Not awaited: Next listens only after this function ends, and the pages come from Next.
      startSitePages(directory, process.env.PORT ?? '3100').catch(() => {});
    }
  }
}
