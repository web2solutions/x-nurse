'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChevronDown, Menu, Search, X,
} from 'lucide-react';
import { cn, Logo } from '@x-nurse/ui';
import { CopyBook, type Locale } from '@x-nurse/i18n';
import { APP_URL } from '../lib/urls';
import type { SearchRecord } from '../lib/search';
import { AccountNav } from './account-nav';
import { HeaderDisclosure } from './header-disclosure';
import { SiteSearch } from './site-search';
import { SiteLanguage } from './site-language';
import { useSiteSession } from './use-session';
import SiteLocale from '../lib/site-locale';

type NavLink = { href: string; label: string };
type CatalogLink = NavLink & { count: string };

const within = (path: string, href: string): boolean => (
  path === href || path.startsWith(`${href}/`)
);

const countLabel = (
  href: string,
  records: SearchRecord[],
  say: (source: string) => string,
): string => {
  const total = records.filter((record) => record.href.startsWith(`${href}/`)).length;
  if (href.endsWith('/stacks')) {
    return total === 1 ? say('1 combinação') : `${total} ${say('combinações')}`;
  }
  return total === 1 ? say('1 ficha') : `${total} ${say('fichas')}`;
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

function WideNav({
  catalogs, links, path, say,
}: {
  catalogs: CatalogLink[];
  links: NavLink[];
  path: string;
  say: (source: string) => string;
}) {
  const inside = catalogs.some((catalog) => within(path, catalog.href));
  return (
    <nav aria-label={say('Principal')} className="hidden flex-wrap items-center gap-1 lg:flex">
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
              {say('Catálogos')}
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
  catalogs, links, path, anonymous, say, locale,
}: {
  catalogs: CatalogLink[];
  links: NavLink[];
  path: string;
  anonymous: boolean;
  say: (source: string) => string;
  locale: Locale;
}) {
  return (
    <HeaderDisclosure
      key={path}
      className="lg:hidden"
      controlClassName="size-11 justify-center"
      label={(open) => (open ? say('Fechar menu') : say('Abrir menu'))}
      panel={({ id, open, close }) => (
        <div hidden={!open} className={sheetStyle}>
          {/* 005/FR-035: phone bar has no room for language beside search and account. */}
          <div className="mb-3 sm:hidden">
            <Suspense
              fallback={(
                <div
                  role="group"
                  aria-label={say('Idioma')}
                  className="inline-flex rounded-lg border border-border bg-card p-0.5"
                >
                  <span className="rounded-md px-2 py-1 text-xs font-medium text-muted">PT</span>
                  <span className="rounded-md px-2 py-1 text-xs font-medium text-muted">EN</span>
                </div>
              )}
            >
              <SiteLanguage
                locale={locale}
                internalPath={path}
                testId="language-selector-menu"
              />
            </Suspense>
          </div>
          <nav id={id} aria-label={say('Principal (móvel)')}>
            {anonymous ? (
              <a
                href={`${APP_URL}/entrar`}
                className="mb-3 flex min-h-11 items-center justify-center rounded-lg border border-input text-sm font-medium hover:bg-elevated sm:hidden"
              >
                {say('Entrar')}
              </a>
            ) : null}
            {catalogs.length > 0 ? (
              <>
                <p className="px-2.5 pb-1 text-xs font-medium uppercase tracking-wider text-muted">
                  {say('Catálogos')}
                </p>
                <ul className="mb-3 grid gap-x-3 border-b border-border pb-3 sm:grid-cols-2">
                  {catalogs.map((catalog) => (
                    <li key={catalog.href}>
                      <NavItem
                        link={catalog}
                        path={path}
                        count={catalog.count}
                        onNavigate={close}
                      />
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
        </div>
      )}
    >
      {(open) => (open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />)}
    </HeaderDisclosure>
  );
}

function NarrowSearch({
  records, path, locale, say,
}: {
  records: SearchRecord[];
  path: string;
  locale: Locale;
  say: (source: string) => string;
}) {
  return (
    <HeaderDisclosure
      key={path}
      className="ml-auto md:hidden"
      controlClassName="size-11 justify-center"
      label={(open) => (open ? say('Fechar busca') : say('Abrir busca'))}
      panel={({ id, open, close }) => (
        <div id={id} hidden={!open} className="absolute inset-x-0 top-full border-y border-border bg-background px-4 py-3 shadow-xl">
          {open ? (
            <SiteSearch records={records} locale={locale} focusOnOpen onNavigate={close} />
          ) : null}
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
  catalogs, records, guide, locale, path: stamped,
}: {
  catalogs: NavLink[];
  records: SearchRecord[];
  guide: boolean;
  locale: Locale;
  path: string;
}) {
  const live = usePathname();
  // Rewrite makes usePathname() the filesystem path on the server and the public
  // path in the browser. The stamped public path keeps the first paint aligned
  // (032/FR-004).
  const path = SiteLocale.localeOf(live) ? live : stamped;
  const account = useSiteSession();
  const say = (source: string) => CopyBook.site(locale, source);
  const foodsHref = SiteLocale.publicPath(locale, '/alimentos');
  const grouped = catalogs
    .filter((catalog) => catalog.href !== foodsHref)
    .map((catalog) => ({ ...catalog, count: countLabel(catalog.href, records, say) }));
  const links = [
    ...catalogs.filter((catalog) => catalog.href === foodsHref),
    { href: SiteLocale.publicPath(locale, '/calculadoras'), label: say('Calculadoras') },
    ...(guide ? [{ href: SiteLocale.publicPath(locale, '/guia'), label: say('Guia') }] : []),
  ];
  return (
    // Solid background: a translucent blurred header smears the logo over scrolled content.
    <header
      className="sticky top-0 z-40 border-b border-border bg-background"
      data-design="public-shell"
    >
      <div className="mx-auto flex min-h-16 max-w-7xl items-center gap-x-1 gap-y-1 px-4 py-2 sm:gap-x-2 lg:px-4">
        <Link
          href={SiteLocale.publicPath(locale, '/')}
          aria-label={say('X-Coach, início')}
          className="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        >
          <Logo className="text-base max-[22.4rem]:[&>.font-display]:sr-only" />
        </Link>
        <WideNav catalogs={grouped} links={links} path={path} say={say} />
        <div className="ml-auto hidden max-w-xs flex-[1_1_9rem] md:block">
          <SiteSearch records={records} locale={locale} />
        </div>
        <NarrowSearch records={records} path={path} locale={locale} say={say} />
        <div className="contents max-sm:hidden">
          <Suspense
            fallback={(
              <div
                role="group"
                aria-label={say('Idioma')}
                data-testid="language-selector"
                className="inline-flex shrink-0 rounded-lg border border-border bg-card p-0.5"
              >
                <span className="rounded-md px-1.5 py-1 text-xs font-medium text-muted">PT</span>
                <span className="rounded-md px-1.5 py-1 text-xs font-medium text-muted">EN</span>
              </div>
            )}
          >
            <SiteLanguage locale={locale} internalPath={path} />
          </Suspense>
        </div>
        <AccountNav />
        <NarrowMenu
          catalogs={grouped}
          links={links}
          path={path}
          anonymous={account.session.status === 'anonymous'}
          say={say}
          locale={locale}
        />
      </div>
    </header>
  );
}
