import type {
  PlanActivation, RoutineRecord, RoutineStore, Weekday,
} from '../training-ports';

import { copy } from './helpers';

export default class FakeRoutineStore implements RoutineStore {
  readonly #routines = new Map<string, RoutineRecord>();

  readonly #activations: (PlanActivation & { memberId: string })[] = [];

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
    const open = this.#activations.find((row) => row.memberId === memberId && row.endedAt === null);
    const found = open ? this.#routines.get(open.routineId) : undefined;
    return found ? copy(found) : null;
  }

  async replacePlan(routine: RoutineRecord, at: Date): Promise<void> {
    this.#routines.set(routine.id, copy(routine));
    await this.activate(routine.memberId, routine.id, at);
  }

  async activate(memberId: string, routineId: string, at: Date): Promise<boolean> {
    const routine = this.#routines.get(routineId);
    if (!routine || routine.memberId !== memberId) return false;
    this.#end(memberId, at);
    this.#routines.set(routineId, { ...routine, archivedAt: null });
    this.#activations.push({
      memberId, routineId, startedAt: at, endedAt: null,
    });
    return true;
  }

  async archive(memberId: string, routineId: string, at: Date): Promise<boolean> {
    const routine = this.#routines.get(routineId);
    if (!routine || routine.memberId !== memberId) return false;
    const open = this.#activations.find((row) => row.memberId === memberId && row.endedAt === null);
    if (open?.routineId === routineId) this.#end(memberId, at);
    this.#routines.set(routineId, { ...routine, archivedAt: at });
    return true;
  }

  async setWeekdays(
    memberId: string,
    routineId: string,
    weekdays: Weekday[] | null,
  ): Promise<boolean> {
    const routine = this.#routines.get(routineId);
    if (!routine || routine.memberId !== memberId) return false;
    this.#routines.set(routineId, { ...routine, weekdays: weekdays ? [...weekdays] : null });
    return true;
  }

  async activations(memberId: string): Promise<PlanActivation[]> {
    return this.#activations.filter((row) => row.memberId === memberId)
      .map(({ routineId, startedAt, endedAt }) => ({ routineId, startedAt, endedAt }));
  }

  #end(memberId: string, at: Date): void {
    this.#activations.forEach((row) => {
      if (row.memberId === memberId && row.endedAt === null) Object.assign(row, { endedAt: at });
    });
  }

  stored(): RoutineRecord[] {
    return [...this.#routines.values()].map(copy);
  }

  async deleteAll(memberId: string): Promise<void> {
    [...this.#routines.values()]
      .filter((routine) => routine.memberId === memberId)
      .forEach((routine) => this.#routines.delete(routine.id));
    this.#activations.splice(0, this.#activations.length, ...this.#activations
      .filter((row) => row.memberId !== memberId));
  }
}
