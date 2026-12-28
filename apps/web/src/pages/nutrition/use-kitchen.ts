import { useCallback, useRef, useState } from 'react';
import {
  keepPreviousData, useInfiniteQuery, useQuery, useQueryClient,
} from '@tanstack/react-query';
import { recipePageSize, type HomeFoodsView, type ShelfFood } from '@x-nurse/contracts';
import type { Toasts } from '@x-nurse/ui';
import { api } from '../../api';
import { useToken } from '../training-hooks';
import { failureText, refOf } from './amounts';
import { withFood } from './kitchen-data';
import { say } from '../../say';

// Under the key of the shelf, so a write that reads the shelf again reads these too.
const homeKey = ['nutrition-shelf', 'home'] as const;
const kitchenKey = ['nutrition-shelf', 'kitchen'] as const;

/** The dishes in the order they can be cooked, for one diet or for all (029/FR-030). */
export function useKitchen(diet: string | null) {
  const token = useToken();
  return useInfiniteQuery({
    queryKey: [...kitchenKey, token, diet],
    queryFn: ({ pageParam }) => api.kitchen(token, {
      diet, limit: recipePageSize, after: pageParam,
    }),
    initialPageParam: null as string | null,
    getNextPageParam: ({ next }) => next,
    placeholderData: keepPreviousData,
  });
}

/**
 * The foods at home. A mark shows at once and goes to the server with the whole set, one write
 * at a time. A refused write brings back what the server has. The undo takes back one food, so
 * it does not replace what was marked after it (029/FR-005).
 */
export function useHomeFoods(toasts: Toasts, onFailure: (text: string | null) => void) {
  const token = useToken();
  const client = useQueryClient();
  const stored = useQuery({
    queryKey: [...homeKey, token], queryFn: () => api.homeFoods(token),
  });
  const [draft, setDraft] = useState<readonly ShelfFood[] | null>(null);
  const wanted = useRef<readonly ShelfFood[] | null>(null);
  const writing = useRef(false);
  const notice = useRef(0);
  const foods = draft ?? stored.data?.foods ?? [];

  const save = useCallback(async () => {
    if (writing.current) {
      return;
    }
    writing.current = true;
    const write = async (): Promise<void> => {
      const set = wanted.current;
      if (set === null) {
        return;
      }
      await api.saveHomeFoods(token, { foods: set.map(refOf) });
      // The next mark starts from what was just saved, not from the read before it.
      client.setQueryData<HomeFoodsView>([...homeKey, token], (view) => (
        view === undefined ? view : { ...view, foods: [...set] }
      ));
      if (wanted.current !== set) {
        await write();
      }
    };
    try {
      await write();
      onFailure(null);
    } catch (error) {
      toasts.dismiss(notice.current);
      onFailure(failureText(error));
    }
    wanted.current = null;
    writing.current = false;
    await Promise.all([homeKey, kitchenKey].map((queryKey) => (
      client.invalidateQueries({ queryKey })
    )));
    // A mark made while the answer was read is still on its way.
    if (wanted.current === null) {
      setDraft(null);
    }
  }, [client, onFailure, toasts, token]);

  const mark = useCallback((food: ShelfFood, atHome: boolean, undone = false) => {
    const now = wanted.current ?? client.getQueryData<HomeFoodsView>(
      [...homeKey, token],
    )?.foods ?? [];
    wanted.current = withFood(now, food, atHome);
    setDraft(wanted.current);
    toasts.dismiss(notice.current);
    notice.current = toasts.push(undone ? { title: say('Desfeito') } : {
      tone: 'success',
      title: `${food.name} ${atHome ? say('entrou na') : say('saiu da')} ${say('despensa')}`,
      action: { label: say('Desfazer'), run: () => mark(food, !atHome, true) },
    });
    save().catch(() => undefined);
  }, [client, save, toasts, token]);

  return { stored, foods, mark };
}
