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
  const auth = requireAdminPermission(request, 'receipts');
  if (!auth.ok) return auth.errorResponse;

  let receiptId = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    receiptId = decodeURIComponent(segments[segments.length - 2] || '').trim();
  } catch {
    receiptId = '';
  }

  const store = getStore();
  if (!store.processedLedgerKeys || typeof store.processedLedgerKeys !== 'object') {
    store.processedLedgerKeys = {};
  }
  const receipt = store.receipts[receiptId];
  if (!receipt) {
    return jsonResponse({ error: 'RECEIPT_NOT_FOUND', message: 'Receipt not found.' }, { status: 404 });
  }

  const member = store.members[receipt.memberId];
  const parsed = await parseJsonBody(request);
  const action = String(parsed.data.action || 'comment').toLowerCase();
  const comment =
    typeof parsed.data.adminComment === 'string'
      ? parsed.data.adminComment.trim().slice(0, 300)
      : typeof parsed.data.comment === 'string'
        ? parsed.data.comment.trim().slice(0, 300)
        : '';
  const creditAmountRaw = Number(parsed.data.creditAmount);
  const additionalCredit = Boolean(parsed.data.allowAdditionalCredit ?? parsed.data.additionalCredit);
  const now = new Date().toISOString();

  receipt.adminComment = comment;
  receipt.adminReviewedAt = now;

  if (action === 'approve') {
    const approvalLedgerKey = `receipt_approve:${receiptId}`;
    const alreadyApprovedCredit = Boolean(store.processedLedgerKeys[approvalLedgerKey]);

    receipt.reviewStatus = 'approved';
    const payment = store.payments[receipt.reference];
    if (payment) payment.verified = true;

    if (member) {
      member.status = 'active';
      member.activatedAt = member.activatedAt || now;
      if (!Array.isArray(member.activity)) member.activity = [];
      const shouldCredit =
        Number.isFinite(creditAmountRaw) &&
        creditAmountRaw > 0 &&
        (!alreadyApprovedCredit || additionalCredit);

      if (shouldCredit) {
        const credit = Math.floor(creditAmountRaw);
        member.walletBalance = Number(member.walletBalance || 0) + credit;
        receipt.creditedAmount = Number(receipt.creditedAmount || 0) + credit;
        store.processedLedgerKeys[approvalLedgerKey] = credit;
        member.activity.unshift({
          id: `act_${crypto.randomBytes(6).toString('hex')}`,
          label: `Deposit approved (${receipt.reference})`,
          amount: credit,
          direction: 'credit',
          adminComment: comment,
          createdAt: now,
        });
      } else if (!alreadyApprovedCredit) {
        store.processedLedgerKeys[approvalLedgerKey] = 0;
        member.activity.unshift({
          id: `act_${crypto.randomBytes(6).toString('hex')}`,
          label: `Account approved (${receipt.reference})`,
          amount: 0,
          direction: 'credit',
          adminComment: comment || 'Payment approved by admin.',
          createdAt: now,
        });
      }
      store.members[member.id] = member;
    }
    appendAuditLog({
      actorAdmin: auth.admin,
      action: 'receipt.approved',
      targetType: 'receipt',
      targetId: receiptId,
      targetLabel: receipt.reference,
      details: `Approved receipt ${receipt.reference} (credited ₦${(receipt.creditedAmount ?? 0).toLocaleString()}). ${comment}`.trim(),
    });
  } else if (action === 'reject') {
    receipt.reviewStatus = 'rejected';
    if (member && Array.isArray(member.activity)) {
      member.activity.unshift({
        id: `act_${crypto.randomBytes(6).toString('hex')}`,
        label: `Deposit review note (${receipt.reference})`,
        amount: 0,
        direction: 'debit',
        adminComment: comment || 'Receipt rejected by admin.',
        createdAt: now,
      });
    }
    appendAuditLog({
      actorAdmin: auth.admin,
      action: 'receipt.rejected',
      targetType: 'receipt',
      targetId: receiptId,
      targetLabel: receipt.reference,
      details: `Rejected receipt ${receipt.reference}. ${comment}`.trim(),
    });
  } else {
    appendAuditLog({
      actorAdmin: auth.admin,
      action: 'receipt.commented',
      targetType: 'receipt',
      targetId: receiptId,
      targetLabel: receipt.reference,
      details: comment || 'Saved admin comment.',
    });
  }

  store.receipts[receiptId] = receipt;
  saveStore();

  return jsonResponse({
    ok: true,
    receipt,
    memberWalletBalance: member ? Number(member.walletBalance || 0) : undefined,
    memberStatus: member ? member.status : undefined,
  });
}
