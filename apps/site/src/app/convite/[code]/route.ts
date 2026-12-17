import { NextResponse } from 'next/server';
import { catalog } from '../../../lib/catalog';
import { APP_URL } from '../../../lib/urls';

export const dynamic = 'force-dynamic';

const CODE = /^[a-z0-9][a-z0-9-]{1,63}$/u;

/**
 * The affiliate landing (005/FR-014, 001/FR-037): opening an affiliate link records one click
 * for that affiliate and leads to the customer app's sign-up carrying the code. The landing is
 * not indexable (005/FR-018); robots.txt disallows the route.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.trim().toLowerCase();
  const signUp = new URL(`${APP_URL}/criar-conta`);
  if (CODE.test(code)) {
    // The app trusts the landing with the click (via=convite) and only records one itself when
    // an old direct link arrives without it.
    await catalog.recordAffiliateClick(code).catch(() => {});
    signUp.searchParams.set('ref', code);
    signUp.searchParams.set('via', 'convite');
  }
  const response = NextResponse.redirect(signUp, 307);
  response.headers.set('x-robots-tag', 'noindex');
  return response;
}
