import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import {
  Activity, BadgeDollarSign, BookOpen, Clock4, FileText, Gauge, LogOut, MessageSquare, Newspaper, Package, ScrollText, Tags, UserCog, Users,
} from 'lucide-react';
import { AppShell, Avatar, Button, Logo, type NavItem } from '@x-nurse/ui';
import { RouterLink } from './router-link';
import { useOfficeSession } from './session';

const nav: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: '/painel', label: 'Painel', icon: <Gauge /> }] },
  { title: 'Clientes', items: [
    { href: '/contas', label: 'Contas', icon: <Users /> },
    { href: '/feedback', label: 'Feedback', icon: <MessageSquare />, poc: true },
    { href: '/afiliados', label: 'Afiliados e pagamentos', icon: <BadgeDollarSign />, poc: true },
  ] },
  { title: 'Conteúdo', items: [
    { href: '/catalogo', label: 'Catálogo', icon: <Package /> },
    { href: '/categorias', label: 'Categorias', icon: <Tags />, poc: true },
    { href: '/guia', label: 'Guia e glossário', icon: <BookOpen />, poc: true },
    { href: '/noticias', label: 'Notícias', icon: <Newspaper />, poc: true },
    { href: '/termos', label: 'Termos legais', icon: <FileText />, poc: true },
  ] },
  { title: 'Operação', items: [
    { href: '/auditoria', label: 'Auditoria', icon: <ScrollText /> },
    { href: '/jobs', label: 'Jobs', icon: <Clock4 />, poc: true },
    { href: '/cambio', label: 'Câmbio', icon: <Activity />, poc: true },
    { href: '/operadores', label: 'Operadores', icon: <UserCog />, poc: true },
  ] },
];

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
      topbar={<div className="ml-auto" />}
    >
      <Outlet />
    </AppShell>
  );
}
