import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { LogOut } from 'lucide-react';
import { Button, Logo } from '@x-nurse/ui';
import { api } from '../../api';
import { useProfessional } from './session';

/** The page of the professional area, with the account and the way out. */
export function ProfessionalFrame({ children }: { children: ReactNode }) {
  const go = useNavigate();
  const { session, end } = useProfessional();
  const leave = () => {
    const token = session?.token ?? '';
    end();
    go('/profissional/entrar', { replace: true });
    api.professionalSignOut(token).catch(() => undefined);
  };
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/profissional" aria-label="Início da área profissional"><Logo suffix="profissional" /></Link>
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden truncate text-sm text-muted sm:block">{session?.email}</span>
            <Button variant="ghost" size="sm" onClick={leave}>
              <LogOut aria-hidden />
              Sair
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">{children}</main>
    </div>
  );
}
