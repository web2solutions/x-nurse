import { Button, Field, Input } from '@x-nurse/ui';
import type { Product } from '@x-nurse/contracts';

type Translate = (pt: string, en: string) => string;

export type PrepRow = { vial: string; ml: string; concentration: string };

export type SyringeFields = {
  vial: string;
  ml: string;
  concentration: string;
  units: string;
  targetMcg: string;
};

function cell(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return '';
}

export function prepRowsOf(product: Product | null): PrepRow[] {
  const rows = product?.guide?.reconstitution ?? [];
  if (rows.length === 0) return [{ vial: '', ml: '', concentration: '' }];
  return rows.map((row) => ({
    vial: cell(row.vial),
    ml: cell(row.ml),
    concentration: cell(row.concentration),
  }));
}

export function syringeOf(product: Product | null): SyringeFields {
  const syringe = product?.guide?.syringe;
  return {
    vial: cell(syringe?.vial),
    ml: cell(syringe?.ml),
    concentration: cell(syringe?.concentration),
    units: cell(syringe?.units),
    targetMcg: cell(syringe?.targetMcg),
  };
}

function filled(row: PrepRow): boolean {
  return row.vial.trim() !== '' || row.ml.trim() !== '' || row.concentration.trim() !== '';
}

/** Reconstitution rows and the syringe example the member uses after the vial enters stock. */
export function PeptidePrepFields({
  rows, syringe, onRows, onSyringe, t,
}: {
  rows: PrepRow[];
  syringe: SyringeFields;
  onRows: (rows: PrepRow[]) => void;
  onSyringe: (syringe: SyringeFields) => void;
  t: Translate;
}) {
  const change = (index: number, key: keyof PrepRow, value: string) => {
    onRows(rows.map((row, current) => (current === index ? { ...row, [key]: value } : row)));
  };
  return (
    <div className="space-y-4 sm:col-span-3" data-testid="peptide-prep-fields">
      <p className="text-sm font-medium">{t('Reconstituição do frasco', 'Vial reconstitution')}</p>
      {rows.map((row, index) => (
        <div key={`prep-${String(index)}`} className="grid gap-3 sm:grid-cols-3">
          <Field label={t('Frasco', 'Vial')}>
            {(id) => (
              <Input
                id={id}
                name={`reconstitution-${String(index)}-vial`}
                value={row.vial}
                onChange={(event) => change(index, 'vial', event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Diluente (ml)', 'Diluent (ml)')}>
            {(id) => (
              <Input
                id={id}
                name={`reconstitution-${String(index)}-ml`}
                value={row.ml}
                onChange={(event) => change(index, 'ml', event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Concentração', 'Concentration')}>
            {(id) => (
              <Input
                id={id}
                name={`reconstitution-${String(index)}-concentration`}
                value={row.concentration}
                onChange={(event) => change(index, 'concentration', event.target.value)}
              />
            )}
          </Field>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => onRows([...rows, { vial: '', ml: '', concentration: '' }])}
      >
        {t('Adicionar linha de reconstituição', 'Add reconstitution row')}
      </Button>
      <p className="text-sm font-medium">{t('Seringa da dose de exemplo', 'Example-dose syringe')}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Frasco da seringa', 'Syringe vial')}>
          {(id) => (
            <Input
              id={id}
              name="syringe-vial"
              value={syringe.vial}
              onChange={(event) => onSyringe({ ...syringe, vial: event.target.value })}
            />
          )}
        </Field>
        <Field label={t('Volume (ml)', 'Volume (ml)')}>
          {(id) => (
            <Input
              id={id}
              name="syringe-ml"
              value={syringe.ml}
              onChange={(event) => onSyringe({ ...syringe, ml: event.target.value })}
            />
          )}
        </Field>
        <Field label={t('Unidades', 'Units')}>
          {(id) => (
            <Input
              id={id}
              name="syringe-units"
              value={syringe.units}
              onChange={(event) => onSyringe({ ...syringe, units: event.target.value })}
            />
          )}
        </Field>
        <Field label={t('Concentração da seringa', 'Syringe concentration')}>
          {(id) => (
            <Input
              id={id}
              name="syringe-concentration"
              value={syringe.concentration}
              onChange={(event) => onSyringe({ ...syringe, concentration: event.target.value })}
            />
          )}
        </Field>
        <Field label={t('Dose de exemplo (mcg)', 'Example dose (mcg)')}>
          {(id) => (
            <Input
              id={id}
              name="syringe-target"
              value={syringe.targetMcg}
              onChange={(event) => onSyringe({ ...syringe, targetMcg: event.target.value })}
            />
          )}
        </Field>
      </div>
    </div>
  );
}

export function reconstitutionPayload(rows: PrepRow[]): PrepRow[] {
  return rows.filter(filled).map((row) => ({
    vial: row.vial.trim(),
    ml: row.ml.trim(),
    concentration: row.concentration.trim(),
  }));
}

export function syringePayload(syringe: SyringeFields): SyringeFields | null {
  const next = {
    vial: syringe.vial.trim(),
    ml: syringe.ml.trim(),
    concentration: syringe.concentration.trim(),
    units: syringe.units.trim(),
    targetMcg: syringe.targetMcg.trim(),
  };
  if (Object.values(next).every((value) => value === '')) return null;
  return next;
}
