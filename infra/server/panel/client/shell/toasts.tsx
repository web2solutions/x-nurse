import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  CircleAlert, CircleCheck, Timer, X,
} from 'lucide-react';
import type { ActionName } from '../../actions.ts';
import { delayedActions } from '../../actions.ts';
import { Button, Spinner } from '../kit.ts';
import { live, type Reply } from '../live.ts';
import type { Tone } from '../words.ts';

/** One action, with the words of each moment of it (040/FR-027). */
export type Deed = {
  action: ActionName;
  name: string;
  doing: string;
  done: string;
  /** What visitors feel. Shown in the menus, before the click. */
  effect: string;
  settings?: unknown;
  undo?: Deed | undefined;
  /** The undo of a part, when the server did only that part. */
  undoPart?: (done: readonly string[]) => Deed;
  /** It takes something from visitors, so it is drawn in red. */
  heavy?: boolean;
};
type Toast = {
  id: number;
  state: 'soon' | 'busy' | 'good' | 'bad' | 'calm';
  text: string;
  detail: string;
  action: ActionName | null;
  until: number | null;
  undo: Deed | null;
  cancel: (() => void) | null;
};

const waitMs = 5000;
const undoMs = 10_000;
const shownMs = 8000;

/** Only old results leave. What waits keeps its way to cancel, and what runs keeps its button closed. */
export function inSight<Each extends Pick<Toast, 'state'>>(list: readonly Each[]): Each[] {
  const ended = list.filter(({ state }) => state !== 'soon' && state !== 'busy').slice(-4);
  return list.filter((each) => each.state === 'soon' || each.state === 'busy' || ended.includes(each));
}

/** A result goes to the end when it arrives: it is the newest, although its action began before others. */
export function changed<Each extends Pick<Toast, 'id' | 'state'>>(
  list: readonly Each[],
  id: number,
  part: Partial<Each>,
): Each[] {
  const former = list.find((each) => each.id === id);
  if (!former) return [...list];
  const next = { ...former, ...part };
  return next.state === 'soon' || next.state === 'busy'
    ? list.map((each) => (each.id === id ? next : each))
    : [...list.filter((each) => each.id !== id), next];
}

class ToastStore {
  #list: readonly Toast[] = [];

  #id = 0;

  readonly #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  list = () => this.#list;

  add(toast: Partial<Toast> & Pick<Toast, 'state' | 'text'>): number {
    this.#id += 1;
    const list: Toast[] = [...this.#list, {
      detail: '', action: null, until: null, undo: null, cancel: null, ...toast, id: this.#id,
    }];
    this.#set(list);
    return this.#id;
  }

  change(id: number, part: Partial<Toast>): void {
    this.#set(changed(this.#list, id, part));
  }

  drop = (id: number): void => this.#set(this.#list.filter((each) => each.id !== id));

  #set(list: readonly Toast[]): void {
    this.#list = inSight(list);
    this.#listeners.forEach((listener) => listener());
  }
}
const store = new ToastStore();

export function say(text: string, tone: Tone): void {
  const state = tone === 'warn' ? 'bad' : tone;
  const id = store.add({ state, text });
  if (state !== 'bad') setTimeout(() => store.drop(id), shownMs);
}

/** The actions that wait, or that the server works on. Their buttons are not pressed twice. */
export function useBusy(): (action: ActionName) => boolean {
  const list = useSyncExternalStore(store.subscribe, store.list);
  return (action) => list.some((each) => each.action === action && (each.state === 'busy' || each.state === 'soon'));
}

async function send(id: number, deed: Deed): Promise<Reply> {
  store.change(id, {
    state: 'busy', text: deed.doing, detail: '', until: null, cancel: null,
  });
  const reply = await live.act(deed.action, deed.settings);
  if (!reply.ok) {
    const part = reply.done?.length ? deed.undoPart?.(reply.done) ?? null : null;
    store.change(id, {
      state: 'bad', text: reply.message || 'Não foi feito.', detail: deed.name, undo: part,
    });
    return reply;
  }
  const undo = deed.undo ?? null;
  store.change(id, {
    state: 'good', text: deed.done, detail: '', undo, until: undo ? Date.now() + undoMs : null,
  });
  setTimeout(() => store.drop(id), undo ? undoMs : shownMs);
  return reply;
}

/** Does it now, or after five seconds for what stops something. The answer is null when it was cancelled. */
export function perform(deed: Deed): Promise<Reply | null> {
  const former = store.list().find((each) => each.action === deed.action && (each.state === 'busy' || each.state === 'soon'));
  if (former) return Promise.resolve(null);
  if (!delayedActions.includes(deed.action)) {
    return send(store.add({ state: 'busy', text: deed.doing, action: deed.action }), deed);
  }
  return new Promise((resolve) => {
    const id = store.add({
      state: 'soon', text: `${deed.name} em instantes`, detail: deed.effect, action: deed.action, until: Date.now() + waitMs,
    });
    const timer = setTimeout(() => { send(id, deed).then(resolve); }, waitMs);
    store.change(id, {
      cancel: () => {
        clearTimeout(timer);
        store.drop(id);
        say(`${deed.name}: cancelado. Nada mudou.`, 'calm');
        resolve(null);
      },
    });
  });
}

const icons = {
  soon: <Timer className="text-warn" />,
  busy: <Spinner role={undefined} aria-label={undefined} aria-hidden="true" />,
  good: <CircleCheck className="text-good" />,
  bad: <CircleAlert className="text-bad" />,
  calm: <CircleCheck className="text-muted-foreground" />,
};

function Left({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  return <span aria-hidden="true" className="tabular-nums">{Math.max(0, Math.ceil((until - now) / 1000))} s</span>;
}

export function Toasts() {
  const list = useSyncExternalStore(store.subscribe, store.list);
  return (
    // Above the bar of a screen, so that a notice never covers its buttons.
    <div id="notice" role="status" aria-label="Avisos" className="pointer-events-none fixed right-4 bottom-28 left-4 z-[70] grid justify-items-end gap-2 sm:bottom-18 sm:left-auto">
      {list.map((toast) => (
        <div
          key={toast.id}
          data-tone={toast.state}
          className="pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-xl bg-popover p-3 text-sm shadow-xl ring-1 ring-foreground/15 animate-in fade-in-0 slide-in-from-bottom-2 sm:w-96"
        >
          <span className="mt-0.5 [&_svg]:size-4" aria-hidden="true">{icons[toast.state]}</span>
          <div className="min-w-0 flex-1">
            <p className="font-medium [overflow-wrap:anywhere]">{toast.text}</p>
            {toast.detail ? <p className="mt-0.5 text-xs text-muted-foreground">{toast.detail}</p> : null}
          </div>
          {toast.cancel ? (
            <Button size="sm" onClick={toast.cancel}>Cancelar {toast.until ? <Left until={toast.until} /> : null}</Button>
          ) : null}
          {toast.undo ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const { undo } = toast;
                store.drop(toast.id);
                if (undo) perform({ ...undo, undo: undefined });
              }}
            >
              Desfazer
            </Button>
          ) : null}
          {toast.state === 'good' || toast.state === 'bad' || toast.state === 'calm' ? (
            <Button size="icon-sm" variant="ghost" aria-label="Fechar aviso" onClick={() => store.drop(toast.id)}><X aria-hidden="true" /></Button>
          ) : null}
          {toast.until ? (
            <span
              aria-hidden="true"
              className={`absolute bottom-0 left-0 h-0.5 w-full origin-left ${toast.state === 'soon' ? 'bg-warn' : 'bg-good'} ${toast.state === 'soon' ? 'drain-5' : 'drain-10'}`}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}
