import { type Locator } from '@playwright/test';

type ChoiceOption = string | { label?: string; value?: string };

/** Picks one option of a searchable member-area list. */
export default async function choose(field: Locator, option: ChoiceOption): Promise<void> {
  await field.click();
  const page = field.page();
  const list = page.getByRole('listbox');
  await list.waitFor();
  if (typeof option === 'string') {
    const byValue = list.locator(`[role="option"][data-value="${option}"]`);
    if (await byValue.count() > 0) {
      await byValue.first().click();
      return;
    }
    await list.getByRole('option', { name: option, exact: true }).click();
    return;
  }
  if (option.value !== undefined) {
    await list.locator(`[role="option"][data-value="${option.value}"]`).click();
    return;
  }
  if (option.label !== undefined) {
    await list.getByRole('option', { name: option.label, exact: true }).click();
  }
}
