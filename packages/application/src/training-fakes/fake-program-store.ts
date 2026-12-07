import type { ProgramRecord, ProgramStore } from '../training-ports';

import { copy } from './helpers';

type ProgramEditPatch = {
  title?: string;
  days?: {
    label: string;
    lines: {
      exerciseName: string;
      setCount: number;
      repLow: number;
      repHigh: number;
      restSeconds: number | null;
    }[];
  }[];
};

export default class FakeProgramStore implements ProgramStore {
  readonly #programs = new Map<string, ProgramRecord>();

  constructor(programs: ProgramRecord[] = []) {
    programs.forEach((program) => this.#programs.set(program.id, copy(program)));
  }

  async listCatalog(): Promise<ProgramRecord[]> {
    return [...this.#programs.values()]
      .filter((program) => program.retiredAt === null)
      .map(copy);
  }

  async listForBackoffice(): Promise<ProgramRecord[]> {
    return [...this.#programs.values()].map(copy);
  }

  async find(id: string): Promise<ProgramRecord | null> {
    const found = this.#programs.get(id);
    return found ? copy(found) : null;
  }

  async findBySource(sourceKey: string, externalId: string): Promise<ProgramRecord | null> {
    const found = [...this.#programs.values()].find(
      (program) => program.sourceKey === sourceKey && program.externalId === externalId,
    );
    return found ? copy(found) : null;
  }

  async save(program: ProgramRecord): Promise<void> {
    this.#programs.set(program.id, copy(program));
  }

  async retire(id: string, at: Date): Promise<void> {
    const found = this.#programs.get(id);
    if (found) {
      found.retiredAt = at;
    }
  }

  async edit(id: string, patch: ProgramEditPatch, at: Date): Promise<void> {
    const found = this.#programs.get(id);
    if (!found) {
      return;
    }
    if (patch.title !== undefined) {
      found.title = patch.title;
    }
    if (patch.days !== undefined) {
      found.days = patch.days.map((day, dayIndex) => ({
        id: `${id}-day-${dayIndex}`,
        label: day.label,
        lines: day.lines.map((line, lineIndex) => ({
          ...line,
          id: `${id}-day-${dayIndex}-line-${lineIndex}`,
        })),
      }));
    }
    found.operatorEditedAt = at;
  }
}
