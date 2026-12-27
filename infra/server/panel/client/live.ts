import {
  useEffect, useRef, useState, useSyncExternalStore,
} from 'react';
import type { ActionName } from '../actions.ts';
import type { Ask, Told } from '../asks.ts';
import type { Live, TopicName } from '../live.ts';
import type { LogSource } from '../log-sources.ts';
import type { LogLine } from '../logs.ts';

export type Reply = { ok: boolean; message: string };
type OnTold = (told: Told) => void;
type OnReply = (reply: Reply) => void;
export type Connection = 'waiting' | 'live' | 'lost' | 'unavailable';
type Message =
  | { type: 'state'; at: number; topics: Partial<Live> }
  | { type: 'told'; id: number; told: Told }
  | ({ type: 'result'; action: ActionName } & Reply)
  | { type: 'lines'; source: LogSource; lines: LogLine[] }
  | { type: 'unavailable' };

const aliveMs = 25_000;
const longestWaitMs = 15_000;

/**
 * 040/FR-001: the only conversation of the page with the server. A screen follows topics while it
 * is open, a hidden page follows none, and a connection that ends comes back by itself.
 */
class LiveStore {
  #socket: WebSocket | null = null;

  #state: Partial<Live> = {};

  #at = 0;

  #connection: Connection = 'waiting';

  #active = false;

  #tries = 0;

  #id = 0;

  readonly #listeners = new Set<() => void>();

  readonly #topics = new Map<symbol, readonly TopicName[]>();

  readonly #waiting = new Map<number, OnTold>();

  readonly #actions = new Map<ActionName, OnReply>();

  #tail: { source: LogSource; onLines: (lines: LogLine[]) => void } | null = null;

  start(): void {
    this.#connect();
    ['pointerdown', 'keydown'].forEach((name) => window.addEventListener(
      name,
      () => {
        this.#active = true;
      },
      { passive: true },
    ));
    setInterval(() => {
      this.#send({ type: this.#active ? 'active' : 'alive' });
      this.#active = false;
    }, aliveMs);
    document.addEventListener('visibilitychange', () => this.#follow());
    window.addEventListener('online', () => this.#connect());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  state = (): Partial<Live> => this.#state;

  connection = (): Connection => this.#connection;

  at = (): number => this.#at;

  follow(topics: readonly TopicName[]): () => void {
    const key = Symbol('screen');
    this.#topics.set(key, topics);
    this.#follow();
    return () => {
      this.#topics.delete(key);
      this.#follow();
    };
  }

  /** A question that the connection lost is answered as a failure, and never stays open. */
  ask(ask: Ask): Promise<Told> {
    this.#id += 1;
    const id = this.#id;
    return new Promise((resolve) => {
      if (!this.#send({ type: 'ask', id, ask })) {
        resolve({ ok: false, message: 'Sem conexão com o servidor.' });
        return;
      }
      this.#waiting.set(id, resolve);
    });
  }

  act(action: ActionName, settings?: unknown, code?: string): Promise<Reply> {
    return new Promise((resolve) => {
      if (this.#actions.has(action)) {
        resolve({ ok: false, message: 'Esta ação já está em curso.' });
      } else if (
        this.#send({
          type: 'action',
          action,
          settings,
          code,
        })
      ) {
        this.#actions.set(action, resolve);
      } else {
        resolve({ ok: false, message: 'Sem conexão com o servidor.' });
      }
    });
  }

  tail(source: LogSource, onLines: (lines: LogLine[]) => void): () => void {
    this.#tail = { source, onLines };
    this.#send({ type: 'tail', source });
    return () => {
      this.#tail = null;
      this.#send({ type: 'tail', source: null });
    };
  }

  #send(message: object): boolean {
    if (this.#socket?.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.#socket.send(JSON.stringify(message));
    return true;
  }

  #follow(): void {
    this.#send({
      type: 'follow',
      topics: document.hidden ? [] : [...new Set([...this.#topics.values()].flat())],
    });
  }

  #connect(): void {
    if (this.#socket && this.#socket.readyState <= WebSocket.OPEN) {
      return;
    }
    const socket = new WebSocket(`${window.location.origin.replace('http', 'ws')}/vivo`);
    this.#socket = socket;
    socket.addEventListener('open', () => {
      this.#tries = 0;
      this.#tell('live');
      this.#follow();
      if (this.#tail) {
        this.#send({ type: 'tail', source: this.#tail.source });
      }
    });
    socket.addEventListener('message', ({ data }) => this.#receive(JSON.parse(String(data)) as Message));
    socket.addEventListener('close', ({ code }) => {
      if (code === 4401) {
        window.location.reload();
        return;
      }
      const lost = {
        ok: false as const,
        message: 'A conexão caiu. Veja o estado antes de repetir.',
      };
      this.#waiting.forEach((resolve) => resolve(lost));
      this.#waiting.clear();
      this.#actions.forEach((resolve) => resolve(lost));
      this.#actions.clear();
      this.#tell('lost');
      this.#tries += 1;
      setTimeout(() => this.#connect(), Math.min(longestWaitMs, 500 * 2 ** this.#tries));
    });
  }

  #receive(message: Message): void {
    switch (message.type) {
      case 'state':
        this.#state = { ...this.#state, ...message.topics };
        this.#at = message.at;
        this.#tell('live');
        break;
      case 'told':
        this.#waiting.get(message.id)?.(message.told);
        this.#waiting.delete(message.id);
        break;
      case 'result':
        this.#actions.get(message.action)?.(message);
        this.#actions.delete(message.action);
        break;
      case 'lines':
        if (this.#tail?.source === message.source) {
          this.#tail.onLines(message.lines);
        }
        break;
      default:
        this.#tell('unavailable');
    }
  }

  #tell(connection: Connection): void {
    this.#connection = connection;
    this.#listeners.forEach((listener) => listener());
  }
}

