/** A label as a part of an address: "Fígado" becomes "figado". */
export const slugOf = (label: string): string => label.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]+/gu, '-');
