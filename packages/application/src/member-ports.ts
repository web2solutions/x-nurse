import type { MemberRole } from './ports';

/** Ports of the group's members and invitations (XNU-56, 001/FR-004, decision 0011). */

export type MemberRecord = {
  id: string;
  name: string;
  role: MemberRole;
  notes: string;
  active: boolean;
  /** The linked account's e-mail; null while the member has no account. */
  email: string | null;
};

export type NewInvitation = {
  id: string;
  memberId: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
};

export type AcceptOutcome = 'accepted' | 'invalid' | 'same_group' | 'account_has_data';

export interface MemberStore {
  members(groupId: string): Promise<MemberRecord[]>;
  member(groupId: string, id: string): Promise<MemberRecord | null>;
  insert(groupId: string, row: Omit<MemberRecord, 'email'>): Promise<void>;
  /** Saves name, role, notes, and active; the owner row keeps its role. */
  update(groupId: string, row: Omit<MemberRecord, 'email'>): Promise<void>;
  /** Stores the invitation and revokes any earlier open one for the same member. */
  invite(groupId: string, invitation: NewInvitation): Promise<void>;
}

/** Accepts across groups, since the token belongs to the inviting group (decision 0011). */
export interface InvitationAcceptor {
  accept(tokenHash: string, accountId: string, at: Date): Promise<AcceptOutcome>;
}
