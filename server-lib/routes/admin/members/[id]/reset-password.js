import {
  appendAuditLog,
  generateRandomStrongPassword,
  getStore,
  hashPassword,
  jsonResponse,
  requireAdminPermission,
  saveStore,
} from '../../../../_store.js';

export async function POST(request) {
  const auth = requireAdminPermission(request, 'password_reset');
  if (!auth.ok) return auth.errorResponse;

  let memberId = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    memberId = decodeURIComponent(segments[segments.length - 2] || '').trim();
  } catch {
    memberId = '';
  }

  const store = getStore();
  const member = store.members[memberId];
  if (!member) {
    return jsonResponse({ error: 'MEMBER_NOT_FOUND', message: 'Member not found.' }, { status: 404 });
  }

  const tempPassword = generateRandomStrongPassword(12);
  const { salt, hash } = hashPassword(tempPassword);
  member.passwordSalt = salt;
  member.passwordHash = hash;
  member.tokenVersion = Number(member.tokenVersion || 1) + 1;
  member.passwordResetAt = new Date().toISOString();
  store.members[memberId] = member;

  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'member.password_reset',
    targetType: 'member',
    targetId: memberId,
    targetLabel: member.username || member.email,
    details: `Generated temporary password and invalidated existing sessions for ${member.username || member.email}.`,
  });
  saveStore();

  return jsonResponse({
    ok: true,
    memberId: member.id,
    username: member.username,
    email: member.email,
    temporaryPassword: tempPassword,
    notice: 'Share this temporary password securely with the user — it will not be shown again.',
  });
}
