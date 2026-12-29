import type { ReactNode } from 'react';
import { Dialog } from '../../parts.tsx';
import { useInvestigation } from './navigation.ts';

/** The same evidence grows from a side summary to a complete investigation. */
export default function Summary({
  title, children, onClose, context,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  context?: ReactNode;
  wide?: boolean;
}) {
  const investigation = useInvestigation();
  return (
    <Dialog
      title={title}
      onClose={onClose}
      presentation={investigation.mode}
      onExpand={investigation.target === null ? undefined : investigation.expand}
      onCollapse={investigation.collapse}
      context={context}
      wide
    >
      {children}
    </Dialog>
  );
}
