import type { ComponentProps } from 'react';
import type { Prop } from '@x-nurse/ui/scenes';
import { PropStage } from './prop-stage';

/** A package is drawn only when its form is part of the published presentation. */
export function PublishedPack({ prop, ...rest }: Omit<ComponentProps<typeof PropStage>, 'prop'> & {
  prop: Prop | null;
}) {
  return prop === null ? null : <PropStage prop={prop} {...rest} />;
}
