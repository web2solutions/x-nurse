import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ConfirmDialog, TypeToConfirmDialog } from '@x-nurse/ui';
import { useLanguage } from './language';

type Decision = {
  title: string;
  target: string;
  destructive: boolean;
  resolve: (accepted: boolean) => void;
};

/**
 * 003/FR-022. Each write owns one decision, including writes from a drawer.
 * Capture the submitted values before awaiting it. A new request cannot replace
 * a pending decision, and leaving the page cancels it.
 */
export function useConfirmWrite() {
  const { t } = useLanguage();
  const pending = useRef<Decision | null>(null);
  const [decision, show] = useState<Decision | null>(null);
  const settle = (accepted: boolean) => {
    pending.current?.resolve(accepted);
    pending.current = null;
    show(null);
  };
  useEffect(() => {
    if (!decision) return undefined;
    const cancel = () => settle(false);
    window.addEventListener('popstate', cancel);
    return () => {
      window.removeEventListener('popstate', cancel);
      decision.resolve(false);
    };
  }, [decision]);
  const confirmWrite = (title: string, target: string, destructive = false) => (
    new Promise<boolean>((resolve) => {
      if (pending.current) {
        resolve(false);
        return;
      }
      pending.current = {
        title, target, destructive, resolve,
      };
      show(pending.current);
    })
  );
  const props = {
    open: true,
    title: decision?.title ?? '',
    confirmLabel: t('Confirmar', 'Confirm'),
    onCancel: () => settle(false),
    onConfirm: () => settle(true),
  };
  const writeDialog = decision && createPortal(
    decision.destructive
      ? <TypeToConfirmDialog {...props} target={decision.target} />
      : (
        <ConfirmDialog {...props}>
          <p data-testid="write-target" className="break-words">{decision.target}</p>
        </ConfirmDialog>
      ),
    document.body,
  );
  return { confirmWrite, writeDialog };
}
