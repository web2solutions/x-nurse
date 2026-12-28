'use client';

import type { AnchorHTMLAttributes, MouseEvent, Ref } from 'react';
import { selects } from '../lib/address';

type PageLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  ref?: Ref<HTMLAnchorElement>;
};

/** The visitor asked for a new tab, a new window, or a file. */
const isPlainClick = (event: MouseEvent<HTMLAnchorElement>): boolean => (
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
  && !['_blank', '_top'].includes(event.currentTarget.target)
);

/**
 * A link between public pages (039/FR-001). Every page is a file, so a link to another page is a
 * plain anchor. A link to another selection of the same list changes only the address.
 */
export default function PageLink({ onClick, ...props }: PageLinkProps) {
  return (
    <a
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented && isPlainClick(event) && selects(props.href)) {
          event.preventDefault();
        }
      }}
    />
  );
}
