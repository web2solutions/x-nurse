import AppearanceControl from '@x-nurse/ui/appearance';
import { Outlet, useLocation, useNavigate } from 'react-router';
import {
  Apple, Bell,
  CalendarDays, ClipboardList, Dumbbell, FlaskConical, GitCompare, Home, LineChart, LogOut,
  Gift, Megaphone, MessageSquare, Newspaper, Package, Receipt, Rss, Settings, Sparkles, Trophy,
  Share2, UserRound, Users,
} from 'lucide-react';
import {
  AppShell, Avatar, Button, Logo, type NavItem,
} from '@x-nurse/ui';
import { RouterLink } from './router-link';
import { useSession } from './session';

const main: NavItem[] = [
  { href: '/hoje', label: 'Hoje', icon: <Home /> },
  { href: '/feed', label: 'Feed', icon: <Rss /> },
  { href: '/agenda', label: 'Agenda', icon: <CalendarDays /> },
  { href: '/estoque', label: 'Estoque', icon: <Package /> },
  { href: '/treinos', label: 'Treinos', icon: <Dumbbell /> },
  { href: '/protocolos', label: 'Protocolos', icon: <ClipboardList /> },
  { href: '/proposta', label: 'Assistente', icon: <Sparkles /> },
  { href: '/nutricao', label: 'Nutrição', icon: <Apple /> },
  { href: '/estimativa', label: 'Estimativa', icon: <FlaskConical /> },
  { href: '/aparencia', label: 'Aparência', icon: <Sparkles /> },
  { href: '/blogs', label: 'Blogs', icon: <Newspaper /> },
];
const track: NavItem[] = [
  { href: '/treinos/ranking', label: 'Ranking', icon: <Trophy /> },
  { href: '/progresso', label: 'Progresso', icon: <LineChart /> },
  { href: '/exames', label: 'Exames', icon: <FlaskConical /> },
  { href: '/comparar', label: 'Comparar', icon: <GitCompare /> },
  { href: '/pedidos', label: 'Pedidos e gastos', icon: <Receipt /> },
  { href: '/noticias', label: 'Notícias', icon: <Megaphone /> },
];
const account: NavItem[] = [
  { href: '/perfil', label: 'Meu perfil', icon: <UserRound /> },
  { href: '/grupo', label: 'Grupo e membros', icon: <Users /> },
  { href: '/compartilhar', label: 'Compartilhar', icon: <Share2 /> },
  { href: '/configuracoes', label: 'Configurações', icon: <Settings /> },
  { href: '/alertas', label: 'Alertas', icon: <Bell /> },
  { href: '/indicar', label: 'Indicar amigos', icon: <Gift /> },
  { href: '/feedback', label: 'Enviar feedback', icon: <MessageSquare /> },
];

function screenTitle(pathname: string): string {
  const item = [...main, ...track, ...account].find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  return item?.label ?? '';
}

/** Sticky header content: brand mark on mobile and screen title everywhere. Group context
 * returns with the real group API (XNU-56); no placeholder identity in the topbar. */
function Topbar({ pathname }: { pathname: string }) {
  return (
    <>
      <span className="lg:hidden @max-[18rem]:order-first @max-[18rem]:basis-full @max-[18rem]:text-center">
        <Logo />
      </span>
      <p data-testid="topbar-title" className="truncate text-sm font-semibold text-foreground">{screenTitle(pathname)}</p>
      <AppearanceControl inline />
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
      mobileNav={[main[0]!, main[2]!, main[4]!, main[7]!]}
      footer={(
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <Avatar name={email} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium" data-testid="signed-in-email" title={email}>{email}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Sair"
            onClick={() => {
              go('/entrar', { replace: true });
              void signOut();
            }}
          >
            <LogOut />
          </Button>
        </div>
      )}
      topbar={<Topbar pathname={pathname} />}
    >
      {/* key remounts on navigation; the transition is transform/opacity only,
          so no layout shift */}
      <div key={pathname} className="route-enter">
        <Outlet />
      </div>
    </AppShell>
  );
}
