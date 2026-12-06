import { Badge } from '@x-nurse/ui';
import type { DoseItem } from '@x-nurse/fixtures';

const map = {
  done: ['success', 'Feita'], skipped: ['secondary', 'Pulada'], late: ['warning', 'Atrasada'], pending: ['outline', 'Pendente'],
} as const;

export function DoseStatus({ status }: { status: DoseItem['status'] }) {
  const [variant, label] = map[status];
  return <Badge variant={variant}>{label}</Badge>;
}
