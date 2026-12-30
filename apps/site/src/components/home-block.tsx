import type { ReactNode } from 'react';
import { cn } from '@x-nurse/ui';

/** One chapter of the home page: its color, its title, and its one task (005/FR-053). */
export function HomeBlock({
  name, id, title, text, tone, raised = false, children,
}: {
  name: 'eat' | 'take' | 'train' | 'day' | 'tools' | 'start';
  id: string;
  title: string;
  text: string;
  tone?: string;
  /** Stands on the second background, so two chapters in a row read apart. */
  raised?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      data-home-block={name}
      id={id}
      aria-labelledby={`${id}-titulo`}
      className={cn('scroll-mt-16', raised && 'border-y border-border bg-surface', tone)}
    >
      <div className="mx-auto max-w-7xl px-4 py-10 lg:px-8">
        <h2 id={`${id}-titulo`} className="public-display text-2xl tracking-tight sm:text-4xl">{title}</h2>
        <p className="mt-2 max-w-3xl text-muted">{text}</p>
        {children}
      </div>
    </section>
  );
}
