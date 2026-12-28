import type { Metadata } from 'next';
import {
  BookOpenText, Calculator, FlaskConical, HeartHandshake, LibraryBig, UtensilsCrossed,
} from 'lucide-react';
import { PageHeader } from '@x-nurse/ui';
import Link from '../../components/page-link';
import { siteSay } from '../../lib/site-say';
import { pageMeta } from '../../lib/seo';
import { APP_URL } from '../../lib/urls';
import { AccountOffer } from '../../components/account-nav';
import { requestLocale } from '../../lib/site-request-locale';
import SiteLocale from '../../lib/site-locale';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  return pageMeta(
    'Sobre',
    '/sobre',
    siteSay(locale, 'O que é o X-Coach: catálogos públicos de compostos, calculadoras, guias ilustrados e um app gratuito para protocolos, estoque, treino, nutrição e progresso.'),
  );
}

const pillars = [
  {
    icon: FlaskConical,
    title: 'Catálogos abertos',
    text: 'Fichas públicas de peptídeos, esteroides, SARMs, suplementos, controle de danos e stacks, com dados publicados pela equipe e referências nomeadas.',
  },
  {
    icon: Calculator,
    title: 'Calculadoras sem cadastro',
    text: 'Concentração, seringa, misturas, conversão de unidades e titulação, direto no navegador. Nada que você digita sai do seu dispositivo.',
  },
  {
    icon: BookOpenText,
    title: 'Guias ilustrados',
    text: 'Um guia por domínio e artigos editoriais acompanhados pela equipe.',
  },
  {
    icon: HeartHandshake,
    title: 'App gratuito',
    text: 'Protocolos, estoque, agenda, treinos, refeições e progresso para você e para o seu grupo. Sem cartão, sem plano, sem limite de uso.',
  },
  {
    icon: LibraryBig,
    title: 'Biblioteca de treino',
    text: 'Exercícios e programas com execução em vídeo, músculos e equipamentos, abertos para consulta.',
  },
  {
    icon: UtensilsCrossed,
    title: 'Nutrição',
    text: 'Alimentos com tabela nutricional e o diário do app, para acompanhar o que você come junto com o resto da rotina.',
  },
];

/** The about page (005/FR-015): what the site and the app offer, in affirmative copy. */
export default async function Page() {
  const locale = await requestLocale();
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-16 lg:px-8" data-design="public-about">
      <PageHeader
        eyebrow={siteSay(locale, 'Sobre')}
        title={siteSay(locale, 'O que é o X-Coach')}
        description={siteSay(locale, 'Um lugar só para conhecer compostos, planejar a rotina e acompanhar o progresso — com a parte pública aberta para todos e o app gratuito para o seu grupo.')}
      />
      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {pillars.map(({ icon: Icon, title, text }) => (
          <section key={title} className="public-surface flex flex-col gap-3 p-6">
            <Icon className="size-6 text-primary" aria-hidden />
            <h2 className="text-lg font-semibold">{siteSay(locale, title)}</h2>
            <p className="text-sm text-muted">{siteSay(locale, text)}</p>
          </section>
        ))}
      </div>
      <div className="public-surface mt-10 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          {siteSay(locale, 'O app é gratuito e sem cartão. A área do cliente é para maiores de 21 anos.')}
        </p>
        <div className="flex gap-3">
          <AccountOffer
            anonymousHref={`${APP_URL}/criar-conta`}
            anonymousLabel={siteSay(locale, 'Criar conta grátis')}
            signedInHref={`${APP_URL}/hoje`}
            signedInLabel={siteSay(locale, 'Ir para Hoje')}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          />
          <Link href={SiteLocale.publicPath(locale, '/guia')} className="rounded-lg border border-border px-4 py-2 text-sm font-semibold">
            {siteSay(locale, 'Explorar os guias')}
          </Link>
        </div>
      </div>
    </main>
  );
}
