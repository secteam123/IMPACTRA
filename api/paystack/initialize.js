import crypto from 'node:crypto';
import {
  EMAIL_RE,
  PLANS,
  USERNAME_RE,
  buildMemberProfile,
  getPaystackSecretKey,
  isSafeCallbackUrl,
  parseJsonBody,
  resolvePlan,
  signPendingToken,
} from '../_lib.js';

function isReservedAdminUsername(username) {
  const envAdmin = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  return Boolean(envAdmin && username === envAdmin);
}

export async function POST(request) {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return Response.json(
      {
        status: false,
        error: 'PAYSTACK_NOT_CONFIGURED',
        message:
          'Paystack is not configured yet. Add PAYSTACK_SECRET_KEY in your Vercel Environment Variables.',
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

  const body = parsed.data;
  const rawMetadata =
    body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
      ? body.metadata
      : {};

  // Always enforce plan price server-side in kobo (Magnate: 950000, Tycoon: 1650000)
  const plan = resolvePlan(body.plan ?? rawMetadata.plan ?? rawMetadata.package);
  if (!plan) {
    return Response.json(
      {
        status: false,
        error: 'INVALID_PLAN',
        message: 'Please select either Magnate or Tycoon.',
      },
      { status: 400 },
    );
  }
  const spec = PLANS[plan];

  const isStandardCheckout =
    body.mode === 'checkout' ||
    (typeof body.callback_url === 'string' && !body.fullName && !body.password);

  if (isStandardCheckout) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(email)) {
      return Response.json(
        { status: false, error: 'INVALID_EMAIL', message: 'Please enter a valid email address.' },
        { status: 400 },
      );
    }

    const payload = {
      email,
      amount: spec.amountKobo,
      currency: 'NGN',
      metadata: {
        ...rawMetadata,
        plan,
        plan_name: spec.name,
      },
    };

    if (typeof body.callback_url === 'string' && body.callback_url.trim()) {
      if (!isSafeCallbackUrl(body.callback_url)) {
        return Response.json(
          { status: false, error: 'INVALID_CALLBACK_URL', message: 'Invalid callback URL.' },
          { status: 400 },
        );
      }
      payload.callback_url = body.callback_url.trim();
    }

    try {
      const response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      return Response.json(data, { status: response.status });
    } catch {
      return Response.json(
        { status: false, message: 'Server error while connecting to Paystack' },
        { status: 500 },
      );
    }
  }

  // Default Impactra signup flow: Paystack one-time Bank Transfer virtual account
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const usernameRaw = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (fullName.length < 2 || fullName.length > 100) {
    return Response.json(
      { status: false, error: 'INVALID_NAME', message: 'Please enter your full name.' },
      { status: 400 },
    );
  }

  const username = usernameRaw || email.split('@')[0] || 'member';
  if (!USERNAME_RE.test(username)) {
    return Response.json(
      {
        status: false,
        error: 'INVALID_USERNAME',
        message: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
      },
      { status: 400 },
    );
  }

  if (isReservedAdminUsername(username)) {
    return Response.json(
      {
        status: false,
        error: 'USERNAME_TAKEN',
        message: 'This username is unavailable. Please choose a different username.',
      },
      { status: 409 },
    );
  }

  if (!EMAIL_RE.test(email)) {
    return Response.json(
      { status: false, error: 'INVALID_EMAIL', message: 'Please enter a valid email address.' },
      { status: 400 },
    );
  }

  if (phone.replace(/\D/g, '').length < 10) {
    return Response.json(
      { status: false, error: 'INVALID_PHONE', message: 'Please enter a valid phone number.' },
      { status: 400 },
    );
  }

  if (password.length < 4) {
    return Response.json(
      { status: false, error: 'WEAK_PASSWORD', message: 'Password must be 4 characters or more.' },
      { status: 400 },
    );
  }

  const memberId = `mem_${crypto.randomBytes(8).toString('hex')}`;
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
        email,
        amount: spec.amountKobo,
        currency: 'NGN',
        reference,
        bank_transfer: {
          account_expires_at: expiresAt,
        },
        metadata: {
          member_id: memberId,
          full_name: fullName,
          username,
          phone,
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
          status: false,
          error: 'PAYSTACK_TRANSFER_FAILED',
          message:
            data?.message ||
            'Paystack could not generate a bank transfer virtual account right now. Please confirm Pay with Transfer is enabled in your Paystack Dashboard.',
        },
        { status: paystackRes.ok ? 502 : paystackRes.status },
      );
    }

    const finalReference = tx.reference || reference;
    const pendingToken = signPendingToken(
      {
        memberId,
        fullName,
        username,
        email,
        phone,
        plan,
        ref: finalReference,
      },
      secretKey,
    );
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const member = buildMemberProfile({
      id: memberId,
      fullName,
      username,
      email,
      phone,
      plan,
      status: 'pending',
    });

    return Response.json(
      {
        status: true,
        mode: 'bank_transfer',
        reference: finalReference,
        pendingToken,
        sessionToken,
        member,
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
      {
        status: false,
        error: 'PAYSTACK_NETWORK_ERROR',
        message: 'Server error while connecting to Paystack',
      },
      { status: 500 },
    );
  }
}
