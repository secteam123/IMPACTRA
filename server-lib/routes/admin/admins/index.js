import crypto from 'node:crypto';
import {
  ADMIN_PERMISSIONS,
  EMAIL_RE,
  USERNAME_RE,
  appendAuditLog,
  getStore,
  hashPassword,
  isReservedAdminUsername,
  jsonResponse,
  parseJsonBody,
  requireSuperAdmin,
  sanitizeAdminRecord,
  sanitizePermissions,
  saveStore,
} from '../../../_store.js';

const ROLE_PERMISSION_MAP = {
  receipt_officer: { label: 'Receipt Officer', permissions: ['receipts', 'users_view'] },
  task_manager: { label: 'Task Manager', permissions: ['tasks', 'users_view'] },
  support_agent: { label: 'Support Agent', permissions: ['password_reset', 'users_view'] },
  payout_officer: { label: 'Payout Officer', permissions: ['withdrawals', 'users_view'] },
  full_ops: {
    label: 'Full Ops',
    permissions: ['password_reset', 'receipts', 'tasks', 'users_view', 'users_manage', 'withdrawals'],
  },
};

export async function GET(request) {
  const auth = requireSuperAdmin(request);
  if (!auth.ok) return auth.errorResponse;

  const store = getStore();
  const list = Object.values(store.admins || {})
    .filter(Boolean)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map(sanitizeAdminRecord);

  return jsonResponse({
    admins: list,
    availablePermissions: ADMIN_PERMISSIONS,
  });
}

export async function POST(request) {
  const auth = requireSuperAdmin(request);
  if (!auth.ok) return auth.errorResponse;

  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return jsonResponse({ error: 'INVALID_BODY', message: 'Invalid JSON request body.' }, { status: 400 });
  }

  const body = parsed.data;
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const roleKey = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
  const roleSpec = ROLE_PERMISSION_MAP[roleKey] || null;
  const permissions = roleSpec ? sanitizePermissions(roleSpec.permissions) : sanitizePermissions(body.permissions);
  const label = roleSpec
    ? roleSpec.label
    : typeof body.label === 'string'
      ? body.label.trim().slice(0, 80)
      : '';

  if (!USERNAME_RE.test(username)) {
    return jsonResponse(
      {
        error: 'INVALID_USERNAME',
        message: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
      },
      { status: 400 },
    );
  }
  if (!EMAIL_RE.test(email)) {
    return jsonResponse({ error: 'INVALID_EMAIL', message: 'Enter a valid email address.' }, { status: 400 });
  }
  if (password.length < 6 || password.length > 128) {
    return jsonResponse(
      { error: 'WEAK_PASSWORD', message: 'Password must be between 6 and 128 characters.' },
      { status: 400 },
    );
  }
  if (permissions.length === 0) {
    return jsonResponse(
      { error: 'ROLE_REQUIRED', message: 'Select a valid role for this admin.' },
      { status: 400 },
    );
  }

  const store = getStore();
  if (isReservedAdminUsername(username)) {
    return jsonResponse(
      { error: 'USERNAME_TAKEN', message: 'This username is already in use.' },
      { status: 409 },
    );
  }
  const memberUsesUsername = Object.values(store.members || {}).some(
    (m) => m && m.username && String(m.username).toLowerCase() === username,
  );
  if (memberUsesUsername) {
    return jsonResponse(
      { error: 'USERNAME_TAKEN', message: 'A member account already uses this username.' },
      { status: 409 },
    );
  }
  const emailExists = Object.values(store.admins || {}).some(
    (a) => a && a.email && String(a.email).toLowerCase() === email,
  );
  if (emailExists) {
    return jsonResponse({ error: 'EMAIL_EXISTS', message: 'Another admin already uses this email.' }, { status: 409 });
  }

  const { salt, hash } = hashPassword(password);
  const now = new Date().toISOString();
  const id = `adm_${crypto.randomBytes(6).toString('hex')}`;

  const adminRecord = {
    id,
    username,
    label,
    email,
    phone: null,
    passwordSalt: salt,
    passwordHash: hash,
    role: 'sub_admin',
    permissions,
    isActive: true,
    tokenVersion: 1,
    lastLoginAt: null,
    createdBy: auth.admin.username || 'super_admin',
    createdAt: now,
    updatedAt: now,
  };

  store.admins[id] = adminRecord;
  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'admin.created',
    targetType: 'admin',
    targetId: id,
    targetLabel: username,
    details: `Created sub-admin ${username}${label ? ` (${label})` : ''} with roles: ${permissions.join(', ')}.`,
  });
  saveStore();

  return jsonResponse(
    {
      ok: true,
      admin: sanitizeAdminRecord(adminRecord),
    },
    { status: 201 },
  );
}
