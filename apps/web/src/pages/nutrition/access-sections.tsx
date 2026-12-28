import { grantSections, type GrantPeriodValue, type GrantSectionValue } from '@x-nurse/contracts';
import { say, spokenTree } from '../../say';
import { grantCopy } from './copy';

export const periods = spokenTree([
  { id: '30', label: '30 dias' }, { id: '90', label: '90 dias' }, { id: '180', label: '180 dias' },
] as const);

export type PeriodId = (typeof periods)[number]['id'];

export const daysOf = (id: PeriodId) => Number(id) as GrantPeriodValue;

/** The parts of the nutrition the member opens, one checkbox each (021/FR-022). */
export function SectionChecks({
  name, chosen, onChange,
}: {
  name: string;
  chosen: readonly GrantSectionValue[];
  onChange: (sections: GrantSectionValue[]) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{say('O que o profissional vê')}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {grantSections.map((section) => {
          const { name: label, note } = grantCopy.sections[section];
          const checked = chosen.includes(section);
          return (
            <label
              key={section}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5"
            >
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                data-testid={`${name}-${section}`}
                checked={checked}
                onChange={() => onChange(grantSections.filter((one) => (
                  one === section ? !checked : chosen.includes(one)
                )))}
              />
              <span>
                <span className="block font-medium">{say(label)}</span>
                <span className="block text-xs text-muted">{say(note)}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
