'use client';

import { useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { useSiteSay } from '../site-locale-provider';
import { applyNativeSelection } from '../../lib/native-list-selection';

/** An item the search suggests, with the group it belongs to. */
export type Suggestion = { id: string; name: string; group: string; detail?: string };

/** The rest of a name when it starts with the typed text. */
function restOf(name: string, typed: string): string {
  const own = typed.trim();
  if (typed !== own || !own || !name.toLowerCase().startsWith(own.toLowerCase())) return '';
  return name.slice(own.length);
}

/** The typed part of a suggested name, marked. */
function Mark({ name, text }: { name: string; text: string }) {
  const wanted = text.trim();
  const at = wanted ? name.toLowerCase().indexOf(wanted.toLowerCase()) : -1;
  if (at < 0) return name;
  return (
    <>
      {name.slice(0, at)}
      <mark className="bg-transparent font-semibold text-foreground">{name.slice(at, at + wanted.length)}</mark>
      <span className="font-normal text-muted">{name.slice(at + wanted.length)}</span>
    </>
  );
}

/**
 * The search of a list (023/FR-002, 005/AC-029.7). It suggests items while the visitor types. A
 * chosen item goes in focus; the typed text alone narrows the list. Without JavaScript it is a
 * form.
 */
export function ListSearch({
  noun, example, value, hidden, suggest, onChoose, onText, compact = false,
}: {
  action: string;
  /** What one item is, for the labels: "alimento". */
  noun: string;
  /** A lower field, for the thin band of the peptide list. */
  compact?: boolean;
  example: string;
  /** The search in force. */
  value: string;
  /** The filters a form without JavaScript keeps. */
  hidden: readonly (readonly [name: string, value: string])[];
  suggest: (text: string) => Suggestion[];
  onChoose: (id: string) => void;
  onText: (text: string) => void;
}) {
  const id = useId();
  const say = useSiteSay();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Another address can change the search; the field follows it.
  const [followed, setFollowed] = useState(value);
  if (followed !== value) {
    setFollowed(value);
    setText(value);
  }
  const shown = open ? suggest(text) : [];
  const visible = open && text.trim() !== '';
  const ghost = visible && shown[0] ? restOf(shown[0].name, text) : '';
  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  /** The list and its filters stay as they are. */
  const choose = ({ id: item }: Suggestion) => {
    close();
    setText(value);
    onChoose(item);
  };
  const move = (by: number) => {
    setOpen(true);
    if (shown.length > 0) {
      setActive((current) => (
        current < 0 && by < 0 ? shown.length - 1 : (current + by + shown.length) % shown.length
      ));
    }
  };
  return (
    <form
      role="search"
      action={applyNativeSelection}
      className="flex min-w-0 flex-1 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const chosen = visible ? shown[active] : undefined;
        if (chosen) {
          choose(chosen);
        } else {
          close();
          onText(text.trim());
        }
      }}
    >
      <input type="hidden" name="native_fields" value="q" />
      {hidden.map(([name, own]) => (
        <input key={name} type="hidden" name={name} value={own} />
      ))}
      <div className="relative min-w-0 flex-1 rounded-full bg-background/60">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        {ghost ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-11 right-4 flex items-center overflow-hidden text-base"
          >
            <span className="invisible whitespace-pre">{text}</span>
            <span className="text-muted">{ghost}</span>
          </span>
        ) : null}
        <input
          ref={field}
          type="search"
          name="q"
          role="combobox"
          autoComplete="off"
          aria-label={say(`Buscar ${noun}`)}
          aria-autocomplete="both"
          aria-expanded={visible}
          aria-controls={`${id}list`}
          aria-activedescendant={visible && active >= 0 ? `${id}${active}` : undefined}
          value={text}
          placeholder={compact ? say(`Buscar ${noun}`) : `${say(`Buscar ${noun}`)}: ${example}…`}
          className={cn(
            'relative w-full rounded-full border border-border bg-transparent pl-11 pr-4 hover:border-[var(--domain)] placeholder:text-muted',
            compact ? 'h-11 text-base md:h-9 md:text-sm' : 'h-11 text-base',
          )}
          onChange={({ target }) => {
            setText(target.value);
            setActive(-1);
            setOpen(true);
          }}
          onBlur={close}
          onKeyDown={(event) => {
            const input = event.currentTarget;
            const atEnd = input.selectionStart === text.length
              && input.selectionEnd === text.length;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              move(event.key === 'ArrowDown' ? 1 : -1);
            } else if (event.key === 'ArrowRight' && ghost && atEnd) {
              event.preventDefault();
              setText(text + ghost);
              setOpen(true);
            } else if (event.key === 'Escape' && visible) {
              event.preventDefault();
              close();
            } else if (event.key === 'Enter' && visible && active >= 0) {
              // The form also sends Enter; this keeps the chosen suggestion from becoming a search.
              event.preventDefault();
              const chosen = shown[active];
              if (chosen) choose(chosen);
            }
          }}
        />
        {visible ? (
          <ul id={`${id}list`} role="listbox" aria-label={say(`${noun.charAt(0).toUpperCase()}${noun.slice(1)}s sugeridos`)} className="absolute inset-x-0 top-full z-50 mt-2 rounded-2xl border border-border bg-elevated p-1.5 shadow-2xl">
            {shown.map((item, index) => (
              <li
                key={item.id}
                id={`${id}${index}`}
                role="option"
                aria-selected={index === active}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-sm',
                  (index === active || (active < 0 && index === 0)) && 'bg-elevated',
                )}
                onMouseEnter={() => setActive(index)}
                // The field keeps the focus, so the list is still there when the press ends.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
              >
                <span className="min-w-0 break-words"><Mark name={item.name} text={text} /></span>
                <span className="max-w-[55%] min-w-0 break-words text-right text-xs text-muted">
                  {item.detail ? `${item.group} · ${item.detail}` : item.group}
                </span>
              </li>
            ))}
            {shown.length === 0 ? <li role="option" aria-selected={false} aria-disabled className="px-3 py-3 text-sm text-muted">{say(`Nenhum ${noun} com esse nome.`)}</li> : null}
          </ul>
        ) : null}
      </div>
    </form>
  );
}
