import crypto from 'node:crypto';
import {
  extractVirtualAccount,
  getMovantraEndpoint,
  getMovantraSecretKey,
  movantraRequest,
  resolveCustomerRef,
} from '../../_movantra.js';
import {
  JwtSecretConfigError,
  PLANS,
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
  if (!getMovantraSecretKey()) {
    return jsonResponse(
      {
        status: false,
        error: 'MOVANTRA_NOT_CONFIGURED',
        message: 'Movantra Pay is not configured on the server.',
      },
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
    const vaPath = getMovantraEndpoint('MOVANTRA_VIRTUAL_ACCOUNT_PATH', '/virtual-accounts');
    const amountKobo = spec.amountNaira * 100;
    const customer_ref = resolveCustomerRef(
      parsed.data.customer_ref,
      parsed.data.customerRef,
      parsed.data.userId,
      parsed.data.uid,
      session.memberId,
    );
    const vaPayload = {
      customer_ref,
      type: 'dynamic',
      account_type: 'dynamic',
      amount: amountKobo,
      currency: 'NGN',
      reference,
      expires_at: expiresAt,
      name: session.fullName || 'Member',
      email: session.email,
      phone: session.phone || '',
      account_name: session.fullName || 'Member',
      customer: {
        customer_ref,
        name: session.fullName || 'Member',
        email: session.email,
        phone: session.phone || '',
      },
      metadata: {
        customer_ref,
        member_id: session.memberId,
        full_name: session.fullName,
        username: session.username,
        phone: session.phone,
        plan,
        plan_name: spec.name,
      },
    };
    const result = await movantraRequest(vaPath, {
      method: 'POST',
      body: vaPayload,
    });

    const va = result.ok ? extractVirtualAccount(result.data, reference, expiresAt) : null;
    if (!result.ok || !va) {
      return jsonResponse(
        {
          error: 'MOVANTRA_TRANSFER_FAILED',
          customer_ref,
          sentPayloadKeys: result.sentPayloadKeys,
          message:
            result.message || 'Could not generate a new Movantra account for the selected plan.',
        },
        { status: result.httpOk ? 502 : result.status || 502 },
      );
    }

    const finalReference = va.reference || reference;
    const store = getStore();
    const member = store.members[session.memberId];
    if (member) {
      member.plan = plan;
      member.movantraReference = finalReference;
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
      accountNumber: va.accountNumber,
      accountName: va.accountName,
      bankName: va.bankName,
      expiresAt: va.expiresAt,
      displayText: va.displayText,
      amountNaira: spec.amountNaira,
      planName: spec.name,
    });
  } catch {
    return jsonResponse(
      { error: 'MOVANTRA_NETWORK_ERROR', message: 'Unable to reach Movantra Pay right now.' },
      { status: 502 },
    );
  }
}
