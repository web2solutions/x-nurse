'use client';

import { useEffect, useId, useState } from 'react';
import {
  Avatar, Button, buttonVariants, cn,
} from '@x-nurse/ui';
import { APP_URL } from '../lib/urls';
import { browserApi } from '../lib/browser-api';

type SessionView =
  | { status: 'checking' }
  | { status: 'anonymous' }
  | { status: 'signed_in'; email: string };

const menu = [
  { href: '/hoje', label: 'Hoje' },
  { href: '/estoque', label: 'Estoque' },
  { href: '/agenda', label: 'Agenda' },
  { href: '/treinos', label: 'Treinos' },
  { href: '/nutricao', label: 'Nutrição' },
  { href: '/perfil', label: 'Meu perfil' },
  { href: '/configuracoes', label: 'Configurações' },
] as const;

const SESSION_EVENT = 'xn-session';

function announceSession(): void {
  window.dispatchEvent(new Event(SESSION_EVENT));
}

/** Header account control: anonymous offers, or the avatar menu of a live session (005/FR-033). */
export function AccountNav() {
  const [session, setSession] = useState<SessionView>({ status: 'checking' });
  const [open, setOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    let cancelled = false;
    browserApi.session().then(
      (probe) => {
        if (!cancelled) setSession({ status: 'signed_in', email: probe.email });
      },
      () => {
        if (!cancelled) setSession({ status: 'anonymous' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (session.status === 'checking') {
    return <span className="inline-flex h-8 w-24" aria-hidden />;
  }

  if (session.status === 'anonymous') {
    return (
      <>
        <a href={`${APP_URL}/entrar`} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden md:inline-flex')}>Entrar</a>
        <a href={`${APP_URL}/criar-conta`} className={buttonVariants({ size: 'sm' })}>Criar conta grátis</a>
      </>
    );
  }

  return (
    <div className="relative shrink-0">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Conta de ${session.email}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(!open)}
      >
        <Avatar name={session.email} />
      </Button>
      <div
        id={menuId}
        hidden={!open}
        role="menu"
        className={cn(
          'absolute right-0 z-50 mt-2 w-56 overflow-y-auto rounded-xl',
          'max-h-[min(24rem,calc(100dvh-5rem))] border border-border bg-card p-2 shadow-xl',
        )}
      >
        {menu.map((item) => (
          <a
            key={item.href}
            role="menuitem"
            href={`${APP_URL}${item.href}`}
            className="block rounded-lg px-3 py-2 text-sm text-muted hover:bg-elevated hover:text-foreground"
          >
            {item.label}
          </a>
        ))}
        <button
          type="button"
          role="menuitem"
          className="block w-full rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-elevated hover:text-foreground"
          onClick={() => {
            browserApi.signOut().then(() => {
              setOpen(false);
              setSession({ status: 'anonymous' });
              announceSession();
            }).catch(() => {
              setOpen(false);
            });
          }}
        >
          Sair
        </button>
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
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      browserApi.session().then(
        () => {
          if (!cancelled) setSignedIn(true);
        },
        () => {
          if (!cancelled) setSignedIn(false);
        },
      );
    };
    refresh();
    window.addEventListener(SESSION_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  if (signedIn === null) {
    return <span className={cn('inline-flex h-10', className)} aria-hidden />;
  }
  return (
    <a href={signedIn ? signedInHref : anonymousHref} className={className}>
      {signedIn ? signedInLabel : anonymousLabel}
    </a>
  );
}
