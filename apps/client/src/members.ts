import { acceptInvitation, changeMemberResource } from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export const memberScreen = 'members' as const;

type SavedLink = { invitationId: string; memberId: string; accountId: string };

export async function acceptMemberInvite(
  invitation: { id: string; status: string },
  member: { memberId: string; accountId: string },
  locale: Locale,
): Promise<{ screen: typeof memberScreen; linked: SavedLink | null; code: string | null }> {
  const saved: SavedLink[] = [];
  const result = await acceptInvitation(invitation, member, async (row) => {
    saved.push(row);
  }, locale);
  if (result.status === 'rejected') {
    return { screen: memberScreen, linked: null, code: result.error.code };
  }
  return { screen: memberScreen, linked: saved[0] ?? null, code: null };
}

export async function readOwnInventory(
  actorId: string,
  ownerId: string,
  resourceId: string,
  locale: Locale,
): Promise<{ visible: boolean; code: string | null }> {
  const result = await changeMemberResource(
    {
      actorId, ownerId, kind: 'dose', resourceId,
    },
    async () => undefined,
    locale,
  );
  if (result.status === 'rejected') {
    return { visible: false, code: result.error.code };
  }
  return { visible: true, code: null };
}
