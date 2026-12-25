export {
  ALLOWED_RECEIPT_TYPES,
  DEFAULT_MIN_WITHDRAWAL_NAIRA,
  EMAIL_RE,
  MAX_RECEIPT_BYTES,
  PLANS,
  REF_RE,
  USERNAME_RE,
  getMovantraMode,
  getMovantraPublicKey,
  getMovantraSecretKey,
  getSafeWhatsAppGroupUrl,
  isSafeCallbackUrl,
  parseJsonBody,
  resolvePlan,
  sanitizeDisplayFileName,
  sanitizeMember,
  signToken,
  verifyToken,
} from './_store.js';

import { sanitizeMember, signToken, verifyToken, PLANS, DEFAULT_MIN_WITHDRAWAL_NAIRA } from './_store.js';

export function signPendingToken(payload) {
  return signToken('pending-payment', payload, 2 * 60 * 60 * 1000);
}

export function verifyPendingToken(token) {
  return verifyToken('pending-payment', token);
}

export function buildMemberProfile({
  id,
  fullName,
  username,
  email,
  phone,
  plan,
  status = 'pending',
  movantraReference = '',
  activatedAt = null,
}) {
  return sanitizeMember({
    id,
    fullName,
    username,
    email,
    phone,
    plan: PLANS[plan] ? plan : 'tycoon',
    status,
    movantraReference,
    walletBalance: 0,
    foodStreak: 0,
    lastMealAt: null,
    lastStreakAt: null,
    completedCustomJobs: {},
    minWithdrawalNaira: DEFAULT_MIN_WITHDRAWAL_NAIRA,
    mealPosts: [],
    withdrawals: [],
    activity: [],
    activatedAt,
  });
}
