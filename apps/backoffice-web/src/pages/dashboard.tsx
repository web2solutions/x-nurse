import { Link } from 'react-router';
import { AlertTriangle, CheckCircle2, Package, UserPlus, Users, XCircle } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader, StatCard, TBody, TD, TH, THead, TR, Table, buttonVariants } from '@x-nurse/ui';
import { audit } from '@x-nurse/fixtures';

const bars = [38, 52, 47, 61, 58, 72, 66, 80, 77, 91, 86, 98, 104, 112];

export function DashboardPage() {
  const max = Math.max(...bars);
  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <PageHeader title="Painel" description="Últimos 14 dias · atualizado há 2 min" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Contas ativas" value="1.284" hint="+112 em 14 dias" icon={<Users />} />
        <StatCard label="Novos cadastros" value="112" hint="8 por dia em média" icon={<UserPlus />} tone="success" />
        <StatCard label="Produtos publicados" value="302" hint="4 rascunhos" icon={<Package />} tone="accent" />
        <StatCard label="Exclusões pendentes" value="3" hint="Prazo legal: 30 dias" icon={<AlertTriangle />} tone="danger" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Cadastros por dia</CardTitle></CardHeader>
          <CardContent>
            <div className="flex h-48 items-end gap-1.5" role="img" aria-label="Cadastros por dia, de 38 a 112, crescendo">
              {bars.map((b, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <div key={i} className="flex-1 rounded-t bg-primary/70 transition-colors hover:bg-primary" style={{ height: `${(b / max) * 100}%` }} title={`${b}`} />
              ))}
            </div>
            <div className="mt-2 flex justify-between font-mono text-[10px] text-subtle"><span>23/11</span><span>06/12</span></div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Jobs</CardTitle></CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            {[['Agenda de doses', 'ok', 'há 3 min'], ['Janela de confirmação', 'ok', 'há 3 min'], ['Validade e estoque baixo', 'ok', 'há 1 h'], ['Câmbio PTAX', 'fail', 'há 12 min'], ['Push', 'ok', 'há 1 min']].map(([n, s, t]) => (
              <div key={n} className="flex items-center gap-2">
                {s === 'ok' ? <CheckCircle2 className="size-4 text-success" aria-label="ok" /> : <XCircle className="size-4 text-danger" aria-label="falhou" />}
                <span className="flex-1">{n}</span><span className="text-xs text-subtle">{t}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle>Atividade recente</CardTitle><Link to="/auditoria" className={buttonVariants({ variant: 'link', size: 'sm' })}>Ver auditoria</Link></CardHeader>
        <Table>
          <THead><TR><TH>Quando</TH><TH>Operador</TH><TH>Ação</TH><TH>Alvo</TH></TR></THead>
          <TBody>{audit.slice(0, 4).map((a) => <TR key={a.id}><TD className="font-mono text-xs text-muted">{a.at}</TD><TD>{a.operator} <Badge variant="secondary">{a.role}</Badge></TD><TD>{a.action}</TD><TD className="text-muted">{a.target}</TD></TR>)}</TBody>
        </Table>
      </Card>
    </div>
  );
}
