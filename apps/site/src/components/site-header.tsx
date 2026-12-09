'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Search, X } from 'lucide-react';
import {
  Button, Logo, buttonVariants, cn,
} from '@x-nurse/ui';
import { APP_URL } from '../lib/urls';

type NavLink = { href: string; label: string };

/**
 * 005/FR-002: the server passes only the catalogs that have a published item, so a section
 * without published content stays out of the navigation until it exists.
 */
export function SiteHeader({ catalogs }: { catalogs: NavLink[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const links = [...catalogs, { href: '/calculadoras', label: 'Calculadoras' }];
  const search = catalogs[0]?.href;
  return (
    // Solid background: a translucent blurred header smears the logo over scrolled content.
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-xl" data-design="public-shell">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 lg:px-8">
        <Link href="/" aria-label="x-nurse, início"><Logo className="public-display" /></Link>
        <nav aria-label="Principal" className="hidden flex-1 items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn('rounded-lg px-3 py-2 text-sm transition-colors', path.startsWith(l.href) ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated/60 hover:text-foreground')}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {search ? <Link href={search} aria-label="Buscar no catálogo" className={buttonVariants({ variant: 'ghost', size: 'icon' })}><Search /></Link> : null}
          <a href={`${APP_URL}/entrar`} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden md:inline-flex')}>Entrar</a>
          <a href={`${APP_URL}/criar-conta`} className={buttonVariants({ size: 'sm' })}>Criar conta grátis</a>
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
        <nav id={menuId} hidden={!open} aria-label="Principal (móvel)" className="border-t border-border bg-background px-4 py-3 lg:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-elevated hover:text-foreground">{l.label}</Link>
          ))}
        </nav>
    </header>
  );
}
