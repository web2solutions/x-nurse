// The function bundle is built before upload and is not committed.
// eslint-disable-next-line import/no-unresolved -- the bundle exists only in the deploy upload
import handler from './[...path].js';

if (!process.versions.bun?.startsWith('1.4.')) {
  throw new Error('The hosted API requires Bun 1.4.x.');
}

/** Vercel only invokes this function for one path segment, so the rewrite carries the real path. */
export default function preview(request, response) {
  const incoming = new URL(request.url ?? '/', 'http://preview.local');
  const path = incoming.searchParams.get('x_path');
  if (path !== null) {
    incoming.searchParams.delete('x_path');
    const search = incoming.searchParams.toString();
    request.url = `/${path}${search ? `?${search}` : ''}`;
  }
  return handler(request, response);
}
