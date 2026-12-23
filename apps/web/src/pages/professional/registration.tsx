import { Field, Input } from '@x-nurse/ui';
import type { ProfessionalRegistrationInput } from '@x-nurse/contracts';
import { field } from '../auth';

/** What the professional declares and the support desk checks (021/FR-020). */
export function RegistrationFields({ stored }: { stored?: ProfessionalRegistrationInput }) {
  return (
    <>
      <Field label="Full name">{(id) => <Input id={id} name="name" autoComplete="name" required maxLength={120} defaultValue={stored?.name} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Credentialing authority" hint="The body that issued the number.">{(id) => <Input id={id} name="council" required minLength={2} maxLength={20} defaultValue={stored?.authority ?? stored?.council} />}</Field>
        <Field label="Country" hint="Country of that authority.">{(id) => <Input id={id} name="region" required maxLength={20} defaultValue={stored?.country ?? stored?.region} />}</Field>
      </div>
      <Field label="Registration number">{(id) => <Input id={id} name="registration" required maxLength={30} defaultValue={stored?.registration} />}</Field>
    </>
  );
}

export const registrationOf = (form: HTMLFormElement): ProfessionalRegistrationInput => ({
  name: field(form, 'name'),
  council: field(form, 'council'),
  region: field(form, 'region'),
  registration: field(form, 'registration'),
});
