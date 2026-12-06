import { Link } from 'react-router';
import { Plus, Search, Upload } from 'lucide-react';
import { Badge, Button, Card, Input, PageHeader, Select, TBody, TD, TH, THead, TR, Table } from '@x-nurse/ui';
import { categoryName, products } from '@x-nurse/fixtures';

export const productStatus = { published: ['success', 'Publicado'], draft: ['warning', 'Rascunho'], archived: ['secondary', 'Arquivado'] } as const;

export function CatalogPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Catálogo"
        description="302 produtos · 226 peptídeos · 76 suplementos · importados do x-synth"
        actions={<><Button variant="outline"><Upload /> Importar do x-synth</Button><Button><Plus /> Novo produto</Button></>}
      />
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
          <Input aria-label="Buscar produtos" placeholder="Nome, sinônimo ou slug" className="pl-9" />
        </div>
        <Select aria-label="Tipo" className="w-40" defaultValue=""><option value="">Todos os tipos</option><option>Peptídeo</option><option>Suplemento</option></Select>
        <Select aria-label="Status" className="w-40" defaultValue=""><option value="">Todos os status</option><option>Publicado</option><option>Rascunho</option><option>Arquivado</option></Select>
      </div>
      <Card>
        <Table>
          <THead><TR><TH>Produto</TH><TH>Tipo</TH><TH>Categoria</TH><TH>Evidência</TH><TH>Status</TH><TH>Atualizado</TH></TR></THead>
          <TBody>
            {products.map((p) => {
              const [v, l] = productStatus[p.status];
              return (
                <TR key={p.slug}>
                  <TD><Link to={`/catalogo/${p.slug}`} className="font-medium hover:text-primary">{p.name}</Link><p className="font-mono text-xs text-subtle">/{p.slug}</p></TD>
                  <TD>{p.type === 'peptide' ? 'Peptídeo' : 'Suplemento'}</TD>
                  <TD className="text-muted">{categoryName(p.category)}</TD>
                  <TD><Badge variant="outline">{p.evidenceGrade}</Badge></TD>
                  <TD><Badge variant={v}>{l}</Badge></TD>
                  <TD className="tabular-nums text-muted">{p.updatedAt.split('-').reverse().join('/')}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </Card>
    </div>
  );
}
