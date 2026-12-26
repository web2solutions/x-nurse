import { expect, type Page } from '@playwright/test';

/** 003/T-106. Address the decision, even when its form lives in another dialog. */
export default async function confirmOfficeWrite(page: Page, destructive = false) {
  const marker = destructive
    ? page.getByRole('textbox', { name: /Digite para confirmar|Type to confirm/u })
    : page.getByTestId('write-target');
  const dialog = page.getByRole('dialog').filter({ has: marker });
  const button = dialog.getByRole('button', { name: /^(Confirmar|Confirm)$/u });
  if (destructive) {
    const target = await dialog.locator('label span').innerText();
    const input = dialog.getByRole('textbox');
    await input.fill(`${target} `);
    await expect(button).toBeDisabled();
    await input.fill(target);
  }
  await button.click();
}
