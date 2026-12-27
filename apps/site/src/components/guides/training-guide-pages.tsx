import { notFound } from 'next/navigation';
import { PropArt } from '@x-nurse/ui/scenes';
import Link from '../page-link';
import { catalog } from '../../lib/catalog';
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
  // The records that can move: those with weeks and two compounds or more, the largest first.
  const candidates = stacks.filter((stack) => weeksOf(stack) && stack.compounds > 1)
    .sort((a, b) => b.compounds - a.compounds || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, 12);
  const records = await Promise.all(candidates.map(({ slug }) => catalog.publicStack(slug)));
  const plans = movingPlans(records.flatMap((stack) => (stack ? stackPlan(stack) ?? [] : [])));
  const longest = [...stacks].filter(weeksOf).sort((a, b) => weeksOf(b)! - weeksOf(a)!).slice(0, 8);
  const most = longest[0] ? weeksOf(longest[0])! : 1;
  return (
    <GuideFrame
      kind="stack"
      list="/stacks"
      action={`Ver os ${stacks.length} stacks`}
      toy={plans.length ? (
        <TowerStage plans={plans} color={domainGuides.stack.color} className={stageSize} />
      ) : null}
      questions={[
        ['O que é um bloco?', 'Um composto do stack. Ele entra e sai nas semanas publicadas na ficha.'],
        ['Por que alguns blocos nunca saem?', 'Eles ficam do começo ao fim.'],
        ['Onde vejo cada composto?', 'Toque no nome. A ficha dele abre.'],
      ]}
    >
      {longest.length > 1 ? (
        <section className="mx-auto max-w-6xl px-4 py-16 lg:px-8" aria-labelledby="duracao">
          <Heading id="duracao">Até {Math.round(most)} semanas.</Heading>
          <ol className="mt-10 space-y-3">
            {longest.map((stack) => (
              <li key={stack.slug}>
                <Link href={`/stacks/${stack.slug}`} className="group relative flex min-h-14 items-center justify-between gap-4 overflow-hidden rounded-xl bg-card px-5">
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
  const foods = plateFoods(bank);
  const { color } = domainGuides.food;
  const starters = shelfFoods(foods).map(({ id }) => id);
  return (
    <GuideFrame
      kind="food"
      list="/alimentos"
      action={`Ver os ${bank.length} alimentos`}
      toy={foods.length ? <PlateStage foods={foods} starters={starters} color={color} /> : null}
      questions={[
        ['Quanto entra no prato?', '100 g de cada alimento, a medida de todas as fichas.'],
        ['O que as colunas mostram?', 'Os gramas de proteína, carboidrato e gordura do prato inteiro.'],
        ['De onde vêm os números?', 'Da ficha de cada alimento. Toque no nome para abrir.'],
      ]}
    >
      <section className="mx-auto max-w-7xl py-16" aria-labelledby="feira">
        <Heading id="feira">Escolha a banca.</Heading>
        <div className="mt-10"><Market stalls={stalls(bank)} to={(category) => `/alimentos?categoria=${encodeURIComponent(category)}`} /></div>
      </section>
      {foods.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-8 lg:px-8" aria-labelledby="podio">
          <Heading id="podio">Mais em 100 g.</Heading>
          <ul className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {podiums.map(([macro, label]) => (
              <li key={macro} className="min-w-0 rounded-3xl border border-border bg-card p-6">
                <h3 className="public-display text-3xl [overflow-wrap:anywhere]">{label}</h3>
                <ol className="mt-4">
                  {richest(foods, macro).map((food) => (
                    <li key={food.id}>
                      <Link href={food.href} className="flex min-h-12 items-center justify-between gap-3 border-b border-border hover:text-[var(--domain)]">
                        <span className="min-w-0 py-2 font-semibold [overflow-wrap:anywhere]">{food.name}</span>
                        <span className="public-display shrink-0 text-xl">{food.macros[macro].toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g</span>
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
  const { color } = domainGuides.exercise;
  const parts = bodyGroups(bodyExercises(list));
  const groups = parts.flatMap((part) => (part.muscle ? [{ ...part, muscle: part.muscle }] : []));
  const total = list.exercises.length;
  return (
    <GuideFrame
      kind="exercise"
      list="/exercicios"
      action={total === 1 ? 'Ver o exercício' : `Ver os ${total} exercícios`}
      toy={<div className="mt-4"><BodyStage parts={parts} color={color} className={stageSize} /></div>}
      questions={[
        ['O que acende no corpo?', 'O músculo principal publicado na ficha do exercício.'],
        ['Onde uso no treino?', 'No X-Coach. Você monta o treino e marca cada série.'],
      ]}
    >
      {groups.length ? (
        <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8" aria-labelledby="corpo">
          <Heading id="corpo">Do ombro à perna.</Heading>
          <ul className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            {groups.map(({ muscle, exercises }) => (
              <li key={muscle}>
                <Link href={`/exercicios#${partId(muscle)}`} className={tile}>
                  <PropArt prop={{ kind: 'body', color, lit: muscle }} className="mx-auto h-52" />
                  <span className="public-display mt-4 flex items-baseline justify-between gap-2 text-base sm:text-xl">{muscleLabel(muscle)}<span className="text-[var(--domain)]">{exercises.length}</span></span>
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
  const { color } = domainGuides.program;
  const loaded = (await Promise.all(programs.filter(({ volume }) => volume?.sets)
    .sort((a, b) => b.volume!.sets - a.volume!.sets)
    .slice(0, PROGRAM_LIMIT)
    .map(async ({ id, title }) => ({
      title,
      href: `/programas/${encodeURIComponent(id)}`,
      days: (await catalog.publicProgramPage(id))?.structure
        .filter(({ lines }) => lines.length) ?? [],
    })))).filter(({ days }) => days.length);
  return (
    <GuideFrame
      kind="program"
      list="/programas"
      action={programs.length === 1 ? 'Ver o programa' : `Ver os ${programs.length} programas`}
      toy={loaded.length ? (
        <BarStage programs={loaded} color={color} className={stageSize} />
      ) : null}
      questions={[
        ['O que é uma anilha?', 'Uma série. Cada cor é um exercício do dia.'],
        ['O que significa 3 × 5?', 'Três séries de cinco repetições.'],
        ['Onde sigo o programa?', 'No X-Coach. Ele abre o dia certo e marca cada série.'],
      ]}
    >
      {loaded.length ? (
        <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8" aria-labelledby="semana">
          <Heading id="semana">A semana inteira.</Heading>
          {loaded.map((program) => (
            <div key={program.href} className="mt-10">
              <h3 className="public-display text-2xl sm:text-3xl"><Link href={program.href} className="hover:text-[var(--domain)]">{program.title}</Link></h3>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {program.days.map((day, index) => (
                  <li key={index} className="rounded-3xl border border-border bg-card p-5">
                    <PropArt prop={dayBar(day, color)} className="mx-auto h-32" />
                    <p className="public-display mt-3 text-xl">{day.label}</p>
                    <p className="text-sm text-muted">{day.lines.length} {day.lines.length === 1 ? 'exercício' : 'exercícios'}</p>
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
