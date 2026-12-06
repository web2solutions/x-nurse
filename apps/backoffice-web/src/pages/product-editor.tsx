import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ExternalLink, History, Save, Send } from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader, Select, Tabs, Textarea,
} from '@x-nurse/ui';
import { categories, findProduct, products } from '@x-nurse/fixtures';
import { productStatus } from './catalog';

type Tab = 'identity' | 'usage' | 'texts' | 'molecule';

export function ProductEditorPage() {
  const { slug = '' } = useParams();
  const p = findProduct(slug) ?? products[0]!;
  const [tab, setTab] = useState<Tab>('identity');
  const [lang, setLang] = useState<'pt' | 'en'>('pt');
  const [v, l] = productStatus[p.status];
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Link to="/catalogo" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"><ArrowLeft className="size-4" aria-hidden />Catálogo</Link>
      <PageHeader
        title={p.name}
        description={`/${p.slug} · origem: x-synth · atualizado em ${p.updatedAt.split('-').reverse().join('/')}`}
        actions={(
          <>
            <Badge variant={v} className="self-center">{l}</Badge>
            <Button variant="outline"><ExternalLink /> Ver no site</Button>
            <Button variant="secondary"><Save /> Salvar rascunho</Button>
            <Button><Send /> Publicar</Button>
          </>
        )}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card>
          <div className="px-5 pt-3">
            <Tabs<Tab> label="Seções do produto" value={tab} onChange={setTab} tabs={[{ id: 'identity', label: 'Identidade' }, { id: 'usage', label: 'Dados de uso' }, { id: 'texts', label: 'Textos EN/PT' }, { id: 'molecule', label: 'Molécula' }]} />
          </div>
          <CardContent className="pt-6">
            {tab === 'identity' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome">{(id) => <Input id={id} defaultValue={p.name} />}</Field>
                <Field label="Slug" hint="Slugs anteriores redirecionam (301).">{(id) => <Input id={id} defaultValue={p.slug} className="font-mono" />}</Field>
                <Field label="Tipo">{(id) => <Select id={id} defaultValue={p.type}><option value="peptide">Peptídeo</option><option value="supplement">Suplemento</option></Select>}</Field>
                <Field label="Categoria">{(id) => <Select id={id} defaultValue={p.category}>{categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select>}</Field>
                <Field label="Sinônimos" hint="Separados por vírgula.">{(id) => <Input id={id} defaultValue={p.synonyms.join(', ')} />}</Field>
                <Field label="Classe">{(id) => <Input id={id} defaultValue={p.peptideClass} />}</Field>
                <Field label="Nota de evidência">{(id) => <Select id={id} defaultValue={p.evidenceGrade}>{['A', 'B', 'C', 'D'].map((g) => <option key={g}>{g}</option>)}</Select>}</Field>
                <Field label="Nota de segurança">{(id) => <Select id={id} defaultValue={p.safetyGrade}>{['A', 'B', 'C', 'D'].map((g) => <option key={g}>{g}</option>)}</Select>}</Field>
                <div className="sm:col-span-2"><Field label="Situação regulatória">{(id) => <Input id={id} defaultValue={p.regulatoryStatus} />}</Field></div>
              </div>
            ) : null}
            {tab === 'usage' ? (
              <div className="grid gap-4 sm:grid-cols-3">
                {[['Meia-vida', p.halfLife], ['Apresentação', p.vialSize], ['Dose usual', p.commonDose], ['Frequência', p.frequency], ['Via', p.route], ['Armazenamento', p.storage], ['Validade reconstituído', p.reconstitutedShelfLife], ['Validade mín. (dias)', '21'], ['Validade máx. (dias)', '28']].map(([label, value]) => (
                  <Field key={label} label={label!}>{(id) => <Input id={id} defaultValue={value} />}</Field>
                ))}
                <div className="sm:col-span-3"><Field label="Base da validade">{(id) => <Select id={id}><option>Testada</option><option>Rótulo</option><option>Ficha técnica</option><option>Estimativa</option></Select>}</Field></div>
              </div>
            ) : null}
            {tab === 'texts' ? (
              <div className="space-y-4">
                <div className="inline-flex rounded-lg border border-border p-0.5 text-sm" role="group" aria-label="Idioma do texto">
                  {(['pt', 'en'] as const).map((x) => <button key={x} type="button" aria-pressed={lang === x} onClick={() => setLang(x)} className={lang === x ? 'rounded-md bg-elevated px-3 py-1 font-medium' : 'px-3 py-1 text-muted'}>{x.toUpperCase()}</button>)}
                </div>
                <Field label="Resumo">{(id) => <Textarea id={id} defaultValue={lang === 'pt' ? p.summary : ''} placeholder="Summary in English" />}</Field>
                <Field label="Mecanismo">{(id) => <Textarea id={id} defaultValue={lang === 'pt' ? p.mechanism : ''} placeholder="Mechanism in English" />}</Field>
                <Field label="Riscos" hint="Markdown simples. HTML é sanitizado ao salvar.">{(id) => <Textarea id={id} className="min-h-32" />}</Field>
              </div>
            ) : null}
            {tab === 'molecule' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Fórmula">{(id) => <Input id={id} defaultValue={p.formula} className="font-mono" />}</Field>
                <Field label="Massa molar">{(id) => <Input id={id} defaultValue={p.molarMass} className="font-mono" />}</Field>
                <Field label="PubChem CID">{(id) => <Input id={id} placeholder="ex.: 9941957" className="font-mono" />}</Field>
                <Field label="Sequência de aminoácidos">{(id) => <Input id={id} placeholder="GEPPPGKPADDAGLV" className="font-mono" />}</Field>
              </div>
            ) : null}
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Publicação</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted">Status</span><Badge variant={v}>{l}</Badge></div>
              <div className="flex justify-between"><span className="text-muted">Textos PT</span><Badge variant="success">Completo</Badge></div>
              <div className="flex justify-between"><span className="text-muted">Textos EN</span><Badge variant="warning">3 campos vazios</Badge></div>
              <div className="flex justify-between"><span className="text-muted">Revisado em</span><span>04/12/2026</span></div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><History className="size-4" aria-hidden />Histórico</CardTitle></CardHeader>
            <CardContent>
              <ol className="space-y-3 border-l border-border pl-4 text-sm">
                {[['João P.', 'Publicou', '06/12 13:40'], ['João P.', 'Editou textos EN', '06/12 13:31'], ['Importação', 'Criou a partir do x-synth', '01/12 09:00']].map(([who, what, when]) => (
                  <li key={when} className="relative before:absolute before:-left-[21px] before:top-1.5 before:size-2 before:rounded-full before:bg-primary">
                    <p>{what}</p><p className="text-xs text-subtle">{who} · {when}</p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
