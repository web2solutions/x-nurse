'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChevronDown, Menu, Search, X,
} from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { APP_URL } from '../lib/urls';
import type { SearchRecord } from '../lib/search';
import { AccountNav } from './account-nav';
import { HeaderDisclosure } from './header-disclosure';
import { SiteSearch } from './site-search';
import { useSiteSession } from './use-session';

type NavLink = { href: string; label: string };
type CatalogLink = NavLink & { count: string };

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
      <span className="public-display text-base font-bold tracking-tight max-[22.4rem]:sr-only">X-Coach</span>
    </span>
  );
}

/** Foods stay a direct link; every other catalog opens from Catálogos (005/FR-035). */
const DIRECT_CATALOG = '/alimentos';

const within = (path: string, href: string): boolean => (
  path === href || path.startsWith(`${href}/`)
);

const countLabel = (href: string, records: SearchRecord[]): string => {
  const total = records.filter((record) => record.href.startsWith(`${href}/`)).length;
  if (href === '/stacks') return total === 1 ? '1 combinação' : `${total} combinações`;
  return total === 1 ? '1 ficha' : `${total} fichas`;
};

/** `page` names the current page itself, and `true` the section that holds it. */
const currentMark = (path: string, href: string): 'page' | 'true' | undefined => {
  if (path === href) return 'page';
  return within(path, href) ? 'true' : undefined;
};

function NavItem({
  link, path, onNavigate, count, className,
}: {
  link: NavLink;
  path: string;
  onNavigate?: () => void;
  count?: string;
  className?: string;
}) {
  return (
    <Link
      href={link.href}
      onClick={onNavigate}
      aria-current={currentMark(path, link.href)}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors',
        within(path, link.href)
          ? 'bg-primary/10 text-primary'
          : 'text-muted hover:bg-elevated hover:text-foreground',
        className,
      )}
    >
      <span>{link.label}</span>
      {count ? <span className="ml-auto text-xs text-muted">{count}</span> : null}
    </Link>
  );
}

const panelStyle = 'z-50 overflow-y-auto overscroll-contain border-border bg-background shadow-xl';
/** Below the wide layout a panel covers the page from the header down, without moving it. */
const sheetStyle = cn(
  panelStyle,
  'absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] border-y px-4 py-3',
);

