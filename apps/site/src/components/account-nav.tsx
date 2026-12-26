'use client';

import { useId, useRef, useState } from 'react';
import {
  Avatar, Button, buttonVariants, cn,
} from '@x-nurse/ui';
import { APP_URL } from '../lib/urls';
import useDismiss from './use-dismiss';
import { useSiteSession, type SiteSession } from './use-session';

const menu = [
  { href: '/hoje', label: 'Hoje' },
  { href: '/estoque', label: 'Estoque' },
  { href: '/agenda', label: 'Agenda' },
  { href: '/treinos', label: 'Treinos' },
  { href: '/nutricao', label: 'Nutrição' },
  { href: '/perfil', label: 'Meu perfil' },
  { href: '/configuracoes', label: 'Configurações' },
] as const;

const itemStyle = 'flex min-h-11 w-full items-center rounded-lg px-3 py-2 text-left text-sm'
  + ' text-muted hover:bg-elevated hover:text-foreground';

/** Header account control: anonymous offers, or the avatar menu of a live session (005/FR-033). */
export function AccountNav({ account }: { account: SiteSession }) {
  const { session, signOut } = account;
  const [open, setOpen] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const avatar = useRef<HTMLElement | null>(null);
  useDismiss(open, () => setOpen(false), root, avatar);

  if (session.status === 'checking') {
    return <span className="inline-flex h-11 w-24" aria-hidden />;
  }

  if (session.status === 'anonymous') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {/* A phone has no room for both offers: there, sign-in opens the menu (AC-035.4). */}
        <a
          href={`${APP_URL}/entrar`}
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden sm:inline-flex')}
        >
          Entrar
        </a>
        <a
          href={`${APP_URL}/criar-conta`}
          aria-label="Criar conta grátis"
          className={buttonVariants({ size: 'sm' })}
        >
          <span>
            Criar conta
            <span className="hidden sm:inline"> grátis</span>
          </span>
        </a>
      </div>
    );
  }

  return (
    <div ref={root} className="relative shrink-0">
      <Button
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label={`Conta de ${session.email}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={(event) => {
          avatar.current = event.currentTarget;
          setOpen(!open);
        }}
      >
        <Avatar name={session.email} />
      </Button>
      <div
        id={menuId}
        hidden={!open}
        role="menu"
        className={cn(
          'absolute right-0 z-50 mt-2 w-56 overflow-y-auto overscroll-contain rounded-xl',
          'max-h-[calc(100dvh-5rem)] border border-border bg-card p-2 shadow-xl',
        )}
      >
        {menu.map((item) => (
          <a key={item.href} role="menuitem" href={`${APP_URL}${item.href}`} className={itemStyle}>
            {item.label}
          </a>
        ))}
        <button
          type="button"
          role="menuitem"
          className={itemStyle}
          onClick={() => {
            setSignOutError(null);
            signOut().then(() => setOpen(false)).catch(() => {
              setSignOutError('Não foi possível sair. Tente de novo.');
            });
          }}
        >
          Sair
        </button>
        {signOutError ? <p role="alert" className="px-3 py-2 text-sm text-danger">{signOutError}</p> : null}
      </div>
    </div>
  );
}

/** Sign-up offer that becomes a private-area link when a session exists (AC-033.4). */
export function AccountOffer({
  anonymousHref, anonymousLabel, signedInHref, signedInLabel, className,
}: {
  anonymousHref: string;
  anonymousLabel: string;
  signedInHref: string;
  signedInLabel: string;
  className?: string;
}) {
  const { session } = useSiteSession();
  if (session.status === 'checking') {
    return <span className={cn('inline-flex h-10', className)} aria-hidden />;
  }
  const signedIn = session.status === 'signed_in';
  return (
    <a href={signedIn ? signedInHref : anonymousHref} className={className}>
      {signedIn ? signedInLabel : anonymousLabel}
    </a>
  );
}
