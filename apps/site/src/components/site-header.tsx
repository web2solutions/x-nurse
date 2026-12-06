'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Search, X } from 'lucide-react';
import { Button, Logo, buttonVariants, cn } from '@x-nurse/ui';
import { APP_URL } from '../lib/urls';

const links = [
  { href: '/peptideos', label: 'Peptídeos' },
  { href: '/suplementos', label: 'Suplementos' },
  { href: '/calculadoras', label: 'Calculadoras' },
  { href: '/guia', label: 'Guia' },
  { href: '/glossario', label: 'Glossário' },
];

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 lg:px-8">
        <Link href="/" aria-label="x-nurse, início"><Logo /></Link>
        <nav aria-label="Principal" className="hidden flex-1 items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn('rounded-lg px-3 py-2 text-sm transition-colors', path.startsWith(l.href) ? 'text-primary' : 'text-muted hover:text-foreground')}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/peptideos" aria-label="Buscar no catálogo" className={buttonVariants({ variant: 'ghost', size: 'icon' })}><Search /></Link>
          <span className="hidden items-center rounded-lg border border-border text-xs sm:flex" role="group" aria-label="Idioma">
            <span className="rounded-l-lg bg-elevated px-2 py-1 font-medium">PT</span>
            <span className="px-2 py-1 text-muted">EN</span>
          </span>
          <a href={`${APP_URL}/entrar`} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden md:inline-flex')}>Entrar</a>
          <a href={`${APP_URL}/criar-conta`} className={buttonVariants({ size: 'sm' })}>Criar conta grátis</a>
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={open ? 'Fechar menu' : 'Abrir menu'} onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
      {open ? (
        <nav aria-label="Principal (móvel)" className="border-t border-border px-4 py-3 lg:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-elevated hover:text-foreground">{l.label}</Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
