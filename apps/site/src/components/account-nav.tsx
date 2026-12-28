'use client';

import {
  useEffect, useId, useRef, useState,
} from 'react';
import {
  Avatar, Button, buttonVariants, cn,
} from '@x-nurse/ui';
import { ApiFailure } from '@x-nurse/contracts';
import { useSiteSay } from './site-locale-provider';
import { APP_URL } from '../lib/urls';
import { browserApi } from '../lib/browser-api';
import useDismiss from './use-dismiss';

const itemStyle = 'flex min-h-11 w-full items-center rounded-lg px-3 py-2 text-left text-sm'
  + ' text-muted hover:bg-elevated hover:text-foreground';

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

async function probeSession(): Promise<SessionView> {
  try {
    const probe = await browserApi.session();
    return { status: 'signed_in', email: probe.email };
  } catch {
    return { status: 'anonymous' };
  }
}

async function endSession(): Promise<void> {
  await browserApi.session();
  try {
    await browserApi.signOut();
  } catch (failure) {
    if (!(failure instanceof ApiFailure) || failure.code !== 'csrf_mismatch') {
      throw failure;
    }
    await browserApi.session();
    await browserApi.signOut();
  }
}

/** Header account control: anonymous offers, or the avatar menu of a live session (005/FR-033). */
export function AccountNav() {
  const say = useSiteSay();

  const [session, setSession] = useState<SessionView>({ status: 'checking' });
  const [open, setOpen] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const menuId = useId();
  const probeGeneration = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const avatar = useRef<HTMLElement | null>(null);
  useDismiss(open, () => setOpen(false), root, avatar);

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      const current = probeGeneration.current + 1;
      probeGeneration.current = current;
      probeSession().then((next) => {
        if (!cancelled && current === probeGeneration.current) setSession(next);
      });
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

  if (session.status === 'checking') {
    return <span className="inline-flex h-8 w-24" aria-hidden />;
  }

  if (session.status === 'anonymous') {
    return (
      <div className="flex flex-nowrap items-center gap-1">
        {/* A phone has no room for both offers: there, sign-in opens the menu (AC-035.4). */}
        <a
          href={`${APP_URL}/entrar`}
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden sm:inline-flex')}
        >
          {say('Entrar')}
        </a>
        <a
          href={`${APP_URL}/criar-conta`}
          aria-label={say('Criar conta grátis')}
          className={buttonVariants({ size: 'sm' })}
        >
          <span>
            {say('Criar conta')}
            <span className="hidden xl:inline">{` ${say('grátis')}`}</span>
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
        aria-label={`${say('Conta de')} ${session.email}`}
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
          'absolute right-0 z-50 mt-2 w-56 overflow-y-auto rounded-xl',
          'max-h-[min(24rem,calc(100dvh-5rem))] border border-border bg-card p-2 shadow-xl',
        )}
      >
        {menu.map((item) => (
          <a
            key={item.href}
            role="menuitem"
            href={`${APP_URL}${item.href}`}
            className={itemStyle}
          >
            {say(item.label)}
          </a>
        ))}
        <button
          type="button"
          role="menuitem"
          className={itemStyle}
          onClick={() => {
            setSignOutError(null);
            endSession().then(() => {
              probeGeneration.current += 1;
              setOpen(false);
              setSession({ status: 'anonymous' });
              announceSession();
            }).catch(() => {
              setSignOutError(say('Could not sign out. Try again.'));
            });
          }}
        >
          {say('Sair')}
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
  const say = useSiteSay();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const probeGeneration = useRef(0);
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      const current = probeGeneration.current + 1;
      probeGeneration.current = current;
      browserApi.session().then(
        () => {
          if (!cancelled && current === probeGeneration.current) setSignedIn(true);
        },
        () => {
          if (!cancelled && current === probeGeneration.current) setSignedIn(false);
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
      {signedIn ? say(signedInLabel) : say(anonymousLabel)}
    </a>
  );
}
