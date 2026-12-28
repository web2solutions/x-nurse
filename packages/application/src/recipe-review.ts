import {
  OperatorGate, RecipeCheck, RecipeDifferences, RecipeReviewPolicy,
  type OperatorRole, type RecipeContent, type RecipeReviewDecision, type RecipeReviewStanding,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-ports';
import type { Clock, IdSource } from './ports';
import RecipeDesk from './recipe-desk';
import type {
  LastDecision, MenuSlot, RecipeAuditRow, RecipeBook, RecipeChange, RecipeDecisionInput,
  RecipeImpact, RecipeReviewDetail, RecipeReviewFilter, RecipeReviewList, RecipeReviewOutcome,
  RecipeReviewStore, ReviewedRecipe, ShownReviewState,
} from './recipe-review-ports';
import type SiteRefresh from './site-refresh';

/** The order in which the states are worked through. */
export const recipeReviewStates: readonly ShownReviewState[] = [
  'reread', 'waiting', 'correct', 'blocked', 'approved', 'refused', 'retired',
];

/** Six seconds on the screen, and the time that a slow connection takes (FR-009). */
const undoMs = 15_000;

type Saved = { revision: number; state: ShownReviewState };

type Changed = { result: RecipeReviewOutcome<Saved>; change?: RecipeChange };

const plain = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The review of the catalog recipes by an operator (037). Every call passes the role gate. */
export default class RecipeReview {
  readonly #store: RecipeReviewStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #site: Pick<SiteRefresh, 'confirm'> | null;

  readonly #gate: OperatorGate;

  constructor(
    store: RecipeReviewStore,
    clock: Clock,
    ids: IdSource,
    site: Pick<SiteRefresh, 'confirm'> | null = null,
  ) {
    this.#store = store;
    this.#clock = clock;
    this.#ids = ids;
    this.#site = site;
    this.#gate = new OperatorGate((row) => store.audit(row));
  }

  async list(
    operator: OperatorContext,
    filter: RecipeReviewFilter,
  ): Promise<RecipeReviewOutcome<RecipeReviewList>> {
    if (!await this.#allowed(operator, 'recipes')) {
      return { status: 'denied' };
    }
    const desk = new RecipeDesk(await this.#store.book());
    const words = plain(filter.q?.trim() ?? '');
    const found = desk.book.recipes.filter(({ content }) => (
      (filter.occasion === undefined || content.occasion === filter.occasion)
      && (filter.diet === undefined || content.diets.includes(filter.diet))
      && [content.name, ...content.items.map(({ foodName }) => foodName)]
        .some((one) => plain(one).includes(words))
    )).map((recipe) => desk.entry(recipe));
    return {
      status: 'ok',
      value: {
        counts: recipeReviewStates.map((state) => ({
          state, count: found.filter((entry) => entry.state === state).length,
        })),
        recipes: found.filter(({ state }) => filter.state === undefined || state === filter.state)
          .sort((one, other) => one.name.localeCompare(other.name, 'pt')),
      },
    };
  }

  async read(
    operator: OperatorContext,
    id: string,
  ): Promise<RecipeReviewOutcome<RecipeReviewDetail>> {
    if (!await this.#allowed(operator, `recipe:${id}`)) {
      return { status: 'denied' };
    }
    const desk = new RecipeDesk(await this.#store.book());
    const recipe = desk.find(id);
    if (recipe === undefined) {
      return { status: 'not_found' };
    }
    const { content, shown } = recipe;
    return {
      status: 'ok',
      value: {
        ...desk.entry(recipe),
        ...desk.findings(recipe.slug, content),
        slug: recipe.slug,
        revision: recipe.revision,
        content,
        categories: Object.fromEntries(content.items.map(({ foodName }) => (
          [foodName, desk.book.foods.get(foodName)?.category ?? null]
        ))),
        writtenBy: recipe.writtenBy,
        firstSeenAt: recipe.firstSeenAt,
        notes: recipe.notes,
        differences: shown === null ? [] : RecipeDifferences.between(shown, content),
        menus: desk.book.menus.filter(({ recipeId }) => recipeId === id)
          .map(({ diet, dayKind, occasion }) => ({ diet, dayKind, occasion })),
        history: await this.#store.history(id),
      },
    };
  }

  async impact(
    operator: OperatorContext,
    id: string,
  ): Promise<RecipeReviewOutcome<RecipeImpact>> {
    if (!await this.#allowed(operator, `recipe:${id}`)) {
      return { status: 'denied' };
    }
    const desk = new RecipeDesk(await this.#store.book());
    const recipe = desk.find(id);
    return recipe === undefined
      ? { status: 'not_found' }
      : { status: 'ok', value: desk.impact(recipe) };
  }

  /** Approves, asks for a correction, or refuses the version on the screen (FR-007 to FR-012). */
  decide(
    operator: OperatorContext,
    id: string,
    input: RecipeDecisionInput,
  ): Promise<RecipeReviewOutcome<Saved>> {
    const note = input.note?.trim() ?? '';
    return this.#write(operator, id, input.revision, (desk, recipe) => {
      // An approval needs no note, and one that comes with it keeps the same size.
      const optional = input.decision === 'approve' && note === '';
      if (!optional && (note.length < 3 || note.length > 1000)) {
        return { status: 'invalid', fields: ['note'] };
      }
      const broken = input.decision === 'approve'
        ? desk.findings(recipe.slug, recipe.content).broken : null;
      if (broken !== null) {
        return { status: 'refused', code: 'rule', details: [broken.reason, broken.detail] };
      }
      const menus = input.decision === 'refuse'
        ? RecipeReview.#replaced(desk, recipe, input.replacements ?? [])
        : RecipeReview.#returned(desk, recipe, input.decision);
      return 'status' in menus ? menus : {
        standing: RecipeReviewPolicy.decide(recipe.standing, input.decision),
        menus,
        kind: input.decision,
        note: note === '' ? null : note,
      };
    });
  }

  /** The foods that the steps on the screen do not name; nothing is saved (FR-026). */
  async unnamed(
    operator: OperatorContext,
    id: string,
    steps: readonly string[],
  ): Promise<RecipeReviewOutcome<{ unnamed: string[] }>> {
    if (!await this.#allowed(operator, `recipe:${id}`)) {
      return { status: 'denied' };
    }
    const recipe = new RecipeDesk(await this.#store.book()).find(id);
    return recipe === undefined
      ? { status: 'not_found' }
      : {
        status: 'ok',
        value: {
          unnamed: RecipeCheck.unnamedFoods(
            recipe.content.items.map(({ foodName }) => foodName),
            steps,
          ),
        },
      };
  }

  /** Writes the preparation as a new version, and approves it when asked (FR-025 to FR-028). */
  prepare(
    operator: OperatorContext,
    id: string,
    input: { revision: number; steps: RecipeContent['steps']; approve: boolean },
  ): Promise<RecipeReviewOutcome<Saved>> {
    return this.#write(operator, id, input.revision, (desk, recipe) => {
      const written = { ...recipe.content, steps: input.steps };
      const versionId = this.#store.versionId(recipe.id, written);
      if (!input.approve && versionId === recipe.standing.versionId) {
        return { status: 'invalid', fields: ['steps'] };
      }
      const { broken } = desk.findings(recipe.slug, written);
      if (input.approve && broken !== null) {
        return { status: 'refused', code: 'rule', details: [broken.reason, broken.detail] };
      }
      const edited = RecipeReviewPolicy.edit(recipe.standing, versionId);
      return {
        standing: input.approve ? RecipeReviewPolicy.decide(edited, 'approve') : edited,
        menus: input.approve ? RecipeReview.#returned(desk, recipe, 'approve') : [],
        kind: input.approve ? 'approve' : null,
        note: null,
        written,
      };
    });
  }

  /** Takes back an approval or a correction, by who saved it, while it is the last (FR-009). */
  undo(
    operator: OperatorContext,
    id: string,
    revision: number,
  ): Promise<RecipeReviewOutcome<Saved>> {
    return this.#write(operator, id, revision, (_desk, _recipe, last) => (
      last === null || !['approve', 'correct'].includes(last.decision)
        || last.revision !== revision || last.operatorId !== operator.operatorId
        || this.#clock.now().getTime() - last.at.getTime() > undoMs
        ? { status: 'conflict', code: 'changed' }
        : {
          standing: last.before.standing,
          menus: last.before.menus,
          kind: 'undo',
          note: null,
          undoes: last.id,
        }
    ));
  }

  async #write(
    operator: OperatorContext,
    id: string,
    revision: number,
    plan: (desk: RecipeDesk, recipe: ReviewedRecipe, last: LastDecision | null) => (
      | Exclude<RecipeReviewOutcome<Saved>, { status: 'ok' }>
      | {
        standing: RecipeReviewStanding;
        menus: readonly MenuSlot[];
        kind: RecipeReviewDecision | 'undo' | null;
        note: string | null;
        written?: RecipeContent;
        undoes?: string;
      }
    ),
  ): Promise<RecipeReviewOutcome<Saved>> {
    if (!await this.#allowed(operator, `recipe:${id}`)) {
      return { status: 'denied' };
    }
    const at = this.#clock.now();
    let listed = false;
    const outcome = await this.#store.change(id, (book, last): Changed => {
      const desk = new RecipeDesk(book);
      const recipe = desk.find(id);
      if (recipe === undefined) {
        return { result: { status: 'not_found' } };
      }
      if (recipe.revision !== revision) {
        return { result: { status: 'conflict', code: 'changed' } };
      }
      const next = plan(desk, recipe, last);
      if ('status' in next) {
        return { result: next };
      }
      const { standing, menus, written = null } = next;
      const before = {
        standing: recipe.standing,
        menus: book.menus.filter((slot) => menus.some((one) => RecipeDesk.sameSlot(one, slot))),
      };
      listed = standing.shownVersionId !== recipe.standing.shownVersionId || menus.length > 0;
      const after = { ...recipe, standing, content: written ?? recipe.content };
      const audit = RecipeReview.#auditRows(operator, at, book, recipe, next, before.menus);
      return {
        result: { status: 'ok', value: { revision: revision + 1, state: desk.state(after) } },
        change: {
          recipe,
          before,
          after: { standing, menus },
          written,
          decision: next.kind === null ? null : {
            id: this.#ids.next(),
            kind: next.kind,
            note: next.note,
            undoes: next.undoes ?? null,
            versionId: next.kind === 'undo' ? recipe.standing.versionId : standing.versionId,
          },
          operatorId: operator.operatorId,
          at,
          audit,
        },
      };
    });
    if (outcome.status === 'ok' && listed) {
      await this.#site?.confirm('catalog');
    }
    return outcome;
  }

  static #auditRows(
    operator: OperatorContext,
    at: Date,
    book: RecipeBook,
    recipe: ReviewedRecipe,
    next: {
      standing: RecipeReviewStanding;
      menus: readonly MenuSlot[];
      kind: RecipeReviewDecision | 'undo' | null;
    },
    earlier: readonly MenuSlot[],
  ): RecipeAuditRow[] {
    const row = {
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      action: 'recipes:review' as const,
      at,
      from: operator.origin,
      result: 'allowed' as const,
      justification: null,
    };
    const facts = ({ state, versionId, shownVersionId }: RecipeReviewStanding) => ({
      state, version: versionId, published: shownVersionId === null ? 'no' : 'yes',
    });
    const slugs = new Map(book.recipes.map(({ id, slug }) => [id, slug]));
    return [
      {
        ...row,
        target: `recipe:${recipe.slug}:${next.kind ?? 'edit'}`,
        before: facts(recipe.standing),
        after: facts(next.standing),
      },
      ...next.menus.map((slot) => ({
        ...row,
        target: `menu:${slot.diet}:${slot.dayKind}:${slot.occasion}`,
        before: {
          recipe: slugs.get(earlier.find((one) => RecipeDesk.sameSlot(one, slot))?.recipeId ?? '') ?? '',
        },
        after: { recipe: slugs.get(slot.recipeId) ?? '' },
      })),
    ];
  }

  /** The menu places that take another dish, or why the refusal is not accepted. */
  static #replaced(
    desk: RecipeDesk,
    recipe: ReviewedRecipe,
    chosen: NonNullable<RecipeDecisionInput['replacements']>,
  ): MenuSlot[] | Extract<RecipeReviewOutcome<Saved>, { status: 'refused' }> {
    const { days, diets } = desk.impact(recipe);
    const empty = diets.filter(({ left }) => left === 0);
    if (empty.length > 0) {
      return { status: 'refused', code: 'last_of_diet', details: empty.map(({ name }) => name) };
    }
    const wrong = chosen.filter((one) => !days.some((day) => (
      day.diet === one.diet && day.dayKind === one.dayKind
      && day.options.some(({ id }) => id === one.recipeId)
    )));
    if (wrong.length > 0) {
      return {
        status: 'refused', code: 'replacement', details: wrong.map(({ diet, dayKind }) => `${diet} ${dayKind}`),
      };
    }
    return desk.book.menus.filter(({ recipeId }) => recipeId === recipe.id).flatMap((slot) => {
      const taken = chosen.find((one) => one.diet === slot.diet && one.dayKind === slot.dayKind);
      return taken === undefined ? [] : [{
        ...slot, recipeId: taken.recipeId, originalId: slot.originalId ?? recipe.id,
      }];
    });
  }

  /** An approved dish goes back to the menu places that another one was keeping. */
  static #returned(
    { book }: RecipeDesk,
    { id }: ReviewedRecipe,
    decision: RecipeReviewDecision,
  ): MenuSlot[] {
    return decision !== 'approve' ? [] : book.menus.filter(({ originalId }) => originalId === id)
      .map((slot) => ({ ...slot, recipeId: id, originalId: null }));
  }

  async #allowed(operator: OperatorContext, target: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'recipes:review',
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
