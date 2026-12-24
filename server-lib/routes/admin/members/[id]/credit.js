import crypto from 'node:crypto';
import {
  appendAuditLog,
  getStore,
  jsonResponse,
  parseJsonBody,
  requireAdminPermission,
  saveStore,
} from '../../../../_store.js';

export async function POST(request) {
  const auth = requireAdminPermission(request, ['users_manage', 'receipts', 'withdrawals']);
  if (!auth.ok) return auth.errorResponse;

  let memberId = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    memberId = decodeURIComponent(segments[segments.length - 2] || '').trim();
  } catch {
    memberId = '';
  }

  const store = getStore();
  if (!store.processedLedgerKeys || typeof store.processedLedgerKeys !== 'object') {
    store.processedLedgerKeys = {};
  }
  const member = store.members[memberId];
  if (!member) {
    return jsonResponse({ error: 'MEMBER_NOT_FOUND', message: 'Member not found.' }, { status: 404 });
  }

  const parsed = await parseJsonBody(request);
  const mode = String(parsed.data.mode || 'add').toLowerCase();
  const amountNaira = Math.floor(Number(parsed.data.amountNaira));
  const comment = typeof parsed.data.comment === 'string' ? parsed.data.comment.trim().slice(0, 240) : '';
  const idemRaw =
    typeof parsed.data.idempotencyKey === 'string'
      ? parsed.data.idempotencyKey.trim()
      : String(request.headers.get('idempotency-key') || '').trim();
  const idemKey = /^[A-Za-z0-9_-]{8,100}$/.test(idemRaw) ? `adm_credit:${memberId}:${idemRaw}` : '';

  if (idemKey && store.processedLedgerKeys[idemKey]) {
    return jsonResponse({
      ok: true,
      deduplicated: true,
      walletBalance: Number(member.walletBalance || 0),
      status: member.status,
    });
  }

  if (!Number.isFinite(amountNaira) || amountNaira < 0 || amountNaira > 100000000) {
    return jsonResponse({ error: 'INVALID_AMOUNT', message: 'Enter a valid amount in Naira.' }, { status: 400 });
  }

  const current = Number(member.walletBalance || 0);
  if (mode === 'set') {
    member.walletBalance = amountNaira;
  } else if (mode === 'deduct') {
    if (amountNaira > current) {
      return jsonResponse({ error: 'INSUFFICIENT_BALANCE', message: 'Cannot deduct more than available balance.' }, { status: 400 });
    }
    member.walletBalance = current - amountNaira;
  } else {
    member.walletBalance = current + amountNaira;
  }

  if (member.status !== 'active' && mode !== 'deduct') {
    member.status = 'active';
    member.activatedAt = member.activatedAt || new Date().toISOString();
  }

  if (!Array.isArray(member.activity)) member.activity = [];
  member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: mode === 'deduct' ? 'Admin adjustment (debit)' : mode === 'set' ? 'Admin balance set' : 'Admin wallet credit',
    amount: amountNaira,
    direction: mode === 'deduct' ? 'debit' : 'credit',
    adminComment: comment,
    createdAt: new Date().toISOString(),
  });

  if (idemKey) store.processedLedgerKeys[idemKey] = member.walletBalance;
  store.members[memberId] = member;
  appendAuditLog({
    actorAdmin: auth.admin,
    action: `member.balance_${mode}`,
    targetType: 'member',
    targetId: memberId,
    targetLabel: member.username || member.email,
    details: `${mode} ₦${amountNaira.toLocaleString()} (₦${current.toLocaleString()} -> ₦${member.walletBalance.toLocaleString()}). ${comment}`.trim(),
  });
  saveStore();

  return jsonResponse({
    ok: true,
    walletBalance: member.walletBalance,
    status: member.status,
  });
}