export const live = new LiveStore();

/** The topics of a screen. Each is undefined until its first reading arrives. */
export function useLive(...topics: TopicName[]): Partial<Live> {
  const key = topics.join(' ');
  useEffect(() => live.follow(key.split(' ') as TopicName[]), [key]);
  return useSyncExternalStore(live.subscribe, live.state);
}

export const useConnection = (): Connection => (
  useSyncExternalStore(live.subscribe, live.connection));

/** The clock of the server, so that a computer with a wrong clock shows right times. */
export const useNow = (): number => useSyncExternalStore(live.subscribe, live.at) || Date.now();

type Answer<T> = { value: T | null; problem: string | null; busy: boolean };

/**
 * Asks when the question changes. While the next answer comes, the former stays on the screen.
 * `again` is a number that grows when the answer got old.
 */
export function useAsk<T>(ask: Ask | null, again = 0): Answer<T> {
  const [answer, setAnswer] = useState<Answer<T>>({
    value: null,
    problem: null,
    busy: ask !== null,
  });
  const text = JSON.stringify(ask);
  const connection = useConnection();
  const last = useRef(0);
  useEffect(() => {
    if (text === 'null') {
      setAnswer({ value: null, problem: null, busy: false });
      return;
    }
    if (connection === 'lost' || connection === 'waiting') {
      return;
    }
    last.current += 1;
    const mine = last.current;
    setAnswer((former) => ({ ...former, busy: true }));
    live.ask(JSON.parse(text) as Ask).then((told) => {
      // An answer that arrives after another question was asked is not shown.
      if (mine === last.current) {
        setAnswer(
          told.ok
            ? { value: told.value as T, problem: null, busy: false }
            : { value: null, problem: told.message, busy: false },
        );
      }
    });
  }, [text, again, connection === 'lost' || connection === 'waiting']);
  return answer;
}
