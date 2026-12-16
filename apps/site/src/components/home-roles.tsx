import Link from 'next/link';
import {
  ArrowRight, ClipboardList, Dumbbell, FileHeart, LineChart, Package, Receipt, Share2, Syringe,
  Trophy, Users, Utensils, Weight,
} from 'lucide-react';
import { buttonVariants, cn } from '@x-nurse/ui';
import type { DomainKind, HomeDomain } from '../lib/home-domains';
import { APP_URL } from '../lib/urls';
import { CatalogHero, StackPhaseArt } from './catalog-art';
import {
  CoachMark, DayArc, RoleEmblem, RoleScene, type RoleKey,
} from './home-art';

type PublicLink = { href: string; label: string };

type Role = {
  key: RoleKey;
  anchor: string;
  name: string;
  teaser: string;
  heading: string;
  text: string;
  features: string[];
  /** Catalogs of the role, linked only while they have a published item (005/FR-027). */
  kinds: DomainKind[];
  /** Pages of the role that always exist. */
  links: PublicLink[];
  app: PublicLink;
  tone: string;
  wash: string;
};

/** The four roles of constitution XIII and decision 0023. Every feature is a working screen. */
const roles: Role[] = [
  {
    key: 'nutrition',
    anchor: 'nutricao',
    name: 'Nutrição',
    teaser: 'Diário, meta e composição dos alimentos.',
    heading: 'Saiba o que tem no prato.',
    text: 'Consulte a composição de cada alimento por 100 g e registre suas refeições. A meta do dia sai dos seus próprios números.',
    features: [
      'Diário de refeições com o total do dia',
      'Meta calculada com seu peso, altura e rotina',
      'Medidas e gordura corporal no histórico',
    ],
    kinds: ['food', 'supplement'],
    links: [],
    app: { href: '/nutricao', label: 'Abrir meu diário' },
    tone: 'text-success',
    wash: 'from-success/12',
  },
  {
    key: 'training',
    anchor: 'treino',
    name: 'Treino',
    teaser: 'Rotinas, séries, descanso e recordes.',
    heading: 'Entre no treino sabendo o próximo passo.',
    text: 'Comece por um programa do catálogo ou monte sua rotina. Durante a sessão, marque cada série e deixe o descanso contando.',
    features: [
      'Rotinas com dias, séries e repetições',
      'Sessão guiada com descanso entre séries',
      'Histórico, volume por músculo e recordes',
    ],
    kinds: ['exercise', 'program'],
    links: [],
    app: { href: '/treinos', label: 'Abrir meus treinos' },
    tone: 'text-accent',
    wash: 'from-accent/12',
  },
  {
    key: 'containment',
    anchor: 'contencao-de-danos',
    name: 'Contenção de danos',
    teaser: 'Risco, preparo, validade e evidência.',
    heading: 'Informação antes do risco.',
    text: 'Evidência, riscos, armazenamento e situação regulatória ficam na ficha, com as fontes. Esconder a informação não protege ninguém.',
    features: [
      'Fichas com evidência, riscos e referências',
      'Calculadoras de concentração e seringa U-100',
      'Estoque com saldo, reconstituição e validade',
    ],
    kinds: ['peptide', 'steroid', 'SARM', 'supply'],
    links: [
      { href: '/calculadoras', label: 'Calculadoras' },
      { href: '/guia/reconstituicao', label: 'Reconstituição' },
    ],
    app: { href: '/estoque', label: 'Abrir meu estoque' },
    tone: 'text-info',
    wash: 'from-info/14',
  },
  {
    key: 'performance',
    anchor: 'alta-performance',
    name: 'Alta performance',
    teaser: 'Programas, fases e sua progressão.',
    heading: 'Veja sua evolução, fase por fase.',
    text: 'Siga programas estruturados, compare fases de uma combinação e acompanhe sua progressão com o que você mesmo registrou.',
    features: [
      'Sugestões de progressão a partir das suas sessões',
      'Gráfico de peso e fotos de evolução lado a lado',
      'Ranking por sessões concluídas',
    ],
    kinds: ['program', 'stack'],
    links: [],
    app: { href: '/progresso', label: 'Abrir meu progresso' },
    tone: 'text-performance',
    wash: 'from-performance/14',
  },
];

