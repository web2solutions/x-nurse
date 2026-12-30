import type { Locale } from '@x-nurse/i18n';
import {
  Bell, CalendarCheck, ClipboardList, Dumbbell, FileHeart, LineChart, MessagesSquare,
  Newspaper, Package, Receipt, Ruler, Share2, Target, Timer, Trophy, Users, Utensils,
  type LucideIcon,
} from 'lucide-react';
import { buttonVariants, cn } from '@x-nurse/ui';
import { requestLocale } from '../lib/site-request-locale';
import { siteSay } from '../lib/site-say';
import { APP_URL } from '../lib/urls';
import { RoleScene, type RoleKey } from './home-art';
import { AccountOffer } from './account-nav';

type InsideApp = { icon: LucideIcon; name: string; text: string; href: string };

type Suite = {
  key: RoleKey; name: string; heading: string;
  tone: string; wash: string; apps: InsideApp[];
};

/**
 * The apps a customer opens, under the four roles of constitution XIII. Every entry is a working
 * screen of `apps/web`, and the text says what that screen does today (005/FR-027).
 */
const suites: Suite[] = [
  {
    key: 'compounds',
    name: 'Compostos',
    heading: 'Monte uma vez. Acompanhe todo dia.',
    tone: 'text-[var(--domain-compounds)]',
    wash: 'from-[color-mix(in_srgb,var(--domain-compounds)_14%,transparent)]',
    apps: [
      {
        icon: CalendarCheck, name: 'Hoje', text: 'O que fazer agora. Confirme em um toque.', href: '/hoje',
      },
      {
        icon: ClipboardList, name: 'Protocolos', text: 'Horários, ajustes e adesão dos últimos 30 dias.', href: '/protocolos',
      },
      {
        icon: Package, name: 'Estoque', text: 'Saldo, lote e validade de cada item.', href: '/estoque',
      },
      {
        icon: Timer, name: 'Estimativa de ciclo', text: 'Quanto vai usar e quanto vai custar.', href: '/estimativa',
      },
    ],
  },
  {
    key: 'nutrition',
    name: 'Nutrição',
    heading: 'Coma com um plano que é seu.',
    tone: 'text-[var(--domain-food)]',
    wash: 'from-[color-mix(in_srgb,var(--domain-food)_12%,transparent)]',
    apps: [
      {
        icon: Utensils, name: 'Diário', text: 'Suas refeições e o total do dia.', href: '/nutricao',
      },
      {
        icon: Target, name: 'Meta diária', text: 'Calculada com seu peso, altura e rotina.', href: '/nutricao/meta',
      },
      {
        icon: Ruler, name: 'Medidas', text: 'Medidas e gordura corporal no histórico.', href: '/nutricao/medidas',
      },
    ],
  },
  {
    key: 'training',
    name: 'Treino',
    heading: 'Chegue, abra e treine.',
    tone: 'text-[var(--domain-training)]',
    wash: 'from-[color-mix(in_srgb,var(--domain-training)_12%,transparent)]',
    apps: [
      {
        icon: Dumbbell, name: 'Treinos', text: 'Rotinas, programas e sessão guiada.', href: '/treinos',
      },
      {
        icon: LineChart, name: 'Recordes', text: 'Volume por músculo e suas melhores marcas.', href: '/treinos/historico',
      },
      {
        icon: MessagesSquare, name: 'Colegas', text: 'Siga amigos e comente no mural.', href: '/treinos/social',
      },
      {
        icon: Trophy, name: 'Ranking', text: 'Suba a cada sessão concluída.', href: '/treinos/ranking',
      },
    ],
  },
  {
    key: 'performance',
    name: 'Alta performance',
    heading: 'Veja a sua evolução acontecer.',
    tone: 'text-performance',
    wash: 'from-performance/14',
    apps: [
      {
        icon: LineChart, name: 'Progresso', text: 'Gráfico de peso e fotos lado a lado.', href: '/progresso',
      },
      {
        icon: FileHeart, name: 'Exames', text: 'Seus resultados organizados por data.', href: '/exames',
      },
    ],
  },
];

