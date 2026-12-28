import {
  Children, isValidElement, type ReactNode,
} from 'react';
import { Combobox, type ComboboxOption } from '@x-nurse/ui';
import { say } from './say';

type ChoiceChange = {
  target: { value: string };
  currentTarget: { value: string };
};

function optionsOf(children: ReactNode): ComboboxOption[] {
  const options: ComboboxOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: string; children?: ReactNode; disabled?: boolean }>(child)) {
      return;
    }
    if (child.type === 'option') {
      const label = Children.toArray(child.props.children).join('').trim();
      options.push({
        value: String(child.props.value ?? label),
        label: label === '' ? say('Escolha') : label,
      });
      return;
    }
    if (child.props.children !== undefined) {
      options.push(...optionsOf(child.props.children));
    }
  });
  return options;
}

/**
 * The member-area replacement for a native select: the same options, found by typing.
 */
export function Choice({
  children, onChange, value, defaultValue, ...props
}: {
  id?: string;
  name?: string;
  value?: string | number;
  defaultValue?: string | number;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'data-testid'?: string;
  onChange?: (event: ChoiceChange) => void;
  children: ReactNode;
}) {
  return (
    <Combobox
      {...props}
      options={optionsOf(children)}
      value={value === undefined ? undefined : String(value)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      onChange={(next) => onChange?.({ target: { value: next }, currentTarget: { value: next } })}
    />
  );
}
