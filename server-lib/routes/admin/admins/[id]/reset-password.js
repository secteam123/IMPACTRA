import {
  appendAuditLog,
  generateRandomStrongPassword,
  getStore,
  hashPassword,
  jsonResponse,
  requireSuperAdmin,
  sanitizeAdminRecord,
  saveStore,
} from '../../../../_store.js';

export async function POST(request) {
  const auth = requireSuperAdmin(request);
  if (!auth.ok) return auth.errorResponse;

  let id = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    id = decodeURIComponent(segments[segments.length - 2] || '').trim();
  } catch {
    id = '';
  }

  if (!id || id === 'super_admin') {
    return jsonResponse(
      { error: 'FORBIDDEN', message: 'Cannot reset Super Admin password from this panel.' },
      { status: 403 },
    );
  }

  const store = getStore();
  const target = store.admins[id];
  if (!target) {
    return jsonResponse({ error: 'NOT_FOUND', message: 'Admin account not found.' }, { status: 404 });
  }
  if (target.role === 'super_admin') {
    return jsonResponse({ error: 'FORBIDDEN', message: 'Super Admin accounts are protected.' }, { status: 403 });
  }

  const plainPassword = generateRandomStrongPassword(14);
  const { salt, hash } = hashPassword(plainPassword);
  target.passwordSalt = salt;
  target.passwordHash = hash;
  target.tokenVersion = Number(target.tokenVersion || 1) + 1;
  target.updatedAt = new Date().toISOString();
  store.admins[id] = target;

  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'admin.password_reset',
    targetType: 'admin',
    targetId: id,
    targetLabel: target.username,
    details: `Reset password and invalidated previous sessions for ${target.username}.`,
  });
  saveStore();

  return jsonResponse({
    ok: true,
    admin: sanitizeAdminRecord(target),
    credentials: {
      username: target.username,
      password: plainPassword,
    },
    notice: 'Save this new password now — previous sessions have been logged out and it will not be shown again.',
  });
}
