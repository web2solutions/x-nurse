import { Download, Filter } from 'lucide-react';
import { Badge, Button, Card, Input, PageHeader, Select, TBody, TD, TH, THead, TR, Table } from '@x-nurse/ui';
import { audit } from '@x-nurse/fixtures';

export function AuditPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Auditoria" description="Registro imutável de ações de operadores. Retenção: 5 anos." actions={<Button variant="outline"><Download /> Exportar</Button>} />
      <div className="flex flex-wrap gap-2">
        <Input aria-label="De" type="date" defaultValue="2026-12-01" className="w-44" />
        <Input aria-label="Até" type="date" defaultValue="2026-12-06" className="w-44" />
        <Select aria-label="Operador" className="w-48" defaultValue=""><option value="">Todos os operadores</option><option>Marta S.</option><option>João P.</option><option>Rita F.</option></Select>
        <Select aria-label="Ação" className="w-56" defaultValue=""><option value="">Todas as ações</option><option>Revelou campo de saúde</option><option>Publicou produto</option></Select>
        <Button variant="secondary"><Filter /> Aplicar</Button>
      </div>
      <Card>
        <Table>
          <THead><TR><TH>Quando</TH><TH>Operador</TH><TH>Papel</TH><TH>Ação</TH><TH>Alvo</TH><TH>Motivo</TH></TR></THead>
          <TBody>
            {audit.map((a) => (
              <TR key={a.id}>
                <TD className="whitespace-nowrap font-mono text-xs text-muted">{a.at}</TD>
                <TD>{a.operator}</TD>
                <TD><Badge variant="secondary">{a.role}</Badge></TD>
                <TD>{a.action.startsWith('Revelou') ? <span className="text-accent">{a.action}</span> : a.action}</TD>
                <TD className="text-muted">{a.target}</TD>
                <TD className="text-muted">{a.reason ?? '—'}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  );
}
