import type {
  StackDraft, StackMemberDraft, StackPhaseDraft, StackSpan,
} from '@x-nurse/application';

export type StackRejection = { name: string; reason: string };

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

/** Reads `seed/stacks.json`. A missing span stays empty. A dose range stays two numbers. */
export default class StackFile {
  static load(payload: unknown): { ready: StackDraft[]; rejected: StackRejection[] } {
    if (!Array.isArray(payload)) {
      return { ready: [], rejected: [{ name: '', reason: 'the stack seed is not a list' }] };
    }
    const ready: StackDraft[] = [];
    const rejected: StackRejection[] = [];
    payload.forEach((item) => {
      const parsed = StackFile.#stack(item);
      if (typeof parsed === 'string') {
        const name = isRecord(item) && typeof item.name === 'string' ? item.name : '';
        rejected.push({ name, reason: parsed });
        return;
      }
      ready.push(parsed);
    });
    return { ready, rejected };
  }

  static #stack(item: unknown): StackDraft | string {
    if (!isRecord(item)) {
      return 'the record is not an object';
    }
    const { slug, name, summary } = item;
    if (typeof slug !== 'string' || !slugPattern.test(slug) || slug.length > 120) {
      return 'the slug is not usable';
    }
    if (typeof name !== 'string' || name.trim() === '' || name.length > 160) {
      return 'the name is missing';
    }
    if (typeof summary !== 'string' || summary.trim() === '' || summary.length > 400) {
      return 'the summary is missing';
    }
    const categories = StackFile.#categories(item.categories);
    if (typeof categories === 'string') {
      return categories;
    }
    const phases = StackFile.#phases(item.phases);
    if (typeof phases === 'string') {
      return phases;
    }
    const members = StackFile.#members(item.members);
    if (typeof members === 'string') {
      return members;
    }
    const { risk } = item;
    if (risk !== undefined && risk !== null && (typeof risk !== 'string' || risk.length > 40)) {
      return 'the risk is not usable';
    }
    return {
      slug,
      name,
      categories,
      risk: typeof risk === 'string' ? risk : null,
      summary,
      phases,
      members,
    };
  }

  static #categories(value: unknown): string[] | string {
    if (!Array.isArray(value)) {
      return 'the categories are not a list';
    }
    if (value.some((item) => typeof item !== 'string' || !slugPattern.test(item))) {
      return 'a category slug is not usable';
    }
    return value as string[];
  }

  static #phases(value: unknown): StackPhaseDraft[] | string {
    if (!Array.isArray(value)) {
      return 'the phases are not a list';
    }
    const phases: StackPhaseDraft[] = [];
    let reason = '';
    value.forEach((item) => {
      if (reason || !isRecord(item)) {
        reason = reason || 'a phase is not an object';
        return;
      }
      const span = StackFile.#span(item.span);
      const { weekFrom } = item;
      const { weekTo } = item;
      if (!span || typeof item.label !== 'string' || item.label.length > 80
        || typeof weekFrom !== 'number' || typeof weekTo !== 'number'
        || weekFrom < 1 || weekTo < weekFrom) {
        reason = 'a phase span is not usable';
        return;
      }
      phases.push({
        label: item.label, weekFrom, weekTo, span,
      });
    });
    return reason || phases;
  }

  static #members(value: unknown): StackMemberDraft[] | string {
    if (!Array.isArray(value)) {
      return 'the members are not a list';
    }
    const members: StackMemberDraft[] = [];
    let reason = '';
    value.forEach((item) => {
      if (reason) {
        return;
      }
      const member = StackFile.#member(item);
      if (typeof member === 'string') {
        reason = member;
        return;
      }
      members.push(member);
    });
    return reason || members;
  }

  static #member(item: unknown): StackMemberDraft | string {
    if (!isRecord(item)) {
      return 'a member is not an object';
    }
    const span = StackFile.#span(item.span);
    const { doseMin } = item;
    const { doseMax } = item;
    if (typeof item.slug !== 'string' || !slugPattern.test(item.slug)
      || typeof item.name !== 'string' || item.name.length > 160
      || !span || typeof doseMin !== 'number' || typeof doseMax !== 'number'
      || doseMin < 0 || doseMax < doseMin
      || typeof item.unit !== 'string' || item.unit.length > 12) {
      return 'a member dose is not usable';
    }
    const weeks = StackFile.#weeks(item.weekFrom, item.weekTo);
    if (typeof weeks === 'string') {
      return weeks;
    }
    const frequency = StackFile.#optional(item.frequency, 120);
    const note = StackFile.#optional(item.note, 240);
    if (frequency === false || note === false) {
      return 'a member note is not usable';
    }
    return {
      slug: item.slug,
      name: item.name,
      weekFrom: weeks[0],
      weekTo: weeks[1],
      span,
      doseMin,
      doseMax,
      unit: item.unit,
      frequency,
      note,
    };
  }

  static #weeks(from: unknown, to: unknown): [number | null, number | null] | string {
    if (from === undefined && to === undefined) {
      return [null, null];
    }
    if (typeof from !== 'number' || typeof to !== 'number' || from < 1 || to < from) {
      return 'a member span is not usable';
    }
    return [from, to];
  }

  static #optional(value: unknown, limit: number): string | null | false {
    if (value === undefined || value === null) {
      return null;
    }
    if (typeof value !== 'string' || value.length === 0 || value.length > limit) {
      return false;
    }
    return value;
  }

  static #span(value: unknown): StackSpan | null {
    return value === 'week' || value === 'day' ? value : null;
  }
}
