/**
 * Says which acceptance criteria of a spec have no end-to-end test (029/NFR-003). A criterion
 * is asked for once every task that covers it is checked, so a later delivery does not fail
 * the present one. The test title names the spec, because other specs reuse the same numbers.
 */
export default class CriterionCoverage {
  readonly #number: string;

  readonly #spec: string;

  readonly #tasks: string;

  constructor(number: string, spec: string, tasks: string) {
    this.#number = number;
    this.#spec = spec;
    this.#tasks = tasks;
  }

  criteria(): string[] {
    return [...this.#spec.matchAll(/^- \*\*(AC-\d+\.\d+)\*\*/gmu)].map((match) => match[1]!);
  }

  problems(testSources: readonly string[]): string[] {
    const titles = testSources.flatMap((source) => (
      [...source.matchAll(/\btest\(\s*(['"`])(.*?)\1/gu)].map((match) => match[2]!)
    ));
    const done = new Set(
      [...this.#tasks.matchAll(/^- \[x\] (T-\d+)/gimu)].map((match) => match[1]!),
    );
    const rows = [...this.#tasks.matchAll(/^\| (T-\d+) \|[^|]*\|([^|]*)\|/gmu)]
      .map((match) => ({ task: match[1]!, covers: match[2]!.match(/AC-\d+\.\d+/gu) ?? [] }));
    return this.criteria().flatMap((criterion) => {
      const name = `${this.#number}/${criterion}`;
      const tasks = rows.filter((row) => (row.covers as string[]).includes(criterion));
      if (tasks.length === 0) {
        return [`${name} has no task`];
      }
      const named = new RegExp(`${name.replace('.', '\\.')}(?!\\d)`, 'u');
      const due = tasks.every((row) => done.has(row.task));
      return due && !titles.some((title) => named.test(title))
        ? [`${name} has no end-to-end test`]
        : [];
    });
  }
}
