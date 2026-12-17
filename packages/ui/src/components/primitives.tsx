import {
  type HTMLAttributes, type InputHTMLAttributes, type LabelHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TableHTMLAttributes, type TdHTMLAttributes,
  type TextareaHTMLAttributes, type ThHTMLAttributes,
} from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../cn';

export { Button, buttonVariants } from './UI/button';
export type { ButtonProps } from './UI/button';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-xl border border-border bg-card', className)} {...props} />;
}
export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1 p-5 pb-3', className)} {...props} />;
}
export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('text-base font-semibold tracking-tight', className)} {...props} />;
}
export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm text-muted', className)} {...props} />;
}
export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5 pt-0', className)} {...props} />;
}
export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center gap-2 border-t border-border p-4', className)} {...props} />;
}

const badgeVariants = cva('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium', {
  variants: {
    variant: {
      default: 'border-primary/30 bg-primary/10 text-primary',
      secondary: 'border-border bg-elevated text-muted',
      outline: 'border-input text-foreground',
      success: 'border-success/30 bg-success/10 text-success',
      warning: 'border-warning/30 bg-warning/10 text-warning',
      danger: 'border-danger/30 bg-danger/10 text-danger',
      info: 'border-info/30 bg-info/10 text-info',
    },
  },
  defaultVariants: { variant: 'default' },
});
export type BadgeProps = HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>;
export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

const field = 'w-full min-w-0 rounded-lg border border-input bg-surface px-3 text-sm placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-primary aria-invalid:border-danger aria-invalid:focus-visible:outline-danger';
export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, 'h-10', className)} {...props} />;
}
export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(field, 'min-h-24 py-2', className)} {...props} />;
}
export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(field, 'select-chevron h-10 appearance-none pr-8', className)} {...props}>{children}</select>;
}
export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  // eslint-disable-next-line jsx-a11y/label-has-associated-control
  return <label className={cn('text-sm font-medium text-foreground', className)} {...props} />;
}

export function Separator({ className }: { className?: string }) {
  return <hr className={cn('border-border', className)} />;
}

export function Progress({ value, tone = 'primary', label }: { value: number; tone?: 'primary' | 'accent' | 'danger' | 'success'; label: string }) {
  const tones = { primary: 'bg-primary', accent: 'bg-accent', danger: 'bg-danger', success: 'bg-success' };
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
      <div className={cn('h-full rounded-full', tones[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span aria-hidden className={cn('inline-flex size-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary', className)}>
      {initials}
    </span>
  );
}

export function Table({ className, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    // Narrow viewports scroll sideways instead of squeezing columns; the min width keeps cells readable.
    <div className="w-full overflow-x-auto [-webkit-overflow-scrolling:touch]">
      <table className={cn('w-full min-w-[36rem] caption-bottom text-sm', className)} {...props} />
    </div>
  );
}
export function THead(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle" {...props} />;
}
export function TBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className="divide-y divide-border [&>tr:nth-child(even)]:bg-elevated/30" {...props} />;
}
export function TR({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('transition-colors hover:bg-primary/10', className)} {...props} />;
}
export function TH({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn('h-10 px-3 font-medium', className)} {...props} />;
}
export function TD({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('px-3 py-3 align-middle', className)} {...props} />;
}

/** Designed empty state inside a table whose query answered no rows. */
export function TableEmpty({ colSpan, icon, title, description, action }: {
  colSpan: number; icon?: ReactNode; title: string; description?: string; action?: ReactNode;
}) {
  return (
    <TR className="hover:bg-transparent">
      <TD colSpan={colSpan}>
        <div className="flex flex-col items-center px-6 py-12 text-center">
          {icon ? <span className="mb-3 rounded-full bg-elevated p-3 text-muted [&_svg]:size-6">{icon}</span> : null}
          <p className="font-medium">{title}</p>
          {description ? <p className="mt-1 max-w-sm text-sm text-muted">{description}</p> : null}
          {action ? <div className="mt-4">{action}</div> : null}
        </div>
      </TD>
    </TR>
  );
}

