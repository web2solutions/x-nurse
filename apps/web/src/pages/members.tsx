import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader,
} from '@x-nurse/ui';
import { ApiFailure, type Member, type MemberInput } from '@x-nurse/contracts';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { say, spoken } from '../say';

const roleLabels: Record<Member['role'], string> = spoken({
  owner: 'Dono',
  dependent: 'Dependente',
  partner: 'Parceiro(a)',
  child: 'Filho(a)',
});

const failure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'validation_failed') return say('Revise o nome (até 80 caracteres) e as notas (até 500).');
  if (code === 'owner_only') return say('Somente o dono do grupo gerencia os membros.');
  if (code === 'not_invitable') return say('Este membro já tem conta ou está inativo.');
  if (code === 'unauthorized') return say('Sua sessão terminou. Entre de novo.');
  return say('Não foi possível concluir. Tente de novo.');
};

/** The group's members and the single-use invitation (001/FR-004, decision 0011). */
export function MembersPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [link, setLink] = useState<{ member: string; url: string } | null>(null);
  const [editing, setEditing] = useState<Member | null>(null);

  const load = useCallback(() => api.members(token).then(setMembers), [token]);

  useEffect(() => {
    let current = true;
    api.members(token).then((list) => { if (current) setMembers(list); }, (problem: unknown) => {
      if (current) setError(failure(problem));
    });
    return () => { current = false; };
  }, [token]);

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(null);
    setNotice(null);
    const input: MemberInput = {
      name: String(data.get('name') ?? ''),
      role: String(data.get('role') ?? 'dependent') as MemberInput['role'],
      notes: String(data.get('notes') ?? ''),
    };
    api.addMember(token, input).then(async () => {
      form.reset();
      setNotice(say('Membro adicionado.'));
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const role = editing.role === 'owner'
      ? 'dependent'
      : String(data.get('role') ?? editing.role) as MemberInput['role'];
    setError(null);
    setNotice(null);
    api.saveMember(token, editing.id, {
      name: String(data.get('name') ?? ''),
      role,
      notes: String(data.get('notes') ?? ''),
      active: editing.role === 'owner' ? true : data.get('active') === 'on',
    }).then(async () => {
      setEditing(null);
      setNotice(say('Membro atualizado.'));
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const invite = (member: Member) => {
    setError(null);
    setNotice(null);
    api.inviteMember(token, member.id).then((invitation) => {
      setLink({ member: member.name, url: `${window.location.origin}${import.meta.env.BASE_URL}${'convite/'}${invitation.token}` });
    }, (problem: unknown) => setError(failure(problem)));
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={say('Grupo e membros')} description={say('Quem faz parte do grupo e quem tem conta própria.')} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}
      {link ? (
        <Card>
          <CardHeader><CardTitle>{say('Convite para')} {link.member}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="text-subtle">{say('Envie este link. Ele vale por 7 dias e funciona uma única vez.')}</p>
            <Field label={say('Link do convite')}>{(id) => <Input id={id} readOnly value={link.url} onFocus={(event) => event.currentTarget.select()} />}</Field>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>{say('Membros')}</CardTitle></CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {(members ?? []).map((member) => (
              <li key={member.id} data-testid="member-row" className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {member.name}
                    <Badge variant="secondary">{roleLabels[member.role]}</Badge>
                    {member.active ? null : <Badge variant="secondary">{say('Inativo')}</Badge>}
                  </p>
                  <p className="text-xs text-muted">{member.email ?? say('Sem conta')}{member.notes ? ` · ${member.notes}` : ''}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditing(member)} aria-label={`${say('Editar ')}${member.name}`}>{say('Editar')}</Button>
                  {member.role !== 'owner' && member.email === null && member.active ? (
                    <Button size="sm" variant="outline" onClick={() => invite(member)} aria-label={`${say('Convidar ')}${member.name}`}>{say('Convidar')}</Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('Adicionar membro')}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={add} className="space-y-4">
            <Field label={say('Nome')}>{(id) => <Input id={id} name="name" maxLength={80} required />}</Field>
            <Field label={say('Papel')}>{(id) => (
              <Choice id={id} name="role" required defaultValue="">
                <option value=""> </option>
                <option value="dependent">{say('Dependente')}</option>
                <option value="partner">{say('Parceiro(a)')}</option>
                <option value="child">{say('Filho(a)')}</option>
              </Choice>
            )}
            </Field>
            <Field label={say('Notas')}>{(id) => <Input id={id} name="notes" maxLength={500} />}</Field>
            <Button type="submit">{say('Adicionar membro')}</Button>
          </form>
        </CardContent>
      </Card>
      {editing ? (
        <Card>
          <CardHeader><CardTitle>{`${say('Editar ')}${editing.name}`}</CardTitle></CardHeader>
          <CardContent>
            <form key={editing.id} onSubmit={save} className="space-y-4">
              <Field label={say('Nome')}>{(id) => <Input id={id} name="name" maxLength={80} required defaultValue={editing.name} />}</Field>
              {editing.role === 'owner' ? (
                <p className="text-sm text-subtle">{say('O papel de dono não muda neste formulário.')}</p>
              ) : (
                <Field label={say('Papel')}>{(id) => (
                  <Choice id={id} name="role" defaultValue={editing.role}>
                    <option value="dependent">{say('Dependente')}</option>
                    <option value="partner">{say('Parceiro(a)')}</option>
                    <option value="child">{say('Filho(a)')}</option>
                  </Choice>
                )}
                </Field>
              )}
              <Field label={say('Notas')}>{(id) => <Input id={id} name="notes" maxLength={500} defaultValue={editing.notes} />}</Field>
              {editing.role === 'owner' ? null : (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="active" defaultChecked={editing.active} className="size-4" />
                  {say('Ativo')}
                </label>
              )}
              <div className="flex gap-2">
                <Button type="submit">{say('Salvar membro')}</Button>
                <Button type="button" variant="ghost" onClick={() => setEditing(null)}>{say('Cancelar')}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
