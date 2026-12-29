import type { AdminProgram } from '@x-nurse/contracts';

/** One program, judged by what the member plan copies. */
export class ProgramReadiness {
  readonly #program: AdminProgram;

  constructor(program: AdminProgram) {
    this.#program = program;
  }

  unconfirmed(): boolean {
    return this.#program.confirmedFields.length === 0;
  }
}
