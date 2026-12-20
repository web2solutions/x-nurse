/** The mass floor of 013/FR-001: 57 g/mol per residue, the mass of one glycine. */
const lightestResidue = 57;

const oneLetterRun = /^[ACDEFGHIKLMNPQRSTVWY]+$/u;
const threeLetter = /^[A-Z][a-z]{2}/u;
const terminal = /^(?:Ac|NH2|OH)$/u;
const harmlessNote = /\s+\((?:\+[^)]*|[A-Z]+)\)$/u;
const unreadable = /[;:,]|X\d|\)\d|\(with |retro|[()[\]]/iu;

/**
 * The floor of 013/FR-001. A sequence the counter cannot read as one chain has no floor,
 * so a blend or a note is not refused for a guessed length.
 */
export default class PeptideMassFloor {
  /** Residues of one readable chain, or null when the sequence cannot be counted. */
  static residueCount(sequence: string | null | undefined): number | null {
    const text = (sequence ?? '').trim().replace(harmlessNote, '');
    if (text === '' || unreadable.test(text)) {
      return null;
    }
    const residues = PeptideMassFloor.#tokens(text).filter((token) => !terminal.test(token));
    if (residues.length === 0 || residues.some((token) => !/[A-Za-z]/u.test(token))) {
      return null;
    }
    return residues.reduce((count, token) => (
      oneLetterRun.test(token) && token.length > 1 ? count + token.length : count + 1
    ), 0);
  }

  /** The floor in g/mol, or null when the sequence cannot be counted. */
  static floor(sequence: string | null | undefined): number | null {
    const count = PeptideMassFloor.residueCount(sequence);
    return count === null ? null : count * lightestResidue;
  }

  /**
   * The refusal reason when both values are present and the mass sits below the floor.
   * A mass at the floor is accepted (AC-001.2).
   */
  static refusal(
    sequence: string | null | undefined,
    mass: number | null | undefined,
  ): string | null {
    const floor = PeptideMassFloor.floor(sequence);
    if (floor === null || typeof mass !== 'number' || !Number.isFinite(mass) || mass >= floor) {
      return null;
    }
    return `mass ${mass} is below the floor ${floor}`;
  }

  static #tokens(sequence: string): string[] {
    if (!/[-\s]/u.test(sequence)) {
      return [sequence];
    }
    const parts = sequence.split(/[-\s]+/u).filter((part) => part !== '');
    const joined: string[] = [];
    let at = parts[0] === 'H' && threeLetter.test(parts[1] ?? '') ? 1 : 0;
    while (at < parts.length) {
      const part = parts[at] ?? '';
      let end = at + 1;
      if (part === 'D' || part === 'γ') {
        if (/^\d+$/u.test(parts[end] ?? '')) {
          end += 1;
        }
        if (parts[end] === 'Me') {
          end += 1;
        }
        end = threeLetter.test(parts[end] ?? '') ? end + 1 : at + 1;
      }
      joined.push(parts.slice(at, end).join('-'));
      at = end;
    }
    return joined.flatMap((token) => (
      oneLetterRun.test(token) && token.length > 1 ? [...token] : [token]
    ));
  }
}
