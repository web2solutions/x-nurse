import { expect, test } from 'bun:test';
import ListSelection from './list-selection';

test('039/AC-005.2 only an explicit native submission selects the server-rendered collection', () => {
  expect(ListSelection.read({ q: 'apple', categoria: 'Frutas' })).toEqual({});
  expect(ListSelection.read({ sem_scripts: ['1'], q: 'apple' })).toEqual({});
  expect(ListSelection.read({
    sem_scripts: '1', q: 'apple', categoria: ['Frutas', 'Carnes'], absent: undefined,
  }))
    .toEqual({ sem_scripts: '1', q: 'apple', categoria: 'Frutas' });
});
