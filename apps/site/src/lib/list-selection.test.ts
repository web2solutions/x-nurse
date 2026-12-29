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

test('005/T-070 browser addresses keep first values, empty values, encoded text and unknown keys', () => {
  expect(ListSelection.query('?q=&q=ignored&categoria=Pept%C3%ADdeos&categoria=other&extra=a%2Bb+c'))
    .toEqual({ q: '', categoria: 'Peptídeos', extra: 'a+b c' });
  expect(ListSelection.query('q=first&q=last&item=one&item=two&inicio=11&frente=front'))
    .toEqual({
      q: 'first', item: 'one', inicio: '11', frente: 'front',
    });
});
