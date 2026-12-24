import crypto from 'node:crypto';
import {
  PLANS,
  getPaystackSecretKey,
  parseJsonBody,
  resolvePlan,
  signPendingToken,
  verifyPendingToken,
} from '../_lib.js';

export async function POST(request) {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return Response.json(
      {
        status: false,
        error: 'PAYSTACK_NOT_CONFIGURED',
        message: 'Paystack is not configured on the server.',
      },
      { status: 500 },
    );
  }

  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return Response.json(
      { status: false, error: 'INVALID_BODY', message: 'Invalid JSON request body.' },
      { status: 400 },
    );
  }

  const pendingToken = typeof parsed.data.pendingToken === 'string' ? parsed.data.pendingToken.trim() : '';
  const plan = resolvePlan(parsed.data.plan);

  if (!pendingToken) {
    return Response.json(
      { error: 'UNAUTHORIZED', message: 'Payment session expired. Please register again.' },
      { status: 401 },
    );
  }

  const session = verifyPendingToken(pendingToken, secretKey);
  if (!session || typeof session.email !== 'string') {
    return Response.json(
      { error: 'UNAUTHORIZED', message: 'Payment session expired. Please register again.' },
      { status: 401 },
    );
  }

  if (!plan) {
    return Response.json(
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
        bank_transfer: {
          account_expires_at: expiresAt,
        },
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
      return Response.json(
        {
          error: 'PAYSTACK_TRANSFER_FAILED',
          message: data?.message || 'Could not generate a new Paystack account for the selected plan.',
        },
        { status: 502 },
      );
    }

    const finalReference = tx.reference || reference;
    const nextPendingToken = signPendingToken(
      {
        memberId: session.memberId,
        fullName: session.fullName,
        username: session.username,
        email: session.email,
        phone: session.phone,
        plan,
        ref: finalReference,
      },
      secretKey,
    );

    const fullName = typeof session.fullName === 'string' ? session.fullName : 'Member';
    return Response.json(
      {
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
      },
      { status: 200 },
    );
  } catch {
    return Response.json(
      { error: 'PAYSTACK_NETWORK_ERROR', message: 'Unable to reach Paystack right now.' },
      { status: 502 },
    );
  }
}
