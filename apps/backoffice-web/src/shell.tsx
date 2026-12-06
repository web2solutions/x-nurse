import { Outlet, useLocation } from 'react-router';
import {
  Activity, BadgeDollarSign, BookOpen, Clock4, FileText, Gauge, LogOut, MessageSquare, Newspaper, Package, ScrollText, Search, ShieldCheck, Tags, UserCog, Users,
} from 'lucide-react';
import { AppShell, Avatar, Badge, Button, Input, Logo, type NavItem } from '@x-nurse/ui';
import { RouterLink } from './router-link';

const nav: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: '/painel', label: 'Painel', icon: <Gauge /> }] },
  { title: 'Clientes', items: [
    { href: '/contas', label: 'Contas', icon: <Users />, badge: '3' },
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
  return (
    <AppShell
      current={pathname}
      Link={RouterLink}
      brand={<Logo suffix="backoffice" />}
      nav={nav}
      footer={(
        <div className="flex items-center gap-3 px-2 py-1">
          <Avatar name="Marta Souza" />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">Marta Souza</p><p className="truncate text-xs text-subtle">Super admin · TOTP ativo</p></div>
          <Button variant="ghost" size="icon" aria-label="Sair"><LogOut /></Button>
        </div>
      )}
      topbar={(
        <>
          <div className="relative hidden w-80 md:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
            <Input aria-label="Busca global" placeholder="Conta, e-mail, produto, ID…" className="h-9 pl-9" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Badge variant="warning">Ambiente de teste</Badge>
            <Badge variant="secondary" className="hidden sm:inline-flex"><ShieldCheck className="size-3" aria-hidden />Sessão expira em 28 min</Badge>
          </div>
        </>
      )}
    >
      <Outlet />
    </AppShell>
  );
}
