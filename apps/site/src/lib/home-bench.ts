import type { Locale } from '@x-nurse/i18n';
import {
  benchSeats, type BenchLabel, type BenchSeat, type BenchSpec,
} from '@x-nurse/ui/bench';
import { plateShapeOf, vesselOf } from '@x-nurse/ui/plate';
import { publicProductHref } from './catalog';
import { residueCount } from './catalog-query';
import { plateFoods, type PlateFood } from './food-scenes';
import type { HomeContent } from './home-domains';
import HomeShowcase from './home-showcase';
import SiteLocale from './site-locale';
import { siteNumber, siteSay } from './site-say';
import { bodyExercises, muscleLabel, type BodyExercise } from './training-scenes';

/**
 * What each place of the plate is served with: the everyday food when it is published, or
 * another one of the same group.
 */
const servings: Record<BenchSeat, { group: string; everyday: RegExp }> = {
  main: { group: 'Frutos do Mar', everyday: /^salmão$/iu },
  side: { group: 'Vegetais', everyday: /^brócolis$/iu },
  grain: { group: 'Grãos', everyday: /^arroz branco$/iu },
  egg: { group: 'Ovos', everyday: /^ovo de galinha$/iu },
  slice: { group: 'Vegetais', everyday: /^tomate$/iu },
  fat: { group: 'Frutas', everyday: /^abacate$/iu },
};

/** The vial names a peptide everybody searches for, when it is published. */
const knownPeptide = /^bpc-?157$/iu;
const BRAND = 'X-Coach';

type Served = PlateFood & { source: string };

/**
 * Chooses the published records that the opening of the home page shows (005/FR-051). An archived
 * record leaves its place to another one of its catalog, or the label is absent (AC-051.2).
 */
export default class HomeBench {
  readonly spec: BenchSpec;

  readonly labels: BenchLabel[];

  constructor(private readonly content: HomeContent, private readonly locale: Locale) {
    const plate = this.#serve();
    const peptide = this.#peptide();
    this.spec = {
      plate: Object.fromEntries([...plate].map(([seat, food]) => (
        [seat, plateShapeOf(food.source, food.category)]
      ))),
      vial: [peptide?.name ?? BRAND, peptide ? `${peptide.residues} aa` : '', BRAND],
    };
    this.labels = [
      ...this.#foodLabels(plate),
      ...(peptide ? [{
        act: 'take' as const,
        anchor: 'vial' as const,
        name: peptide.name,
        fact: `${peptide.residues} ${this.#say('aminoácidos')}`,
        href: peptide.href,
      }] : []),
      ...this.#supplement(),
      ...this.#harmControl(),
      ...this.#training(),
    ];
  }

  #say(source: string): string {
    return siteSay(this.locale, source);
  }

  #serve(): Map<BenchSeat, Served> {
    // The drawing reads the Portuguese name; the label shows the one of the page.
    const sources = new Map(this.content.foods.map(({ id, namePt, nameEn }) => [id, namePt ?? nameEn ?? '']));
    const foods: Served[] = plateFoods(this.content.foods, this.locale)
      .map((food) => ({ ...food, source: sources.get(food.id) ?? food.name }))
      .filter(({ source }) => !vesselOf(source));
    const served = new Map<BenchSeat, Served>();
    benchSeats.forEach((seat) => {
      const { group, everyday } = servings[seat];
      const taken = new Set([...served.values()].map(({ id }) => id));
      const free = foods.filter(({ id, category }) => category === group && !taken.has(id));
      const food = free.find(({ source }) => everyday.test(source)) ?? free[0];
      if (food) served.set(seat, food);
    });
    return served;
  }

  #foodLabels(plate: ReadonlyMap<BenchSeat, Served>): BenchLabel[] {
    return (['main', 'side', 'egg'] as const).flatMap((anchor) => {
      const food = plate.get(anchor);
      if (!food) return [];
      const { protein, calories } = food.macros;
      const fact = anchor === 'side'
        ? `${siteNumber(this.locale, calories, 0)} ${this.#say('kcal em 100 g')}`
        : `${siteNumber(this.locale, protein, 0)} ${this.#say('g de proteína em 100 g')}`;
      return [{
        act: 'eat' as const, anchor, name: food.name, fact, href: food.href,
      }];
    });
  }

  #peptide(): { name: string; residues: number; href: string } | null {
    const peptides = this.content.products.filter(({ type }) => type === 'peptide');
    const chosen = peptides.find(({ name }) => knownPeptide.test(name))
      ?? new HomeShowcase(peptides).sheet();
    const residues = residueCount(chosen?.index?.sequence);
    return chosen && residues
      ? { name: chosen.name, residues, href: publicProductHref(this.locale, chosen) } : null;
  }

  #supplement(): BenchLabel[] {
    const shelf = this.content.products.filter(({ type }) => type === 'supplement');
    const chosen = shelf.find(({ name }) => /^creatin/iu.test(name)) ?? new HomeShowcase(shelf).top(1)[0];
    return chosen ? [{
      act: 'take', anchor: 'jar', name: chosen.name, fact: this.#say('Suplemento'), href: publicProductHref(this.locale, chosen),
    }] : [];
  }

  #harmControl(): BenchLabel[] {
    const domain = this.content.domains.find(({ kind }) => kind === 'supply');
    return domain ? [{
      act: 'take',
      anchor: 'blister',
      name: this.#say(domain.label),
      fact: `${siteNumber(this.locale, domain.count)} ${this.#say(domain.unit)}`,
      href: SiteLocale.publicPath(this.locale, domain.href),
    }] : [];
  }

  #training(): BenchLabel[] {
    const exercises = bodyExercises(
      { robots: 'noindex', exercises: this.content.exercises },
      this.locale,
    );
    const press = exercises.find(({ name }) => /^supino reto/iu.test(name)) ?? exercises[0];
    const swing = exercises.find(({ name, equipment }) => (
      equipment === 'Kettlebell' && name !== press?.name));
    const lift = (anchor: 'bar' | 'kettle', exercise?: BodyExercise): BenchLabel[] => (exercise ? [{
      act: 'train',
      anchor,
      name: exercise.name,
      fact: this.#say(exercise.muscle ? muscleLabel(exercise.muscle) : 'Exercício'),
      href: exercise.href,
    }] : []);
    const program = this.content.programs.find(({ volume }) => volume?.days);
    return [
      ...lift('bar', press),
      ...lift('kettle', swing),
      ...(program ? [{
        act: 'train' as const,
        anchor: 'dumbbell' as const,
        name: program.title,
        fact: `${program.volume!.days} ${this.#say(program.volume!.days === 1 ? 'dia de treino' : 'dias de treino')}`,
        href: SiteLocale.publicPath(this.locale, `/programas/${encodeURIComponent(program.id)}`),
      }] : []),
    ];
  }
}
