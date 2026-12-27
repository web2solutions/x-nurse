import {
  useCallback, useEffect, useRef, useState,
} from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiFailure, type DiaryEntryView, type FoodShelfView, type SettingsPatchInput,
} from '@x-nurse/contracts';
import { TOAST_TTL_MS, Toasts } from '@x-nurse/ui';
import { api } from '../../api';
import { useToken } from '../training-hooks';
import { failureText, pickOf, type BasketItem } from './amounts';
import { refusals } from './copy';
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

/** Recent foods, favorites, saved meals, and own foods (014/FR-011). */
export function useFoodShelf() {
  const token = useToken();
  return useQuery({ queryKey: [...keys.shelf, token], queryFn: () => api.foodShelf(token) });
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
  }, [refresh, toasts, token, undo]);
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
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const restore = useCallback((id: string) => {
    setGone((current) => new Set([...current].filter((one) => one !== id)));
  }, []);

  const commit = useCallback(async (id: string, leaving = false) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    try {
      await api.deleteDiaryEntry(token, id, leaving);
    } catch {
      toasts.push({ tone: 'failure', title: say('O alimento não foi excluído. Tente de novo.') });
    }
    await client.invalidateQueries({ queryKey: keys.day });
    restore(id);
  }, [client, restore, toasts, token]);

  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => {
    const pending = timers.current;
    const flush = () => [...pending.keys()].forEach((id) => {
      commitRef.current(id, true).catch(() => undefined);
    });
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  const remove = useCallback((entry: DiaryEntryView) => {
    setGone((current) => new Set([...current, entry.id]));
    timers.current.set(entry.id, setTimeout(() => {
      commitRef.current(entry.id).catch(() => undefined);
    }, TOAST_TTL_MS + 200));
    toasts.push({
      title: `${entry.foodName ?? say('Alimento')}${say(' excluído')}`,
      action: {
        label: say('Desfazer'),
        run: () => {
          const timer = timers.current.get(entry.id);
          if (timer !== undefined) {
            clearTimeout(timer);
            timers.current.delete(entry.id);
            restore(entry.id);
          }
        },
      },
    });
  }, [restore, toasts]);

  return { gone, remove };
}
