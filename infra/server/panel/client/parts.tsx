import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as KeyPress,
  type ReactNode,
} from 'react';
import { guardedActions, type ActionName } from '../actions.ts';
import { live, type Reply } from './live.ts';
import type { Tone } from './words.ts';

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="chip" data-tone={tone}>
      {children}
    </span>
  );
}

export function Card({
  title,
  chip,
  tools,
  children,
  wide = false,
  label,
}: {
  title?: ReactNode;
  chip?: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  label?: string;
}) {
  return (
    <section
      className={wide ? 'card wide' : 'card'}
      aria-label={label ?? (typeof title === 'string' ? title : undefined)}
    >
      {title ? (
        <header className="card-head">
          <h2>{title}</h2>
          {chip}
          {tools ? <div className="tools">{tools}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Number({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="number">
      <dt>{label}</dt>
      <dd>{value}</dd>
      {note ? <dd className="subtle">{note}</dd> : null}
    </div>
  );
}

export const Numbers = ({ children }: { children: ReactNode }) => (
  <dl className="numbers">{children}</dl>
);

/** A bar with its number, where a full bar is a limit. */
export function Meter({
  label,
  percent,
  words,
}: {
  label: string;
  percent: number;
  words: string;
}) {
  const value = Math.max(0, Math.min(100, percent));
  const tone = (value >= 90 && 'bad') || (value >= 75 && 'warn') || 'calm';
  return (
    <div className="meter">
      <div>
        <span>{label}</span>
        <strong>{words}</strong>
      </div>
      <div
        className="track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value)}
        aria-valuetext={words}
      >
        <span data-tone={tone} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export const Loading = () => (
  <p className="empty" role="status">
    Lendo o servidor…
  </p>
);

export function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; name: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.name}
        </button>
      ))}
    </div>
  );
}

const reachable = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]';

class DialogLayers {
  static #open = 0;

  static acquire(): void {
    DialogLayers.#open += 1;
    document.body.classList.add('still');
  }

  static release(): void {
    DialogLayers.#open = Math.max(0, DialogLayers.#open - 1);
    if (DialogLayers.#open === 0) document.body.classList.remove('still');
  }
}

/** Confirmations stay centred; investigations may use a side or full summary. */
export function Dialog({
  title,
  onClose,
  children,
  wide = false,
  presentation = 'modal',
  onExpand,
  onCollapse,
  context,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  presentation?: 'modal' | 'summary' | 'full';
  onExpand?: (() => void) | undefined;
  onCollapse?: (() => void) | undefined;
  context?: ReactNode;
}) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const former = document.activeElement as HTMLElement | null;
    (
      box.current?.querySelector<HTMLElement>('[data-first]')
      ?? box.current?.querySelector<HTMLElement>('button')
    )?.focus();
    DialogLayers.acquire();
    return () => {
      DialogLayers.release();
      if (former?.isConnected && former !== document.body) former.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>('#conteudo h1')?.focus({ preventScroll: true });
    };
  }, []);
  const onKey = (event: KeyPress | KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close.current();
      return;
    }
    if (event.key === 'Tab') {
      const items = [...box.current!.querySelectorAll<HTMLElement>(reachable)].filter(
        (item) => item.offsetParent !== null,
      );
      const [first, last] = [items[0], items.at(-1)];
      const lost = !box.current!.contains(document.activeElement);
      if (lost || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  };
  const key = useRef(onKey);
  key.current = onKey;
  useEffect(() => {
    // Keyboard ownership stays with the top dialog when focus moves outside its box.
    const onLost = (event: KeyboardEvent) => {
      const top = [...document.querySelectorAll('.dialog')].at(-1);
      const outside = event.target instanceof Node && !box.current?.contains(event.target);
      if (outside && top === box.current) {
        key.current(event);
      }
    };
    document.addEventListener('keydown', onLost);
    return () => document.removeEventListener('keydown', onLost);
  }, []);
  return (
    // The button and Escape do the same for who uses no pointer.
    // eslint-disable-next-line
    <div
      className={`veil${presentation === 'modal' ? '' : ` investigation-veil ${presentation}`}`}
      onKeyDown={onKey}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={box}
        className={wide ? 'dialog large' : 'dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header>
          <div className="investigation-heading">
            <h2 id={titleId}>{title}</h2>
            {context ? <div className="subtle">{context}</div> : null}
          </div>
          {presentation === 'summary' && onExpand ? (
            <button type="button" className="quiet small" onClick={onExpand}>
              Investigar em tela completa
            </button>
          ) : null}
          {presentation === 'full' && onCollapse ? (
            <button type="button" className="quiet small" onClick={onCollapse}>
              Voltar ao resumo
            </button>
          ) : null}
          <button type="button" className="icon" aria-label="Fechar" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="dialog-body">{children}</div>
      </div>
    </div>
  );
}

const notices = new Set<(notice: Notice) => void>();
type Notice = { text: string; tone: Tone; id: number };
export function say(text: string, tone: Tone): void {
  notices.forEach((listener) => listener({ text, tone, id: Date.now() }));
}

export function NoticeBar() {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    notices.add(setNotice);
    return () => {
      notices.delete(setNotice);
    };
  }, []);
  useEffect(() => {
    const timer = notice?.tone === 'good' ? setTimeout(() => setNotice(null), 8000) : undefined;
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <div className="notice" role="status" data-tone={notice?.tone} hidden={notice === null}>
      <span id="notice">{notice?.text}</span>
      <button
        type="button"
        className="icon"
        aria-label="Fechar aviso"
        onClick={() => setNotice(null)}
      >
        ✕
      </button>
    </div>
  );
}