function WideNav({ catalogs, links, path }: {
  catalogs: CatalogLink[]; links: NavLink[]; path: string;
}) {
  const inside = catalogs.some((catalog) => within(path, catalog.href));
  return (
    <nav aria-label="Principal" className="hidden flex-wrap items-center gap-1 lg:flex">
      {catalogs.length > 0 ? (
        <HeaderDisclosure
          key={path}
          className="relative"
          controlClassName={cn('gap-1.5 px-2.5', inside ? 'bg-primary/10 text-primary' : 'text-muted')}
          panel={({ id, open, close }) => (
            <div
              id={id}
              hidden={!open}
              className={cn(
                panelStyle,
                'absolute left-0 top-full mt-2 w-[30rem] max-w-[calc(100vw-3rem)]',
                'max-h-[calc(100dvh-5rem)] rounded-xl border p-2',
              )}
            >
              <ul className="grid grid-cols-2 gap-1">
                {catalogs.map((catalog) => (
                  <li key={catalog.href}>
                    <NavItem link={catalog} path={path} count={catalog.count} onNavigate={close} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        >
          {(open) => (
            <>
              Catálogos
              <ChevronDown
                className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')}
                aria-hidden
              />
            </>
          )}
        </HeaderDisclosure>
      ) : null}
      {links.map((link) => <NavItem key={link.href} link={link} path={path} />)}
    </nav>
  );
}

function NarrowMenu({
  catalogs, links, path, anonymous,
}: {
  catalogs: CatalogLink[]; links: NavLink[]; path: string; anonymous: boolean;
}) {
  return (
    <HeaderDisclosure
      key={path}
      className="lg:hidden"
      controlClassName="size-11 justify-center"
      label={(open) => (open ? 'Fechar menu' : 'Abrir menu')}
      panel={({ id, open, close }) => (
        <nav id={id} hidden={!open} aria-label="Principal (móvel)" className={sheetStyle}>
          {anonymous ? (
            <a
              href={`${APP_URL}/entrar`}
              className="mb-3 flex min-h-11 items-center justify-center rounded-lg border border-input text-sm font-medium hover:bg-elevated sm:hidden"
            >
              Entrar
            </a>
          ) : null}
          {catalogs.length > 0 ? (
            <>
              <p className="px-2.5 pb-1 text-xs font-medium uppercase tracking-wider text-muted">Catálogos</p>
              <ul className="mb-3 grid gap-x-3 border-b border-border pb-3 sm:grid-cols-2">
                {catalogs.map((catalog) => (
                  <li key={catalog.href}>
                    <NavItem link={catalog} path={path} count={catalog.count} onNavigate={close} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <ul className="grid gap-x-3 sm:grid-cols-2">
            {links.map((link) => (
              <li key={link.href}><NavItem link={link} path={path} onNavigate={close} /></li>
            ))}
          </ul>
        </nav>
      )}
    >
      {(open) => (open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />)}
    </HeaderDisclosure>
  );
}

function NarrowSearch({ records, path }: { records: SearchRecord[]; path: string }) {
  return (
    <HeaderDisclosure
      key={path}
      className="ml-auto md:hidden"
      controlClassName="size-11 justify-center"
      label={(open) => (open ? 'Fechar busca' : 'Abrir busca')}
      panel={({ id, open, close }) => (
        <div id={id} hidden={!open} className="absolute inset-x-0 top-full border-y border-border bg-background px-4 py-3 shadow-xl">
          {open ? <SiteSearch records={records} focusOnOpen onNavigate={close} /> : null}
        </div>
      )}
    >
      {(open) => (open ? <X className="size-5" aria-hidden /> : <Search className="size-5" aria-hidden />)}
    </HeaderDisclosure>
  );
}

/**
 * One row at every width (005/FR-035). 005/FR-002: the server passes only the catalogs that
 * have a published item, so a section without published content stays out of the navigation
 * until it exists. The guide link follows the same rule: no published article, no link.
 */
export function SiteHeader({
  catalogs, records, guide,
}: {
  catalogs: NavLink[];
  records: SearchRecord[];
  guide: boolean;
}) {
  const path = usePathname();
  const account = useSiteSession();
  const grouped = catalogs
    .filter((catalog) => catalog.href !== DIRECT_CATALOG)
    .map((catalog) => ({ ...catalog, count: countLabel(catalog.href, records) }));
  const links = [
    ...catalogs.filter((catalog) => catalog.href === DIRECT_CATALOG),
    { href: '/calculadoras', label: 'Calculadoras' },
    ...(guide ? [{ href: '/guia', label: 'Guia' }] : []),
  ];
  return (
    // Solid background: a translucent blurred header smears the logo over scrolled content.
    <header
      className="sticky top-0 z-40 border-b border-border bg-background"
      data-design="public-shell"
    >
      <div className="mx-auto flex min-h-16 max-w-7xl items-center gap-x-1 gap-y-1 px-4 py-2 sm:gap-x-3 lg:px-6">
        <Link href="/" aria-label="X-Coach, início" className="shrink-0"><Brand /></Link>
        <WideNav catalogs={grouped} links={links} path={path} />
        <div className="ml-auto hidden max-w-md flex-[1_1_14rem] md:block">
          <SiteSearch records={records} />
        </div>
        <NarrowSearch records={records} path={path} />
        <AccountNav account={account} />
        <NarrowMenu
          catalogs={grouped}
          links={links}
          path={path}
          anonymous={account.session.status === 'anonymous'}
        />
      </div>
    </header>
  );
}
