import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import {
  Activity, Apple, BadgeDollarSign, BookOpen, Clock4, Dumbbell, FileText, Gauge, LogOut,
  MessageSquare, Newspaper, Package, ScrollText, Tags, Timer, UserCog, Users,
} from 'lucide-react';
import {
  AppShell, Avatar, Button, Logo, cn, type NavItem,
} from '@x-nurse/ui';
import { RouterLink } from './router-link';
import { useOfficeSession } from './session';

const nav: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: '/painel', label: 'Painel', icon: <Gauge /> }] },
  {
    title: 'Clientes',
    items: [
      { href: '/contas', label: 'Contas', icon: <Users /> },
      {
        href: '/feedback', label: 'Feedback', icon: <MessageSquare />, poc: true,
      },
      {
        href: '/afiliados', label: 'Afiliados e pagamentos', icon: <BadgeDollarSign />, poc: true,
      },
    ],
  },
  {
    title: 'Conteúdo',
    items: [
      { href: '/catalogo', label: 'Catálogo', icon: <Package /> },
      { href: '/treinos', label: 'Treinos', icon: <Dumbbell /> },
      { href: '/alimentos', label: 'Alimentos', icon: <Apple /> },
      {
        href: '/categorias', label: 'Categorias', icon: <Tags />, poc: true,
      },
      {
        href: '/guia', label: 'Guia e glossário', icon: <BookOpen />, poc: true,
      },
      {
        href: '/noticias', label: 'Notícias', icon: <Newspaper />, poc: true,
      },
      {
        href: '/termos', label: 'Termos legais', icon: <FileText />, poc: true,
      },
    ],
  },
  {
    title: 'Operação',
    items: [
      { href: '/auditoria', label: 'Auditoria', icon: <ScrollText /> },
      {
        href: '/jobs', label: 'Jobs', icon: <Clock4 />, poc: true,
      },
      {
        href: '/cambio', label: 'Câmbio', icon: <Activity />, poc: true,
      },
      {
        href: '/operadores', label: 'Operadores', icon: <UserCog />, poc: true,
      },
    ],
  },
];

const WARN_WITHIN_MS = 5 * 60 * 1000;

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Countdown of the in-memory 30-minute session; turns amber before the operator is signed out. */
function SessionChip() {
  const { expiresAt } = useOfficeSession();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  if (!expiresAt) {
    return null;
  }
  const remaining = expiresAt - now;
  const warning = remaining <= WARN_WITHIN_MS;
  return (
    <span
      data-testid="session-countdown"
      title="Sua sessão termina após 30 minutos sem atividade."
      className={cn(
        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs tabular-nums',
        warning ? 'border-warning/40 bg-warning/10 text-warning' : 'border-border bg-card text-muted',
      )}
    >
      <Timer className="size-3.5" aria-hidden />
      <span className="sr-only">Tempo restante da sessão (termina após 30 minutos sem atividade): </span>
      {formatRemaining(remaining)}
    </span>
  );
}

export function OfficeShell() {
  const { pathname } = useLocation();
  const go = useNavigate();
  const { session, signOut, check } = useOfficeSession();
  // Every screen change asks the API; after 30 idle minutes it answers 401 and the guard
  // sends the operator back to sign in (003/AC-002.3).
  useEffect(() => { void check(); }, [pathname, check]);
  return (
    <AppShell
      current={pathname}
      Link={RouterLink}
      brand={<Logo suffix="backoffice" />}
      nav={nav}
      footer={(
        <div className="flex items-center gap-3 px-2 py-1">
          <Avatar name={session?.email ?? ''} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium" data-testid="operator-email">{session?.email}</p><p className="truncate text-xs text-subtle">{session?.roles.join(', ')}</p></div>
          <Button variant="ghost" size="icon" aria-label="Sair" onClick={() => { void signOut().then(() => go('/entrar', { replace: true })); }}><LogOut /></Button>
        </div>
      )}
      topbar={(
        <div className="ml-auto flex items-center gap-3">
          <SessionChip />
          <div
            data-testid="operator-chip"
            className="hidden items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3 sm:flex"
          >
            <Avatar name={session?.email ?? ''} className="size-6 text-[10px]" />
            <span className="max-w-44 truncate text-xs text-muted">{session?.email}</span>
          </div>
        </div>
      )}
    >
      <Outlet />
    </AppShell>
  );
}
