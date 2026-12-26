import { act } from 'react';
import FrontEndCoverage from './front-end-coverage';

/** 003/T-106. Exercise the actual confirmation after a form submit or a button click. */
export default async function acceptWrite(destructive = false): Promise<void> {
  const target = destructive
    ? document.querySelector('[role="dialog"] label span.font-mono')
    : document.querySelector('[data-testid="write-target"]');
  const dialog = target?.closest('[role="dialog"]');
  if (!dialog || !target) throw new Error('Missing operator confirmation.');
  const button = [...dialog.querySelectorAll('button')].find((item) => (
    /^(Confirmar|Confirm)$/u.test(item.textContent ?? '')
  ));
  if (destructive) {
    const input = dialog.querySelector('input');
    if (!input || !button?.disabled) throw new Error('Missing destructive guard.');
    await act(async () => { FrontEndCoverage.writeField(input, target.textContent ?? ''); });
  }
  if (!button || button.disabled) throw new Error('Cannot confirm the requested change.');
  await act(async () => { button.click(); });
}