const together: InsideApp[] = [
  {
    icon: Users, name: 'Grupo', text: 'Convide quem faz parte da rotina.', href: '/grupo',
  },
  {
    icon: Newspaper, name: 'Feed', text: 'O que aconteceu hoje no grupo.', href: '/feed',
  },
  {
    icon: Receipt, name: 'Pedidos e gastos', text: 'Pedidos e investimento, em dólar e real.', href: '/pedidos',
  },
  {
    icon: Share2, name: 'Compartilhar', text: 'Um link para o protocolo ou a agenda.', href: '/compartilhar',
  },
  {
    icon: Bell, name: 'Alertas', text: 'Lembretes discretos na hora certa.', href: '/alertas',
  },
];

export const appTotal = suites.reduce((sum, { apps }) => sum + apps.length, together.length);

function AppLink({ app, tone, locale }: { app: InsideApp; tone: string; locale: Locale }) {
  const { icon: Icon } = app;
  return (
    <li className="min-w-0">
      <a href={`${APP_URL}${app.href}`} title={siteSay(locale, app.text)} className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm font-semibold hover:bg-elevated">
        <Icon className={cn('size-5 shrink-0', tone)} aria-hidden />
        <span className="min-w-0">{siteSay(locale, app.name)}</span>
      </a>
    </li>
  );
}

/** One day of the free app: how food, compounds, and training meet (005/FR-053, AC-027.1). */
export async function AppSuites() {
  const locale = await requestLocale();

  return (
    <>
      <ol className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4 lg:gap-0">
        {suites.map((suite) => (
          <li key={suite.key} data-role={suite.key} className="min-w-0 lg:border-l lg:border-border lg:px-5 lg:first:border-l-0 lg:first:pl-0 lg:last:pr-0">
            <div className={cn('rounded-2xl bg-gradient-to-br to-transparent p-3', suite.wash, suite.tone)}>
              <RoleScene role={suite.key} className="mx-auto h-24 w-full sm:h-32" />
            </div>
            <p className={cn('mt-4 text-sm font-semibold', suite.tone)}>{siteSay(locale, suite.name)}</p>
            <h3 className="mt-1 font-semibold leading-snug sm:text-lg">{siteSay(locale, suite.heading)}</h3>
            <ul className="-mx-2 mt-3">
              {suite.apps.map((app) => (
                <AppLink key={app.href} app={app} tone={suite.tone} locale={locale} />
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-4">
        <h3 className="font-semibold">{siteSay(locale, 'Melhor em grupo')}</h3>
        <ul className="flex flex-1 flex-wrap gap-x-2">
          {together.map((app) => <AppLink key={app.href} app={app} tone="text-primary-text" locale={locale} />)}
        </ul>
        <AccountOffer
          anonymousHref={`${APP_URL}/criar-conta`}
          anonymousLabel={siteSay(locale, 'Criar conta grátis')}
          signedInHref={`${APP_URL}/hoje`}
          signedInLabel={siteSay(locale, 'Ir para Hoje')}
          className={cn(buttonVariants({ size: 'lg' }), 'h-auto max-w-full text-center')}
        />
      </div>
    </>
  );
}

/** The adults-only rule of decision 0024, stated without claiming a check that does not exist. */
export async function SignUpCall({ className }: { className?: string }) {
  const locale = await requestLocale();

  return (
    <div className={className}>
      <AccountOffer
        anonymousHref={`${APP_URL}/criar-conta`}
        anonymousLabel={siteSay(locale, 'Criar minha conta')}
        signedInHref={`${APP_URL}/hoje`}
        signedInLabel={siteSay(locale, 'Ir para Hoje')}
        className={cn(buttonVariants({ size: 'lg' }), 'h-auto max-w-full text-center')}
      />
      <p className="mt-3 text-sm text-muted">{siteSay(locale, 'Grátis, sem cartão. Área do cliente para maiores de 21 anos.')}</p>
    </div>
  );
}
