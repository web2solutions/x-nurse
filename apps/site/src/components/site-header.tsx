'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import {
  Button, cn, Logo,
} from '@x-nurse/ui';
import { SiteSearch } from './site-search';
import type { SearchRecord } from '../lib/search';
import { AccountNav } from './account-nav';

type NavLink = { href: string; label: string };

/**
 * 005/FR-002: the server passes only the catalogs that have a published item, so a section
 * without published content stays out of the navigation until it exists. The guide link
 * follows the same rule: no published article, no link.
 */
export function SiteHeader({
  catalogs, records, guide,
}: {
  catalogs: NavLink[];
  records: SearchRecord[];
  guide: boolean;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const links = [
    ...catalogs,
    { href: '/calculadoras', label: 'Calculadoras' },
    ...(guide ? [{ href: '/guia', label: 'Guia' }] : []),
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
        <Link href="/" aria-label="X-Coach, início" className="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"><Logo className="text-base" /></Link>
        <nav
          aria-label="Principal"
          className="hidden min-w-0 flex-1 flex-nowrap items-center gap-0.5 lg:flex"
        >
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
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
          <AccountNav />
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={open ? 'Fechar menu' : 'Abrir menu'}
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
          aria-label="Principal (móvel)"
          className="border-t border-border bg-background px-4 py-3 lg:hidden"
        >
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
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
