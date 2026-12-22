/** The mass floor of 013/FR-001: 57 g/mol per residue, the mass of one glycine. */
const lightestResidue = 57;

const oneLetterRun = /^[ACDEFGHIKLMNPQRSTVWY]+$/u;
const threeLetter = /^(?:Ala|Arg|Asn|Asp|Cys|Gln|Glu|Gly|His|Ile|Leu|Lys|Met|Phe|Pro|Ser|Thr|Trp|Tyr|Val|Nle|Aib|Dmt|Nal)$/u;
const namedResidue = /^(?:pGlu|AdGly)$/u;
const modifiedResidue = /^(?:D|γ)(?:-\d+)?(?:-Me)?-(?:Ala|Arg|Asn|Asp|Cys|Gln|Glu|Gly|His|Ile|Leu|Lys|Met|Phe|Pro|Ser|Thr|Trp|Tyr|Val|Nle|Aib|Dmt|Nal)$/u;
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
    const tokens = PeptideMassFloor.#tokens(text);
    if (tokens === null) {
      return null;
    }
    const residues = tokens.filter((token) => !terminal.test(token));
    if (residues.length === 0) {
      return null;
    }
    return residues.reduce<number | null>((count, token) => {
      if (count === null) {
        return null;
      }
      const size = PeptideMassFloor.#residueSize(token);
      return size === null ? null : count + size;
    }, 0);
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

  static #tokens(sequence: string): string[] | null {
    if (!/[-\s]/u.test(sequence)) {
      return oneLetterRun.test(sequence) ? [sequence] : null;
    }
    const parts = sequence.split(/[-\s]+/u).filter((part) => part !== '');
    const joined: string[] = [];
    let at = parts[0] === 'H' && PeptideMassFloor.#startsChain(parts[1] ?? '') ? 1 : 0;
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

  /**
   * A leading H is a free amine when the next token starts a readable chain (XNU-262).
   * The public sequence reader uses the same rule: a three-letter residue, D, or γ.
   * A mixed spelling such as H-KD keeps the leading H, so the count stays aligned.
   */
  static #startsChain(token: string): boolean {
    return token === 'D'
      || token === 'γ'
      || threeLetter.test(token)
      || namedResidue.test(token);
  }

  static #residueSize(token: string): number | null {
    if (oneLetterRun.test(token)) {
      return token.length;
    }
    if (threeLetter.test(token) || namedResidue.test(token) || modifiedResidue.test(token)) {
      return 1;
    }
    return null;
  }
}
