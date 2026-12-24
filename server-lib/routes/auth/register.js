import crypto from 'node:crypto';
import {
  EMAIL_RE,
  JwtSecretConfigError,
  PLANS,
  USER_COOKIE_NAME,
  USERNAME_RE,
  buildSetCookie,
  createMemberSessionToken,
  getStore,
  hashPassword,
  isReservedAdminUsername,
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
      { ok: false, error: 'INVALID_BODY', message: 'Invalid JSON request body.' },
      { status: 400 },
    );
  }

  const body = parsed.data;
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const usernameRaw = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const plan = resolvePlan(body.plan);

  if (fullName.length < 2 || fullName.length > 100) {
    return jsonResponse(
      { ok: false, error: 'INVALID_NAME', message: 'Please enter your full name.' },
      { status: 400 },
    );
  }

  const username = usernameRaw || email.split('@')[0] || 'member';
  if (!USERNAME_RE.test(username)) {
    return jsonResponse(
      {
        ok: false,
        error: 'INVALID_USERNAME',
        message: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
      },
      { status: 400 },
    );
  }

  if (isReservedAdminUsername(username)) {
    return jsonResponse(
      {
        ok: false,
        error: 'USERNAME_TAKEN',
        message: 'This username is unavailable. Please choose a different username.',
      },
      { status: 409 },
    );
  }

  if (!EMAIL_RE.test(email)) {
    return jsonResponse(
      { ok: false, error: 'INVALID_EMAIL', message: 'Please enter a valid email address.' },
      { status: 400 },
    );
  }

  if (phone.replace(/\D/g, '').length < 10) {
    return jsonResponse(
      { ok: false, error: 'INVALID_PHONE', message: 'Please enter a valid phone number.' },
      { status: 400 },
    );
  }

  if (password.length < 4) {
    return jsonResponse(
      { ok: false, error: 'WEAK_PASSWORD', message: 'Password must be 4 characters or more.' },
      { status: 400 },
    );
  }

  if (!plan) {
    return jsonResponse(
      { ok: false, error: 'INVALID_PLAN', message: 'Please select either Magnate or Tycoon.' },
      { status: 400 },
    );
  }

  const store = getStore();
  const existingId = store.memberIdByEmail[email];
  const existing = existingId ? store.members[existingId] : undefined;
  if (existing && existing.status === 'active') {
    return jsonResponse(
      {
        ok: false,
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
        ok: false,
        error: 'USERNAME_TAKEN',
        message: 'This username is already taken. Please choose another username.',
      },
      { status: 409 },
    );
  }

  const { salt, hash } = hashPassword(password);
  const memberId = existingId || `mem_${crypto.randomBytes(8).toString('hex')}`;
  const reference = existing?.paystackReference || `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;

  const member = {
    id: memberId,
    fullName,
    username,
    email,
    phone,
    passwordSalt: salt,
    passwordHash: hash,
    plan,
    status: 'pending',
    isActive: true,
    tokenVersion: Number(existing?.tokenVersion || 1),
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
  store.payments[reference] = {
    reference,
    memberId,
    plan,
    expectedAmountKobo: PLANS[plan].amountKobo,
    verified: false,
    createdAt: new Date().toISOString(),
  };
  saveStore();

  const token = createMemberSessionToken(member);
  const pendingToken = signToken(
    'pending-payment',
    {
      memberId: member.id,
      fullName: member.fullName,
      username: member.username,
      email: member.email,
      phone: member.phone,
      plan: member.plan,
      ref: reference,
    },
    2 * 60 * 60 * 1000,
  );

  return jsonResponse(
    {
      ok: true,
      role: 'member',
      token,
      sessionToken: token,
      pendingToken,
      reference,
      member: sanitizeMember(member),
    },
    {
      status: 201,
      headers: {
        'Set-Cookie': buildSetCookie(USER_COOKIE_NAME, token, request),
      },
    },
  );
}
