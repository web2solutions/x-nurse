import {
  useCallback, useEffect, useState, type FormEvent,
} from 'react';
import {
  Button, Field, Input, PageHeader, Panel, Select,
} from '@x-nurse/ui';
import type { HarmControlContext, StackSummary } from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';

/** The operator marks a control stack and stores a harm-control context. The committed
 * records and sources come from the seed, and this page adds to them. */
export function HarmControlAdminPage() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [stacks, setStacks] = useState<StackSummary[]>([]);
  const [contexts, setContexts] = useState<HarmControlContext[]>([]);
  const [productSlug, setProductSlug] = useState('');
  const [collateral, setCollateral] = useState('');
  const [cycle, setCycle] = useState('');
  const [complaint, setComplaint] = useState('');
  const [sex, setSex] = useState('');
  const [mitigation, setMitigation] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    const [nextStacks, nextContexts] = await Promise.all([
      api.publicStacks(),
      api.adminHarmControl(session.token),
    ]);
    setStacks(nextStacks);
    setContexts(nextContexts);
  }, [session]);

  useEffect(() => {
    void load().catch(() => setError(t('Não foi possível ler.', 'Could not read.')));
  }, [load, t]);

  const mark = async (stack: StackSummary) => {
    if (!session) return;
    const action = stack.controlStack ? t('Tirar marca?', 'Remove mark?') : t('Marcar controle?', 'Mark control?');
    if (!await confirmWrite(action, stack.name)) return;
    try {
      await api.adminMarkStackControl(session.token, stack.slug, !stack.controlStack);
      setError(null);
      await load();
    } catch {
      setError(t('Não foi possível salvar. Tente de novo.', 'Could not save. Try again.'));
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!session) return;
    if (!await confirmWrite(t('Gravar contexto?', 'Save context?'), `${productSlug} · ${collateral}`)) return;
    try {
      await api.adminAddHarmControl(session.token, {
        productSlug,
        collateral,
        cycle: cycle === '' ? null : cycle,
        complaint: complaint === '' ? null : complaint,
        sex: sex === 'female' || sex === 'male' ? sex : null,
        mitigation: mitigation === '' ? null : mitigation,
      });
      setProductSlug('');
      setCollateral('');
      setCycle('');
      setComplaint('');
      setSex('');
      setMitigation('');
      setError(null);
      await load();
    } catch {
      setError(t(
        'Revise o item, o colateral e o contexto.',
        'Review the item, the collateral, and the context.',
      ));
    }
  };

  return (
    <>
      {writeDialog}
      <PageHeader
        title={t('Controle de danos', 'Harm control')}
        description={t(
          'Marque um stack de controle e grave um contexto. Nada entra sem essa gravação.',
          'Mark a control stack and store a context. Nothing enters without that record.',
        )}
      />
      {error ? <p className="mb-4 text-sm text-danger">{error}</p> : null}
      <Panel className="mb-6">
        <h2 className="text-lg font-semibold">{t('Stacks', 'Stacks')}</h2>
        <ul className="mt-3 grid gap-2">
          {stacks.map((stack) => (
            <li key={stack.slug} className="flex flex-wrap items-center justify-between gap-2">
              <span>{stack.name}</span>
              <Button
                type="button"
                variant="outline"
                onClick={() => { void mark(stack); }}
              >
                {stack.controlStack
                  ? t('Tirar marca', 'Remove mark')
                  : t('Marcar controle', 'Mark control')}
              </Button>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel>
        <h2 className="text-lg font-semibold">{t('Contextos gravados', 'Stored contexts')}</h2>
        <form className="mt-3 grid gap-3" onSubmit={(event) => { void add(event); }}>
          <Field label={t('Item', 'Item')}>
            {(id) => (
              <Input
                id={id}
                value={productSlug}
                onChange={(event) => setProductSlug(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Colateral', 'Collateral')}>
            {(id) => (
              <Input
                id={id}
                value={collateral}
                onChange={(event) => setCollateral(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Ciclo', 'Cycle')}>
            {(id) => (
              <Input id={id} value={cycle} onChange={(event) => setCycle(event.target.value)} />
            )}
          </Field>
          <Field label={t('Queixa', 'Complaint')}>
            {(id) => (
              <Input
                id={id}
                value={complaint}
                onChange={(event) => setComplaint(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Sexo', 'Sex')}>
            {(id) => (
              <Select id={id} value={sex} onChange={(event) => setSex(event.target.value)}>
                <option value="">{t('Sem sexo gravado', 'No stored sex')}</option>
                <option value="female">{t('Feminino', 'Female')}</option>
                <option value="male">{t('Masculino', 'Male')}</option>
              </Select>
            )}
          </Field>
          <Field label={t('Mitigação', 'Mitigation')}>
            {(id) => (
              <Input
                id={id}
                value={mitigation}
                onChange={(event) => setMitigation(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit">{t('Gravar contexto', 'Store context')}</Button>
        </form>
        <ul className="mt-4 grid gap-2 text-sm">
          {contexts.map((row) => (
            <li key={row.id}>
              {row.productSlug}
              {' · '}
              {row.collateral}
              {row.mitigation
                ? ` · ${row.mitigation}`
                : ` · ${t('Sem mitigação gravada.', 'No stored mitigation.')}`}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
