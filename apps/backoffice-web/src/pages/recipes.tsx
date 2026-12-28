import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  Check, ChevronLeft, ChevronRight, Keyboard, List, PartyPopper, PenLine, Search, X,
} from 'lucide-react';
import {
  ApiFailure, dietSlugs, recipeReviewLimits, recipeReviewStates,
  type RecipeReviewDetailView, type RecipeReviewFilterInput, type RecipeReviewListView,
  type RecipeReviewSaved, type RecipeReviewStateName,
} from '@x-nurse/contracts';
import {
  Button, cn, EmptyState, Feedback, Field, Input, Select, Textarea,
} from '@x-nurse/ui';
import { api } from '../api';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';
import { officeToasts } from '../toasts';
import RecipeDrafts, { type RecipeDraft } from './recipe-draft';
import { PreparationEditor, PreparationSteps } from './recipe-preparation';
import { RefusalDialog } from './recipe-refusal';
import {
  amountText, dietLabels, labelOf, nextAfter, occasionLabels, readAddress, ruleText, stateLabels,
  writeAddress, type RecipeAddress,
} from './recipe-text';
import {
  RecipeChanges, RecipeFoods, RecipeGlance, RecipeHistory, RecipeMenus, RecipeNumbers, StateIcon,
} from './recipe-view';

const lastAddress = 'x-nurse.backoffice.recipes';
const shortcutsKey = 'x-nurse.backoffice.recipe-keys';
const undoMs = 6000;
/** Under the 15 seconds of the server, so an undo that failed on the way can be tried again. */
const undoAgainMs = 14_000;

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A blocked storage keeps the choice for this page load only.
  }
}

type Undo = { id: string; revision: number; toast: number; sent: number; until: number };

/** How long an undo is offered, counted from before the server took the decision. */
const undoLeft = (sent: number): number => Math.min(undoMs, sent + undoAgainMs - Date.now());

/** Whether a key belongs to what has the focus, and not to the page (037/FR-024). */
function writing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (
    target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
  );
}

function StateTabs({ counts, state, onPick }: {
  counts: RecipeReviewListView['counts'];
  state: RecipeReviewStateName | undefined;
  onPick: (state: RecipeReviewStateName | undefined) => void;
}) {
  const { t } = useLanguage();
  const all = counts.reduce((total, { count }) => total + count, 0);
  const tab = (key: RecipeReviewStateName | undefined, label: string, count: number) => (
    <button
      key={key ?? 'all'}
      type="button"
      aria-pressed={state === key}
      data-testid={`state-${key ?? 'all'}`}
      onClick={() => onPick(key)}
      className={cn(
        'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[13px] transition-colors',
        state === key ? 'border-primary bg-primary/15 font-medium' : 'border-border hover:bg-elevated',
        count === 0 && 'text-muted',
      )}
    >
      {key === undefined ? null : <StateIcon state={key} />}
      {label}
      <span className="font-mono text-xs tabular-nums" data-testid="state-count">{count}</span>
    </button>
  );
  return (
    <div role="group" aria-label={t('Estado', 'State')} className="-mx-1 flex gap-1 overflow-x-auto px-1 py-1 sm:flex-wrap">
      {recipeReviewStates.map((key) => (
        tab(key, labelOf(stateLabels, key, t), counts.find((one) => one.state === key)?.count ?? 0)
      ))}
      {tab(undefined, t('Todas', 'All'), all)}
    </div>
  );
}

