import { CalendarField, ClockField } from '@x-nurse/ui';

type FieldChange = { target: { value: string } };

/** A day field that keeps the form and the screen on YYYY-MM-DD. */
export function DayField({
  id, name, value, defaultValue, onChange, required, min, max, disabled, className,
  'data-testid': testId, 'aria-label': ariaLabel,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (event: FieldChange) => void;
  required?: boolean;
  min?: string;
  max?: string;
  disabled?: boolean;
  className?: string;
  'data-testid'?: string;
  'aria-label'?: string;
}) {
  return (
    <CalendarField
      id={id}
      name={name}
      value={value}
      defaultValue={defaultValue}
      required={required}
      min={min}
      max={max}
      disabled={disabled}
      className={className}
      data-testid={testId}
      aria-label={ariaLabel}
      onChange={(next) => onChange?.({ target: { value: next } })}
    />
  );
}

/** A time field that keeps the form and the screen on HH:MM. */
export function TimeField({
  id, name, value, defaultValue, onChange, required, disabled, className, allowMidnight,
  'data-testid': testId, 'aria-label': ariaLabel,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (event: FieldChange) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  allowMidnight?: boolean;
  'data-testid'?: string;
  'aria-label'?: string;
}) {
  return (
    <ClockField
      id={id}
      name={name}
      value={value}
      defaultValue={defaultValue}
      required={required}
      disabled={disabled}
      className={className}
      allowMidnight={allowMidnight}
      data-testid={testId}
      aria-label={ariaLabel}
      onChange={(next) => onChange?.({ target: { value: next } })}
    />
  );
}
