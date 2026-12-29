'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

/** Native forms retain the address's search, which a generated file cannot know. */
export async function applyNativeSelection(form: FormData): Promise<never> {
  const request = await headers();
  const path = request.get('x-site-path') ?? '';
  if (!/^\/(?:en|pt)\/(?:foods|peptides)$/u.test(path)) redirect('/pt/foods');
  const query = new URLSearchParams(request.get('x-site-search') ?? '');
  const allowed = new Set(['q', 'categoria', 'dieta', 'ordem', 'via', 'status', 'glicemia']);
  const fields = String(form.get('native_fields') ?? '').split(',');
  fields.filter((name) => allowed.has(name)).forEach((name) => {
    const value = form.get(name);
    if (typeof value === 'string' && value) query.set(name, value);
    else query.delete(name);
  });
  query.delete('alimento');
  query.delete('item');
  query.delete('inicio');
  query.delete('frente');
  query.delete('mostrar');
  query.set('sem_scripts', '1');
  redirect(`${path}?${query}`);
}
