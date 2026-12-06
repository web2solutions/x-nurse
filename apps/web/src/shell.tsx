import { Outlet, useLocation, useNavigate } from 'react-router';
import {
  CalendarDays, ClipboardList, FlaskConical, Home, LineChart, LogOut, Package, Receipt, Settings, Share2, Users,
} from 'lucide-react';
import { AppShell, Avatar, Button, Logo, type NavItem } from '@x-nurse/ui';
import { RouterLink } from './router-link';
import { useSession } from './session';

const main: NavItem[] = [
  { href: '/hoje', label: 'Hoje', icon: <Home /> },
  { href: '/agenda', label: 'Agenda', icon: <CalendarDays /> },
  { href: '/estoque', label: 'Estoque', icon: <Package /> },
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
  const go = useNavigate();
  const { state, signOut } = useSession();
  const email = state.status === 'signed_in' ? state.session.email : '';
  return (
    <AppShell
      current={pathname}
      Link={RouterLink}
      brand={<Logo />}
      nav={[{ items: main }, { title: 'Acompanhar', items: track }, { title: 'Conta', items: account }]}
      mobileNav={[main[0]!, main[1]!, main[2]!, account[2]!]}
      footer={(
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <Avatar name={email} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium" data-testid="signed-in-email">{email}</span>
          <Button variant="ghost" size="icon" aria-label="Sair" onClick={() => { void signOut().then(() => go('/entrar', { replace: true })); }}><LogOut /></Button>
        </div>
      )}
      topbar={<div className="ml-auto" />}
    >
      <Outlet />
    </AppShell>
  );
}
