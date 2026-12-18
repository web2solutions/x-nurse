import type { RoutineRecord, RoutineStore } from '../training-ports';

import { copy } from './helpers';

export default class FakeRoutineStore implements RoutineStore {
  readonly #routines = new Map<string, RoutineRecord>();

  async list(memberId: string): Promise<RoutineRecord[]> {
    return [...this.#routines.values()]
      .filter((routine) => routine.memberId === memberId)
      .map(copy);
  }

  async find(memberId: string, id: string): Promise<RoutineRecord | null> {
    const found = this.#routines.get(id);
    return found && found.memberId === memberId ? copy(found) : null;
  }

  async save(routine: RoutineRecord): Promise<void> {
    this.#routines.set(routine.id, copy(routine));
  }

  async setTargetLoad(memberId: string, lineId: string, loadKg: number | null): Promise<boolean> {
    const routine = [...this.#routines.values()].find(
      (candidate) => candidate.memberId === memberId
        && candidate.days.some((day) => day.lines.some((line) => line.id === lineId)),
    );
    const line = routine?.days
      .flatMap((day) => day.lines)
      .find((candidate) => candidate.id === lineId);
    if (!routine || !line) {
      return false;
    }
    line.targetLoadKg = loadKg;
    return true;
  }

  async activePlan(memberId: string): Promise<RoutineRecord | null> {
    const found = [...this.#routines.values()].find((routine) => routine.memberId === memberId
      && routine.plan && routine.plan.replacedAt === null);
    return found ? copy(found) : null;
  }

  async replacePlan(routine: RoutineRecord, at: Date): Promise<void> {
    [...this.#routines.values()].forEach((existing) => {
      if (existing.memberId === routine.memberId && existing.plan?.replacedAt === null) {
        const plan = { ...existing.plan, replacedAt: at };
        this.#routines.set(existing.id, { ...existing, plan });
      }
    });
    this.#routines.set(routine.id, copy(routine));
  }

  stored(): RoutineRecord[] {
    return [...this.#routines.values()].map(copy);
  }

  async deleteAll(memberId: string): Promise<void> {
    [...this.#routines.values()]
      .filter((routine) => routine.memberId === memberId)
      .forEach((routine) => this.#routines.delete(routine.id));
  }
}
