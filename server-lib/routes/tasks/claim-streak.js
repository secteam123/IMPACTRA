import crypto from 'node:crypto';
import {
  JwtSecretConfigError,
  PLANS,
  TASK_COOLDOWN_MS,
  getAuthenticatedMember,
  getStore,
  jsonResponse,
  jwtConfigErrorResponse,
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
        message: 'Your account is waiting for admin approval. Food Streak unlocks once admin approves your payment.',
      },
      { status: 403 },
    );
  }

  if (auth.member.lastStreakAt) {
    const elapsed = Date.now() - new Date(auth.member.lastStreakAt).getTime();
    if (elapsed < TASK_COOLDOWN_MS) {
      return jsonResponse(
        { error: 'TASK_COOLDOWN', message: 'Food Streak is already claimed for today.' },
        { status: 429 },
      );
    }
  }

  const spec = PLANS[auth.member.plan] || PLANS.tycoon;
  const now = new Date().toISOString();
  const member = auth.member;
  if (!Array.isArray(member.activity)) member.activity = [];
  member.walletBalance = Number(member.walletBalance || 0) + spec.streakReward;
  member.foodStreak = Number(member.foodStreak || 0) + 1;
  member.lastStreakAt = now;
  member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: 'Daily Food Streak bonus',
    amount: spec.streakReward,
    direction: 'credit',
    createdAt: now,
  });

  const store = getStore();
  store.members[member.id] = member;
  saveStore();

  return jsonResponse({ ok: true, reward: spec.streakReward, member: sanitizeMember(member) });
}
