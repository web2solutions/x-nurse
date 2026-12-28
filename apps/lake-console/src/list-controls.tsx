import { Button, Input, Label } from '@x-nurse/ui';
import { copy } from './copy';
import ListPage, { type ListPageSlice } from './list-page';

export function ListPager<T>({
  slice, onPage,
}: {
  slice: ListPageSlice<T>;
  onPage: (page: number) => void;
}) {
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted">{ListPage.shownOf(slice.from, slice.to, slice.total)}</p>
      {slice.pages > 1 ? (
        <div className="flex gap-2">
          <Button
            variant="secondary"
            disabled={slice.page === 0}
            onClick={() => onPage(slice.page - 1)}
          >
            {copy.previousPage}
          </Button>
          <Button
            variant="secondary"
            disabled={slice.page + 1 >= slice.pages}
            onClick={() => onPage(slice.page + 1)}
          >
            {copy.nextPage}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function SearchField({
  id, label, value, onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function FilterButtons({
  label, value, options, onChange,
}: {
  label: string;
  value: string;
  options: ReadonlyArray<{ id: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            key={option.id}
            size="sm"
            variant={value === option.id ? 'default' : 'secondary'}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
