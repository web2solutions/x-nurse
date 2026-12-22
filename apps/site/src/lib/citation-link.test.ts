import { describe, expect, test } from 'bun:test';
import { citationLink } from './citation-link';

describe('citation public link (001/FR-051, 005/FR-026)', () => {
  test('opens a DOI or a PMID and leaves any other identifier without a link', () => {
    expect(citationLink('10.0000/sleep')).toBe('https://doi.org/10.0000/sleep');
    expect(citationLink('PMID: 12345678')).toBe('https://pubmed.ncbi.nlm.nih.gov/12345678/');
    expect(citationLink('12345678')).toBe('https://pubmed.ncbi.nlm.nih.gov/12345678/');
    expect(citationLink('registro-local')).toBeNull();
    expect(citationLink(null)).toBeNull();
  });
});
