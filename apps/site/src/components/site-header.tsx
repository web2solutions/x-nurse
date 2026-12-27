'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import {
  Button, cn,
} from '@x-nurse/ui';
import { CopyBook, type Locale } from '@x-nurse/i18n';
import { SiteSearch } from './site-search';
import type { SearchRecord } from '../lib/search';
import { AccountNav } from './account-nav';
import { SiteLanguage } from './site-language';
import SiteLocale from '../lib/site-locale';

type NavLink = { href: string; label: string };

function navPath(value: string): string {
  return value.length > 1 && value.endsWith('/') ? value.slice(0, -1) : value;
}

function isNavCurrentPage(pathname: string, href: string): boolean {
  return navPath(pathname) === navPath(href);
}

function Brand() {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span
        className="grid size-8 place-items-center rounded-[10px] border border-primary/50 bg-primary/15 shadow-[0_0_24px_-8px_var(--color-primary)]"
        aria-hidden
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none">
          <path d="M7 7l10 10M17 7L7 17" className="stroke-primary" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="12" cy="12" r="2" className="fill-accent" />
        </svg>
      </span>
      <span className="public-display text-base font-bold tracking-tight">X-Coach</span>
    </span>
  );
}

/**
 * 005/FR-002: the server passes only the catalogs that have a published item, so a section
 * without published content stays out of the navigation until it exists. The guide link
 * follows the same rule: no published article, no link.
 */
export function SiteHeader({
  catalogs, records, guide, locale,
}: {
  catalogs: NavLink[];
  records: SearchRecord[];
  guide: boolean;
  locale: Locale;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const say = (source: string) => CopyBook.site(locale, source);
  const links = [
    ...catalogs,
    { href: SiteLocale.publicPath(locale, '/calculadoras'), label: say('Calculadoras') },
    ...(guide ? [{ href: SiteLocale.publicPath(locale, '/guia'), label: say('Guia') }] : []),
  ];
  return (
    // Solid background: a translucent blurred header smears the logo over scrolled content.
    <header
      className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-xl"
      data-design="public-shell"
    >
      <div
        className={
          'mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2'
          + ' lg:h-16 lg:flex-nowrap lg:gap-3 lg:px-6'
        }
      >
        <Link href={SiteLocale.publicPath(locale, '/')} aria-label={say('X-Coach, início')} className="shrink-0"><Brand /></Link>
        <nav
          aria-label={say('Principal')}
          className="hidden min-w-0 flex-1 flex-nowrap items-center gap-0.5 lg:flex"
        >
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={isNavCurrentPage(path, l.href) ? 'page' : undefined}
              className={cn(
                'whitespace-nowrap rounded-lg px-2 py-1.5 text-sm transition-colors',
                path.startsWith(l.href)
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted hover:bg-elevated/60 hover:text-foreground',
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div
          className={
            'min-w-0 w-full basis-full sm:w-auto sm:basis-auto sm:flex-1'
            + ' lg:w-40 lg:max-w-40 lg:flex-none'
          }
        >
          <SiteSearch records={records} />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <SiteLanguage locale={locale} internalPath={path} />
          <AccountNav />
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={open ? say('Fechar menu') : say('Abrir menu')}
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
        <nav
          id={menuId}
          hidden={!open}
          aria-label={say('Principal (móvel)')}
          className="border-t border-border bg-background px-4 py-3 lg:hidden"
        >
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={isNavCurrentPage(path, l.href) ? 'page' : undefined}
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-elevated hover:text-foreground"
            >
              {l.label}
            </Link>
          ))}
        </nav>
    </header>
  );
}
