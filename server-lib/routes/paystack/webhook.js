import crypto from 'node:crypto';
import {
  NO_CACHE_HEADERS,
  appendAuditLog,
  getPaystackSecretKey,
  getStore,
  refundWithdrawalIdempotent,
  saveStore,
  syncWithdrawalActivityStatus,
} from '../../_store.js';

export async function POST(request) {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return new Response('Not configured', { status: 500, headers: NO_CACHE_HEADERS });
  }

  const signature = (request.headers.get('x-paystack-signature') || '').trim();
  const rawBody = await request.text();
  if (!signature || !rawBody) {
    return new Response('Missing signature', { status: 401, headers: NO_CACHE_HEADERS });
  }

  const expectedHex = crypto.createHmac('sha512', secretKey).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return new Response('Invalid signature', { status: 401, headers: NO_CACHE_HEADERS });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response('Invalid payload', { status: 400, headers: NO_CACHE_HEADERS });
  }

  const store = getStore();
  if (!store.processedLedgerKeys || typeof store.processedLedgerKeys !== 'object') {
    store.processedLedgerKeys = {};
  }

  if (event?.event === 'charge.success' && event.data?.reference && event.data.status === 'success') {
    const ref = event.data.reference;
    const ledgerKey = `paystack_charge:${ref}`;
    const pending = store.payments[ref];
    if (
      !store.processedLedgerKeys[ledgerKey] &&
      pending &&
      event.data.currency === 'NGN' &&
      event.data.amount === pending.expectedAmountKobo
    ) {
      store.processedLedgerKeys[ledgerKey] = true;
      pending.verified = true;
      const member = store.members[pending.memberId];
      if (member) {
        if (!Array.isArray(member.activity)) member.activity = [];
        member.activity.unshift({
          id: `act_${crypto.randomBytes(6).toString('hex')}`,
          label: `Payment Confirmed by Paystack (${ref})`,
          amount: 0,
          direction: 'credit',
          adminComment: 'Payment received via Paystack. Waiting for admin review and wallet credit.',
          createdAt: new Date().toISOString(),
        });
      }
      appendAuditLog({
        action: 'paystack.charge_success',
        actor: 'paystack_webhook',
        reference: ref,
        amountKobo: event.data.amount,
      });
      saveStore();
    }
  } else if (event?.event === 'transfer.success') {
    const w = Object.values(store.withdrawals).find(
      (item) =>
        item &&
        ((event.data?.transfer_code && item.paystackTransferCode === event.data.transfer_code) ||
          (event.data?.reference && item.paystackReference === event.data.reference)),
    );
    if (w && w.status !== 'paid') {
      w.status = 'paid';
      w.paidAt = new Date().toISOString();
      w.note = 'Paid via Paystack transfer';
      const member = store.members[w.memberId];
      if (member) syncWithdrawalActivityStatus(member, w.id, 'paid');
      appendAuditLog({ action: 'paystack.transfer_success', actor: 'paystack_webhook', targetId: w.id });
      saveStore();
    }
  } else if (event?.event === 'transfer.failed' || event?.event === 'transfer.reversed') {
    const w = Object.values(store.withdrawals).find(
      (item) =>
        item &&
        ((event.data?.transfer_code && item.paystackTransferCode === event.data.transfer_code) ||
          (event.data?.reference && item.paystackReference === event.data.reference)),
    );
    if (w && !w.refunded && w.status !== 'paid') {
      refundWithdrawalIdempotent(w, 'failed');
      appendAuditLog({ action: 'paystack.transfer_failed_refund', actor: 'paystack_webhook', targetId: w.id });
      saveStore();
    }
  }

  return new Response('OK', { status: 200, headers: NO_CACHE_HEADERS });
}
