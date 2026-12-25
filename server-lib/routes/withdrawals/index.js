import crypto from 'node:crypto';
import {
  JwtSecretConfigError,
  NIGERIAN_BANK_CODES,
  appendAuditLog,
  getAuthenticatedMember,
  getMinWithdrawalNaira,
  getStore,
  jsonResponse,
  jwtConfigErrorResponse,
  parseJsonBody,
  sanitizeMember,
  saveStore,
} from '../../_store.js';

export async function POST(request) {
  let auth = null;
  try {
    auth = getAuthenticatedMember(request);
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }
  if (!auth) {
    return jsonResponse({ error: 'UNAUTHORIZED', message: 'Please log in.' }, { status: 401 });
  }
  if (auth.member.status !== 'active') {
    return jsonResponse(
      {
        error: 'ACCOUNT_PENDING',
        message: 'Withdrawals unlock once your payment is confirmed and approved by admin.',
      },
      { status: 403 },
    );
  }

  const parsed = await parseJsonBody(request);
  const body = parsed.data;
  const bankName = typeof body.bankName === 'string' ? body.bankName.trim() : '';
  const accountNumber = typeof body.accountNumber === 'string' ? body.accountNumber.replace(/\D/g, '') : '';
  const accountName = typeof body.accountName === 'string' ? body.accountName.trim().slice(0, 100) : '';
  const amount = Math.floor(Number(body.amount));
  const idempotencyKeyRaw =
    typeof body.idempotencyKey === 'string'
      ? body.idempotencyKey.trim()
      : String(request.headers.get('idempotency-key') || '').trim();
  const idempotencyKey = /^[A-Za-z0-9_-]{8,100}$/.test(idempotencyKeyRaw)
    ? `wdr_idem:${auth.member.id}:${idempotencyKeyRaw}`
    : '';
  const minWithdrawal = getMinWithdrawalNaira();

  if (!NIGERIAN_BANK_CODES[bankName]) {
    return jsonResponse({ error: 'INVALID_BANK', message: 'Please choose a supported bank.' }, { status: 400 });
  }
  if (accountNumber.length !== 10) {
    return jsonResponse(
      { error: 'INVALID_ACCOUNT_NUMBER', message: 'Enter a valid 10-digit account number.' },
      { status: 400 },
    );
  }
  if (accountName.length < 2) {
    return jsonResponse({ error: 'INVALID_ACCOUNT_NAME', message: 'Enter the account holder name.' }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount < minWithdrawal) {
    return jsonResponse(
      {
        error: 'BELOW_MINIMUM',
        message: `Minimum withdrawal is ₦${minWithdrawal.toLocaleString()}.`,
      },
      { status: 400 },
    );
  }

  const store = getStore();
  if (!store.processedLedgerKeys || typeof store.processedLedgerKeys !== 'object') {
    store.processedLedgerKeys = {};
  }

  // Guard against duplicate submissions / network retries (idempotency check)
  if (idempotencyKey && store.processedLedgerKeys[idempotencyKey]) {
    const existingWithdrawalId = store.processedLedgerKeys[idempotencyKey];
    const existing = store.withdrawals[existingWithdrawalId];
    return jsonResponse({
      ok: true,
      deduplicated: true,
      withdrawal: existing || null,
      member: sanitizeMember(store.members[auth.member.id] || auth.member),
    });
  }

  const member = store.members[auth.member.id] || auth.member;
  const currentBalance = Number(member.walletBalance || 0);
  if (amount > currentBalance) {
    return jsonResponse({ error: 'INSUFFICIENT_BALANCE', message: 'Insufficient available balance.' }, { status: 400 });
  }

  const now = new Date().toISOString();
  const id = `wdr_${crypto.randomBytes(6).toString('hex')}`;
  const reference = `WDR_${crypto.randomBytes(8).toString('hex').toUpperCase()}`;

  const withdrawal = {
    id,
    memberId: member.id,
    memberName: member.fullName,
    memberEmail: member.email,
    bankName,
    bankCode: NIGERIAN_BANK_CODES[bankName],
    accountNumber,
    accountName,
    amount,
    idempotencyKey: idempotencyKeyRaw || null,
    status: 'pending',
    movantraTransferCode: null,
    movantraReference: reference,
    approvedAt: null,
    paidAt: null,
    rejectedAt: null,
    refunded: false,
    note: 'Pending review (24–48 hrs) · Movantra pays within 1 hr after approval',
    createdAt: now,
  };

  // Immediate server-side deduction (never trusts browser-supplied balance)
  member.walletBalance = currentBalance - amount;
  if (!Array.isArray(member.withdrawals)) member.withdrawals = [];
  if (!Array.isArray(member.activity)) member.activity = [];
  member.withdrawals.unshift(withdrawal);
  member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: `Withdrawal to ${bankName} (${accountNumber})`,
    amount,
    direction: 'debit',
    status: 'pending',
    withdrawalId: id,
    createdAt: now,
  });

  store.members[member.id] = member;
  store.withdrawals[id] = withdrawal;
  if (idempotencyKey) {
    store.processedLedgerKeys[idempotencyKey] = id;
  }
  appendAuditLog({
    action: 'withdrawal.requested',
    actor: member.id,
    targetId: id,
    amountNaira: amount,
    reference,
  });
  saveStore();

  return jsonResponse({ ok: true, withdrawal, member: sanitizeMember(member) });
}
