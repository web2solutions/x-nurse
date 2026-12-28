'use client';

import { type ReactNode, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { cn } from '../cn';
import InterfaceCopy from '../interface-copy';
import { useUiSay } from '../ui-locale';
import { Button } from './primitives';
import type { LinkComponent } from './layout';
import useFocusTrap from './UI/use-focus-trap';

export type NavItem = { href: string; label: string; icon: ReactNode; badge?: string; poc?: boolean };

/** Signed-in shell: sidebar on desktop, drawer plus bottom bar on mobile. Used by the customer app and the backoffice. */
export function AppShell({
  nav, current, Link, brand, topbar, footer, mobileNav, children,
}: {
  nav: { title?: string; items: NavItem[] }[];
  current: string;
  Link: LinkComponent;
  brand: ReactNode;
  topbar: ReactNode;
  footer?: ReactNode;
  mobileNav?: NavItem[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const say = useUiSay();
  const language = typeof document === 'undefined' ? 'pt' : document.documentElement.lang;
  const locale = InterfaceCopy.locale(language);
  const panelRef = useFocusTrap<HTMLElement>(open, () => setOpen(false));
  const isActive = (href: string) => current === href || (href !== '/' && current.startsWith(`${href}/`));
  const sidebar = (
    <nav aria-label={say("Principal")} className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
      {nav.map((group) => (
        <div key={group.title ?? 'main'} className="flex flex-col gap-0.5">
          {group.title ? <p className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-subtle">{group.title}</p> : null}
          {group.items.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                {...(active ? { 'aria-current': 'page' as const } : {})}
                {...(item.poc ? { 'aria-disabled': true as const, title: InterfaceCopy.text(locale, 'comingSoonHint') } : {})}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors [&_svg]:size-4',
                  active ? 'bg-primary/10 font-medium text-primary' : 'text-muted hover:bg-elevated hover:text-foreground',
                  item.poc && !active ? 'opacity-60' : '',
                )}
              >
                {item.icon}
                <span className="flex-1 truncate" title={item.label}>{item.label}</span>
                {item.poc ? (
                  <span className="rounded-full border border-input px-1.5 text-[10px] font-semibold uppercase tracking-wide text-subtle">
                    {InterfaceCopy.text(locale, 'comingSoon')}
                  </span>
                ) : null}
                {!item.poc && item.badge ? <span className="rounded-full bg-accent/15 px-1.5 text-[10px] font-semibold text-accent">{item.badge}</span> : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr] print:block">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-surface lg:flex print:hidden">
        <div className="flex h-16 items-center border-b border-border px-5">{brand}</div>
        {sidebar}
        {footer ? <div className="border-t border-border p-3">{footer}</div> : null}
      </aside>
      {open ? (
        <div className="fixed inset-0 z-40 bg-black/60 lg:hidden">
          <aside
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={InterfaceCopy.text(locale, 'menu')}
            tabIndex={-1}
            className="flex h-full w-72 flex-col border-r border-border bg-surface outline-none"
          >
            <div className="flex h-16 items-center justify-between border-b border-border px-5">
              {brand}
              <Button variant="ghost" size="icon" data-autofocus="" aria-label={InterfaceCopy.text(locale, 'closeMenu')} onClick={() => setOpen(false)}><X /></Button>
            </div>
            {sidebar}
            {footer ? <div className="border-t border-border p-3">{footer}</div> : null}
          </aside>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col">
        <header className="@container sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-background/80 px-2 backdrop-blur sm:gap-x-3 sm:px-4 lg:px-8 print:hidden">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={InterfaceCopy.text(locale, 'openMenu')} onClick={() => setOpen(true)}><Menu /></Button>
          {topbar}
        </header>
        <main className={cn('flex-1 px-4 py-6 lg:px-8 lg:py-8', mobileNav ? 'pb-24 lg:pb-8' : '')}>{children}</main>
      </div>
      {mobileNav ? (
        <nav aria-label={say("Atalhos")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-surface/95 backdrop-blur lg:hidden print:hidden">
          {mobileNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn('flex flex-col items-center gap-1 py-2.5 text-[11px] [&_svg]:size-5', isActive(item.href) ? 'text-primary' : 'text-muted')}
            >
              {item.icon}
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

