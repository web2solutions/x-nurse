import { useEffect, useState } from 'react';
import {
  Link, Outlet, useLocation, useNavigate,
} from 'react-router';
import { LogOut, Timer } from 'lucide-react';
import {
  Avatar, Button, DeniedPanel, Logo, OperatorShell, buttonVariants, cn,
} from '@x-nurse/ui';
import { OptionalFactor } from './optional-factor';
import { RouterLink } from './router-link';
import { useOfficeSession } from './session';
import { LanguageSwitch, useLanguage } from './language';
import {
  allowed, areaGroup, areaLabel, areaOf, menuFor, roleLabels, roleLabelsEn,
} from './areas';
import { useOfficeTrail } from './office-trail';
import { OfficeErrorBoundary } from './error-provider';

const WARN_WITHIN_MS = 5 * 60 * 1000;

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Countdown of the in-memory 30-minute session; turns amber before the operator is signed out. */
function SessionChip() {
  const { expiresAt } = useOfficeSession();
  const { t } = useLanguage();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  if (!expiresAt) {
    return null;
  }
  const remaining = expiresAt - now;
  const warning = remaining <= WARN_WITHIN_MS;
  return (
    <span
      data-testid="session-countdown"
      title={t(
        'Sua sessão termina após 30 minutos sem atividade.',
        'Your session ends after 30 minutes without activity.',
      )}
      className={cn(
        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs tabular-nums',
        warning ? 'border-warning/40 bg-warning/10 text-warning' : 'border-border bg-card text-muted',
      )}
    >
      <Timer className="size-3.5" aria-hidden />
      <span className="sr-only">
        {t(
          'Tempo restante da sessão (termina após 30 minutos sem atividade): ',
          'Session time left (ends after 30 minutes without activity): ',
        )}
      </span>
      {formatRemaining(remaining)}
    </span>
  );
}

/** Operator identity and roles, plus sign-out, at the end of the topbar. */
function OperatorAccount() {
  const { session, signOut } = useOfficeSession();
  const go = useNavigate();
  const { language, t } = useLanguage();
  const labels = language === 'en' ? roleLabelsEn : roleLabels;
  const email = session?.email ?? '';
  const roles = (session?.roles ?? []).map((role) => labels[role] ?? role).join(', ');
  return (
    <>
      <div
        data-testid="operator-chip"
        title={roles}
        className="flex min-w-0 items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3"
      >
        <Avatar name={email} className="size-6 text-[10px]" />
        <span className="hidden min-w-0 flex-col leading-tight sm:flex">
          <span className="max-w-48 truncate text-xs text-foreground" data-testid="operator-email">{email}</span>
          <span className="max-w-48 truncate text-[10px] text-subtle" data-testid="operator-roles">{roles}</span>
        </span>
      </div>
      {session?.canRemoveFactor ? (
        <OptionalFactor key={email} token={session.token} email={email} />
      ) : null}
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('Sair', 'Sign out')}
        title={t('Sair', 'Sign out')}
        onClick={() => { void signOut().then(() => go('/entrar', { replace: true })); }}
      >
        <LogOut />
      </Button>
    </>
  );
}

export function OfficeShell() {
  const { pathname } = useLocation();
  const { session, check } = useOfficeSession();
  // Every screen change asks the API; after 30 idle minutes it answers 401 and the guard
  // sends the operator back to sign in (003/AC-002.3).
  useEffect(() => { void check(); }, [pathname, check]);
  const { language, t } = useLanguage();
  const roles = session?.roles ?? [];
  const area = areaOf(pathname);
  const trail = useOfficeTrail();
  const group = area ? areaGroup(area, language) : null;
  const fallback = area
    ? [group, areaLabel(area, language)].filter((part): part is string => Boolean(part))
    : [];
  const trailLabels = trail ?? (fallback.length > 0 ? fallback : null);
  return (
    <OperatorShell
      current={pathname}
      Link={RouterLink}
      brand={<Logo suffix="backoffice" />}
      trail={<Logo className="[&>span]:sr-only" />}
      nav={menuFor(roles, language)}
      topbar={(
        <div className="hidden min-w-0 items-center gap-2 text-sm sm:flex">
          <span className="hidden text-subtle sm:inline">Backoffice</span>
          {trailLabels?.map((trailLabel) => (
            <span key={trailLabel} className="contents">
              <span className="hidden text-subtle sm:inline" aria-hidden>/</span>
              <span className="truncate font-medium">{trailLabel}</span>
            </span>
          ))}
        </div>
      )}
      account={(
        <>
          <LanguageSwitch />
          <SessionChip />
          <OperatorAccount />
        </>
      )}
    >
      {area && !allowed(roles, area) ? (
        <DeniedPanel action={<Link to="/painel" className={buttonVariants({ variant: 'outline' })}>{t('Ir para o painel', 'Go to the dashboard')}</Link>} />
      ) : (
        <OfficeErrorBoundary resetKey={pathname}>
          <Outlet />
        </OfficeErrorBoundary>
      )}
    </OperatorShell>
  );
}
