import {
  appendAuditLog,
  getPaystackSecretKey,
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
    return jsonResponse({ error: 'INVALID_STATUS', message: 'Only pending withdrawals can be approved.' }, { status: 400 });
  }

  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return jsonResponse(
      { error: 'PAYSTACK_NOT_CONFIGURED', message: 'PAYSTACK_SECRET_KEY is not configured in Vercel.' },
      { status: 500 },
    );
  }

  try {
    const recRes = await fetch('https://api.paystack.co/transferrecipient', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'nuban',
        name: w.accountName,
        account_number: w.accountNumber,
        bank_code: w.bankCode,
        currency: 'NGN',
      }),
    });
    const recData = await recRes.json();
    const recipientCode = recData?.data?.recipient_code;
    if (!recRes.ok || !recData?.status || !recipientCode) {
      return jsonResponse(
        { error: 'RECIPIENT_FAILED', message: recData?.message || 'Paystack could not verify the bank recipient.' },
        { status: 502 },
      );
    }

    const trRes = await fetch('https://api.paystack.co/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source: 'balance',
        amount: Math.floor(Number(w.amount) * 100),
        recipient: recipientCode,
        reference: w.paystackReference,
        reason: `Impactra payout for ${w.memberName}`,
      }),
    });
    const trData = await trRes.json();
    if (!trRes.ok || !trData?.status) {
      return jsonResponse(
        { error: 'TRANSFER_FAILED', message: trData?.message || 'Paystack could not initiate payout.' },
        { status: 502 },
      );
    }

    w.status = trData?.data?.status === 'success' ? 'paid' : 'approved';
    w.approvedAt = new Date().toISOString();
    if (w.status === 'paid') w.paidAt = w.approvedAt;
    w.paystackTransferCode = trData?.data?.transfer_code || null;
    w.note = w.status === 'paid' ? 'Paid via Paystack transfer' : 'Approved · Paystack pays within 1 hour';

    const member = store.members[w.memberId];
    if (member) syncWithdrawalActivityStatus(member, w.id, w.status);
    appendAuditLog({
      actorAdmin: auth.admin,
      action: 'withdrawal.approved',
      targetType: 'withdrawal',
      targetId: w.id,
      targetLabel: w.memberName || w.memberEmail,
      details: `Approved ₦${Number(w.amount || 0).toLocaleString()} withdrawal (${w.status}).`,
    });
    saveStore();

    return jsonResponse({ ok: true, withdrawal: w });
  } catch {
    return jsonResponse({ error: 'PAYSTACK_ERROR', message: 'Unable to reach Paystack right now.' }, { status: 502 });
  }
}
