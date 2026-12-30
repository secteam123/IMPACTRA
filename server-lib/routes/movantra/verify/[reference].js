import crypto from 'node:crypto';
import {
  extractVerificationResult,
  getMovantraEndpoint,
  getMovantraSecretKey,
  movantraRequest,
} from '../../../_movantra.js';
import {
  JwtSecretConfigError,
  PLANS,
  REF_RE,
  USER_COOKIE_NAME,
  buildSetCookie,
  createMemberSessionToken,
  getStore,
  jsonResponse,
  jwtConfigErrorResponse,
  requireJwtSecret,
  resolvePlan,
  sanitizeMember,
  saveStore,
} from '../../../_store.js';

export async function GET(request) {
  if (!getMovantraSecretKey()) {
    return jsonResponse(
      {
        verified: false,
        error: 'MOVANTRA_NOT_CONFIGURED',
        message: 'Movantra secret key is missing on the server.',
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
    return jsonResponse(
      { verified: false, error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' },
      { status: 400 },
    );
  }

  try {
    const verifyPath = getMovantraEndpoint(
      'MOVANTRA_VERIFY_PATH',
      '/transactions/verify/{reference}',
    );
    const result = await movantraRequest(verifyPath, {
      method: 'GET',
      params: { reference },
    });

    const tx = result.ok ? extractVerificationResult(result.data) : null;
    const resolvedPlan = tx ? resolvePlan(tx.metadata?.plan) : null;
    const expectedAmount = resolvedPlan ? PLANS[resolvedPlan].amountKobo : null;
    const amountMatches =
      tx &&
      (expectedAmount !== null
        ? tx.amountKobo === expectedAmount
        : tx.amountKobo === PLANS.magnate.amountKobo || tx.amountKobo === PLANS.tycoon.amountKobo);

    if (
      !result.ok ||
      !tx ||
      !tx.isSuccess ||
      tx.currency !== 'NGN' ||
      (tx.reference && tx.reference !== reference) ||
      !amountMatches
    ) {
      return jsonResponse(
        {
          verified: false,
          error: 'PAYMENT_NOT_CONFIRMED',
          message:
            result.message ||
            'Payment has not been confirmed yet. If you just paid, please wait a moment and retry.',
        },
        { status: 402 },
      );
    }

    const effectivePlan =
      resolvedPlan || (tx.amountKobo === PLANS.magnate.amountKobo ? 'magnate' : 'tycoon');
    const store = getStore();
    const pendingPayment = store.payments[reference];
    let member = pendingPayment ? store.members[pendingPayment.memberId] : undefined;

    if (pendingPayment) {
      pendingPayment.verified = true;
    }

    if (!member) {
      const email = tx.email || '';
      const meta = tx.metadata || {};
      const memberId =
        typeof meta.member_id === 'string' && meta.member_id.trim()
          ? meta.member_id.trim()
          : `mem_${crypto.randomBytes(8).toString('hex')}`;

      if (store.deletedMemberIds && store.deletedMemberIds[memberId]) {
        return jsonResponse(
          {
            verified: false,
            error: 'ACCOUNT_DELETED',
            message: 'This account has been permanently deleted by an admin.',
          },
          { status: 403 },
        );
      }

      const fullName =
        typeof meta.full_name === 'string' && meta.full_name.trim()
          ? meta.full_name.trim()
          : email.split('@')[0] || 'Member';
      const username =
        typeof meta.username === 'string' && meta.username.trim()
          ? meta.username.trim().toLowerCase()
          : email.split('@')[0] || 'member';
      const phone = typeof meta.phone === 'string' ? meta.phone.trim() : '';

      member = {
        id: memberId,
        fullName,
        username,
        email,
        phone,
        passwordSalt: '',
        passwordHash: '',
        plan: effectivePlan,
        status: 'pending',
        movantraReference: reference,
        walletBalance: 0,
        foodStreak: 0,
        lastMealAt: null,
        lastStreakAt: null,
        completedCustomJobs: {},
        mealPosts: [],
        withdrawals: [],
        activity: [],
        createdAt: new Date().toISOString(),
        activatedAt: null,
      };
      store.members[memberId] = member;
    }

    if (!Array.isArray(member.activity)) member.activity = [];
    const alreadyLogged = member.activity.some((a) => String(a.label || '').includes(reference));
    if (!alreadyLogged) {
      member.activity.unshift({
        id: `act_${crypto.randomBytes(6).toString('hex')}`,
        label: `Payment Confirmed by Movantra (${reference})`,
        amount: 0,
        direction: 'credit',
        adminComment: 'Payment received via Movantra Pay. Waiting for admin review and wallet credit.',
        createdAt: new Date().toISOString(),
      });
    }
    saveStore();

    requireJwtSecret();
    const token = createMemberSessionToken(member);
    return jsonResponse(
      { verified: true, token, member: sanitizeMember(member) },
      {
        status: 200,
        headers: {
          'Set-Cookie': buildSetCookie(USER_COOKIE_NAME, token, request),
        },
      },
    );
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    return jsonResponse(
      {
        verified: false,
        error: 'MOVANTRA_VERIFY_ERROR',
        message: 'Unable to verify payment with Movantra Pay right now.',
      },
      { status: 502 },
    );
  }
}
