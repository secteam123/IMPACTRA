import {
  EMAIL_RE,
  appendAuditLog,
  getStore,
  jsonResponse,
  normalizePhone,
  parseJsonBody,
  requireSuperAdmin,
  sanitizeAdminRecord,
  sanitizePermissions,
  saveStore,
} from '../../../../_store.js';

function getAdminIdFromUrl(request) {
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    return decodeURIComponent(segments[segments.length - 1] || '').trim();
  } catch {
    return '';
  }
}

export async function PATCH(request) {
  const auth = requireSuperAdmin(request);
  if (!auth.ok) return auth.errorResponse;

  const id = getAdminIdFromUrl(request);
  if (!id || id === 'super_admin') {
    return jsonResponse(
      { error: 'FORBIDDEN', message: 'The Super Admin account cannot be edited here.' },
      { status: 403 },
    );
  }

  const store = getStore();
  const target = store.admins[id];
  if (!target) {
    return jsonResponse({ error: 'NOT_FOUND', message: 'Admin account not found.' }, { status: 404 });
  }
  if (target.role === 'super_admin') {
    return jsonResponse(
      { error: 'FORBIDDEN', message: 'Super Admin accounts are protected.' },
      { status: 403 },
    );
  }

  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return jsonResponse({ error: 'INVALID_BODY', message: 'Invalid JSON request body.' }, { status: 400 });
  }
  const body = parsed.data;
  const changes = [];

  if (body.label !== undefined) {
    target.label = typeof body.label === 'string' ? body.label.trim().slice(0, 80) : '';
    changes.push('label');
  }

  if (body.email !== undefined) {
    const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (emailRaw) {
      if (!EMAIL_RE.test(emailRaw)) {
        return jsonResponse({ error: 'INVALID_EMAIL', message: 'Please enter a valid email address.' }, { status: 400 });
      }
      const conflict = Object.values(store.admins || {}).some(
        (a) => a && a.id !== id && a.email && String(a.email).toLowerCase() === emailRaw,
      );
      if (conflict) {
        return jsonResponse({ error: 'EMAIL_EXISTS', message: 'Another admin already uses this email.' }, { status: 409 });
      }
      target.email = emailRaw;
    } else {
      target.email = null;
    }
    changes.push('email');
  }

  if (body.phone !== undefined) {
    const phoneRaw = typeof body.phone === 'string' ? normalizePhone(body.phone) : '';
    if (phoneRaw) {
      const digits = phoneRaw.replace(/\D/g, '');
      if (digits.length < 7) {
        return jsonResponse({ error: 'INVALID_PHONE', message: 'Please enter a valid phone number.' }, { status: 400 });
      }
      const conflict = Object.values(store.admins || {}).some(
        (a) => a && a.id !== id && a.phone && String(a.phone).replace(/\D/g, '') === digits,
      );
      if (conflict) {
        return jsonResponse({ error: 'PHONE_EXISTS', message: 'Another admin already uses this phone number.' }, { status: 409 });
      }
      target.phone = phoneRaw;
    } else {
      target.phone = null;
    }
    changes.push('phone');
  }

  if (body.permissions !== undefined) {
    const nextPerms = sanitizePermissions(body.permissions);
    if (nextPerms.length === 0) {
      return jsonResponse(
        { error: 'PERMISSIONS_REQUIRED', message: 'Sub-admin must retain at least one permission (or suspend instead).' },
        { status: 400 },
      );
    }
    target.permissions = nextPerms;
    changes.push(`permissions=[${nextPerms.join(', ')}]`);
  }

  if (body.isActive !== undefined) {
    const nextActive = Boolean(body.isActive);
    const wasActive = target.isActive !== false;
    target.isActive = nextActive;
    if (wasActive && !nextActive) {
      target.tokenVersion = Number(target.tokenVersion || 1) + 1;
    }
    changes.push(nextActive ? 'activated' : 'suspended');
  }

  target.updatedAt = new Date().toISOString();
  store.admins[id] = target;
  appendAuditLog({
    actorAdmin: auth.admin,
    action: body.isActive === false ? 'admin.suspended' : 'admin.updated',
    targetType: 'admin',
    targetId: id,
    targetLabel: target.username,
    details: `Updated sub-admin ${target.username}: ${changes.join(', ') || 'no changes'}.`,
  });
  saveStore();

  return jsonResponse({ ok: true, admin: sanitizeAdminRecord(target) });
}

export async function DELETE(request) {
  const auth = requireSuperAdmin(request);
  if (!auth.ok) return auth.errorResponse;

  const id = getAdminIdFromUrl(request);
  if (!id || id === 'super_admin' || id === auth.admin.id) {
    return jsonResponse(
      { error: 'FORBIDDEN', message: 'Cannot delete the Super Admin or your own account.' },
      { status: 403 },
    );
  }

  const store = getStore();
  const target = store.admins[id];
  if (!target) {
    return jsonResponse({ error: 'NOT_FOUND', message: 'Admin account not found.' }, { status: 404 });
  }
  if (target.role === 'super_admin') {
    return jsonResponse({ error: 'FORBIDDEN', message: 'Super Admin accounts cannot be deleted.' }, { status: 403 });
  }

  const username = target.username;
  delete store.admins[id];
  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'admin.deleted',
    targetType: 'admin',
    targetId: id,
    targetLabel: username,
    details: `Deleted sub-admin ${username}.`,
  });
  saveStore();

  return jsonResponse({ ok: true, deletedId: id });
}