/**
 * The four roles joined by the brand mark; each tile opens the chapter of its role. The right
 * column reads from the outer edge, so the mark in the middle never covers a name.
 */
export function RoleMap() {
  return (
    <nav aria-label="As quatro especialidades" className="relative">
      <ul className="grid grid-cols-2 gap-3 sm:gap-4">
        {roles.map((role, index) => (
          <li key={role.key} className="min-w-0">
            <a
              href={`#${role.anchor}`}
              className={cn('public-surface public-surface-hover flex h-full flex-col bg-gradient-to-br to-transparent p-3 sm:p-5', role.wash, index % 2 === 1 && 'text-right')}
            >
              <span className={role.tone}><RoleEmblem role={role.key} className="h-auto w-full" /></span>
              <span className="mt-2 block text-sm font-semibold text-foreground sm:text-base">{role.name}</span>
              <span className="mt-1 hidden text-xs leading-relaxed text-muted sm:block">{role.teaser}</span>
            </a>
          </li>
        ))}
      </ul>
      <CoachMark className="pointer-events-none absolute left-1/2 top-1/2 size-16 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_28px_var(--color-primary)] sm:size-24" />
    </nav>
  );
}

/** One chapter per role: the scene, what the product does today, and where to go (AC-027.1). */
export function RoleChapters({ domains }: { domains: HomeDomain[] }) {
  return (
    <div className="mx-auto max-w-7xl space-y-16 px-4 py-16 lg:space-y-24 lg:px-8 lg:py-24">
      {roles.map((role, index) => {
        const links: PublicLink[] = [
          ...domains.filter((domain) => role.kinds.includes(domain.kind)), ...role.links,
        ];
        const titleId = `${role.anchor}-titulo`;
        return (
          <section key={role.key} id={role.anchor} aria-labelledby={titleId} data-role={role.key} className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-2 lg:gap-16">
            <div className={cn('public-surface relative overflow-hidden bg-gradient-to-br to-transparent p-4 sm:p-8', role.wash, role.tone, index % 2 === 1 && 'lg:order-2')}>
              <div className="bg-grid absolute inset-0 opacity-40" aria-hidden />
              <RoleScene role={role.key} className="relative h-auto w-full" />
            </div>
            <div className="min-w-0">
              <p className={cn('text-sm font-semibold', role.tone)}>{role.name}</p>
              <h2 id={titleId} className="public-display mt-2 text-2xl tracking-tight sm:text-3xl">{role.heading}</h2>
              <p className="mt-4 max-w-xl text-muted">{role.text}</p>
              <ul className="mt-6 space-y-3">
                {role.features.map((feature) => (
                  <li key={feature} className="flex gap-3 text-sm">
                    <svg viewBox="0 0 20 20" className={cn('mt-0.5 size-5 shrink-0', role.tone)} fill="none" aria-hidden>
                      <circle cx="10" cy="10" r="9" fill="currentColor" fillOpacity=".16" />
                      <path d="M6 10.5l2.7 2.7L14 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span className="min-w-0">{feature}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-2">
                {links.map((link) => (
                  <Link key={link.href} href={link.href} className="inline-flex items-center rounded-lg border border-border bg-card px-4 text-sm hover:border-primary/50">{link.label}</Link>
                ))}
                <a href={`${APP_URL}${role.app.href}`} className={cn('inline-flex items-center gap-1.5 text-sm font-semibold hover:underline', role.tone)}>
                  {role.app.label}
                  <ArrowRight className="size-4" aria-hidden />
                </a>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function DomainArt({ kind }: { kind: DomainKind }) {
  const className = 'h-auto w-full';
  if (kind === 'food') return <RoleEmblem role="nutrition" className={className} />;
  if (kind === 'exercise') return <RoleEmblem role="training" className={className} />;
  if (kind === 'program') return <RoleEmblem role="performance" className={className} />;
  if (kind === 'stack') return <StackPhaseArt className={className} />;
  return <CatalogHero type={kind} className={className} />;
}

/** Every catalog with a published item and its real count (AC-027.2). */
export function CatalogShelf({ domains }: { domains: HomeDomain[] }) {
  if (!domains.length) return null;
  return (
    <section aria-labelledby="catalogos" className="border-y border-border bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-16 lg:px-8 lg:py-20">
        <h2 id="catalogos" className="public-display text-2xl tracking-tight sm:text-3xl">Tudo aberto para consulta</h2>
        <p className="mt-3 max-w-2xl text-muted">Leia sem criar conta. Nada aqui está à venda.</p>
        <ul className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(min(100%,10.5rem),1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] sm:gap-4">
          {domains.map((domain) => (
            <li key={domain.href} className="min-w-0">
              <Link href={domain.href} data-domain={domain.kind} className="public-surface public-surface-hover flex h-full flex-col p-4">
                <span className="text-[color:var(--color-primary)]"><DomainArt kind={domain.kind} /></span>
                <span className="mt-3 font-semibold">{domain.label}</span>
                <span className="text-sm text-muted">
                  <span className="tabular-nums">{domain.count.toLocaleString('pt-BR')}</span>
                  {` ${domain.unit}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const day = [
  { icon: Syringe, title: 'A dose do dia', text: 'O protocolo vira agenda. Confirme, pule ou desfaça em um toque.' },
  { icon: Utensils, title: 'A refeição', text: 'Busque o alimento, registre a quantidade e veja o total do dia.' },
  { icon: Dumbbell, title: 'O treino', text: 'Abra a rotina, marque as séries e conte o descanso.' },
  { icon: Weight, title: 'O registro', text: 'Anote o peso e as medidas. O histórico se forma sozinho.' },
];

const alsoInside = [
  { icon: ClipboardList, label: 'Protocolos', href: '/protocolos' },
  { icon: Package, label: 'Estoque', href: '/estoque' },
  { icon: FileHeart, label: 'Exames', href: '/exames' },
  { icon: LineChart, label: 'Progresso', href: '/progresso' },
  { icon: Receipt, label: 'Pedidos e gastos', href: '/pedidos' },
  { icon: Trophy, label: 'Ranking', href: '/treinos/ranking' },
  { icon: Users, label: 'Grupo e membros', href: '/grupo' },
  { icon: Share2, label: 'Compartilhar', href: '/compartilhar' },
];

/** How the app joins the four roles in one day; conceptual, with no record in it (AC-027.3). */
export function DayInTheApp() {
  return (
    <section aria-label="Como funciona" className="mx-auto max-w-7xl px-4 py-16 lg:px-8 lg:py-24">
      <h2 className="public-display text-2xl tracking-tight sm:text-3xl">Seu dia inteiro em um só lugar</h2>
      <p className="mt-3 max-w-2xl text-muted">As quatro especialidades se encontram na sua rotina, sem quatro aplicativos nem quatro planilhas.</p>
      <div className="mt-8 lg:mt-12">
        <DayArc className="hidden h-auto w-full lg:block" />
        <ol className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:grid-cols-2 lg:mt-4 lg:grid-cols-4">
          {day.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4 lg:flex-col lg:items-center lg:px-4 lg:text-center">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-primary/30 bg-primary/10 text-primary" aria-hidden><Icon className="size-6" /></span>
              <span className="min-w-0">
                <span className="block font-semibold">{title}</span>
                <span className="mt-1 block text-sm text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-12 text-sm font-semibold lg:text-center">Também dentro do app</p>
      <ul className="mt-4 flex flex-wrap gap-2 lg:justify-center">
        {alsoInside.map(({ icon: Icon, label, href }) => (
          <li key={label} className="max-w-full">
            <a href={`${APP_URL}${href}`} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm hover:border-primary/50">
              <Icon className="size-4 shrink-0 text-primary" aria-hidden />
              {label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The adults-only rule of decision 0024, stated without claiming a check that does not exist. */
export function SignUpCall({ className }: { className?: string }) {
  return (
    <div className={className}>
      <a href={`${APP_URL}/criar-conta`} className={cn(buttonVariants({ size: 'lg' }), 'h-auto max-w-full text-center')}>Criar minha conta</a>
      <p className="mt-3 text-sm text-muted">Grátis, sem cartão. Área do cliente para maiores de 21 anos.</p>
    </div>
  );
}
