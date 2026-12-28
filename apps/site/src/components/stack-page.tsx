import { notFound } from 'next/navigation';
import { catalog } from '../lib/catalog';
import { siteSay } from '../lib/site-say';
import { requestLocale } from '../lib/site-request-locale';
import { domainGuides } from '../lib/domain-guides';
import { stackPlan } from '../lib/stack-scenes';
import { categoryLabel, riskLabel } from '../lib/stack-timeline';
import { SheetFrame, SheetHero, sheetStage } from './guides/guide-frame';
import { TowerStage } from './guides/tower-stage';
import { StackPhases } from './stack-phases';

/** One published stack: its tower, then its phases (006/FR-024). */
export async function StackPage({ slug }: { slug: string }) {
  const stack = await catalog.publicStack(slug);
  if (!stack) notFound();
  const risk = riskLabel(stack.risk);
  const locale = await requestLocale();
  const plan = stackPlan(stack, locale);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10">
      <SheetHero
        kind="stack"
        wide
        scene={plan ? (
          <SheetFrame kind="stack" label={siteSay(locale, 'Stack no tempo em 3D')}>
            <TowerStage
              plans={[plan]}
              color={domainGuides.stack.color}
              linked={false}
              className={sheetStage}
            />
          </SheetFrame>
        ) : null}
      >
        <p className="public-kicker">{stack.categories.map(categoryLabel).join(' · ') || siteSay(locale, 'Stack')}</p>
        <h1 className="public-display mt-3 text-4xl sm:text-5xl">{stack.name}</h1>
        {stack.summary ? <p className="mt-4 max-w-2xl text-muted">{stack.summary}</p> : null}
        {risk ? <p className="mt-3 text-sm text-muted">{siteSay(locale, 'Risco descrito:')} {risk}</p> : null}
      </SheetHero>
      <StackPhases stack={stack} />
    </div>
  );
}
