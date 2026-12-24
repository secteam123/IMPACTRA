import crypto from 'node:crypto';
import {
  PLANS,
  REF_RE,
  buildMemberProfile,
  getPaystackSecretKey,
  resolvePlan,
} from '../../_lib.js';

export async function GET(request) {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return Response.json(
      {
        verified: false,
        error: 'PAYSTACK_NOT_CONFIGURED',
        message: 'Paystack secret key is missing on the server.',
      },
      { status: 500 },
    );
  }

  let reference = '';
  try {
    const pathname = new URL(request.url).pathname;
    const segments = pathname.split('/').filter(Boolean);
    reference = decodeURIComponent(segments[segments.length - 1] || '').trim();
  } catch {
    reference = '';
  }

  if (!REF_RE.test(reference)) {
    return Response.json(
      { verified: false, error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' },
      { status: 400 },
    );
  }

  try {
    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      },
    );

    const payload = await verifyRes.json();
    const tx = payload?.data;
    const meta = tx?.metadata && typeof tx.metadata === 'object' ? tx.metadata : {};
    const resolvedPlan = resolvePlan(meta.plan);
    const expectedAmount = resolvedPlan ? PLANS[resolvedPlan].amountKobo : null;
    const amountMatches =
      expectedAmount !== null
        ? tx?.amount === expectedAmount
        : tx?.amount === PLANS.magnate.amountKobo || tx?.amount === PLANS.tycoon.amountKobo;

    if (
      !verifyRes.ok ||
      !payload?.status ||
      !tx ||
      tx.status !== 'success' ||
      tx.currency !== 'NGN' ||
      tx.reference !== reference ||
      !amountMatches
    ) {
      return Response.json(
        {
          verified: false,
          error: 'PAYMENT_NOT_CONFIRMED',
          message:
            'Payment has not been confirmed yet. If you just paid, please wait a moment and retry.',
        },
        { status: 402 },
      );
    }

    const effectivePlan =
      resolvedPlan || (tx.amount === PLANS.magnate.amountKobo ? 'magnate' : 'tycoon');
    const email = typeof tx.customer?.email === 'string' ? tx.customer.email : '';
    const fullName =
      typeof meta.full_name === 'string' && meta.full_name.trim()
        ? meta.full_name.trim()
        : email.split('@')[0] || 'Member';
    const username =
      typeof meta.username === 'string' && meta.username.trim()
        ? meta.username.trim().toLowerCase()
        : email.split('@')[0] || 'member';
    const phone = typeof meta.phone === 'string' ? meta.phone.trim() : '';
    const memberId =
      typeof meta.member_id === 'string' && meta.member_id.trim()
        ? meta.member_id.trim()
        : `mem_${crypto.randomBytes(8).toString('hex')}`;

    const token = crypto.randomBytes(32).toString('hex');
    const member = buildMemberProfile({
      id: memberId,
      fullName,
      username,
      email,
      phone,
      plan: effectivePlan,
      status: 'pending',
    });

    return Response.json(
      {
        verified: true,
        token,
        member,
      },
      { status: 200 },
    );
  } catch {
    return Response.json(
      {
        verified: false,
        error: 'PAYSTACK_VERIFY_ERROR',
        message: 'Unable to verify payment with Paystack right now.',
      },
      { status: 502 },
    );
  }
}
