import type { ReactNode } from 'react';
import { Download, Filter, ScrollText } from 'lucide-react';
import {
  Badge, Button, Card, Input, PageHeader, Select, TBody, TD, TH, THead, TR, Table, TableEmpty,
} from '@x-nurse/ui';
import { audit } from '@x-nurse/fixtures';

/** A filter the current delivery cannot apply stays disabled with the reason on hover. */
function Soon({ reason, children }: { reason: string; children: ReactNode }) {
  return (
    <span title={`Disponível em breve: ${reason}`} className="inline-flex cursor-not-allowed">
      {children}
    </span>
  );
}

export function AuditPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Auditoria"
        description="Registro imutável de ações de operadores. Retenção: 5 anos."
        actions={(
          <Soon reason="a exportação do log">
            <Button variant="outline" disabled tabIndex={-1}><Download /> Exportar</Button>
          </Soon>
        )}
      />
      <div className="flex flex-wrap gap-2">
        <Soon reason="o filtro por período"><Input aria-label="De" type="date" defaultValue="2026-12-01" className="w-44" disabled tabIndex={-1} /></Soon>
        <Soon reason="o filtro por período"><Input aria-label="Até" type="date" defaultValue="2026-12-06" className="w-44" disabled tabIndex={-1} /></Soon>
        <Soon reason="o filtro por operador">
          <Select aria-label="Operador" className="w-48" defaultValue="" disabled tabIndex={-1}><option value="">Todos os operadores</option><option>Marta S.</option><option>João P.</option><option>Rita F.</option></Select>
        </Soon>
        <Soon reason="o filtro por ação">
          <Select aria-label="Ação" className="w-56" defaultValue="" disabled tabIndex={-1}><option value="">Todas as ações</option><option>Revelou campo de saúde</option><option>Publicou produto</option></Select>
        </Soon>
        <Soon reason="os filtros do log">
          <Button variant="secondary" disabled tabIndex={-1}><Filter /> Aplicar</Button>
        </Soon>
      </div>
      <Card>
        <Table>
          <THead><TR><TH>Quando</TH><TH>Operador</TH><TH>Papel</TH><TH>Ação</TH><TH>Alvo</TH><TH>Motivo</TH></TR></THead>
          <TBody>
            {audit.length === 0 ? (
              <TableEmpty colSpan={6} icon={<ScrollText />} title="Nenhum evento" description="Nenhuma ação de operador registrada ainda." />
            ) : audit.map((a) => (
              <TR key={a.id}>
                <TD className="whitespace-nowrap font-mono text-xs text-muted">{a.at}</TD>
                <TD>{a.operator}</TD>
                <TD><Badge variant="secondary">{a.role}</Badge></TD>
                <TD>{a.action.startsWith('Revelou') ? <span className="text-warning">{a.action}</span> : a.action}</TD>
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
