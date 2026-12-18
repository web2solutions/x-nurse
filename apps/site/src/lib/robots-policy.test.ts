import { describe, expect, it } from 'bun:test';
import robots from '../app/robots';
import { robotsPolicy } from './robots-policy';

describe('robots policy', () => {
  it('keeps the public site indexable and lists the sitemap', () => {
    expect(robotsPolicy({})).toEqual({
      rules: { userAgent: '*', allow: '/', disallow: ['/internal', '/p', '/convite'] },
      sitemap: 'http://127.0.0.1:3100/sitemap.xml',
    });
    expect(robotsPolicy({ NEXT_PUBLIC_SITE_URL: 'https://x-coach.vercel.app' }).sitemap)
      .toBe('https://x-coach.vercel.app/sitemap.xml');
  });

  it('asks crawlers to stay out of the hosted preview', () => {
    expect(robotsPolicy({ APP_ENV: 'preview', NEXT_PUBLIC_SITE_URL: 'https://x-coach.vercel.app' }))
      .toEqual({ rules: { userAgent: '*', disallow: '/' } });
    const previous = process.env.APP_ENV;
    process.env.APP_ENV = 'preview';
    try {
      expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
    } finally {
      if (previous === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = previous;
    }
  });
});
