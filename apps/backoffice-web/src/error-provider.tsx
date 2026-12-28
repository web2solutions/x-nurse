import {
  Component, createContext, useContext, useMemo, useState, type ReactNode,
} from 'react';
import { Link, useRouteError } from 'react-router';
import { Button, buttonVariants } from '@x-nurse/ui';
import { useLanguage } from './language';
import OfficeError from './office-error';

type OfficeErrorState = {
  failure: unknown;
  report: (failure: unknown) => void;
  clear: () => void;
};

const OfficeErrorContext = createContext<OfficeErrorState | null>(null);

/** Holds the current screen failure so the shell can keep the menu and the session. */
export function OfficeErrorProvider({ children }: { children: ReactNode }) {
  const [failure, setFailure] = useState<unknown>(null);
  const value = useMemo<OfficeErrorState>(() => ({
    failure,
    report: (next) => setFailure(next),
    clear: () => setFailure(null),
  }), [failure]);
  return <OfficeErrorContext.Provider value={value}>{children}</OfficeErrorContext.Provider>;
}

export function useOfficeError(): OfficeErrorState {
  const value = useContext(OfficeErrorContext);
  if (!value) throw new Error('OfficeErrorProvider missing');
  return value;
}

/** The failure panel of one screen. The menu around it stays. */
export function OfficeErrorPanel({
  failure, onRetry,
}: {
  failure: unknown;
  onRetry?: () => void;
}) {
  const { t } = useLanguage();
  const view = new OfficeError(failure, t).view();
  return (
    <section
      role="alert"
      data-testid="office-error"
      className="space-y-3 rounded-xl border border-danger/30 bg-danger/10 p-4"
    >
      <h1 className="text-lg font-semibold">{view.title}</h1>
      <p className="text-sm">{view.detail}</p>
      <p className="text-sm text-muted">{view.next}</p>
      <div className="flex flex-wrap gap-2">
        {onRetry ? (
          <Button type="button" onClick={onRetry}>{t('Tentar de novo', 'Try again')}</Button>
        ) : null}
        <Link to="/painel" className={buttonVariants({ variant: 'outline' })}>
          {t('Ir para o painel', 'Go to the dashboard')}
        </Link>
      </div>
    </section>
  );
}

type BoundaryProps = { children: ReactNode; resetKey: string };
type BoundaryState = { failure: unknown };

/** Catches a render failure of the open screen. The shell around it stays mounted. */
export class OfficeErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { failure: null };
  }

  static getDerivedStateFromError(failure: unknown): BoundaryState {
    return { failure };
  }

  componentDidCatch(failure: unknown): void {
    this.setState({ failure });
  }

  componentDidUpdate(previous: BoundaryProps): void {
    if (previous.resetKey !== this.props.resetKey && this.state.failure) {
      this.setState({ failure: null });
    }
  }

  render(): ReactNode {
    if (this.state.failure) {
      return (
        <OfficeErrorPanel
          failure={this.state.failure}
          onRetry={() => this.setState({ failure: null })}
        />
      );
    }
    return this.props.children;
  }
}

/** Route failure outside a screen. Still a message, not a blank app. */
export function OfficeRouteError() {
  const failure = useRouteError();
  return (
    <main className="mx-auto max-w-xl p-6">
      <OfficeErrorPanel failure={failure} />
    </main>
  );
}
