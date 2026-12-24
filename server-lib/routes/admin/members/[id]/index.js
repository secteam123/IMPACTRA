import {
  EMAIL_RE,
  USERNAME_RE,
  appendAuditLog,
  getStore,
  isReservedAdminUsername,
  jsonResponse,
  normalizePhone,
  parseJsonBody,
  requireAdminPermission,
  resolvePlan,
  sanitizeMember,
  saveStore,
} from '../../../../_store.js';

export async function PATCH(request) {
  const auth = requireAdminPermission(request, 'users_manage');
  if (!auth.ok) return auth.errorResponse;

  let memberId = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    memberId = decodeURIComponent(segments[segments.length - 1] || '').trim();
  } catch {
    memberId = '';
  }

  const store = getStore();
  const member = store.members[memberId];
  if (!member) {
    return jsonResponse({ error: 'MEMBER_NOT_FOUND', message: 'Member not found.' }, { status: 404 });
  }

  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return jsonResponse({ error: 'INVALID_BODY', message: 'Invalid JSON request body.' }, { status: 400 });
  }
  const body = parsed.data;
  const changes = [];

  if (body.fullName !== undefined) {
    const name = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 100) : '';
    if (name.length < 2) {
      return jsonResponse({ error: 'INVALID_NAME', message: 'Full name must be at least 2 characters.' }, { status: 400 });
    }
    member.fullName = name;
    changes.push('fullName');
  }

  if (body.email !== undefined) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(email)) {
      return jsonResponse({ error: 'INVALID_EMAIL', message: 'Enter a valid email address.' }, { status: 400 });
    }
    const existingId = store.memberIdByEmail[email];
    if (existingId && existingId !== memberId) {
      return jsonResponse({ error: 'EMAIL_EXISTS', message: 'Another member already uses this email.' }, { status: 409 });
    }
    if (member.email && store.memberIdByEmail[member.email.toLowerCase()] === memberId) {
      delete store.memberIdByEmail[member.email.toLowerCase()];
    }
    member.email = email;
    store.memberIdByEmail[email] = memberId;
    changes.push('email');
  }

  if (body.username !== undefined) {
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    if (!USERNAME_RE.test(username)) {
      return jsonResponse({ error: 'INVALID_USERNAME', message: 'Invalid username format.' }, { status: 400 });
    }
    if (isReservedAdminUsername(username)) {
      return jsonResponse({ error: 'USERNAME_TAKEN', message: 'This username is unavailable.' }, { status: 409 });
    }
    const existingId = store.memberIdByUsername[username];
    if (existingId && existingId !== memberId) {
      return jsonResponse({ error: 'USERNAME_TAKEN', message: 'Another member already uses this username.' }, { status: 409 });
    }
    if (member.username && store.memberIdByUsername[member.username.toLowerCase()] === memberId) {
      delete store.memberIdByUsername[member.username.toLowerCase()];
    }
    member.username = username;
    store.memberIdByUsername[username] = memberId;
    changes.push('username');
  }

  if (body.phone !== undefined) {
    const phone = typeof body.phone === 'string' ? normalizePhone(body.phone) : '';
    if (phone.replace(/\D/g, '').length < 7) {
      return jsonResponse({ error: 'INVALID_PHONE', message: 'Enter a valid phone number.' }, { status: 400 });
    }
    member.phone = phone;
    changes.push('phone');
  }

  if (body.plan !== undefined) {
    const plan = resolvePlan(body.plan);
    if (!plan) {
      return jsonResponse({ error: 'INVALID_PLAN', message: 'Choose Magnate or Tycoon.' }, { status: 400 });
    }
    member.plan = plan;
    changes.push(`plan=${plan}`);
  }

  if (body.status !== undefined) {
    const nextStatus = body.status === 'active' ? 'active' : 'pending';
    member.status = nextStatus;
    if (nextStatus === 'active' && !member.activatedAt) {
      member.activatedAt = new Date().toISOString();
    }
    changes.push(`status=${nextStatus}`);
  }

  if (body.isActive !== undefined) {
    const nextActive = Boolean(body.isActive);
    const wasActive = member.isActive !== false;
    member.isActive = nextActive;
    if (wasActive && !nextActive) {
      member.tokenVersion = Number(member.tokenVersion || 1) + 1;
    }
    changes.push(nextActive ? 'account_activated' : 'account_suspended');
  }

  if (body.resetVerification === true) {
    member.passportResetAt = new Date().toISOString();
    member.status = 'pending';
    changes.push('verification_reset');
  }

  store.members[memberId] = member;
  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'member.updated',
    targetType: 'member',
    targetId: memberId,
    targetLabel: member.username || member.email,
    details: `Updated member ${member.username}: ${changes.join(', ') || 'no changes'}.`,
  });
  saveStore();

  return jsonResponse({ ok: true, member: sanitizeMember(member) });
}
