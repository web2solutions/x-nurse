import { Button, Input, Label } from '@x-nurse/ui';
import { copy } from './copy';

export function canApproveFinding(finding: {
  state: string;
  out_of_range: boolean;
  confirmed: boolean;
  field: string;
  encyclopedia?: boolean;
  class?: string;
  reason: string;
  flag: string;
}): boolean {
  if (finding.state !== 'pending') {
    return false;
  }
  if (finding.out_of_range) {
    return false;
  }
  if (finding.confirmed && finding.field === 'glycemic_index') {
    return false;
  }
  if (finding.encyclopedia || finding.class === 'refuse') {
    return false;
  }
  if (finding.reason === 'encyclopedia' || finding.flag === 'encyclopedia') {
    return false;
  }
  return true;
}

export function BulkBar({
  count, region, approveLabel, rejectLabel, onApprove, onReject, onClear,
}: {
  count: number;
  region: string;
  approveLabel: string;
  rejectLabel: string;
  onApprove: () => void;
  onReject: () => void;
  onClear: () => void;
}) {
  if (count < 1) {
    return null;
  }
  return (
    <div role="region" aria-label={region} className="flex flex-wrap items-center gap-2">
      <p className="text-sm">{count} {copy.selectedCount}</p>
      <Button size="sm" onClick={onApprove}>{approveLabel}</Button>
      <Button size="sm" variant="destructive" onClick={onReject}>{rejectLabel}</Button>
      <Button size="sm" variant="secondary" onClick={onClear}>{copy.clearSelection}</Button>
    </div>
  );
}

export function mergeSelection(
  selected: string[],
  keys: string[],
  checked: boolean,
): string[] {
  if (checked) {
    return [...new Set([...selected, ...keys])];
  }
  return selected.filter((id) => !keys.includes(id));
}

export function toggleId(selected: string[], id: string, checked: boolean): string[] {
  if (checked) {
    return [...selected, id];
  }
  return selected.filter((item) => item !== id);
}

export function RowCheckbox({
  id, label, checked, onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Label htmlFor={id} className="flex items-center gap-2 font-normal">
      <Input
        id={id}
        type="checkbox"
        className="h-4 w-4 min-w-0"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="sr-only">{label}</span>
    </Label>
  );
}