/** What an action does, before it is done. The guarded ones ask for a new code of the phone. */
export function Confirm({
  title,
  action,
  settings,
  does,
  button,
  done,
  onClose,
  children,
}: {
  title: string;
  action: ActionName;
  settings?: unknown;
  does?: string;
  button: string;
  done: string;
  onClose: (reply: Reply | null) => void;
  children?: ReactNode;
}) {
  const guarded = guardedActions.includes(action);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const codeId = useId();
  const go = async (event: FormEvent) => {
    event.preventDefault();
    if (guarded && !/^\d{6}$/u.test(code.replace(/\s/gu, ''))) {
      setProblem('Digite os seis números que o aplicativo do celular mostra agora.');
      return;
    }
    setBusy(true);
    const reply = await live.act(action, settings, code.replace(/\s/gu, ''));
    setBusy(false);
    if (reply.ok) {
      say(done, 'good');
      onClose(reply);
    } else {
      setCode('');
      setProblem(reply.message || 'Não foi feito.');
    }
  };
  return (
    <Dialog title={title} onClose={() => onClose(null)}>
      <form onSubmit={go} className="stack">
        {does ? <p>{does}</p> : null}
        {children}
        {guarded ? (
          <div className="field">
            <label htmlFor={codeId}>Código novo do celular</label>
            <input
              id={codeId}
              data-first
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={({ target }) => setCode(target.value)}
            />
          </div>
        ) : null}
        <p className="problem" role="alert">
          {problem}
        </p>
        <div className="row end">
          <button type="button" className="quiet" onClick={() => onClose(null)}>
            Cancelar
          </button>
          <button type="submit" disabled={busy}>
            {busy ? 'Fazendo…' : button}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export type ActionWords = {
  action: ActionName;
  name: string;
  title: string;
  does: string;
  done: string;
  settings?: unknown;
  quiet?: boolean;
};

/** A button that always says what will happen before it happens. */
export function ActionButton({
  words,
  disabled = false,
}: {
  words: ActionWords;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={words.quiet === false ? undefined : 'quiet'}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {words.name}
      </button>
      {open ? (
        <Confirm
          title={words.title}
          action={words.action}
          settings={words.settings}
          does={words.does}
          done={words.done}
          button={words.name}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** A value that stays in this browser. */
export function useKept<T>(name: string, first: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const kept = window.localStorage.getItem(`xnurse-panel-${name}`);
      return kept === null ? first : (JSON.parse(kept) as T);
    } catch {
      return first;
    }
  });
  return [
    value,
    (next: T) => {
      setValue(next);
      try {
        window.localStorage.setItem(`xnurse-panel-${name}`, JSON.stringify(next));
      } catch {
        // A browser that keeps nothing still shows the new value.
      }
    },
  ];
}