function RecipeList({ recipes, open, onOpen }: {
  recipes: RecipeReviewListView['recipes']; open: string | null; onOpen: (id: string) => void;
}) {
  const { t, language } = useLanguage();
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = current.current;
    const list = button?.closest('ul');
    if (!button || !list) return;
    // Only the list scrolls: the page stays where the operator is reading.
    const top = button.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + button.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top - list.clientHeight / 2;
    }
  }, [open, recipes]);
  return (
    <ul
      aria-label={t('Receitas', 'Recipes')}
      data-testid="recipe-list"
      className="max-h-52 overflow-y-auto rounded-xl border border-border bg-card p-1.5 lg:max-h-[calc(100dvh-9rem)]"
    >
      {recipes.map((one) => (
        <li key={one.id} className="[contain-intrinsic-size:auto_3.25rem] [content-visibility:auto]">
          <button
            ref={one.id === open ? current : undefined}
            type="button"
            aria-current={one.id === open ? 'true' : undefined}
            onClick={() => onOpen(one.id)}
            className={cn(
              'w-full rounded-lg px-2.5 py-2 text-left text-sm',
              one.id === open ? 'bg-primary/15 font-medium' : 'hover:bg-elevated',
            )}
          >
            <span className="block break-words leading-snug">{one.name}</span>
            <span className="mt-0.5 flex items-center gap-1.5 text-xs font-normal text-muted">
              <StateIcon state={one.state} className="size-3" />
              {labelOf(stateLabels, one.state, t)}
              <span aria-hidden>·</span>
              {one.published ? t('publicada', 'published') : t('fora do ar', 'not published')}
              {one.calories === null ? null : <span className="ml-auto font-mono">{`${amountText(one.calories, language)} kcal`}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Every catalog recipe, one at a time, with the decision beside what it depends on (037). */
export function RecipesPage() {
  const { session, check } = useOfficeSession();
  const token = session?.token ?? '';
  const { t } = useLanguage();
  const { search } = useLocation();
  const go = useNavigate();
  const address = useMemo(() => readAddress(search), [search]);
  const { filter } = address;
  const [answer, setAnswer] = useState<{ key: string; list: RecipeReviewListView } | null>(null);
  const [recipe, setRecipe] = useState<RecipeReviewDetailView | null>(null);
  const [draft, setDraft] = useState<RecipeDraft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState(filter.q ?? '');
  const [browsing, setBrowsing] = useState(false);
  const [keys, setKeys] = useState(() => stored(shortcutsKey) !== 'off');
  const sending = useRef(false);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const searched = useRef(filter.q ?? '');
  const wanted = useRef('');
  const place = useRef(search);
  place.current = search;
  const undoing = useRef<Undo | null>(null);
  const list = answer?.list ?? null;
  const filterKey = writeAddress({ filter, recipe: null });
  // While another filter loads, the list on the screen does not say which recipe opens.
  const firstId = answer?.key === filterKey ? answer.list.recipes[0]?.id : undefined;
  const openId = address.recipe ?? firstId ?? null;

  const visit = useCallback((next: RecipeAddress, replace = false) => {
    const written = writeAddress(next);
    store(lastAddress, writeAddress({ filter: next.filter, recipe: null }));
    go({ search: written }, { replace, preventScrollReset: true });
  }, [go]);

  // Coming back without an address opens the filter used last, or the recipes to read again.
  useEffect(() => {
    if (search === '') {
      const last = stored(lastAddress);
      go({ search: last ?? '?estado=reread' }, { replace: true });
    }
  }, [search, go]);

  const failed = useCallback((failure: unknown) => {
    if (failure instanceof ApiFailure && failure.status === 401) {
      void check();
      return;
    }
    const { code = '', fields = [] } = failure instanceof ApiFailure ? failure : {};
    const [reason = '', detail = ''] = fields;
    const rule = ruleText(reason, detail, t);
    const known: Record<string, string> = {
      recipe_rule: `${rule.title}. ${rule.detail}`,
      recipe_last_of_diet: t(`É a última receita publicada de ${fields.join(', ')}.`, `It is the last published recipe of ${fields.join(', ')}.`),
      recipe_replacement: t('Um dos pratos escolhidos não cabe mais no cardápio. Escolha de novo.', 'One of the chosen dishes no longer fits the menu. Choose again.'),
      not_found: t('Esta receita não existe.', 'This recipe does not exist.'),
      changed: t('Outra pessoa mudou esta receita. Nada foi salvo: veja como ela está agora.', 'Someone else changed this recipe. Nothing was saved: see how it is now.'),
    };
    setProblem(known[code] ?? t('Não foi possível concluir. Seu texto está aqui: tente de novo.', 'It did not work. Your text is still here: try again.'));
  }, [check, t]);

  /** What was saved stays saved when only the reading after it fails. */
  const outdated = useCallback((failure: unknown) => {
    if (failure instanceof ApiFailure && failure.status === 401) {
      void check();
      return;
    }
    setProblem(t('Foi salvo, mas a tela não foi atualizada. Recarregue a página.', 'It was saved, but the screen was not updated. Reload the page.'));
  }, [check, t]);

  const { state, occasion, diet } = filter;
  const q = filter.q ?? '';
  const loadList = useCallback(async () => {
    const { filter: asked } = readAddress(filterKey);
    const found = await api.adminRecipes(token, asked);
    setAnswer((last) => (wanted.current === filterKey ? { key: filterKey, list: found } : last));
    return found;
  }, [token, filterKey]);

  const ready = search !== '';
  useEffect(() => {
    wanted.current = filterKey;
    if (ready) void loadList().catch(failed);
  }, [ready, filterKey, loadList, failed]);

  const loadRecipe = useCallback(async (id: string) => {
    const found = await api.adminRecipe(token, id);
    setRecipe(found);
    return found;
  }, [token]);

  useEffect(() => {
    if (openId === null) {
      setRecipe(null);
      return undefined;
    }
    let live = true;
    setProblem(null);
    setNoteError(null);
    setDraft(RecipeDrafts.read(openId));
    api.adminRecipe(token, openId).then(
      (found) => { if (live) setRecipe(found); },
      (failure: unknown) => {
        if (live) {
          setRecipe(null);
          failed(failure);
        }
      },
    );
    return () => { live = false; };
  }, [openId, token, failed]);

  // An address that brings another search fills the field, and typing never comes from there.
  useEffect(() => {
    if (q !== searched.current) {
      searched.current = q;
      setWords(q);
    }
  }, [q]);

  // The search follows the typing, and the address follows the search.
  useEffect(() => {
    const typed = words.trim();
    if (typed === q) return undefined;
    const wait = setTimeout(() => {
      searched.current = typed;
      visit({ filter: { ...filter, q: typed || undefined }, recipe: null }, true);
    }, 250);
    return () => clearTimeout(wait);
  }, [words, q, filter, visit]);

  const write = useCallback((next: RecipeDraft | null) => {
    if (openId === null) return;
    RecipeDrafts.write(openId, next);
    setDraft(next);
    setNoteError(null);
  }, [openId]);

  const pick = (part: Partial<RecipeReviewFilterInput>) => {
    visit({ filter: { ...filter, ...part }, recipe: null });
  };

  const undo = useCallback(async () => {
    const last = undoing.current;
    if (last === null || Date.now() > last.until) return;
    undoing.current = null;
    officeToasts.dismiss(last.toast);
    // The notice comes before the lists are read again, so an early undo waits for them.
    await saving.current;
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await api.adminUndoRecipe(token, last.id, last.revision);
      officeToasts.push({ tone: 'info', title: t('Decisão desfeita.', 'Decision undone.') });
      try {
        await loadList();
        await loadRecipe(last.id);
        visit({ filter, recipe: last.id });
      } catch (failure) {
        // Opening the recipe would clear the warning, so the screen stays where it is.
        outdated(failure);
      }
    } catch (failure) {
      failed(failure);
      const left = undoLeft(last.sent);
      if (failure instanceof ApiFailure && failure.code === 'changed') {
        await Promise.all([loadRecipe(last.id), loadList()]).catch(() => undefined);
      } else if (left > 0) {
        const toast = officeToasts.push({
          tone: 'failure',
          title: t('A decisão não foi desfeita.', 'The decision was not undone.'),
          ttlMs: left,
          action: { label: t('Tentar de novo', 'Try again'), run: () => { void undo(); } },
        });
        undoing.current = { ...last, toast, until: Date.now() + left };
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, [token, t, loadList, loadRecipe, visit, filter, failed, outdated]);

  /** Saves one change, says what was saved, and opens the next recipe of the filter. */
  const save = useCallback(async (
    title: string,
    send: (one: RecipeReviewDetailView) => Promise<RecipeReviewSaved>,
    undoable: boolean,
    advance: boolean,
  ) => {
    if (recipe === null || list === null || sending.current) return;
    sending.current = true;
    let done = () => {};
    saving.current = new Promise((resolve) => { done = resolve; });
    setBusy(true);
    setProblem(null);
    const next = nextAfter(list.recipes, recipe.id);
    const from = place.current;
    const sent = Date.now();
    try {
      const saved = await send(recipe);
      RecipeDrafts.write(recipe.id, null);
      setDraft(null);
      // One decision can be undone, the last one: the notice of an earlier one goes away.
      if (undoing.current !== null) officeToasts.dismiss(undoing.current.toast);
      const left = undoable ? undoLeft(sent) : 0;
      const toast = officeToasts.push({
        tone: 'success',
        title,
        description: recipe.name,
        ttlMs: left > 0 ? left : undoMs,
        ...(left > 0 ? { action: { label: t('Desfazer', 'Undo'), run: () => { void undo(); } } } : {}),
      });
      undoing.current = left > 0 ? {
        id: recipe.id, revision: saved.revision, toast, sent, until: Date.now() + left,
      } : null;
      try {
        const found = await loadList();
        // Whoever went somewhere else while it was saved stays there.
        if (place.current !== from) return;
        const target = advance && next !== null ? next : recipe.id;
        const stays = found.recipes.some(({ id }) => id === target);
        if (target === recipe.id && stays) {
          await loadRecipe(recipe.id);
        }
        visit({ filter, recipe: stays ? target : null });
      } catch (failure) {
        outdated(failure);
      }
    } catch (failure) {
      failed(failure);
      if (failure instanceof ApiFailure && failure.code === 'changed') {
        await Promise.all([loadRecipe(recipe.id), loadList()]).catch(() => undefined);
      }
    } finally {
      sending.current = false;
      setBusy(false);
      done();
    }
  }, [recipe, list, t, undo, loadList, loadRecipe, visit, filter, failed, outdated]);

  const approve = useCallback(() => {
    void save(t('Receita aprovada.', 'Recipe approved.'), (one) => (
      api.adminDecideRecipe(token, one.id, { revision: one.revision, decision: 'approve' })
    ), true, true);
  }, [save, t, token]);

  const noted = (work: (note: string) => void) => {
    const note = draft?.note.trim() ?? '';
    if (note.length < recipeReviewLimits.note.least) {
      setNoteError(t('Escreva pelo menos 3 letras.', 'Write at least 3 characters.'));
      return;
    }
    work(note);
  };

  const correct = () => noted((note) => {
    void save(t('Correção pedida.', 'Correction requested.'), (one) => (
      api.adminDecideRecipe(token, one.id, { revision: one.revision, decision: 'correct', note })
    ), true, true);
  });

  const step = useCallback((by: number) => {
    const recipes = list?.recipes ?? [];
    const next = recipes[recipes.findIndex(({ id }) => id === openId) + by];
    if (next !== undefined) visit({ filter, recipe: next.id });
  }, [list, openId, visit, filter]);

  const start = useCallback((kind: RecipeDraft['kind']) => {
    if (recipe === null) return;
    write({
      kind, note: draft?.note ?? '', steps: draft?.steps.length ? draft.steps : [...recipe.content.steps],
    });
  }, [recipe, draft, write]);

  const current = recipe !== null && recipe.id === openId ? recipe : null;
  const canApprove = current !== null && current.broken === null && !busy;
  const editing = draft?.kind === 'edit';
  const deciding = draft === null;

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!keys || writing(event.target) || event.metaKey || event.ctrlKey || event.altKey
        || document.querySelector('[role="dialog"]') !== null) return;
      const actions: Record<string, () => void> = {
        j: () => step(1),
        k: () => step(-1),
        z: () => { void undo(); },
        ...(deciding && current !== null ? {
          ...(canApprove ? { a: approve } : {}),
          c: () => start('correct'),
          r: () => start('refuse'),
          e: () => start('edit'),
        } : {}),
      };
      const action = actions[event.key.toLowerCase()];
      if (action !== undefined && !event.repeat) {
        event.preventDefault();
        action();
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [keys, step, undo, deciding, current, canApprove, approve, start]);

  const other = list?.counts.find(({ state: one, count }) => one !== state && count > 0);
  const index = list?.recipes.findIndex(({ id }) => id === openId) ?? -1;
  const key = (letter: string) => (keys ? <kbd className="hidden text-[10px] opacity-80 sm:inline" aria-hidden>{letter}</kbd> : null);

  return (
    <div className="space-y-3">
      <h1 className="sr-only">{t('Receitas', 'Recipes')}</h1>
      {list === null ? null : (
        <StateTabs counts={list.counts} state={state} onPick={(next) => pick({ state: next })} />
      )}
      <div className="grid gap-3 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="min-w-0 space-y-2">
          <div role="search" className="grid grid-cols-2 gap-2">
            <div className="relative col-span-2">
              <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted" aria-hidden />
              <Input
                type="search"
                className="pl-9"
                maxLength={120}
                aria-label={t('Buscar por nome ou alimento', 'Search by name or food')}
                placeholder={t('Nome ou alimento', 'Name or food')}
                value={words}
                onChange={(event) => setWords(event.target.value)}
              />
            </div>
            <Select className={cn(!browsing && 'hidden lg:block')} aria-label={t('Momento', 'Occasion')} value={occasion ?? ''} onChange={({ target }) => pick({ occasion: (target.value || undefined) as RecipeReviewFilterInput['occasion'] })}>
              <option value="">{t('Momento', 'Occasion')}</option>
              {Object.keys(occasionLabels).map((one) => (
                <option key={one} value={one}>{labelOf(occasionLabels, one, t)}</option>
              ))}
            </Select>
            <Select className={cn(!browsing && 'hidden lg:block')} aria-label={t('Dieta', 'Diet')} value={diet ?? ''} onChange={({ target }) => pick({ diet: (target.value || undefined) as RecipeReviewFilterInput['diet'] })}>
              <option value="">{t('Dieta', 'Diet')}</option>
              {dietSlugs.map((one) => (
                <option key={one} value={one}>{labelOf(dietLabels, one, t)}</option>
              ))}
            </Select>
          </div>
          <Button
            variant="outline"
            className="w-full lg:hidden"
            aria-expanded={browsing}
            onClick={() => setBrowsing(!browsing)}
          >
            <List />
            {t(`Filtros e lista (${list?.recipes.length ?? 0})`, `Filters and list (${list?.recipes.length ?? 0})`)}
          </Button>
          {list === null || list.recipes.length === 0 ? null : (
              <div className={cn(!browsing && 'hidden lg:block')}>
                <RecipeList
                  recipes={list.recipes}
                  open={openId}
                  onOpen={(id) => {
                    setBrowsing(false);
                    visit({ filter, recipe: id });
                  }}
                />
              </div>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          {problem === null ? null : <Feedback tone="failure" title={problem} />}
          {list !== null && list.recipes.length === 0 && current === null ? (
            <EmptyState
              icon={<PartyPopper />}
              title={t('Nada por aqui', 'Nothing here')}
              description={other === undefined
                ? t('Nenhuma receita combina com a busca.', 'No recipe matches the search.')
                : t('Nenhuma receita neste estado.', 'No recipe in this state.')}
              action={other === undefined ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setWords('');
                    visit({ filter: {}, recipe: null });
                  }}
                >
                  {t('Limpar a busca', 'Clear the search')}
                </Button>
              ) : (
                <Button onClick={() => pick({ state: other.state })}>
                  <StateIcon state={other.state} />
                  {`${labelOf(stateLabels, other.state, t)} (${other.count})`}
                </Button>
              )}
            />
          ) : null}
          {current === null ? null : (
            <article key={current.id} aria-label={current.content.name} className="space-y-3" data-testid="recipe-open">
              <RecipeGlance recipe={current} />
              <RecipeChanges recipe={current} />
              <div className="grid gap-3 xl:grid-cols-2">
                {editing ? (
                  <div className="xl:col-span-2">
                    <PreparationEditor
                      recipe={current}
                      token={token}
                      steps={draft.steps}
                      busy={busy}
                      onChange={(steps) => write({ ...draft, steps })}
                      onClose={() => write(null)}
                      onSave={(steps, approving) => {
                        void save(
                          approving ? t('Preparo salvo e aprovado.', 'Preparation saved and approved.') : t('Preparo salvo para revisar.', 'Preparation saved for review.'),
                          (one) => api.adminPrepareRecipe(token, one.id, {
                            revision: one.revision, steps, approve: approving,
                          }),
                          approving,
                          approving,
                        );
                      }}
                    />
                  </div>
                ) : <PreparationSteps recipe={current} onEdit={() => start('edit')} />}
                <RecipeFoods recipe={current} />
              </div>
              <RecipeNumbers findings={current.findings} />
              <RecipeMenus recipe={current} />
              <RecipeHistory recipe={current} />
              {editing ? null : (
                <div className="sticky bottom-0 z-20 -mx-1 rounded-xl border border-border bg-elevated/95 p-2 shadow-2xl backdrop-blur" data-testid="recipe-decision">
                  {draft?.kind === 'correct' ? (
                    <form
                      className="space-y-2 p-1"
                      onSubmit={(event) => {
                        event.preventDefault();
                        correct();
                      }}
                    >
                      <Field label={t('O que corrigir?', 'What should change?')} {...(noteError === null ? {} : { error: noteError })}>
                        {(id) => (
                          <Textarea
                            id={id}
                            autoFocus
                            className="min-h-20"
                            maxLength={recipeReviewLimits.note.most}
                            value={draft.note}
                            onChange={(event) => write({ ...draft, note: event.target.value })}
                            onKeyDown={(event) => {
                              if (event.key === 'Escape') write(null);
                              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) correct();
                            }}
                          />
                        )}
                      </Field>
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => write(null)}>{t('Cancelar', 'Cancel')}</Button>
                        <Button type="submit" disabled={busy}>
                          <PenLine />
                          {t('Pedir correção', 'Ask for the correction')}
                          {keys ? <kbd className="hidden text-[10px] opacity-80 sm:inline" aria-hidden>Ctrl ↵</kbd> : null}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center gap-1.5 lg:pr-14">
                      <Button variant="ghost" size="icon" disabled={index <= 0} aria-label={t('Receita anterior', 'Previous recipe')} title="K" onClick={() => step(-1)}><ChevronLeft /></Button>
                      <Button variant="ghost" size="icon" disabled={index === -1 || index === (list?.recipes.length ?? 0) - 1} aria-label={t('Próxima receita', 'Next recipe')} title="J" onClick={() => step(1)}><ChevronRight /></Button>
                      <Button className="min-w-0 flex-1 px-2" disabled={!canApprove} onClick={approve}>
                        <Check className="hidden sm:block" />
                        {t('Aprovar', 'Approve')}
                        {key('A')}
                      </Button>
                      <Button className="min-w-0 flex-1 px-2" variant="outline" disabled={busy} onClick={() => start('correct')}>
                        <PenLine className="hidden sm:block" />
                        {t('Corrigir', 'Correct')}
                        {key('C')}
                      </Button>
                      <Button className="min-w-0 flex-1 px-2" variant="destructive" disabled={busy} onClick={() => start('refuse')}>
                        <X className="hidden sm:block" />
                        {t('Recusar', 'Refuse')}
                        {key('R')}
                      </Button>
                    </div>
                  )}
                </div>
              )}
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted" data-testid="recipe-keys">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-pressed={keys}
                  onClick={() => {
                    store(shortcutsKey, keys ? 'off' : 'on');
                    setKeys(!keys);
                  }}
                >
                  <Keyboard />
                  {keys ? t('Teclas ligadas', 'Keys on') : t('Teclas desligadas', 'Keys off')}
                </Button>
                {keys ? t(
                  'J próxima · K anterior · A aprovar · C corrigir · R recusar · E editar preparo · Z desfazer',
                  'J next · K previous · A approve · C correct · R refuse · E edit the preparation · Z undo',
                ) : null}
              </p>
            </article>
          )}
        </div>
      </div>
      {current !== null && draft?.kind === 'refuse' ? (
        <RefusalDialog
          token={token}
          recipe={{ id: current.id, name: current.content.name }}
          note={draft.note}
          noteError={noteError ?? problem}
          busy={busy}
          onNote={(note) => write({ ...draft, note })}
          onCancel={() => write(null)}
          onFailure={failed}
          onConfirm={(replacements) => noted((note) => {
            void save(t('Receita recusada.', 'Recipe refused.'), (one) => api.adminDecideRecipe(token, one.id, {
              revision: one.revision, decision: 'refuse', note, replacements,
            }), false, true);
          })}
        />
      ) : null}
    </div>
  );
}
