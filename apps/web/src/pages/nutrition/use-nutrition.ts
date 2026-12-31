import {
  useCallback, useEffect, useRef, useState, useSyncExternalStore,
} from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiFailure, type DiaryEntryView, type FoodShelfView, type SettingsPatchInput,
} from '@x-nurse/contracts';
import { TOAST_TTL_MS, Toasts, afterActive } from '@x-nurse/ui';
import { api } from '../../api';
import { useToken } from '../training-hooks';
import {
  failureText, pickOf, shelfWithout, type BasketItem,
} from './amounts';
import { refusals } from './copy';
import { withheldFoods } from './withheld';
import { say } from '../../say';

const keys = {
  day: ['nutrition-day'],
  shelf: ['nutrition-shelf'],
  evolution: ['nutrition-evolution'],
  assessment: ['nutrition-assessment'],
  plan: ['nutrition-plan'],
} as const;

/** The open day, read from one route (014/FR-005). */
export function useNutritionDay(day: string | undefined) {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.day, token, day ?? 'today'],
    queryFn: () => api.nutritionDay(token, day),
    placeholderData: keepPreviousData,
  });
}

/** The next meal of today and the dishes that fit it (029/FR-010); no other day has one. */
export function useNextMeal(today: string | undefined) {
  const token = useToken();
  return useQuery({
    // Under the key of the day, so every write that reads the day again reads this too.
    queryKey: [...keys.day, 'next', token, today],
    queryFn: () => api.nextMeal(token, today!),
    enabled: today !== undefined,
    placeholderData: keepPreviousData,
    retry: 1,
  });
}

/** The week of a day, planned (014/FR-041). */
export function usePlan(day: string | undefined) {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.plan, 'week', token, day ?? 'today'],
    queryFn: () => api.nutritionPlan(token, day),
    placeholderData: keepPreviousData,
  });
}

/** New grams for the chosen foods of a day, which are not saved (014/AC-042.1). */
export function usePlanAdjustment(localDay: string, ids: string[]) {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.plan, 'adjustment', token, localDay, ids],
    queryFn: () => api.adjustPlan(token, { localDay, ids }),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** The target with the data it was computed from (014/FR-040). */
export function useTarget() {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.assessment, 'target', token],
    queryFn: () => api.nutritionTarget(token),
  });
}

/** The target of a change that is not saved; null asks for nothing (014/AC-040.2). */
export function useTargetPreview(patch: SettingsPatchInput | null) {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.assessment, 'preview', token, patch],
    queryFn: () => api.previewNutritionTarget(token, patch!),
    enabled: patch !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useAssessment() {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.assessment, 'record', token],
    queryFn: () => api.nutritionAssessment(token),
  });
}

/** The measurements of today. */
export function useMeasurement() {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.assessment, 'measurement', token],
    queryFn: () => api.nutritionMeasurement(token),
  });
}

export function useBodyFat() {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.assessment, 'body-fat', token],
    queryFn: () => api.nutritionBodyFat(token),
  });
}

export type RangeQuery = { days: number } | { from: string; to: string };

/** A range with its sums done by the server (014/FR-020). */
export function useEvolution(range: RangeQuery, compare: boolean) {
  const token = useToken();
  return useQuery({
    queryKey: [...keys.evolution, token, range, compare],
    queryFn: () => api.nutritionEvolution(token, range, compare),
    placeholderData: keepPreviousData,
  });
}

/** Photos and lab results stay in the books of 012; Evolução only reads them. */
export function useHealthBooks() {
  const token = useToken();
  const progress = useQuery({ queryKey: [...keys.evolution, 'progress', token], queryFn: () => api.progress(token) });
  const labs = useQuery({ queryKey: [...keys.evolution, 'labs', token], queryFn: () => api.exams(token) });
  return { progress, labs };
}

