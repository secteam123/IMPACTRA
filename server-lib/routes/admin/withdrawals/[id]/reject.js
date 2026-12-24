import {
  appendAuditLog,
  getStore,
  jsonResponse,
  refundWithdrawalIdempotent,
  requireAdminPermission,
  saveStore,
} from '../../../../_store.js';

export async function POST(request) {
  const auth = requireAdminPermission(request, 'withdrawals');
  if (!auth.ok) return auth.errorResponse;

  let id = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    id = decodeURIComponent(segments[segments.length - 2] || '').trim();
  } catch {
    id = '';
  }

  const store = getStore();
  const w = store.withdrawals[id];
  if (!w) {
    return jsonResponse({ error: 'NOT_FOUND', message: 'Withdrawal not found.' }, { status: 404 });
  }
  if (w.status !== 'pending') {
    return jsonResponse({ error: 'INVALID_STATUS', message: 'Only pending withdrawals can be rejected.' }, { status: 400 });
  }

  refundWithdrawalIdempotent(w, 'rejected');
  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'withdrawal.rejected',
    targetType: 'withdrawal',
    targetId: w.id,
    targetLabel: w.memberName || w.memberEmail,
    details: `Rejected and refunded ₦${Number(w.amount || 0).toLocaleString()} withdrawal.`,
  });
  saveStore();

  return jsonResponse({ ok: true, withdrawal: w });
}
