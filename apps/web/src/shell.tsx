import { Outlet, useLocation, useNavigate } from 'react-router';
import {
  CalendarDays, ClipboardList, FlaskConical, Home, LineChart, LogOut, Package, Receipt, Settings, Share2, Users,
} from 'lucide-react';
import { AppShell, Avatar, Button, Logo, type NavItem } from '@x-nurse/ui';
import { RouterLink } from './router-link';
import { useSession } from './session';

const soon = 'Em breve';

const main: NavItem[] = [
  { href: '/hoje', label: 'Hoje', icon: <Home /> },
  { href: '/agenda', label: 'Agenda', icon: <CalendarDays /> },
  { href: '/estoque', label: 'Estoque', icon: <Package /> },
  { href: '/protocolos', label: 'Protocolos', icon: <ClipboardList />, poc: true, badge: soon },
];
const track: NavItem[] = [
  { href: '/progresso', label: 'Progresso', icon: <LineChart />, poc: true, badge: soon },
  { href: '/exames', label: 'Exames', icon: <FlaskConical />, poc: true, badge: soon },
  { href: '/pedidos', label: 'Pedidos e gastos', icon: <Receipt />, poc: true, badge: soon },
];
const account: NavItem[] = [
  { href: '/grupo', label: 'Grupo e membros', icon: <Users />, poc: true, badge: soon },
  { href: '/compartilhar', label: 'Compartilhar', icon: <Share2 />, poc: true, badge: soon },
  { href: '/configuracoes', label: 'Configurações', icon: <Settings />, poc: true, badge: soon },
];

// POC display data consistent with the dose fixtures (Ana and Bruno) until the group API lands.
const group = { name: 'Casa Ribeiro', members: ['Ana', 'Bruno'] };

function screenTitle(pathname: string): string {
  const item = [...main, ...track, ...account].find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  return item?.label ?? '';
}

/** Sticky header content: brand mark and screen title on mobile; title and group context on desktop. */
function Topbar({ pathname }: { pathname: string }) {
  return (
    <>
      <span className="lg:hidden"><Logo /></span>
      <p data-testid="topbar-title" className="truncate text-sm font-semibold text-foreground">{screenTitle(pathname)}</p>
      <div data-testid="topbar-context" className="ml-auto hidden items-center gap-2.5 text-xs text-muted lg:flex">
        <span className="flex -space-x-1.5">
          {group.members.map((member) => <Avatar key={member} name={member} className="size-6 text-[10px] ring-2 ring-background" />)}
        </span>
        <span className="font-medium">{group.name}</span>
        <span aria-hidden className="text-subtle">·</span>
        <span>{group.members.length} membros</span>
      </div>
    </>
  );
}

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
      mobileNav={[main[0]!, main[1]!, main[2]!, main[3]!]}
      footer={(
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <Avatar name={email} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium" data-testid="signed-in-email" title={email}>{email}</span>
          <Button variant="ghost" size="icon" aria-label="Sair" onClick={() => { void signOut().then(() => go('/entrar', { replace: true })); }}><LogOut /></Button>
        </div>
      )}
      topbar={<Topbar pathname={pathname} />}
    >
      {/* key remounts on navigation; the transition is transform/opacity only, so no layout shift */}
      <div key={pathname} className="route-enter">
        <Outlet />
      </div>
    </AppShell>
  );
}