/** The own foods that are on their way out or whose creation was undone (029/FR-005). */
export const useWithheldFoods = () => (
  useSyncExternalStore(withheldFoods.subscribe, withheldFoods.snapshot)
);

/** Recent foods, favorites, saved meals, and own foods (014/FR-011). */
export function useFoodShelf() {
  const token = useToken();
  const gone = useWithheldFoods();
  const select = useCallback((shelf: FoodShelfView) => shelfWithout(shelf, gone), [gone]);
  return useQuery({
    queryKey: [...keys.shelf, token], queryFn: () => api.foodShelf(token), select,
  });
}

const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The catalog by text or category, with the member's own foods first in a text search. */
export function useFoodSearch(
  shelf: FoodShelfView | undefined,
  query: string,
  category: string | null,
) {
  const token = useToken();
  const search = useQuery({
    queryKey: ['nutrition-foods', token, query, category],
    queryFn: () => api.nutritionFoods(token, query, category ?? undefined),
    enabled: query !== '' || category !== null,
    retry: 1,
  });
  const own = query === '' || category !== null ? [] : (shelf?.ownFoods ?? [])
    .filter((food) => plain(`${food.name} ${food.brand ?? ''}`).includes(plain(query)));
  return { search, results: [...own, ...(search.data ?? []).map(pickOf)] };
}

/** What a write says when it was saved, and what takes it back (029/FR-005). */
export type Saved = string | {
  text: string;
  /** Null when nothing brings the earlier state back. */
  undo: ((token: string) => Promise<void>) | null;
} | {
  text: string;
  /** A deletion that takes more with it than an undo could write again, so it waits. */
  later: LaterWrite;
};

export type LaterWrite = {
  /** The own food that leaves the screen now. */
  id: string;
  /** What the screen says when the server refuses it. */
  refused: string;
  write: (token: string, leaving: boolean) => Promise<void>;
};

export type Run = (
  action: (token: string) => Promise<Saved | void>,
  items?: readonly Pick<BasketItem, 'food'>[],
) => Promise<string | null>;

export type Writer = { run: Run; busy: boolean };

/** Takes out of the diary what one write put there. An entry already gone counts as undone. */
export const undoLog = (entries: readonly Pick<DiaryEntryView, 'id'>[]) => (token: string): Promise<void> => (
  entries.reduce(async (before, { id }) => {
    await before;
    await api.deleteDiaryEntry(token, id).catch((error: unknown) => {
      if (!(error instanceof ApiFailure && error.status === 404)) {
        throw error;
      }
    });
  }, Promise.resolve())
);

type Waiting = { cancel: () => void; write: (leaving: boolean) => Promise<void> };

/**
 * Writes after six seconds, unless the member undoes it before (014/FR-014). Leaving the page
 * writes at once, because it is what the member asked for.
 */
