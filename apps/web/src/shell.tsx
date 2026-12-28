import AppearanceControl from '@x-nurse/ui/appearance';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  Apple, Bell,
  CalendarDays, ClipboardList, Dumbbell, FlaskConical, GitCompare, Home, LineChart, LogOut,
  Gift, Megaphone, MessageSquare, Newspaper, Package, Receipt, Rss, Settings, Sparkles, Trophy,
  LayoutDashboard, Share2, Stethoscope, UserRound, Users,
} from 'lucide-react';
import {
  AppShell, Avatar, Button, Logo, type NavItem,
} from '@x-nurse/ui';
import { api } from './api';
import { RouterLink } from './router-link';
import { useSession } from './session';
import { LanguageSelector, useLocale } from './locale';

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

const dashboard: NavItem = { href: '/profissional', label: 'Painel', icon: <LayoutDashboard /> };
const patients: NavItem = { href: '/pacientes', label: 'Pacientes', icon: <Stethoscope /> };
const professionalNav: NavItem[] = [dashboard, patients];

function speak(items: NavItem[], translate: (source: string) => string): NavItem[] {
  return items.map((item) => ({ ...item, label: translate(item.label) }));
}

function screenTitle(pathname: string, items: NavItem[]): string {
  const item = items.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  return item?.label ?? '';
}

/** Sticky header content: brand mark on mobile and screen title everywhere. Group context
 * returns with the real group API (XNU-56); no placeholder identity in the topbar. */
function Topbar({
  pathname, items, homeHref, homeLabel, signOutLabel, onSignOut,
}: {
  pathname: string;
  items: NavItem[];
  homeHref: string;
  homeLabel: string;
  signOutLabel: string;
  onSignOut: () => void;
}) {
  return (
    <>
      <RouterLink href={homeHref} className="lg:hidden" aria-label={homeLabel}>
        <Logo />
      </RouterLink>
      <p data-testid="topbar-title" className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{screenTitle(pathname, items)}</p>
      <LanguageSelector />
      <AppearanceControl inline />
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        aria-label={signOutLabel}
        onClick={onSignOut}
      >
        <LogOut />
      </Button>
    </>
  );
}

export function CustomerShell() {
  const { pathname } = useLocation();
  const go = useNavigate();
  const { say: translate } = useLocale();
  const { state, signOut } = useSession();
  const email = state.status === 'signed_in' ? state.session.email : '';
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const professional = useQuery({
    queryKey: ['professional', 'me', token],
    queryFn: () => api.professionalMe(token),
    enabled: token !== '',
    retry: false,
  });
  const approved = professional.data?.status === 'approved';
  const homeHref = approved ? '/profissional' : '/hoje';
  const homeLabel = approved ? translate('Professional area home') : translate('Customer area home');
  const leave = () => {
    go('/entrar', { replace: true });
    void signOut();
  };
  const items = speak(approved
    ? [...main, ...professionalNav, ...track, ...account]
    : [...main, ...track, ...account], translate);
  const spokenMain = speak(main, translate);
  const spokenTrack = speak(track, translate);
  const spokenAccount = speak(account, translate);
  const spokenProfessional = speak(professionalNav, translate);
  const spokenDashboard = speak([dashboard], translate)[0] ?? dashboard;
  const spokenPatients = speak([patients], translate)[0] ?? patients;
  return (
    <AppShell
      current={pathname}
      Link={RouterLink}
      brand={(
        <RouterLink href={homeHref} aria-label={homeLabel}>
          <Logo />
        </RouterLink>
      )}
      nav={[
        { items: spokenMain },
        ...(approved ? [{ title: translate('Profissional'), items: spokenProfessional }] : []),
        { title: translate('Acompanhar'), items: spokenTrack },
        { title: translate('Conta'), items: spokenAccount },
      ]}
      mobileNav={[
        approved ? spokenDashboard : spokenMain[0]!,
        spokenMain[2]!,
        spokenMain[4]!,
        approved ? spokenPatients : spokenMain[7]!,
      ]}
      footer={(
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <Avatar name={email} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium" data-testid="signed-in-email" title={email}>{email}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={translate('Sair')}
            onClick={leave}
          >
            <LogOut />
          </Button>
        </div>
      )}
      topbar={(
        <Topbar
          pathname={pathname}
          items={items}
          homeHref={homeHref}
          homeLabel={homeLabel}
          signOutLabel={translate('Sair')}
          onSignOut={leave}
        />
      )}
    >
      {/* key remounts on navigation; the transition is transform/opacity only,
          so no layout shift */}
      <div key={pathname} className="route-enter">
        <Outlet />
      </div>
    </AppShell>
  );
}
