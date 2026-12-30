import {
  useEffect, useRef, useState, useSyncExternalStore,
} from 'react';
import type { ActionName } from '../actions.ts';
import type { Ask, Told } from '../asks.ts';
import type { Live, TopicName } from '../live.ts';
import type { LogSource } from '../log-sources.ts';
import type { LogLine } from '../logs.ts';
import type { TopicSource } from '../topics.ts';

/** `done` names what changed when only a part of many did. */
export type Reply = { ok: boolean; message: string; done?: string[] };
type OnTold = (told: Told) => void;
type OnReply = (reply: Reply) => void;
export type Connection = 'waiting' | 'live' | 'lost' | 'unavailable';
type Message =
  | {
    type: 'state'; at: number; topics: Partial<Live>;
    sources?: Partial<Record<TopicName, TopicSource>>;
  }
  | { type: 'told'; id: number; told: Told }
  | ({ type: 'result'; action: ActionName } & Reply)
  | { type: 'lines'; source: LogSource; lines: LogLine[] }
  | { type: 'tail-gap'; source: LogSource; message: string }
  | { type: 'unavailable' };

const aliveMs = 25_000;
const longestWaitMs = 15_000;
const trailLength = 90;

/** The last readings of the host, so that a drawing moves at the pace of the server. */
export type Trail = {
  at: number;
  cpus: Record<string, number>;
  cpu: number | null;
  in: number;
  out: number;
  rate: number | null
};

/**
 * 040/FR-001: the only conversation of the page with the server. A screen follows topics while it
 * is open, a hidden page follows none, and a connection that ends comes back by itself.
 */
class LiveStore {
  #socket: WebSocket | null = null;

  #state: Partial<Live> = {};

  #sources: Partial<Record<TopicName, TopicSource>> = {};

  #at = 0;

  #trail: readonly Trail[] = [];

  #connection: Connection = 'waiting';

  #active = false;

  #tries = 0;

  #id = 0;

  readonly #listeners = new Set<() => void>();

  readonly #sourceListeners = new Set<() => void>();

  readonly #topics = new Map<symbol, readonly TopicName[]>();

  readonly #waiting = new Map<number, OnTold>();

  readonly #actions = new Map<ActionName, OnReply>();