function useDelay(toasts: Toasts) {
  const waiting = useRef(new Map<string, Waiting>());
  const take = useCallback((id: string) => {
    const one = waiting.current.get(id);
    one?.cancel();
    waiting.current.delete(id);
    return one;
  }, []);
  useEffect(() => {
    const flush = () => [...waiting.current.keys()].forEach((id) => {
      take(id)?.write(true).catch(() => undefined);
    });
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [take]);
  return useCallback((id: string, title: string, restore: () => void, write: Waiting['write']) => {
    // Interactive time (XNU-439): the write follows the notice's own clock, so a page held
    // by the first software-rendered 3D drawing cannot send the write while Desfazer is up.
    const cancel = afterActive(TOAST_TTL_MS + 200, () => {
      take(id)?.write(false).catch(() => undefined);
    });
    waiting.current.set(id, { cancel, write });
    toasts.push({
      title,
      action: {
        label: say('Desfazer'),
        run: () => {
          if (take(id) !== undefined) {
            restore();
          }
        },
      },
    });
  }, [take, toasts]);
}

/**
 * Every write of the nutrition screens. It answers null when it was saved and the reason when
 * it was not. What the action returns becomes the notice of what changed, with Desfazer for
 * six seconds when there is a way back. A refused write reads the screen again, so it shows
 * what the server has (029/FR-005).
 */
export function useRun(toasts: Toasts): Writer {
  const token = useToken();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const delay = useDelay(toasts);
  const refresh = useCallback(async () => {
    // A first load still on its way was read before this write, and invalidating alone keeps it.
    const stale = [keys.day, keys.shelf, keys.evolution, keys.assessment, keys.plan];
    await Promise.all(stale.map(async (queryKey) => {
      await client.cancelQueries({ queryKey });
      await client.invalidateQueries({ queryKey });
    }));
  }, [client]);
  const undo = useCallback(async (back: (token: string) => Promise<void>) => {
    setBusy(true);
    try {
      await back(token);
      toasts.push({ title: say('Desfeito') });
    } catch (error) {
      if (error instanceof ApiFailure && error.status < 500) {
        const known = error.fields.map((field) => refusals[field])
          .find((text) => text !== undefined);
        toasts.push({
          tone: 'failure',
          title: known ?? say('Não foi possível desfazer. Confira o que ficou registrado.'),
        });
      } else {
        // Part of it may be undone. What is already gone counts as undone, so the same way back
        // runs again, and the notice stays until the member decides (029/AC-005.3).
        toasts.push({
          tone: 'failure',
          title: say('Não foi possível desfazer tudo.'),
          ttlMs: 0,
          action: { label: say('Tentar de novo'), run: () => { undo(back).catch(() => undefined); } },
        });
      }
    } finally {
      await refresh();
      setBusy(false);
    }
  }, [refresh, toasts, token]);
  const run = useCallback<Run>(async (action, items) => {
    setBusy(true);
    try {
      const done = await action(token);
      if (typeof done === 'object' && 'later' in done) {
        const { id, refused, write } = done.later;
        withheldFoods.add(id);
        delay(id, done.text, () => withheldFoods.remove(id), async (leaving) => {
          try {
            await write(token, leaving);
          } catch {
            withheldFoods.remove(id);
            toasts.push({ tone: 'failure', title: refused });
          }
          await refresh();
        });
        return null;
      }
      await refresh();
      if (done) {
        const { text, undo: back } = typeof done === 'string' ? { text: done, undo: null } : done;
        toasts.push({
          tone: 'success',
          title: text,
          ...(back === null ? {} : {
            action: { label: say('Desfazer'), run: () => { undo(back).catch(() => undefined); } },
          }),
        });
      }
      return null;
    } catch (error) {
      // With no answer from the server there is nothing newer to read, and a failed read would
      // take the place of the screen.
      if (error instanceof ApiFailure && error.status < 500) {
        await refresh();
      }
      return failureText(error, items);
    } finally {
      setBusy(false);
    }
  }, [delay, refresh, toasts, token, undo]);
  return { run, busy };
}

/**
 * Deleting with six seconds to undo (014/FR-014). The entry leaves the screen at once and the
 * server only after the time passes. Leaving the page keeps the deletion the member asked for.
 */
export function useUndoableDelete(toasts: Toasts) {
  const token = useToken();
  const client = useQueryClient();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const delay = useDelay(toasts);

  const remove = useCallback((entry: DiaryEntryView) => {
    const restore = () => setGone((current) => (
      new Set([...current].filter((one) => one !== entry.id))
    ));
    setGone((current) => new Set([...current, entry.id]));
    delay(entry.id, `${entry.foodName ?? say('Alimento')} ${say('excluído')}`, restore, async (leaving) => {
      try {
        await api.deleteDiaryEntry(token, entry.id, leaving);
      } catch {
        toasts.push({ tone: 'failure', title: say('O alimento não foi excluído. Tente de novo.') });
      }
      await client.invalidateQueries({ queryKey: keys.day });
      restore();
    });
  }, [client, delay, toasts, token]);

  return { gone, remove };
}
