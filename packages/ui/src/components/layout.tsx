import type { ComponentType, ReactNode } from 'react';
import { Info } from 'lucide-react';
import { cn } from '../cn';

export type LinkComponent = ComponentType<{
  href: string; className?: string; children: ReactNode; 'aria-current'?: 'page'; 'aria-disabled'?: true; title?: string; 'aria-label'?: string;
}>;

/** Plain anchor, used when the app has no router link. */
export function Anchor({ href, className, children, ...rest }: {
  href: string; className?: string; children: ReactNode; 'aria-current'?: 'page'; 'aria-disabled'?: true; title?: string; 'aria-label'?: string;
}) {
  return <a href={href} className={className} {...rest}>{children}</a>;
}

export function Logo({ suffix, className }: { suffix?: string; className?: string }) {
  return (
    <span className={cn('coach-mark text-foreground inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 whitespace-nowrap font-semibold tracking-tight', className)}>
      <svg viewBox="0 0 32 32" className="size-[32px] shrink-0" data-rising-x="" focusable="false" aria-hidden="true">
        <path fill="#4265f9" d="M3 6h7.7q1 0 1.7.8l4.9 5.5H20L6.9 27.4q-.5.6-1.4.6H0l10.7-12.7L2.6 6.8Q2 6 3 6Zm14.8 11.2 2.6-3L31 26h-7.6q-.9 0-1.5-.7L18 21h-3.6Z" />
        <path fill="#38bdf8" d="M16.3 12.3 22.6 5q.9-1 2.1-1H32l-6.6 7.5q-.7.8-1.9.8Z" />
      </svg>
      <span className="font-display font-bold">X-Coach</span>
      {suffix ? <span className="rounded-md border border-border bg-elevated px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted">{suffix}</span> : null}
    </span>
  );
}

export function Disclaimer({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div role="note" className={cn('flex gap-3 rounded-lg border border-accent/25 bg-accent/5 p-3 text-xs leading-relaxed text-muted', className)}>
      <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
      <p>{children ?? 'Conteúdo informativo. O x-nurse registra e calcula; não prescreve nem substitui orientação médica.'}</p>
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: string; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="mb-1 text-xs font-medium uppercase tracking-wider text-primary">{eyebrow}</p> : null}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = 'primary' }: {
  label: string; value: string; hint?: string; icon?: ReactNode; tone?: 'primary' | 'accent' | 'success' | 'danger';
}) {
  const tones = { primary: 'text-primary bg-primary/10', accent: 'text-accent bg-accent/10', success: 'text-success bg-success/10', danger: 'text-danger bg-danger/10' };
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-subtle">{label}</p>
        {icon ? <span className={cn('rounded-md p-1.5 [&_svg]:size-4', tones[tone])}>{icon}</span> : null}
      </div>
      <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-border px-6 py-14 text-center">
      <span className="mb-3 rounded-full bg-elevated p-3 text-muted [&_svg]:size-6">{icon}</span>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** Split auth screen: brand panel and form. Shared by the customer app and the backoffice. */
export function AuthLayout({ brand, aside, illustration, children }: {
  brand: ReactNode; aside: ReactNode; illustration?: ReactNode; children: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r border-border bg-surface lg:flex lg:flex-col lg:justify-between lg:gap-8 lg:p-10">
        <div className="bg-grid absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_top_left,black_30%,transparent_85%)]" />
        <div className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-primary/10 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 -right-16 size-80 rounded-full bg-accent/10 blur-3xl" aria-hidden />
        <div className="relative">{brand}</div>
        {illustration ? <div className="relative flex flex-1 items-center py-6">{illustration}</div> : null}
        <div className="relative">{aside}</div>
      </div>
      <div className="flex flex-col items-center justify-center px-4 py-10">
        <div className="mb-8 max-w-full lg:hidden">{brand}</div>
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
