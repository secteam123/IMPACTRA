import crypto from 'node:crypto';
import {
  EMAIL_RE,
  JwtSecretConfigError,
  PLANS,
  USER_COOKIE_NAME,
  USERNAME_RE,
  buildSetCookie,
  createMemberSessionToken,
  getAuthenticatedMember,
  getPaystackSecretKey,
  getStore,
  hashPassword,
  isReservedAdminUsername,
  isSafeCallbackUrl,
  jsonResponse,
  jwtConfigErrorResponse,
  parseJsonBody,
  requireJwtSecret,
  resolvePlan,
  sanitizeMember,
  saveStore,
  signToken,
} from '../../_store.js';

export async function POST(request) {
  try {
    requireJwtSecret();
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return jsonResponse(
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
  const existingAuth = getAuthenticatedMember(request);
  const plan =
    resolvePlan(body.plan ?? rawMetadata.plan ?? rawMetadata.package) ||
    (existingAuth ? resolvePlan(existingAuth.member.plan) : null);

  if (!plan) {
    return jsonResponse(
      { status: false, error: 'INVALID_PLAN', message: 'Please select either Magnate or Tycoon.' },
      { status: 400 },
    );
  }
  const spec = PLANS[plan];
  const secretKey = getPaystackSecretKey();

  // Standard Paystack Checkout mode (when callback_url / mode: 'checkout' requested directly)
  const isStandardCheckout =
    body.mode === 'checkout' ||
    (typeof body.callback_url === 'string' && !body.fullName && !body.password && !existingAuth);

  if (isStandardCheckout) {
    if (!secretKey) {
      return jsonResponse(
        {
          status: false,
          error: 'PAYSTACK_NOT_CONFIGURED',
          message: 'Paystack is not configured yet. Add PAYSTACK_SECRET_KEY in Vercel Environment Variables.',
        },
        { status: 500 },
      );
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(email)) {
      return jsonResponse(
        { status: false, error: 'INVALID_EMAIL', message: 'Please enter a valid email address.' },
        { status: 400 },
      );
    }

    const payload = {
      email,
      amount: spec.amountKobo,
      currency: 'NGN',
      metadata: { ...rawMetadata, plan, plan_name: spec.name },
    };

    if (typeof body.callback_url === 'string' && body.callback_url.trim()) {
      if (!isSafeCallbackUrl(body.callback_url)) {
        return jsonResponse(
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
      return jsonResponse(
        { status: false, message: 'Server error while connecting to Paystack' },
        { status: 500 },
      );
    }
  }

  const store = getStore();
  let member;
  let reference;
  let shouldSetSessionCookie = false;

  if (existingAuth && !body.password) {
    // Existing unpaid/pending user retrying Paystack payment directly from their dashboard
    member = existingAuth.member;
    member.plan = plan;
    reference = `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
    member.paystackReference = reference;
    store.members[member.id] = member;
    if (member.email) store.memberIdByEmail[member.email.toLowerCase()] = member.id;
    if (member.username) store.memberIdByUsername[member.username.toLowerCase()] = member.id;
  } else {
    // Full signup path: create and save unpaid member account BEFORE connecting to Paystack
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const usernameRaw = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (fullName.length < 2 || fullName.length > 100) {
      return jsonResponse(
        { status: false, error: 'INVALID_NAME', message: 'Please enter your full name.' },
        { status: 400 },
      );
    }
    const username = usernameRaw || email.split('@')[0] || 'member';
    if (!USERNAME_RE.test(username)) {
      return jsonResponse(
        {
          status: false,
          error: 'INVALID_USERNAME',
          message: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
        },
        { status: 400 },
      );
    }
    if (isReservedAdminUsername(username)) {
      return jsonResponse(
        {
          status: false,
          error: 'USERNAME_TAKEN',
          message: 'This username is unavailable. Please choose a different username.',
        },
        { status: 409 },
      );
    }
    if (!EMAIL_RE.test(email)) {
      return jsonResponse(
        { status: false, error: 'INVALID_EMAIL', message: 'Please enter a valid email address.' },
        { status: 400 },
      );
    }
    if (phone.replace(/\D/g, '').length < 10) {
      return jsonResponse(
        { status: false, error: 'INVALID_PHONE', message: 'Please enter a valid phone number.' },
        { status: 400 },
      );
    }
    if (password.length < 4) {
      return jsonResponse(
        { status: false, error: 'WEAK_PASSWORD', message: 'Password must be 4 characters or more.' },
        { status: 400 },
      );
    }

    const existingId = store.memberIdByEmail[email];
    const existing = existingId ? store.members[existingId] : undefined;
    if (existing && existing.status === 'active') {
      return jsonResponse(
        {
          status: false,
          error: 'EMAIL_EXISTS',
          message: 'An active Impactra account with this email already exists. Please log in instead.',
        },
        { status: 409 },
      );
    }
    const existingUsernameId = store.memberIdByUsername[username];
    if (existingUsernameId && existingUsernameId !== existingId) {
      return jsonResponse(
        {
          status: false,
          error: 'USERNAME_TAKEN',
          message: 'This username is already taken. Please choose another username.',
        },
        { status: 409 },
      );
    }

    const { salt, hash } = hashPassword(password);
    const memberId = existingId || `mem_${crypto.randomBytes(8).toString('hex')}`;
    reference = `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;

    member = {
      id: memberId,
      fullName,
      username,
      email,
      phone,
      passwordSalt: salt,
      passwordHash: hash,
      plan,
      status: 'pending',
      paymentStatus: 'unpaid',
      paystackReference: reference,
      walletBalance: existing?.walletBalance || 0,
      foodStreak: existing?.foodStreak || 0,
      lastMealAt: existing?.lastMealAt || null,
      lastStreakAt: existing?.lastStreakAt || null,
      completedCustomJobs: existing?.completedCustomJobs || {},
      mealPosts: Array.isArray(existing?.mealPosts) ? existing.mealPosts : [],
      withdrawals: Array.isArray(existing?.withdrawals) ? existing.withdrawals : [],
      activity: Array.isArray(existing?.activity) ? existing.activity : [],
      createdAt: existing?.createdAt || new Date().toISOString(),
      activatedAt: null,
    };

    store.members[memberId] = member;
    store.memberIdByEmail[email] = memberId;
    store.memberIdByUsername[username] = memberId;
    shouldSetSessionCookie = true;
  }

  store.payments[reference] = {
    reference,
    memberId: member.id,
    plan,
    expectedAmountKobo: spec.amountKobo,
    verified: false,
    createdAt: new Date().toISOString(),
  };
  saveStore();

  const sessionToken = createMemberSessionToken(member);
  const pendingToken = signToken(
    'pending-payment',
    {
      memberId: member.id,
      fullName: member.fullName,
      username: member.username,
      email: member.email,
      phone: member.phone,
      plan,
      ref: reference,
    },
    2 * 60 * 60 * 1000,
  );
  const sanitized = sanitizeMember(member);
  const responseHeaders = shouldSetSessionCookie
    ? { 'Set-Cookie': buildSetCookie(USER_COOKIE_NAME, sessionToken, request) }
    : {};

  if (!secretKey) {
    return jsonResponse(
      {
        status: false,
        accountCreated: true,
        error: 'PAYSTACK_NOT_CONFIGURED',
        reference,
        pendingToken,
        sessionToken,
        member: sanitized,
        message:
          'Your account has been created with Payment Pending! Paystack is not configured yet — you can open your dashboard or log in anytime while waiting for admin approval.',
      },
      { status: 500, headers: responseHeaders },
    );
  }

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  try {
    const paystackRes = await fetch('https://api.paystack.co/charge', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: member.email,
        amount: spec.amountKobo,
        currency: 'NGN',
        reference,
        bank_transfer: {
          account_expires_at: expiresAt,
        },
        metadata: {
          member_id: member.id,
          full_name: member.fullName,
          username: member.username,
          phone: member.phone,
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
          status: false,
          accountCreated: true,
          error: 'PAYSTACK_TRANSFER_FAILED',
          reference,
          pendingToken,
          sessionToken,
          member: sanitized,
          message:
            data?.message ||
            'Your account was created, but Paystack could not generate a bank transfer account right now. You can open your dashboard or retry payment later.',
        },
        { status: paystackRes.ok ? 502 : paystackRes.status, headers: responseHeaders },
      );
    }

    const finalReference = tx.reference || reference;
    if (finalReference !== reference) {
      member.paystackReference = finalReference;
      store.payments[finalReference] = {
        reference: finalReference,
        memberId: member.id,
        plan,
        expectedAmountKobo: spec.amountKobo,
        verified: false,
        createdAt: new Date().toISOString(),
      };
      saveStore();
    }

    const finalPendingToken = signToken(
      'pending-payment',
      {
        memberId: member.id,
        fullName: member.fullName,
        username: member.username,
        email: member.email,
        phone: member.phone,
        plan,
        ref: finalReference,
      },
      2 * 60 * 60 * 1000,
    );

    return jsonResponse(
      {
        status: true,
        accountCreated: true,
        mode: 'bank_transfer',
        reference: finalReference,
        pendingToken: finalPendingToken,
        sessionToken,
        member: sanitizeMember(member),
        plan,
        firstName: member.fullName.split(/\s+/)[0] || member.fullName,
        accountNumber: tx.account_number,
        accountName: tx.account_name || 'IMPACTRA NETWORK',
        bankName: tx.bank?.name || 'Paystack Virtual Bank',
        expiresAt: tx.account_expires_at || expiresAt,
        displayText: tx.display_text || 'Send the exact amount to the account number shown.',
        amountNaira: spec.amountNaira,
        planName: spec.name,
      },
      { status: 200, headers: responseHeaders },
    );
  } catch {
    return jsonResponse(
      {
        status: false,
        accountCreated: true,
        error: 'PAYSTACK_NETWORK_ERROR',
        reference,
        pendingToken,
        sessionToken,
        member: sanitized,
        message:
          'Your account was created, but we could not reach Paystack right now. You can open your dashboard or retry payment anytime.',
      },
      { status: 500, headers: responseHeaders },
    );
  }
}