  #tail: {
    source: LogSource;
    onLines: (lines: LogLine[]) => void;
    onGap: (message: string) => void;
    cursor: string | null;
    seen: Set<string>;
    recovery: boolean;
  } | null = null;

  #tailActive = false;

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

  sources = (): Partial<Record<TopicName, TopicSource>> => this.#sources;

  subscribeSources = (listener: () => void): (() => void) => {
    this.#sourceListeners.add(listener);
    return () => this.#sourceListeners.delete(listener);
  };

  connection = (): Connection => this.#connection;

  at = (): number => this.#at;

  trail = (): readonly Trail[] => this.#trail;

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

  act(action: ActionName, settings?: unknown): Promise<Reply> {
    return new Promise((resolve) => {
      if (this.#actions.has(action)) {
        resolve({ ok: false, message: 'Esta ação já está em curso.' });
      } else if (
        this.#send({
          type: 'action',
          action,
          settings,
        })
      ) {
        this.#actions.set(action, resolve);
      } else {
        resolve({ ok: false, message: 'Sem conexão com o servidor.' });
      }
    });
  }

  tail(
    source: LogSource,
    onLines: (lines: LogLine[]) => void,
    onGap: (message: string) => void = () => {},
  ): () => void {
    const tail = {
      source, onLines, onGap, cursor: null, seen: new Set<string>(), recovery: false,
    };
    this.#tail = tail;
    this.#tailActive = false;
    this.#syncTail();
    return () => {
      if (this.#tail === tail) {
        this.#tail = null;
        this.#syncTail();
      }
    };
  }

  #syncTail(): void {
    if (document.hidden || this.#tail === null) {
      if (this.#tail && document.hidden) this.#tail.recovery = true;
      if (this.#tailActive) this.#send({ type: 'tail', source: null });
      this.#tailActive = false;
      return;
    }
    if (this.#tailActive) return;
    const { source, cursor } = this.#tail;
    this.#tailActive = this.#send({
      type: 'tail', source, cursor: cursor === null ? null : { source, id: cursor },
    });
    if (this.#tailActive) {
      if (this.#tail.recovery && cursor === null) {
        this.#tail.onGap('A leitura foi pausada sem um ponto de retomada. Consulte o histórico do intervalo.');
      }
      this.#tail.recovery = false;
    }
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
      visible: !document.hidden,
      topics: document.hidden ? [] : [...new Set([...this.#topics.values()].flat())],
    });
    this.#syncTail();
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
      this.#tailActive = false;
      this.#follow();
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
      this.#tailActive = false;
      if (this.#tail) this.#tail.recovery = true;
      this.#tell('lost');
      this.#tries += 1;
      setTimeout(() => this.#connect(), Math.min(longestWaitMs, 500 * 2 ** this.#tries));
    });
  }

  #receive(message: Message): void {
    switch (message.type) {
      case 'state':
        if (Object.keys(message.topics).length > 0) {
          this.#state = { ...this.#state, ...message.topics };
          if (message.topics.host) this.#follows(message.topics.host, message.at);
        }
        if (message.sources && Object.keys(message.sources).length > 0) {
          this.#sources = { ...this.#sources, ...message.sources };
          this.#sourceListeners.forEach((listener) => listener());
        }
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
        if (this.#tail?.source === message.source && !document.hidden) {
          const tail = this.#tail;
          const lines = message.lines.filter(({ id }) => {
            if (tail.seen.has(id)) return false;
            tail.seen.add(id);
            return true;
          });
          tail.cursor = lines.at(-1)?.id ?? tail.cursor;
          // Keep bounded replay protection; the server's cursor supplies the longer history.
          if (tail.seen.size > 5000) tail.seen = new Set([...tail.seen].slice(-2500));
          if (lines.length > 0) tail.onLines(lines);
        }
        break;
      case 'tail-gap':
        if (this.#tail?.source === message.source && !document.hidden) {
          this.#tail.onGap(message.message);
        }
        break;
      default:
        this.#tell('unavailable');
    }
  }

  #follows(host: Live['host'], at: number): void {
    this.#trail = [...this.#trail, {
      at,
      cpu: host.cpuPercent,
      cpus: Object.fromEntries((host.cpus ?? []).flatMap(({ endedAt, historyKey, percent }) => (
        endedAt === null && percent !== null ? [[historyKey, percent]] : []))),
      in: host.network?.inPerSecond ?? 0,
      out: host.network?.outPerSecond ?? 0,
      rate: this.#state.nginx?.requestsPerSecond ?? null,
    }].slice(-trailLength);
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

export const useTrail = (): readonly Trail[] => useSyncExternalStore(live.subscribe, live.trail);

export const useConnection = (): Connection => (
  useSyncExternalStore(live.subscribe, live.connection));

/** 040/FR-017: source metadata updates without replacing an unchanged value snapshot. */
export const useSources = (): Partial<Record<TopicName, TopicSource>> => (
  useSyncExternalStore(live.subscribeSources, live.sources));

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

type Page<Row> = { rows: Row[]; more: boolean; total: number; next: string | null };
/**
 * A list that the server divides. Each further page goes under the former ones, so the filters of
 * the table work over
 * everything that was read.
 */
export function usePages<Row>(ask: Ask & { before: string | null }, again = 0): {
  rows: readonly Row[];
  total: number | null;
  busy: boolean;
  problem: string | null;
  more: (() => void) | null;
} {
  const [state, setState] = useState<{
    rows: Row[];
    total: number | null;
    next: string | null;
    busy: boolean;
    problem: string | null
  }>({
    rows: [], total: null, next: null, busy: true, problem: null,
  });
  const text = JSON.stringify({ ...ask, before: null });
  const lost = ['lost', 'waiting'].includes(useConnection());
  const last = useRef(0);
  const load = (before: string | null) => {
    last.current += 1;
    const mine = last.current;
    setState((former) => ({ ...former, busy: true }));
    live.ask({ ...JSON.parse(text), before } as Ask).then((told) => {
      if (mine !== last.current) return;
      setState((former) => {
        if (!told.ok) return { ...former, busy: false, problem: told.message };
        const page = told.value as Page<Row>;
        return {
          rows: before === null
            ? page.rows
            : [...former.rows, ...page.rows],
          total: page.total,
          next: page.more ? page.next : null,
          busy: false,
          problem: null,
        };
      });
    });
  };
  useEffect(() => { if (!lost) load(null); }, [text, again, lost]);
  const { next } = state;
  return { ...state, more: next === null ? null : () => load(next) };
}
