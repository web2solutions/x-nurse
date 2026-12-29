import { expect, mock, test } from 'bun:test';

const request = new Headers({ 'x-site-path': '/pt/foods', 'x-site-search': '?q=banana&categoria=Frutas&ordem=nome' });
mock.module('next/headers', () => ({ headers: async () => request }));
mock.module('next/navigation', () => ({ redirect: (path: string): never => { throw new Error(path); } }));
const { applyNativeSelection } = await import('./native-list-selection');

test('039/AC-005.2 native filters retain search from the original static address', async () => {
  const form = new FormData();
  form.set('native_fields', 'categoria,dieta,ordem');
  form.set('q', '');
  form.set('categoria', '');
  form.set('dieta', 'vegana');
  form.set('ordem', 'proteina');
  await expect(applyNativeSelection(form))
    .rejects.toThrow('/pt/foods?q=banana&ordem=proteina&dieta=vegana&sem_scripts=1');
});

test('039/AC-005.2 the search form changes only the submitted search', async () => {
  const form = new FormData();
  form.set('native_fields', 'q');
  form.set('q', 'maçã');
  await expect(applyNativeSelection(form))
    .rejects.toThrow('/pt/foods?q=ma%C3%A7%C3%A3&categoria=Frutas&ordem=nome&sem_scripts=1');
});

test('039/AC-005.2 an empty native choice clears only that field and ignores unsupported fields', async () => {
  const form = new FormData();
  form.set('native_fields', 'categoria,redirect');
  form.set('categoria', '');
  form.set('redirect', 'https://outside.example');
  await expect(applyNativeSelection(form))
    .rejects.toThrow('/pt/foods?q=banana&ordem=nome&sem_scripts=1');
});

test('039/AC-005.2 a caller cannot turn the selection action into an open redirect', async () => {
  request.set('x-site-path', '//outside.example');
  try {
    await expect(applyNativeSelection(new FormData())).rejects.toThrow('/pt/foods');
  } finally {
    request.set('x-site-path', '/pt/foods');
  }
});
