import { Field, Input } from '@x-nurse/ui';
import type { ProfessionalRegistrationInput } from '@x-nurse/contracts';
import { field } from '../auth';
import { say, spokenTree } from '../../say';

const professionalKinds = spokenTree([
  ['physician', 'Physician'],
  ['nutrologist', 'Nutrologist'],
  ['nutritionist', 'Nutritionist'],
  ['personal-trainer', 'Personal trainer'],
] as const);

/** What the professional declares and the support desk checks (021/FR-020). */
export function RegistrationFields({ stored }: { stored?: ProfessionalRegistrationInput }) {
  return (
    <>
      <Field label={say('Full name')}>{(id) => <Input id={id} name="name" autoComplete="name" required maxLength={120} defaultValue={stored?.name} />}</Field>
      <Field label={say('Kind of professional')} hint={say('How you practice; the desk checks this against your registration.')}>
        {(id) => (
          <select
            id={id}
            name="kind"
            required
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm"
            defaultValue={stored?.kind ?? ''}
          >
            <option value="" disabled>{say('Select one')}</option>
            {professionalKinds.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={say('Credentialing authority')} hint={say('The body that issued the number.')}>{(id) => <Input id={id} name="council" required minLength={2} maxLength={20} defaultValue={stored?.authority ?? stored?.council} />}</Field>
        <Field label={say('Country')} hint={say('Country of that authority.')}>{(id) => <Input id={id} name="region" required maxLength={20} defaultValue={stored?.country ?? stored?.region} />}</Field>
      </div>
      <Field label={say('Registration number')}>{(id) => <Input id={id} name="registration" required maxLength={30} defaultValue={stored?.registration} />}</Field>
    </>
  );
}

export const registrationOf = (form: HTMLFormElement): ProfessionalRegistrationInput => ({
  name: field(form, 'name'),
  kind: field(form, 'kind'),
  council: field(form, 'council'),
  region: field(form, 'region'),
  registration: field(form, 'registration'),
});
