import crypto from 'node:crypto';
import {
  ALLOWED_RECEIPT_TYPES,
  JwtSecretConfigError,
  PLANS,
  TASK_COOLDOWN_MS,
  getAuthenticatedMember,
  getStore,
  jsonResponse,
  jwtConfigErrorResponse,
  parseJsonBody,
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
    return jsonResponse({ error: 'UNAUTHORIZED', message: 'Please log in to post meals.' }, { status: 401 });
  }
  if (auth.member.status !== 'active') {
    return jsonResponse(
      {
        error: 'ACCOUNT_PENDING',
        message: 'Your account is waiting for admin approval. Tasks unlock as soon as admin approves your payment.',
      },
      { status: 403 },
    );
  }

  if (auth.member.lastMealAt) {
    const elapsed = Date.now() - new Date(auth.member.lastMealAt).getTime();
    if (elapsed < TASK_COOLDOWN_MS) {
      return jsonResponse(
        {
          error: 'TASK_COOLDOWN',
          message: 'Post What You Eat is already done for today. Check back when the timer opens.',
          nextOpenAt: new Date(new Date(auth.member.lastMealAt).getTime() + TASK_COOLDOWN_MS).toISOString(),
        },
        { status: 429 },
      );
    }
  }

  const parsed = await parseJsonBody(request);
  const body = parsed.data;
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  const fileBase64Raw = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
  const titleRaw = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';

  const allowedMealMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!allowedMealMimes.has(mimeType) || !ALLOWED_RECEIPT_TYPES[mimeType]) {
    return jsonResponse(
      { error: 'INVALID_IMAGE_TYPE', message: 'Please add a JPG, PNG, or WEBP photo of your meal.' },
      { status: 400 },
    );
  }
  if (!fileBase64Raw) {
    return jsonResponse({ error: 'EMPTY_FILE', message: 'Please choose a photo of your meal.' }, { status: 400 });
  }

  const cleanedBase64 = fileBase64Raw.replace(/^data:[A-Za-z0-9/+\-.]+;base64,/, '');
  const buf = Buffer.from(cleanedBase64, 'base64');
  if (buf.length === 0 || buf.length > 8 * 1024 * 1024 || !ALLOWED_RECEIPT_TYPES[mimeType].matchesMagic(buf)) {
    return jsonResponse(
      { error: 'INVALID_IMAGE', message: 'Please upload a valid JPG, PNG, or WEBP image under 8 MB.' },
      { status: 400 },
    );
  }

  const spec = PLANS[auth.member.plan] || PLANS.tycoon;
  const now = new Date().toISOString();
  const member = auth.member;
  if (!Array.isArray(member.mealPosts)) member.mealPosts = [];
  if (!Array.isArray(member.activity)) member.activity = [];

  member.walletBalance = Number(member.walletBalance || 0) + spec.postReward;
  member.foodStreak = Number(member.foodStreak || 0) + 1;
  member.lastMealAt = now;
  member.mealPosts.unshift({
    id: `meal_${crypto.randomBytes(6).toString('hex')}`,
    title: titleRaw || 'Daily Meal Post',
    imageUrl: '/images/hero-member.webp',
    reward: spec.postReward,
    streakBonus: 0,
    createdAt: now,
  });
  member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: 'Post What You Eat reward',
    amount: spec.postReward,
    direction: 'credit',
    createdAt: now,
  });

  const store = getStore();
  store.members[member.id] = member;
  saveStore();

  return jsonResponse({ ok: true, reward: spec.postReward, member: sanitizeMember(member) });
}
