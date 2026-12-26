import fs from 'node:fs';
import path from 'node:path';
import {
  EMAIL_RE,
  RECEIPTS_DIR,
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

export async function DELETE(request) {
  const auth = requireAdminPermission(request, 'users_manage');
  if (!auth.ok) return auth.errorResponse;

  let memberId = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    memberId = decodeURIComponent(segments[segments.length - 1] || '').trim();
  } catch {
    memberId = '';
  }

  if (!memberId) {
    return jsonResponse({ ok: false, error: 'INVALID_MEMBER_ID', message: 'Valid member ID is required.' }, { status: 400 });
  }

  const store = getStore();
  const member = store.members[memberId];
  if (!member) {
    return jsonResponse({ ok: false, error: 'MEMBER_NOT_FOUND', message: 'Member not found.' }, { status: 404 });
  }

  const memberEmail = String(member.email || '').trim().toLowerCase();
  const memberUsername = String(member.username || '').trim().toLowerCase();
  const memberRef = String(member.movantraReference || '').trim();
  const relatedTokens = new Set([memberId]);
  if (memberRef) relatedTokens.add(memberRef);

  // Remove lookup indices if they still point to this member
  if (memberEmail && store.memberIdByEmail[memberEmail] === memberId) {
    delete store.memberIdByEmail[memberEmail];
  }
  if (memberUsername && store.memberIdByUsername[memberUsername] === memberId) {
    delete store.memberIdByUsername[memberUsername];
  }

  // Remove associated payment records
  let removedPayments = 0;
  for (const [ref, payment] of Object.entries(store.payments || {})) {
    if (payment && (payment.memberId === memberId || (memberRef && ref === memberRef))) {
      relatedTokens.add(ref);
      delete store.payments[ref];
      removedPayments += 1;
    }
  }

  // Remove associated receipts and safely delete stored files inside RECEIPTS_DIR
  let removedReceipts = 0;
  for (const [receiptId, receipt] of Object.entries(store.receipts || {})) {
    if (receipt && receipt.memberId === memberId) {
      relatedTokens.add(receiptId);
      if (receipt.reference) relatedTokens.add(String(receipt.reference));
      if (typeof receipt.storedFileName === 'string' && receipt.storedFileName) {
        try {
          const resolved = path.resolve(RECEIPTS_DIR, receipt.storedFileName);
          if (resolved.startsWith(RECEIPTS_DIR + path.sep) && fs.existsSync(resolved)) {
            fs.unlinkSync(resolved);
          }
        } catch {
          // Best-effort cleanup of ephemeral receipt file
        }
      }
      delete store.receipts[receiptId];
      removedReceipts += 1;
    }
  }

  // Remove associated withdrawal requests
  let removedWithdrawals = 0;
  for (const [withdrawalId, withdrawal] of Object.entries(store.withdrawals || {})) {
    if (withdrawal && withdrawal.memberId === memberId) {
      relatedTokens.add(withdrawalId);
      if (withdrawal.reference) relatedTokens.add(String(withdrawal.reference));
      if (withdrawal.movantraReference) relatedTokens.add(String(withdrawal.movantraReference));
      delete store.withdrawals[withdrawalId];
      removedWithdrawals += 1;
    }
  }

  // Remove processed ledger keys linked to this member
  for (const key of Object.keys(store.processedLedgerKeys || {})) {
    for (const token of relatedTokens) {
      if (token && key.includes(token)) {
        delete store.processedLedgerKeys[key];
        break;
      }
    }
  }

  // Delete member record and revoke any existing member session tokens
  delete store.members[memberId];
  if (!store.deletedMemberIds || typeof store.deletedMemberIds !== 'object') {
    store.deletedMemberIds = {};
  }
  store.deletedMemberIds[memberId] = new Date().toISOString();

  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'member.deleted',
    targetType: 'member',
    targetId: memberId,
    targetLabel: memberUsername || memberEmail || memberId,
    details: `Permanently deleted user ${member.fullName || memberUsername} (${memberEmail || 'no email'}) along with ${removedPayments} payment(s), ${removedReceipts} receipt(s), and ${removedWithdrawals} withdrawal(s).`,
  });

  saveStore();

  return jsonResponse({
    ok: true,
    deletedMemberId: memberId,
    removed: {
      payments: removedPayments,
      receipts: removedReceipts,
      withdrawals: removedWithdrawals,
    },
    message: `Permanently deleted ${member.fullName || memberUsername || 'user'} and all associated records.`,
  });
}
