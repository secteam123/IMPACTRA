import crypto from 'node:crypto';
import { verifyMovantraWebhookSignature } from '../../_movantra.js';
import {
  NO_CACHE_HEADERS,
  appendAuditLog,
  getStore,
  refundWithdrawalIdempotent,
  saveStore,
  syncWithdrawalActivityStatus,
} from '../../_store.js';

export async function POST(request) {
  const rawBody = await request.text();
  const signature =
    request.headers.get('x-movantra-signature') ||
    request.headers.get('movantra-signature') ||
    request.headers.get('x-webhook-signature') ||
    '';

  const check = verifyMovantraWebhookSignature(rawBody, signature);
  if (!check.ok) {
    return new Response(check.reason || 'Unauthorized', {
      status: check.status || 401,
      headers: NO_CACHE_HEADERS,
    });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response('Invalid payload', { status: 400, headers: NO_CACHE_HEADERS });
  }

  const eventName = String(event?.event || event?.type || '').trim().toLowerCase();
  const data = event?.data && typeof event.data === 'object' ? event.data : {};
  const status = String(data.status || '').trim().toLowerCase();
  const ref = String(data.reference || data.tx_ref || data.transaction_reference || '').trim();
  const transferCode = String(data.transfer_code || data.transferCode || '').trim();

  const store = getStore();
  if (!store.processedLedgerKeys || typeof store.processedLedgerKeys !== 'object') {
    store.processedLedgerKeys = {};
  }

  const isChargeSuccess =
    (eventName === 'charge.success' ||
      eventName === 'payment.success' ||
      eventName === 'transaction.success' ||
      eventName === 'collection.success') &&
    (status === 'success' || status === 'successful' || status === 'paid' || status === 'completed');

  const isTransferSuccess =
    eventName === 'transfer.success' || eventName === 'payout.success' || eventName === 'payout.completed';

  const isTransferFailed =
    eventName === 'transfer.failed' ||
    eventName === 'transfer.reversed' ||
    eventName === 'payout.failed' ||
    eventName === 'payout.reversed';

  if (isChargeSuccess && ref) {
    const ledgerKey = `movantra_charge:${ref}`;
    const pending = store.payments[ref];
    const currency = String(data.currency || 'NGN').trim().toUpperCase();
    const amountKobo = Number(data.amount_kobo ?? data.amountKobo ?? data.amount ?? 0);

    if (
      !store.processedLedgerKeys[ledgerKey] &&
      pending &&
      currency === 'NGN' &&
      amountKobo === pending.expectedAmountKobo
    ) {
      store.processedLedgerKeys[ledgerKey] = true;
      pending.verified = true;
      const member = store.members[pending.memberId];
      if (member) {
        if (!Array.isArray(member.activity)) member.activity = [];
        member.activity.unshift({
          id: `act_${crypto.randomBytes(6).toString('hex')}`,
          label: `Payment Confirmed by Movantra (${ref})`,
          amount: 0,
          direction: 'credit',
          adminComment: 'Payment received via Movantra Pay. Waiting for admin review and wallet credit.',
          createdAt: new Date().toISOString(),
        });
      }
      appendAuditLog({
        action: 'movantra.charge_success',
        actor: 'movantra_webhook',
        targetId: ref,
        details: `Confirmed ₦${(amountKobo / 100).toLocaleString()} via Movantra webhook.`,
      });
      saveStore();
    }
  } else if (isTransferSuccess) {
    const w = Object.values(store.withdrawals).find(
      (item) =>
        item &&
        ((transferCode && item.movantraTransferCode === transferCode) ||
          (ref && item.movantraReference === ref)),
    );
    if (w && w.status !== 'paid') {
      w.status = 'paid';
      w.paidAt = new Date().toISOString();
      w.note = 'Paid via Movantra transfer';
      const member = store.members[w.memberId];
      if (member) syncWithdrawalActivityStatus(member, w.id, 'paid');
      appendAuditLog({
        action: 'movantra.transfer_success',
        actor: 'movantra_webhook',
        targetId: w.id,
      });
      saveStore();
    }
  } else if (isTransferFailed) {
    const w = Object.values(store.withdrawals).find(
      (item) =>
        item &&
        ((transferCode && item.movantraTransferCode === transferCode) ||
          (ref && item.movantraReference === ref)),
    );
    if (w && !w.refunded && w.status !== 'paid') {
      refundWithdrawalIdempotent(w, 'failed');
      appendAuditLog({
        action: 'movantra.transfer_failed_refund',
        actor: 'movantra_webhook',
        targetId: w.id,
      });
      saveStore();
    }
  }

  return new Response('OK', { status: 200, headers: NO_CACHE_HEADERS });
}
