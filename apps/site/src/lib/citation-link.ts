/** Public resolver for a stored DOI or PMID (001/FR-051, 005/FR-026). */
export function citationLink(publicId: string | null): string | null {
  const id = publicId?.trim() ?? '';
  const doi = id.match(/(10\.\d{4,9}\/\S+)/u);
  if (doi?.[1]) {
    return `https://doi.org/${doi[1]}`;
  }
  const pmid = id.match(/^(?:PMID:?\s*)?(\d{5,9})$/iu);
  return pmid?.[1] ? `https://pubmed.ncbi.nlm.nih.gov/${pmid[1]}/` : null;
}
