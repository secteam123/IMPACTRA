import crypto from 'node:crypto';
import {
  JwtSecretConfigError,
  PLANS,
  getPaystackSecretKey,
  getStore,
  jsonResponse,
  jwtConfigErrorResponse,
  parseJsonBody,
  requireJwtSecret,
  resolvePlan,
  saveStore,
  signToken,
  verifyToken,
} from '../../_store.js';

export async function POST(request) {
  try {
    requireJwtSecret();
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return jsonResponse(
      { status: false, error: 'PAYSTACK_NOT_CONFIGURED', message: 'Paystack is not configured on the server.' },
      { status: 500 },
    );
  }

  const parsed = await parseJsonBody(request);
  const pendingToken = typeof parsed.data.pendingToken === 'string' ? parsed.data.pendingToken.trim() : '';
  const plan = resolvePlan(parsed.data.plan);

  if (!pendingToken) {
    return jsonResponse(
      { error: 'UNAUTHORIZED', message: 'Payment session expired. Please log in to retry payment.' },
      { status: 401 },
    );
  }

  const session = verifyToken('pending-payment', pendingToken);
  if (!session || typeof session.email !== 'string') {
    return jsonResponse(
      { error: 'UNAUTHORIZED', message: 'Payment session expired. Please log in to retry payment.' },
      { status: 401 },
    );
  }

  if (!plan) {
    return jsonResponse(
      { error: 'INVALID_PLAN', message: 'Please choose Magnate or Tycoon.' },
      { status: 400 },
    );
  }

  const spec = PLANS[plan];
  const reference = `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  try {
    const paystackRes = await fetch('https://api.paystack.co/charge', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: session.email,
        amount: spec.amountKobo,
        currency: 'NGN',
        reference,
        bank_transfer: { account_expires_at: expiresAt },
        metadata: {
          member_id: session.memberId,
          full_name: session.fullName,
          username: session.username,
          phone: session.phone,
          plan,
          plan_name: spec.name,
        },
      }),
    });

    const data = await paystackRes.json();
    const tx = data?.data;
    if (!paystackRes.ok || !data?.status || !tx?.account_number) {
      return jsonResponse(
        {
          error: 'PAYSTACK_TRANSFER_FAILED',
          message: data?.message || 'Could not generate a new Paystack account for the selected plan.',
        },
        { status: 502 },
      );
    }

    const finalReference = tx.reference || reference;
    const store = getStore();
    const member = store.members[session.memberId];
    if (member) {
      member.plan = plan;
      member.paystackReference = finalReference;
    }
    store.payments[finalReference] = {
      reference: finalReference,
      memberId: session.memberId,
      plan,
      expectedAmountKobo: spec.amountKobo,
      verified: false,
      createdAt: new Date().toISOString(),
    };
    saveStore();

    const nextPendingToken = signToken(
      'pending-payment',
      {
        memberId: session.memberId,
        fullName: session.fullName,
        username: session.username,
        email: session.email,
        phone: session.phone,
        plan,
        ref: finalReference,
      },
      2 * 60 * 60 * 1000,
    );

    const fullName = typeof session.fullName === 'string' ? session.fullName : 'Member';
    return jsonResponse({
      status: true,
      mode: 'bank_transfer',
      reference: finalReference,
      pendingToken: nextPendingToken,
      plan,
      firstName: fullName.split(/\s+/)[0] || fullName,
      accountNumber: tx.account_number,
      accountName: tx.account_name || 'IMPACTRA NETWORK',
      bankName: tx.bank?.name || 'Paystack Virtual Bank',
      expiresAt: tx.account_expires_at || expiresAt,
      displayText: tx.display_text || 'Send the exact amount to the account number shown.',
      amountNaira: spec.amountNaira,
      planName: spec.name,
    });
  } catch {
    return jsonResponse(
      { error: 'PAYSTACK_NETWORK_ERROR', message: 'Unable to reach Paystack right now.' },
      { status: 502 },
    );
  }
}
