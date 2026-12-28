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
  key: RoleKey; name: string; heading: string; text: string;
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
    text: 'Você define os horários uma vez. A agenda monta o dia e o estoque acompanha cada registro.',
    tone: 'text-info',
    wash: 'from-info/14',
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
    text: 'Busque o alimento, registre a porção e veja proteína, carboidrato e gordura somarem.',
    tone: 'text-success',
    wash: 'from-success/12',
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
    text: 'Comece por um programa pronto ou monte a sua rotina. A sessão guia as séries e o descanso.',
    tone: 'text-accent',
    wash: 'from-accent/12',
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
    text: 'Peso, fotos e exames contam a mesma história, do primeiro registro até hoje.',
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

const total = suites.reduce((sum, { apps }) => sum + apps.length, together.length);

function AppLink({ app, tone, locale }: { app: InsideApp; tone: string; locale: Locale }) {
  const { icon: Icon } = app;
  return (
    <li className="min-w-0">
      <a href={`${APP_URL}${app.href}`} className="public-surface-hover flex h-full gap-3 rounded-xl border border-border bg-card p-4">
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl bg-elevated', tone)} aria-hidden><Icon className="size-5" /></span>
        <span className="min-w-0">
          <span className="block font-semibold">{siteSay(locale, app.name)}</span>
          <span className="mt-0.5 block text-sm leading-relaxed text-muted">{siteSay(locale, app.text)}</span>
        </span>
      </a>
    </li>
  );
}

/** Every app inside the product, under the role it serves (AC-027.1). */
export async function AppSuites() {
  const locale = await requestLocale();

  return (
    <section id="apps" aria-labelledby="apps-titulo" className="scroll-mt-20 border-y border-border bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-16 lg:px-8 lg:py-24">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0 max-w-2xl">
            <h2 id="apps-titulo" className="public-display text-2xl tracking-tight sm:text-4xl">{`${total} ${siteSay(locale, 'apps. Uma conta grátis.')}`}</h2>
            <p className="mt-4 text-muted">{siteSay(locale, 'Cada app resolve uma parte da rotina, e todos trabalham com os mesmos registros.')}</p>
          </div>
          <AccountOffer
            anonymousHref={`${APP_URL}/criar-conta`}
            anonymousLabel={siteSay(locale, 'Criar conta grátis')}
            signedInHref={`${APP_URL}/hoje`}
            signedInLabel={siteSay(locale, 'Ir para Hoje')}
            className={cn(buttonVariants({ size: 'lg' }), 'h-auto max-w-full text-center')}
          />
        </div>
        <div className="mt-12 space-y-14 lg:mt-16 lg:space-y-20">
          {suites.map((suite, index) => (
            <section key={suite.key} aria-labelledby={`apps-${suite.key}`} data-role={suite.key} className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-2 lg:gap-14">
              <div className={cn('public-surface relative overflow-hidden bg-gradient-to-br to-transparent p-4 sm:p-8', suite.wash, suite.tone, index % 2 === 1 && 'lg:order-2')}>
                <div className="bg-grid absolute inset-0 opacity-40" aria-hidden />
                <RoleScene role={suite.key} className="relative h-auto w-full" />
              </div>
              <div className="min-w-0">
                <p className={cn('text-sm font-semibold', suite.tone)}>{siteSay(locale, suite.name)}</p>
                <h3 id={`apps-${suite.key}`} className="public-display mt-2 text-xl tracking-tight sm:text-3xl">{siteSay(locale, suite.heading)}</h3>
                <p className="mt-3 max-w-xl text-muted">{siteSay(locale, suite.text)}</p>
                <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
                  {suite.apps.map((app) => (
                    <AppLink key={app.href} app={app} tone={suite.tone} locale={locale} />
                  ))}
                </ul>
              </div>
            </section>
          ))}
        </div>
        <h3 className="public-display mt-14 text-xl tracking-tight sm:text-2xl lg:mt-20">{siteSay(locale, 'Melhor em grupo')}</h3>
        <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {together.map((app) => <AppLink key={app.href} app={app} tone="text-primary" locale={locale} />)}
        </ul>
      </div>
    </section>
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
