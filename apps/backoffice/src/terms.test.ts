import { describe, expect, it } from 'bun:test';
import { createTerms } from './terms';

describe('terms', () => {
  it('keeps the customer on the acceptance screen until they accept', () => {
    const terms = createTerms();
    expect(terms.customerScreen()).toBe('home');
    terms.publish();
    expect(terms.customerScreen()).toBe('acceptance');
    terms.accept();
    expect(terms.customerScreen()).toBe('home');
  });
});
