import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { Button } from '@x-nurse/ui';
import { api } from '../../api';
import { Shell } from '../auth';
import { useSession } from '../../session';
import { codeOf } from './session';

import { say } from '../../say';

const link = 'text-primary hover:underline';

function ProfessionalAside() {
  return (
    <p className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
      {say('The records your people choose to open,')}
      {' '}
      <span className="text-primary">{say('ready to read.')}</span>
    </p>
  );
}

/** The token travels in the fragment, never to a server log, and leaves the address at once. */
function useFragment(): string {
  const [token] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);
  return token;
}

/**
 * Accepting an invitation (021/FR-022, FR-023). Opening the link accepts nothing; the professional
 * presses the button, after the customer sign-in (032/FR-001).
 */
const invitationKey = 'xn-grant-invitation';
const invitationResultKey = 'xn-grant-invitation-result';

export function ProfessionalInvitationPage() {
  const fragment = useFragment();
  const { state } = useSession();
  const stored = sessionStorage.getItem(invitationKey);
  const token = fragment === '' ? stored : fragment;
  const [result, setResult] = useState<'idle' | 'sending' | 'accepted' | string>(() => {
    const saved = sessionStorage.getItem(invitationResultKey);
    if (saved === null || saved === '' || saved === 'sending') {
      return 'idle';
    }
    return saved;
  });
  const rememberResult = (next: 'idle' | 'sending' | 'accepted' | string) => {
    if (next === 'idle' || next === 'sending') {
      sessionStorage.removeItem(invitationResultKey);
    } else {
      sessionStorage.setItem(invitationResultKey, next);
    }
    setResult(next);
  };
  useEffect(() => {
    if (fragment !== '') {
      sessionStorage.setItem(invitationKey, fragment);
      sessionStorage.removeItem(invitationResultKey);
      setResult('idle');
    }
  }, [fragment]);
  if (state.status === 'checking') {
    return null;
  }
  if (state.status !== 'signed_in') {
    return <Navigate to="/entrar?retorno=%2Fprofissional%2Fconvite" replace />;
  }
  const accept = () => {
    rememberResult('sending');
    api.acceptGrant(state.session.accessToken, token ?? '').then(() => {
      rememberResult('accepted');
      sessionStorage.removeItem(invitationKey);
    }, (failure: unknown) => rememberResult(codeOf(failure)));
  };
  const problems: Record<string, string> = {
    not_approved: say('Your registration is not approved yet. The invitation still works: keep this page open, or open the link again after the approval.'),
    invalid_invitation: say('This invitation was used, replaced, or is older than 7 days. Ask the person for a new one.'),
    session_ended: say('Your session ended. Sign in again.'),
    not_found: say('Ask to change this customer account to a professional account, then open the invitation again.'),
  };
  const waiting = result === 'idle' || result === 'sending';
  return (
    <Shell aside={<ProfessionalAside />} title={say('Invitation from a person')} description={say('They want to open part of their nutrition records for you to read.')} footer={<Link to="/pacientes" className={link}>{say('Go to the patient list')}</Link>}>
      {waiting && token !== null ? (
        <>
          <p className="text-sm text-muted">{say('When you accept, they see your name and registration. You can read only after they confirm, and each read stays in their history.')}</p>
          <Button className="w-full" disabled={result === 'sending'} onClick={accept}>{say('Accept invitation')}</Button>
        </>
      ) : null}
      {waiting && token === null ? <p className="text-sm text-danger">{say('Open the invitation link again.')}</p> : null}
      {result === 'accepted' ? <p className="text-sm">{say('Invitation accepted. Now the person checks your registration and confirms. After that they appear in your list.')}</p> : null}
      {waiting || result === 'accepted' ? null : (
        <p role="alert" className="text-sm text-danger">{problems[result] ?? say('Could not accept. Try again.')}</p>
      )}
      {waiting || ['accepted', 'invalid_invitation', 'session_ended'].includes(result) ? null : (
        <Button variant="outline" className="w-full" onClick={accept}>{say('Try to accept again')}</Button>
      )}
    </Shell>
  );
}
