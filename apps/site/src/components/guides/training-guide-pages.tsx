import { notFound } from 'next/navigation';
import { PropArt } from '@x-nurse/ui/scenes';
import Link from '../page-link';
import { siteNumber, siteSay } from '../../lib/site-say';
import { catalog } from '../../lib/catalog';
import { requestLocale } from '../../lib/site-request-locale';
import SiteLocale from '../../lib/site-locale';
import { domainGuides } from '../../lib/domain-guides';
import {
  plateFoods, richest, shelfFoods, stalls,
} from '../../lib/food-scenes';
import { movingPlans, stackPlan, weeksOf } from '../../lib/stack-scenes';
import {
  bodyExercises, bodyGroups, dayBar, muscleLabel, partId,
} from '../../lib/training-scenes';
import { BarStage } from './bar-stage';
import { BodyStage } from './body-stage';
import { GuideFrame, Heading, guideStage } from './guide-frame';
import { Market } from './market';
import { PlateStage } from './plate-stage';
import { TowerStage } from './tower-stage';

const stageSize = guideStage;
const tile = 'group block h-full rounded-3xl border border-border bg-card p-4 hover:border-[var(--domain)] sm:p-6';

export async function StackGuidePage() {
  const stacks = await catalog.publicStacks();
  if (stacks.length === 0) notFound();
  const locale = await requestLocale();
  // The records that can move: those with weeks and two compounds or more, the largest first.
  const candidates = stacks.filter((stack) => weeksOf(stack) && stack.compounds > 1)
    .sort((a, b) => b.compounds - a.compounds || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, 12);
  const records = await Promise.all(candidates.map(({ slug }) => catalog.publicStack(slug)));
  const plans = movingPlans(records.flatMap((stack) => (
    stack ? stackPlan(stack, locale) ?? [] : []
  )));
  const longest = [...stacks].filter(weeksOf).sort((a, b) => weeksOf(b)! - weeksOf(a)!).slice(0, 8);
  const most = longest[0] ? weeksOf(longest[0])! : 1;
  return (
    <GuideFrame
      locale={locale}
      kind="stack"
      list={SiteLocale.publicPath(locale, '/stacks')}
      action={`${siteSay(locale, 'Ver os')} ${stacks.length} stacks`}
      toy={plans.length ? (
        <TowerStage plans={plans} color={domainGuides.stack.color} className={stageSize} />
      ) : null}
      questions={[
        [siteSay(locale, 'O que é um bloco?'), siteSay(locale, 'Um composto do stack. Ele entra e sai nas semanas publicadas na ficha.')],
        [siteSay(locale, 'Por que alguns blocos nunca saem?'), siteSay(locale, 'Eles ficam do começo ao fim.')],
        [siteSay(locale, 'Onde vejo cada composto?'), siteSay(locale, 'Toque no nome. A ficha dele abre.')],
      ]}
    >
      {longest.length > 1 ? (
        <section className="mx-auto max-w-6xl px-4 py-16 lg:px-8" aria-labelledby="duracao">
          <Heading id="duracao">{siteSay(locale, 'Até')} {Math.round(most)} {siteSay(locale, 'semanas')}.</Heading>
          <ol className="mt-10 space-y-3">
            {longest.map((stack) => (
              <li key={stack.slug}>
                <Link href={SiteLocale.publicPath(locale, `/stacks/${stack.slug}`)} className="group relative flex min-h-14 items-center justify-between gap-4 overflow-hidden rounded-xl bg-card px-5">
                  <span className="absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--domain)_38%,transparent)] transition-colors group-hover:bg-[color-mix(in_srgb,var(--domain)_60%,transparent)]" style={{ width: `${(weeksOf(stack)! / most) * 100}%` }} aria-hidden />
                  <span className="relative font-semibold">{stack.name}</span>
                  <span className="public-display relative shrink-0 text-xl">{Math.round(weeksOf(stack)! * 10) / 10}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </GuideFrame>
  );
}

const podiums = [
  ['protein', 'Proteína'], ['carbohydrate', 'Carboidrato'], ['fat', 'Gordura'],
] as const;

export async function FoodGuidePage() {
  const bank = await catalog.publicFoods();
  if (bank.length === 0) notFound();
  const locale = await requestLocale();
  const foods = plateFoods(bank, locale);
  const { color } = domainGuides.food;
  const starters = shelfFoods(foods).map(({ id }) => id);
  return (
    <GuideFrame
      locale={locale}
      kind="food"
      list={SiteLocale.publicPath(locale, '/alimentos')}
      action={`${siteSay(locale, 'Ver os')} ${bank.length} ${siteSay(locale, 'alimentos')}`}
      toy={foods.length ? <PlateStage foods={foods} starters={starters} color={color} /> : null}
      questions={[
        [siteSay(locale, 'Quanto entra no prato?'), siteSay(locale, '100 g de cada alimento, a medida de todas as fichas.')],
        [siteSay(locale, 'O que as colunas mostram?'), siteSay(locale, 'Os gramas de proteína, carboidrato e gordura do prato inteiro.')],
        [siteSay(locale, 'De onde vêm os números?'), siteSay(locale, 'Da ficha de cada alimento. Toque no nome para abrir.')],
      ]}
    >
      <section className="mx-auto max-w-7xl py-16" aria-labelledby="feira">
        <Heading id="feira">{siteSay(locale, 'Escolha a banca.')}</Heading>
        <div className="mt-10"><Market stalls={stalls(bank)} to={(category) => `${SiteLocale.publicPath(locale, '/alimentos')}?categoria=${encodeURIComponent(category)}`} /></div>
      </section>
      {foods.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-8 lg:px-8" aria-labelledby="podio">
          <Heading id="podio">{siteSay(locale, 'Mais em 100 g.')}</Heading>
          <ul className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {podiums.map(([macro, label]) => (
              <li key={macro} className="min-w-0 rounded-3xl border border-border bg-card p-6">
                <h3 className="public-display text-3xl [overflow-wrap:anywhere]">{siteSay(locale, label)}</h3>
                <ol className="mt-4">
                  {richest(foods, macro).map((food) => (
                    <li key={food.id}>
                      <Link href={food.href} className="flex min-h-12 items-center justify-between gap-3 border-b border-border hover:text-[var(--domain)]">
                        <span className="min-w-0 py-2 font-semibold [overflow-wrap:anywhere]">{food.name}</span>
                        <span className="public-display shrink-0 text-xl">{siteNumber(locale, food.macros[macro], 1)} g</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </GuideFrame>
  );
}

export async function ExerciseGuidePage() {
  const list = await catalog.publicExerciseCatalog();
  if (list.exercises.length === 0) notFound();
  const locale = await requestLocale();
  const { color } = domainGuides.exercise;
  const parts = bodyGroups(bodyExercises(list, locale));
  const groups = parts.flatMap((part) => (part.muscle ? [{ ...part, muscle: part.muscle }] : []));
  const total = list.exercises.length;
  return (
    <GuideFrame
      locale={locale}
      kind="exercise"
      list={SiteLocale.publicPath(locale, '/exercicios')}
      action={total === 1 ? siteSay(locale, 'Ver o exercício') : `${siteSay(locale, 'Ver os')} ${total} ${siteSay(locale, 'exercícios')}`}
      toy={<div className="mt-4"><BodyStage parts={parts} color={color} className={stageSize} /></div>}
      questions={[
        [siteSay(locale, 'O que acende no corpo?'), siteSay(locale, 'O músculo principal publicado na ficha do exercício.')],
        [siteSay(locale, 'Onde uso no treino?'), siteSay(locale, 'No X-Coach. Você monta o treino e marca cada série.')],
      ]}
    >
      {groups.length ? (
        <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8" aria-labelledby="corpo">
          <Heading id="corpo">{siteSay(locale, 'Do ombro à perna.')}</Heading>
          <ul className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            {groups.map(({ muscle, exercises }) => (
              <li key={muscle}>
                <Link href={`${SiteLocale.publicPath(locale, '/exercicios')}#${partId(muscle)}`} className={tile}>
                  <PropArt prop={{ kind: 'body', color, lit: muscle }} className="mx-auto h-52" />
                  <span className="public-display mt-4 flex items-baseline justify-between gap-2 text-base sm:text-xl">{siteSay(locale, muscleLabel(muscle))}<span className="text-[var(--domain)]">{exercises.length}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </GuideFrame>
  );
}

const PROGRAM_LIMIT = 6;

export async function ProgramGuidePage() {
  const { programs } = await catalog.publicProgramCatalog();
  if (programs.length === 0) notFound();
  const locale = await requestLocale();
  const { color } = domainGuides.program;
  const loaded = (await Promise.all(programs.filter(({ volume }) => volume?.sets)
    .sort((a, b) => b.volume!.sets - a.volume!.sets)
    .slice(0, PROGRAM_LIMIT)
    .map(async ({ id, title }) => ({
      title,
      href: SiteLocale.publicPath(locale, `/programas/${encodeURIComponent(id)}`),
      days: (await catalog.publicProgramPage(id))?.structure
        .filter(({ lines }) => lines.length) ?? [],
    })))).filter(({ days }) => days.length);
  return (
    <GuideFrame
      locale={locale}
      kind="program"
      list={SiteLocale.publicPath(locale, '/programas')}
      action={programs.length === 1 ? siteSay(locale, 'Ver o programa') : `${siteSay(locale, 'Ver os')} ${programs.length} ${siteSay(locale, 'programas')}`}
      toy={loaded.length ? (
        <BarStage programs={loaded} color={color} className={stageSize} />
      ) : null}
      questions={[
        [siteSay(locale, 'O que é uma anilha?'), siteSay(locale, 'Uma série. Cada cor é um exercício do dia.')],
        [siteSay(locale, 'O que significa 3 × 5?'), siteSay(locale, 'Três séries de cinco repetições.')],
        [siteSay(locale, 'Onde sigo o programa?'), siteSay(locale, 'No X-Coach. Ele abre o dia certo e marca cada série.')],
      ]}
    >
      {loaded.length ? (
        <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8" aria-labelledby="semana">
          <Heading id="semana">{siteSay(locale, 'A semana inteira.')}</Heading>
          {loaded.map((program) => (
            <div key={program.href} className="mt-10">
              <h3 className="public-display text-2xl sm:text-3xl"><Link href={program.href} className="hover:text-[var(--domain)]">{program.title}</Link></h3>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {program.days.map((day, index) => (
                  <li key={index} className="rounded-3xl border border-border bg-card p-5">
                    <PropArt prop={dayBar(day, color)} className="mx-auto h-32" />
                    <p className="public-display mt-3 text-xl">{day.label}</p>
                    <p className="text-sm text-muted">{day.lines.length} {day.lines.length === 1 ? siteSay(locale, 'exercício') : siteSay(locale, 'exercícios')}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}
    </GuideFrame>
  );
}
