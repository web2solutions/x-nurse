import { Outlet, useLocation } from 'react-router';
import {
  Bell, CalendarDays, ChevronDown, ClipboardList, FlaskConical, Home, LineChart, Package, Receipt, Settings, Share2, Users,
} from 'lucide-react';
import { AppShell, Avatar, Button, Logo, type NavItem } from '@x-nurse/ui';
import { RouterLink } from './router-link';

const main: NavItem[] = [
  { href: '/hoje', label: 'Hoje', icon: <Home />, badge: '1' },
  { href: '/agenda', label: 'Agenda', icon: <CalendarDays /> },
  { href: '/estoque', label: 'Estoque', icon: <Package />, badge: '2' },
  { href: '/protocolos', label: 'Protocolos', icon: <ClipboardList />, poc: true },
];
const track: NavItem[] = [
  { href: '/progresso', label: 'Progresso', icon: <LineChart />, poc: true },
  { href: '/exames', label: 'Exames', icon: <FlaskConical />, poc: true },
  { href: '/pedidos', label: 'Pedidos e gastos', icon: <Receipt />, poc: true },
];
const account: NavItem[] = [
  { href: '/grupo', label: 'Grupo e membros', icon: <Users />, poc: true },
  { href: '/compartilhar', label: 'Compartilhar', icon: <Share2 />, poc: true },
  { href: '/configuracoes', label: 'Configurações', icon: <Settings />, poc: true },
];

export function CustomerShell() {
  const { pathname } = useLocation();
  return (
    <AppShell
      current={pathname}
      Link={RouterLink}
      brand={<Logo />}
      nav={[{ items: main }, { title: 'Acompanhar', items: track }, { title: 'Conta', items: account }]}
      mobileNav={[main[0]!, main[1]!, main[2]!, account[2]!]}
      footer={(
        <button type="button" className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-elevated">
          <Avatar name="Ana Ribeiro" />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">Ana Ribeiro</span><span className="block truncate text-xs text-subtle">Titular</span></span>
        </button>
      )}
      topbar={(
        <>
          <button type="button" className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-elevated" aria-label="Trocar grupo">
            <span className="size-2 rounded-full bg-success" aria-hidden />Casa Ribeiro<ChevronDown className="size-4 text-subtle" aria-hidden />
          </button>
          <span className="hidden text-xs text-subtle sm:inline">America/Sao_Paulo · confirmação manual</span>
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Notificações (3)" className="relative">
              <Bell /><span className="absolute right-2 top-2 size-2 rounded-full bg-accent" aria-hidden />
            </Button>
            <Avatar name="Ana Ribeiro" className="lg:hidden" />
          </div>
        </>
      )}
    >
      <Outlet />
    </AppShell>
  );
}
