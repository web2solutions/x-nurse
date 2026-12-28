'use client';

import { useUiSay } from '../../../ui-locale';

import { type ReactNode, useEffect, useState } from 'react';
import {
  Menu, PanelLeftClose, PanelLeftOpen, X,
} from 'lucide-react';
import { cn } from '../../../cn';
import InterfaceCopy from '../../../interface-copy';
import { Button } from '../../primitives';
import type { LinkComponent } from '../../layout';
import useFocusTrap from '../use-focus-trap';

export type OperatorNavItem = { href: string; label: string; icon: ReactNode; count?: number };
export type OperatorNavGroup = { title?: string; items: OperatorNavItem[] };

const collapsedKey = 'x-nurse.operator.sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(collapsedKey) === '1';
  } catch {
    return false;
  }
}

/**
 * The backoffice frame of decision 0020: a fixed sidebar grouped by area that can shrink to
 * icons, a fixed topbar, and a content column that is the only part that scrolls. Below 1024 px
 * the sidebar becomes a drawer. The caller passes only the areas the operator's roles open.
 */
export function OperatorShell({
  nav, current, Link, brand, trail, topbar, account, children,
}: {
  nav: OperatorNavGroup[];
  current: string;
  Link: LinkComponent;
  brand: ReactNode;
  /** Compact brand shown when the sidebar is collapsed. */
  trail?: ReactNode;
  topbar: ReactNode;
  account: ReactNode;
  children: ReactNode;
}) {
  const say = useUiSay();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const language = typeof document === 'undefined' ? 'pt' : document.documentElement.lang;
  const locale = InterfaceCopy.locale(language);
  const panelRef = useFocusTrap<HTMLElement>(open, () => setOpen(false));
  useEffect(() => { setOpen(false); }, [current]);
  useEffect(() => {
    try {
      window.localStorage.setItem(collapsedKey, collapsed ? '1' : '0');
    } catch {
      // A blocked storage only means the choice is not remembered.
    }
  }, [collapsed]);
  const hrefs = nav.flatMap((group) => group.items.map((item) => item.href));
  const isActive = (href: string) => {
    const matches = hrefs.filter((item) => current === item || current.startsWith(`${item}/`));
    const longest = matches.reduce((best, item) => (item.length > best.length ? item : best), '');
    return longest === href;
  };

  const links = (compact: boolean) => (
    <nav aria-label={InterfaceCopy.text(locale, 'mainNavigation')} className="flex flex-1 flex-col gap-5 overflow-y-auto px-2 py-4">
      {nav.map((group) => (
        <div key={group.title ?? 'main'} className="flex flex-col gap-0.5">
          {group.title ? (
            <p className={cn('px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-subtle', compact && 'sr-only')}>
              {group.title}
            </p>
          ) : null}
          {group.items.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                {...(active ? { 'aria-current': 'page' as const } : {})}
                {...(compact ? { title: item.label } : {})}
                className={cn(
                  'relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors [&_svg]:size-4 [&_svg]:shrink-0',
                  'focus-visible:outline-2 focus-visible:outline-focus',
                  active
                    ? 'bg-primary/12 font-medium text-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary'
                    : 'text-muted hover:bg-elevated hover:text-foreground',
                  compact && 'justify-center px-0',
                )}
              >
                <span className={active ? 'text-primary-text' : ''}>{item.icon}</span>
                <span className={cn('flex-1 truncate', compact && 'sr-only')}>{item.label}</span>
                {item.count !== undefined && item.count > 0 && !compact ? (
                  <span className="rounded-full bg-accent/15 px-1.5 font-mono text-[10px] font-semibold text-accent">{item.count}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <aside
        className={cn(
          'hidden shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-150 lg:flex',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        <div className={cn('flex min-h-14 shrink-0 items-center border-b border-border', collapsed ? 'justify-center' : 'px-4')}>
          {collapsed ? (trail ?? brand) : brand}
        </div>
        {links(collapsed)}
        <div className="border-t border-border p-2">
          <Button
            variant="ghost"
            size="sm"
            className={cn('w-full text-muted', collapsed ? 'justify-center px-0' : 'justify-start')}
            aria-label={InterfaceCopy.text(locale, collapsed ? 'expandMenu' : 'collapseMenu')}
            aria-pressed={collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            {collapsed ? null : <span>{InterfaceCopy.text(locale, 'collapseMenu')}</span>}
          </Button>
        </div>
      </aside>
      {open ? (
        <div className="fixed inset-0 z-40 bg-black/60 lg:hidden">
          <aside
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={InterfaceCopy.text(locale, 'menu')}
            tabIndex={-1}
            className="flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-surface outline-none"
          >
            <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-1 border-b border-border px-[12px] py-2">
              {brand}
              <Button variant="ghost" size="icon" aria-label={InterfaceCopy.text(locale, 'closeMenu')} onClick={() => setOpen(false)}><X /></Button>
            </div>
            {links(false)}
          </aside>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-1 border-b border-border bg-surface/60 px-2 py-2 backdrop-blur sm:gap-3 sm:px-4 lg:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={InterfaceCopy.text(locale, 'openMenu')} onClick={() => setOpen(true)}><Menu /></Button>
          {topbar}
          <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1 sm:gap-2">{account}</div>
        </header>
        <main id="conteudo" className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          <div className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
