import {
  extractTransferResult,
  getMovantraEndpoint,
  getMovantraSecretKey,
  movantraRequest,
} from '../../../../_movantra.js';
import {
  appendAuditLog,
  getStore,
  jsonResponse,
  requireAdminPermission,
  saveStore,
  syncWithdrawalActivityStatus,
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
    return jsonResponse(
      { error: 'INVALID_STATUS', message: 'Only pending withdrawals can be approved.' },
      { status: 400 },
    );
  }

  if (!getMovantraSecretKey()) {
    return jsonResponse(
      {
        error: 'MOVANTRA_NOT_CONFIGURED',
        message: 'MOVANTRA_SECRET_KEY is not configured in Vercel Environment Variables.',
      },
      { status: 500 },
    );
  }

  try {
    const transferPath = getMovantraEndpoint('MOVANTRA_TRANSFER_PATH', '/transfers');
    const trResult = await movantraRequest(transferPath, {
      method: 'POST',
      body: {
        amount: Math.floor(Number(w.amount) * 100),
        currency: 'NGN',
        bank_code: w.bankCode,
        account_number: w.accountNumber,
        account_name: w.accountName,
        reference: w.movantraReference,
        reason: `Impactra payout for ${w.memberName}`,
        narration: `Impactra payout for ${w.memberName}`,
      },
    });

    if (!trResult.ok) {
      return jsonResponse(
        {
          error: 'TRANSFER_FAILED',
          message:
            trResult.message ||
            'Movantra Pay could not initiate payout. Confirm transfers are enabled and your Movantra balance is funded.',
        },
        { status: trResult.status >= 400 && trResult.status < 600 ? trResult.status : 502 },
      );
    }

    const parsedTransfer = extractTransferResult(trResult.data);
    w.status = parsedTransfer.paid ? 'paid' : 'approved';
    w.approvedAt = new Date().toISOString();
    if (w.status === 'paid') w.paidAt = w.approvedAt;
    w.movantraTransferCode = parsedTransfer.transferCode;
    w.note =
      w.status === 'paid'
        ? 'Paid via Movantra transfer'
        : 'Approved · Movantra pays within 1 hour';

    const member = store.members[w.memberId];
    if (member) syncWithdrawalActivityStatus(member, w.id, w.status);
    appendAuditLog({
      actorAdmin: auth.admin,
      action: 'withdrawal.approved',
      targetType: 'withdrawal',
      targetId: w.id,
      targetLabel: w.memberName || w.memberEmail,
      details: `Approved ₦${Number(w.amount || 0).toLocaleString()} withdrawal (${w.status}) via Movantra.`,
    });
    saveStore();

    return jsonResponse({ ok: true, withdrawal: w });
  } catch {
    return jsonResponse(
      { error: 'MOVANTRA_ERROR', message: 'Unable to reach Movantra Pay right now.' },
      { status: 502 },
    );
  }
}
