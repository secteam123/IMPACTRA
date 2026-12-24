import crypto from 'node:crypto';

export const DEFAULT_MIN_WITHDRAWAL_NAIRA = 25000;
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB

export const PLANS = {
  magnate: {
    id: 'magnate',
    name: 'Magnate Plan',
    amountNaira: 9500,
    amountKobo: 950000,
    impactBonus: 12000,
    ambassadorBonus: 8000,
    postReward: 2500,
    streakReward: 250,
    taskIndirect: 20,
    rentRelief: '₦200,000 to ₦500,000',
    monthlyCap: '₦150,000',
  },
  tycoon: {
    id: 'tycoon',
    name: 'Tycoon Plan',
    amountNaira: 16500,
    amountKobo: 1650000,
    impactBonus: 25000,
    ambassadorBonus: 15000,
    postReward: 5000,
    streakReward: 500,
    taskIndirect: 30,
    rentRelief: '₦500,000 to ₦1,000,000',
    monthlyCap: '₦450,000',
  },
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
export const REF_RE = /^[A-Za-z0-9_-]{8,80}$/;

const WHATSAPP_HOSTS = new Set([
  'chat.whatsapp.com',
  'wa.me',
  'api.whatsapp.com',
  'whatsapp.com',
  'www.whatsapp.com',
]);

export const ALLOWED_RECEIPT_TYPES = {
  'image/jpeg': {
    ext: '.jpg',
    matchesMagic: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  'image/png': {
    ext: '.png',
    matchesMagic: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  'image/webp': {
    ext: '.webp',
    matchesMagic: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'application/pdf': {
    ext: '.pdf',
    matchesMagic: (buf) => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  },
};

export function getPaystackSecretKey() {
  return (process.env.PAYSTACK_SECRET_KEY || '').trim();
}

export function getPaystackMode(secretKey = getPaystackSecretKey()) {
  if (!secretKey) return 'unconfigured';
  if (secretKey.startsWith('sk_live_')) return 'live';
  if (secretKey.startsWith('sk_test_')) return 'test';
  return 'configured';
}

export function getSafeWhatsAppGroupUrl() {
  const raw = (process.env.WHATSAPP_GROUP_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (!WHATSAPP_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function resolvePlan(raw) {
  if (typeof raw !== 'string') return null;
  const norm = raw.trim().toLowerCase();
  if (norm === 'magnate' || norm === 'magnate plan') return 'magnate';
  if (norm === 'tycoon' || norm === 'tycoon plan') return 'tycoon';
  return null;
}

export function isSafeCallbackUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function parseJsonBody(request) {
  try {
    const data = await request.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, data: {} };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, data: {} };
  }
}

function deriveTokenKey(secretKey, purpose) {
  return crypto.createHmac('sha256', secretKey).update(`impactra:${purpose}:v1`).digest();
}

export function signPendingToken(payload, secretKey) {
  const key = deriveTokenKey(secretKey, 'pending-payment');
  const exp = Date.now() + 2 * 60 * 60 * 1000; // 2 hours
  const encoded = Buffer.from(JSON.stringify({ ...payload, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyPendingToken(token, secretKey) {
  if (typeof token !== 'string' || !secretKey) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const key = deriveTokenKey(secretKey, 'pending-payment');
  const expectedSig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  const provBuf = Buffer.from(providedSig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (provBuf.length !== expBuf.length || !crypto.timingSafeEqual(provBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeDisplayFileName(raw, fallbackExt) {
  const base = typeof raw === 'string' ? raw.trim().replace(/[/\\:*?"<>|\0]/g, '_') : '';
  const cleaned = base.replace(/\s+/g, ' ').slice(0, 80);
  if (!cleaned) return `receipt${fallbackExt}`;
  return cleaned;
}

export function buildMemberProfile({
  id,
  fullName,
  username,
  email,
  phone,
  plan,
  status = 'pending',
  activatedAt = null,
}) {
  const spec = PLANS[plan] || PLANS.tycoon;
  return {
    id,
    fullName,
    username,
    email,
    phone,
    plan: spec.id,
    planName: spec.name,
    status,
    walletBalance: 0,
    totalEarned: 0,
    foodStreak: 0,
    lastMealAt: null,
    lastStreakAt: null,
    completedCustomJobs: {},
    minWithdrawalNaira: DEFAULT_MIN_WITHDRAWAL_NAIRA,
    mealPosts: [],
    withdrawals: [],
    activity: [],
    depositComments: [],
    activatedAt,
    planDetails: spec,
  };
}
