import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_MIN_WITHDRAWAL_NAIRA = 25000;
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB
export const TASK_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

export const USER_COOKIE_NAME = 'impactra_session';
export const ADMIN_COOKIE_NAME = 'impactra_admin';

export const ADMIN_PERMISSIONS = [
  'password_reset',
  'receipts',
  'tasks',
  'users_view',
  'users_manage',
  'withdrawals',
  'settings',
];

export const ADMIN_PERMISSION_LABELS = {
  password_reset: 'Password Reset',
  receipts: 'Receipts Review',
  tasks: 'Tasks & Jobs',
  users_view: 'View Users',
  users_manage: 'Manage Users',
  withdrawals: 'Withdrawals',
  settings: 'Platform Settings',
};

export const WHATSAPP_ACCESS_MODES = ['paid_only', 'receipt_submitted', 'all_users'];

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

export const NIGERIAN_BANK_CODES = {
  'Access Bank': '044',
  'First Bank of Nigeria': '011',
  GTBank: '058',
  'Kuda Bank': '50211',
  'Moniepoint MFB': '50515',
  OPay: '999992',
  PalmPay: '999991',
  UBA: '033',
  'Wema Bank': '035',
  'Zenith Bank': '057',
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
export const REF_RE = /^[A-Za-z0-9_-]{8,80}$/;

const WHATSAPP_ALLOWED_PREFIXES = ['https://chat.whatsapp.com/', 'https://wa.me/'];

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

const STORE_DIR = path.resolve(os.tmpdir(), 'impactra-serverless');
const STORE_FILE = path.resolve(STORE_DIR, 'store.json');
export const RECEIPTS_DIR = path.resolve(STORE_DIR, 'receipts');

const GLOBAL_KEY = '__impactraServerlessState__';

export class JwtSecretConfigError extends Error {
  constructor(message = 'Server misconfigured: JWT_SECRET is missing or shorter than 32 characters.') {
    super(message);
    this.name = 'JwtSecretConfigError';
    this.code = 'JWT_SECRET_MISSING_OR_WEAK';
    this.status = 500;
  }
}

export function isJwtSecretConfigured() {
  const secret = (process.env.JWT_SECRET || '').trim();
  return secret.length >= 32;
}

export function requireJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (!secret) {
    throw new JwtSecretConfigError('Server misconfigured: JWT_SECRET is missing.');
  }
  if (secret.length < 32) {
    throw new JwtSecretConfigError('Server misconfigured: JWT_SECRET must be at least 32 characters long.');
  }
  return secret;
}

export function jwtConfigErrorResponse(err) {
  return jsonResponse(
    {
      ok: false,
      error: 'JWT_SECRET_MISSING_OR_WEAK',
      message: err?.message || 'Server misconfigured: JWT_SECRET is missing or shorter than 32 characters.',
    },
    { status: 500 },
  );
}

export const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
  'Surrogate-Control': 'no-store',
};

export function isPersistentDatabaseConfigured() {
  return Boolean(
    (process.env.DATABASE_URL || '').trim() ||
      (process.env.POSTGRES_URL || '').trim() ||
      (process.env.SUPABASE_URL || '').trim() ||
      (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim(),
  );
}

function emptyState() {
  return {
    loaded: false,
    members: {},
    memberIdByEmail: {},
    memberIdByUsername: {},
    admins: {},
    payments: {},
    receipts: {},
    withdrawals: {},
    processedLedgerKeys: {},
    deletedMemberIds: {},
    auditLogs: [],
    adminConfig: {
      adminUsername: null,
      adminPasswordSalt: null,
      adminPasswordHash: null,
      whatsappGroupUrl: null,
      whatsappAccessMode: 'paid_only',
      minWithdrawalNaira: DEFAULT_MIN_WITHDRAWAL_NAIRA,
      customJobs: [],
      customPlans: [],
    },
  };
}

export function getStore() {
  if (!globalThis[GLOBAL_KEY]) {
    globalThis[GLOBAL_KEY] = emptyState();
  }
  const state = globalThis[GLOBAL_KEY];
  if (!state.loaded) {
    state.loaded = true;
    try {
      if (STORE_FILE.startsWith(STORE_DIR + path.sep) && fs.existsSync(STORE_FILE)) {
        const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
        if (raw && typeof raw === 'object') {
          if (raw.members && typeof raw.members === 'object') state.members = raw.members;
          if (raw.memberIdByEmail && typeof raw.memberIdByEmail === 'object') {
            state.memberIdByEmail = raw.memberIdByEmail;
          }
          if (raw.memberIdByUsername && typeof raw.memberIdByUsername === 'object') {
            state.memberIdByUsername = raw.memberIdByUsername;
          }
          if (raw.admins && typeof raw.admins === 'object') state.admins = raw.admins;
          if (raw.payments && typeof raw.payments === 'object') state.payments = raw.payments;
          if (raw.receipts && typeof raw.receipts === 'object') state.receipts = raw.receipts;
          if (raw.withdrawals && typeof raw.withdrawals === 'object') state.withdrawals = raw.withdrawals;
          if (raw.processedLedgerKeys && typeof raw.processedLedgerKeys === 'object') {
            state.processedLedgerKeys = raw.processedLedgerKeys;
          }
          if (raw.deletedMemberIds && typeof raw.deletedMemberIds === 'object') {
            state.deletedMemberIds = raw.deletedMemberIds;
          }
          if (Array.isArray(raw.auditLogs)) state.auditLogs = raw.auditLogs;
          if (raw.adminConfig && typeof raw.adminConfig === 'object') {
            state.adminConfig = { ...state.adminConfig, ...raw.adminConfig };
          }
        }
      }
    } catch {
      // Ignore corrupt tmp store
    }
  }
  if (!state.admins || typeof state.admins !== 'object') state.admins = {};
  if (!state.deletedMemberIds || typeof state.deletedMemberIds !== 'object') state.deletedMemberIds = {};
  if (!Array.isArray(state.auditLogs)) state.auditLogs = [];
  if (!WHATSAPP_ACCESS_MODES.includes(state.adminConfig.whatsappAccessMode)) {
    state.adminConfig.whatsappAccessMode = 'paid_only';
  }
  return state;
}

export function saveStore() {
  const state = getStore();
  try {
    if (!STORE_FILE.startsWith(STORE_DIR + path.sep)) return;
    fs.mkdirSync(STORE_DIR, { recursive: true });
    const tmp = `${STORE_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({
        members: state.members,
        memberIdByEmail: state.memberIdByEmail,
        memberIdByUsername: state.memberIdByUsername,
        admins: state.admins,
        payments: state.payments,
        receipts: state.receipts,
        withdrawals: state.withdrawals,
        processedLedgerKeys: state.processedLedgerKeys,
        deletedMemberIds: state.deletedMemberIds,
        auditLogs: state.auditLogs,
        adminConfig: state.adminConfig,
      }),
      { mode: 0o600 },
    );
    fs.renameSync(tmp, STORE_FILE);
  } catch {
    // Best-effort persistence on ephemeral serverless filesystem
  }
}

export function appendAuditLog(entry) {
  const store = getStore();
  if (!Array.isArray(store.auditLogs)) store.auditLogs = [];
  const actor = entry.actorAdmin || null;
  store.auditLogs.unshift({
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    actorId: entry.actorId ?? actor?.id ?? 'system',
    actorIdentifier: entry.actorIdentifier ?? actor?.email ?? actor?.username ?? entry.actor ?? 'admin',
    actorRole: entry.actorRole ?? actor?.role ?? 'system',
    action: String(entry.action || 'unknown'),
    targetType: entry.targetType || null,
    targetId: entry.targetId || null,
    targetLabel: entry.targetLabel || null,
    details: entry.details || entry.comment || null,
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 500) store.auditLogs.length = 500;
}

export {
  getMovantraMode,
  getMovantraPublicKey,
  getMovantraSecretKey,
  getMovantraWebhookSecret,
} from './_movantra.js';

export function resolvePlan(raw) {
  if (typeof raw !== 'string') return null;
  const norm = raw.trim().toLowerCase();
  if (norm === 'magnate' || norm === 'magnate plan') return 'magnate';
  if (norm === 'tycoon' || norm === 'tycoon plan') return 'tycoon';
  return null;
}

export function getAllPlans() {
  const store = getStore();
  const defaults = [
    { ...PLANS.magnate, isDefault: true },
    { ...PLANS.tycoon, isDefault: true },
  ];
  const extras = Array.isArray(store.adminConfig.customPlans)
    ? store.adminConfig.customPlans
        .filter((p) => p && p.id !== 'magnate' && p.id !== 'tycoon')
        .map((p) => ({ ...p, isDefault: false }))
    : [];
  return [...defaults, ...extras];
}

export function getMinWithdrawalNaira() {
  const configured = Number(getStore().adminConfig.minWithdrawalNaira);
  if (Number.isFinite(configured) && configured >= 1000 && configured <= 10000000) {
    return Math.floor(configured);
  }
  return DEFAULT_MIN_WITHDRAWAL_NAIRA;
}

export function normalizeWhatsAppUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const normalized = parsed.toString();
    const allowed = WHATSAPP_ALLOWED_PREFIXES.some((prefix) => normalized.toLowerCase().startsWith(prefix));
    if (!allowed) return null;
    return normalized;
  } catch {
    return null;
  }
}

export function getWhatsAppAccessMode() {
  const mode = String(getStore().adminConfig.whatsappAccessMode || 'paid_only').trim().toLowerCase();
  return WHATSAPP_ACCESS_MODES.includes(mode) ? mode : 'paid_only';
}

export function getEffectiveWhatsAppGroup() {
  const store = getStore();
  const saved = store.adminConfig.whatsappGroupUrl
    ? normalizeWhatsAppUrl(store.adminConfig.whatsappGroupUrl)
    : null;
  const accessMode = getWhatsAppAccessMode();
  if (saved) return { url: saved, source: 'admin', accessMode };
  const fromEnv = normalizeWhatsAppUrl(process.env.WHATSAPP_GROUP_URL || '');
  if (fromEnv) return { url: fromEnv, source: 'env', accessMode };
  return { url: null, source: 'none', accessMode };
}

export function getSafeWhatsAppGroupUrl() {
  return getEffectiveWhatsAppGroup().url;
}

export function getWhatsAppAccessForMember(member) {
  const wp = getEffectiveWhatsAppGroup();
  const accessMode = wp.accessMode;
  if (!wp.url) {
    return {
      configured: false,
      unlocked: false,
      accessMode,
      url: null,
      reason: 'not_configured',
    };
  }

  if (accessMode === 'all_users') {
    return {
      configured: true,
      unlocked: true,
      accessMode,
      url: wp.url,
      reason: 'unlocked',
    };
  }

  const isPaid = Boolean(member && member.status === 'active');
  if (isPaid) {
    return {
      configured: true,
      unlocked: true,
      accessMode,
      url: wp.url,
      reason: 'unlocked',
    };
  }

  if (accessMode === 'receipt_submitted' && member?.id) {
    const hasReceipt = Object.values(getStore().receipts).some((r) => r && r.memberId === member.id);
    if (hasReceipt) {
      return {
        configured: true,
        unlocked: true,
        accessMode,
        url: wp.url,
        reason: 'unlocked',
      };
    }
  }

  return {
    configured: true,
    unlocked: false,
    accessMode,
    url: null,
    reason: accessMode === 'receipt_submitted' ? 'receipt_required' : 'payment_required',
  };
}

export function normalizePhone(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^\d+]/g, '').trim();
}

export function sanitizePermissions(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  for (const item of list) {
    const p = String(item || '').trim().toLowerCase();
    if (ADMIN_PERMISSIONS.includes(p)) seen.add(p);
  }
  return Array.from(seen);
}

export function generateRandomAdminUsername() {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  const store = getStore();
  for (let attempt = 0; attempt < 25; attempt += 1) {
    let suffix = '';
    for (let i = 0; i < 8; i += 1) {
      suffix += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    const candidate = `adm_${suffix}`;
    if (!isReservedAdminUsername(candidate) && !store.memberIdByUsername[candidate]) {
      return candidate;
    }
  }
  return `adm_${crypto.randomBytes(5).toString('hex')}`;
}

export function generateRandomStrongPassword(length = 14) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*_-+=';
  const all = upper + lower + digits + symbols;
  const chars = [
    upper[crypto.randomInt(0, upper.length)],
    lower[crypto.randomInt(0, lower.length)],
    digits[crypto.randomInt(0, digits.length)],
    symbols[crypto.randomInt(0, symbols.length)],
  ];
  while (chars.length < Math.max(12, length)) {
    chars.push(all[crypto.randomInt(0, all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function getEnvAdminIdentifier() {
  return (
    (process.env.ADMIN_EMAIL || '').trim().toLowerCase() ||
    (process.env.ADMIN_USERNAME || '').trim().toLowerCase()
  );
}

export function getEnvAdminPassword() {
  return (
    (process.env.ADMIN_PASSWORD || '').trim() ||
    (process.env.ADMIN_PASSCODE || '').trim()
  );
}

export function hasEnvAdminConfigured() {
  return Boolean(getEnvAdminIdentifier() && getEnvAdminPassword());
}

export function isAdminConfigured() {
  if (hasEnvAdminConfigured()) return true;
  const cfg = getStore().adminConfig;
  if (cfg.adminUsername && cfg.adminPasswordSalt && cfg.adminPasswordHash) return true;
  return Object.keys(getStore().admins || {}).length > 0;
}

export function isReservedAdminUsername(username) {
  const norm = String(username || '').trim().toLowerCase();
  if (!norm) return false;
  const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (envEmail && norm === envEmail) return true;
  const envAltUser = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  if (envAltUser && norm === envAltUser) return true;
  const claimed = getStore().adminConfig.adminUsername;
  if (claimed && norm === String(claimed).toLowerCase()) return true;
  for (const adm of Object.values(getStore().admins || {})) {
    if (adm && String(adm.username || '').toLowerCase() === norm) return true;
  }
  return false;
}

export function hashPassword(password, salt) {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

export function verifyPassword(password, salt, storedHash) {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(storedHash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function timingSafeEqualString(a, b) {
  const aDigest = crypto.createHash('sha256').update(String(a)).digest();
  const bDigest = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(aDigest, bDigest);
}

export function sanitizeAdminRecord(admin) {
  return {
    id: admin.id,
    username: admin.username,
    label: admin.label || '',
    email: admin.email || null,
    phone: admin.phone || null,
    role: admin.role === 'super_admin' ? 'super_admin' : 'sub_admin',
    permissions: admin.role === 'super_admin' ? [...ADMIN_PERMISSIONS] : sanitizePermissions(admin.permissions),
    isActive: admin.isActive !== false,
    tokenVersion: Number(admin.tokenVersion || 1),
    lastLoginAt: admin.lastLoginAt || null,
    createdBy: admin.createdBy || 'super_admin',
    createdAt: admin.createdAt || null,
    updatedAt: admin.updatedAt || null,
  };
}

export function findSubAdminByIdentifier(identifier) {
  const raw = String(identifier || '').trim();
  const norm = raw.toLowerCase();
  const phoneDigits = raw.replace(/\D/g, '');
  if (!norm) return null;

  for (const adm of Object.values(getStore().admins || {})) {
    if (!adm) continue;
    if (adm.username && String(adm.username).toLowerCase() === norm) return adm;
    if (adm.email && String(adm.email).toLowerCase() === norm) return adm;
    if (adm.phone && phoneDigits.length >= 7) {
      const storedDigits = String(adm.phone).replace(/\D/g, '');
      if (storedDigits && storedDigits === phoneDigits) return adm;
    }
  }
  return null;
}

export function verifyAdminLogin(identifier, password) {
  const rawId = String(identifier || '').trim();
  const normId = rawId.toLowerCase();
  const pwd = String(password || '');
  if (!normId || !pwd) return { ok: false, reason: 'invalid' };

  const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const envUser = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  const envPass = getEnvAdminPassword();
  if ((envEmail || envUser) && envPass) {
    const matchesEmail = Boolean(envEmail && timingSafeEqualString(normId, envEmail));
    const matchesUser = Boolean(envUser && timingSafeEqualString(normId, envUser));
    const passOk = timingSafeEqualString(pwd, envPass);
    if ((matchesEmail || matchesUser) && passOk) {
      return {
        ok: true,
        admin: {
          id: 'super_admin',
          username: envUser || envEmail || 'super_admin',
          email: envEmail || null,
          label: 'Super Admin',
          role: 'super_admin',
          permissions: [...ADMIN_PERMISSIONS],
          isActive: true,
          tokenVersion: 1,
        },
      };
    }
  } else {
    const cfg = getStore().adminConfig;
    if (cfg.adminUsername && cfg.adminPasswordSalt && cfg.adminPasswordHash) {
      const userOk = timingSafeEqualString(normId, String(cfg.adminUsername).toLowerCase());
      const passOk = verifyPassword(pwd, cfg.adminPasswordSalt, cfg.adminPasswordHash);
      if (userOk && passOk) {
        return {
          ok: true,
          admin: {
            id: 'super_admin',
            username: String(cfg.adminUsername).toLowerCase(),
            email: null,
            label: 'Super Admin',
            role: 'super_admin',
            permissions: [...ADMIN_PERMISSIONS],
            isActive: true,
            tokenVersion: 1,
          },
        };
      }
    }
  }

  const subAdmin = findSubAdminByIdentifier(rawId);
  if (!subAdmin || !subAdmin.passwordSalt || !subAdmin.passwordHash) {
    return { ok: false, reason: 'invalid' };
  }
  if (!verifyPassword(pwd, subAdmin.passwordSalt, subAdmin.passwordHash)) {
    return { ok: false, reason: 'invalid' };
  }
  if (subAdmin.isActive === false) {
    return { ok: false, reason: 'suspended' };
  }

  subAdmin.lastLoginAt = new Date().toISOString();
  getStore().admins[subAdmin.id] = subAdmin;
  appendAuditLog({
    actorId: subAdmin.id,
    actorIdentifier: subAdmin.username,
    actorRole: 'sub_admin',
    action: 'admin.login',
    targetType: 'admin',
    targetId: subAdmin.id,
    targetLabel: subAdmin.username,
    details: 'Sub-admin signed in.',
  });
  saveStore();

  return { ok: true, admin: sanitizeAdminRecord(subAdmin) };
}

export function verifyAdminCredentials(identifier, password) {
  return verifyAdminLogin(identifier, password).ok;
}

function deriveKey(purpose) {
  return crypto.createHmac('sha256', requireJwtSecret()).update(`impactra:${purpose}:v1`).digest();
}

export function signToken(purpose, payload, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  const key = deriveKey(purpose);
  const exp = Date.now() + ttlMs;
  const encoded = Buffer.from(JSON.stringify({ ...payload, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(purpose, token) {
  if (typeof token !== 'string' || !token.trim()) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const key = deriveKey(purpose);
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

export function parseCookies(request) {
  const header = request.headers.get('cookie') || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isSecureRequest(request) {
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') return true;
  const proto = request.headers.get('x-forwarded-proto') || '';
  if (proto.toLowerCase().includes('https')) return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildSetCookie(name, value, request, maxAgeSeconds = 7 * 24 * 60 * 60) {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(request)) attrs.push('Secure');
  return attrs.join('; ');
}

export function buildClearCookie(name, request) {
  const attrs = [`${name}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isSecureRequest(request)) attrs.push('Secure');
  return attrs.join('; ');
}

export function extractBearerToken(request) {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice('Bearer '.length).trim();
  return token || null;
}

export function createMemberSessionToken(member) {
  return signToken('member-session', {
    role: 'member',
    sub: member.id,
    tv: Number(member.tokenVersion || 1),
    fullName: member.fullName,
    username: member.username,
    email: member.email,
    phone: member.phone,
    plan: member.plan,
    status: member.status,
    ref: member.movantraReference || '',
  });
}

export function createAdminSessionToken(adminOrIdentifier) {
  if (adminOrIdentifier && typeof adminOrIdentifier === 'object') {
    return signToken('admin-session', {
      role: adminOrIdentifier.role === 'super_admin' ? 'super_admin' : 'sub_admin',
      sub: adminOrIdentifier.id,
      username: adminOrIdentifier.username,
      tv: Number(adminOrIdentifier.tokenVersion || 1),
    });
  }
  return signToken('admin-session', {
    role: 'super_admin',
    sub: 'super_admin',
    username: String(adminOrIdentifier || 'super_admin').toLowerCase(),
    tv: 1,
  });
}

export function getAuthenticatedMember(request) {
  const bearer = extractBearerToken(request);
  const cookies = parseCookies(request);
  const candidate = bearer || cookies[USER_COOKIE_NAME] || '';
  if (!candidate) return null;
  let payload = null;
  try {
    payload = verifyToken('member-session', candidate);
  } catch (err) {
    if (err instanceof JwtSecretConfigError) throw err;
    return null;
  }
  if (!payload || payload.role !== 'member' || typeof payload.sub !== 'string') {
    return null;
  }

  const store = getStore();
  if (store.deletedMemberIds && store.deletedMemberIds[payload.sub]) {
    return null;
  }
  let member = store.members[payload.sub];
  if (member) {
    if (member.isActive === false) return null;
    if (member.tokenVersion != null && payload.tv != null && Number(member.tokenVersion) !== Number(payload.tv)) {
      return null;
    }
    return { member, token: candidate, payload };
  }

  // Stateless cold-start fallback for preview sessions without persistent DB
  const plan = resolvePlan(payload.plan) || 'tycoon';
  member = {
    id: payload.sub,
    fullName: String(payload.fullName || 'Member'),
    username: String(payload.username || 'member'),
    email: String(payload.email || ''),
    phone: String(payload.phone || ''),
    passwordSalt: '',
    passwordHash: '',
    plan,
    status: payload.status === 'active' ? 'active' : 'pending',
    isActive: true,
    tokenVersion: Number(payload.tv || 1),
    movantraReference: String(payload.ref || ''),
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
  return { member, token: candidate, payload };
}

export function authenticateAdmin(request) {
  if (!isJwtSecretConfigured()) {
    return {
      ok: false,
      errorResponse: jwtConfigErrorResponse(
        new JwtSecretConfigError(
          !(process.env.JWT_SECRET || '').trim()
            ? 'Server misconfigured: JWT_SECRET is missing.'
            : 'Server misconfigured: JWT_SECRET must be at least 32 characters long.',
        ),
      ),
    };
  }

  const bearer = extractBearerToken(request);
  const cookies = parseCookies(request);
  const candidate = bearer || cookies[ADMIN_COOKIE_NAME] || '';
  if (!candidate) {
    return {
      ok: false,
      errorResponse: jsonResponse(
        { error: 'ADMIN_UNAUTHORIZED', message: 'Please log in as admin.' },
        { status: 401 },
      ),
    };
  }

  const payload = verifyToken('admin-session', candidate);
  if (!payload || (payload.role !== 'super_admin' && payload.role !== 'sub_admin' && payload.role !== 'admin')) {
    return {
      ok: false,
      errorResponse: jsonResponse(
        { error: 'ADMIN_UNAUTHORIZED', message: 'Admin session expired or invalid. Please log in again.' },
        { status: 401 },
      ),
    };
  }

  if (payload.role === 'super_admin' || payload.role === 'admin') {
    const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const envUser = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
    const claimedUser = String(getStore().adminConfig.adminUsername || '').toLowerCase();
    const username = envUser || envEmail || claimedUser || String(payload.username || payload.sub || 'super_admin');
    return {
      ok: true,
      admin: {
        id: 'super_admin',
        username,
        email: envEmail || null,
        label: 'Super Admin',
        role: 'super_admin',
        permissions: [...ADMIN_PERMISSIONS],
        isActive: true,
        tokenVersion: 1,
      },
    };
  }

  // Sub-admin: ALWAYS re-read live status, permissions, and tokenVersion from store/DB
  const store = getStore();
  const subAdmin = store.admins[String(payload.sub || '')];
  if (!subAdmin) {
    return {
      ok: false,
      errorResponse: jsonResponse(
        { error: 'ADMIN_REVOKED', message: 'This admin account no longer exists.' },
        { status: 401 },
      ),
    };
  }
  if (subAdmin.isActive === false) {
    return {
      ok: false,
      errorResponse: jsonResponse(
        { error: 'ADMIN_SUSPENDED', message: 'This admin account has been suspended.' },
        { status: 401 },
      ),
    };
  }
  if (Number(subAdmin.tokenVersion || 1) !== Number(payload.tv || 0)) {
    return {
      ok: false,
      errorResponse: jsonResponse(
        { error: 'ADMIN_SESSION_REVOKED', message: 'Your session was invalidated after a password reset. Please log in again.' },
        { status: 401 },
      ),
    };
  }

  return { ok: true, admin: sanitizeAdminRecord(subAdmin) };
}

export function isAuthenticatedAdmin(request) {
  return authenticateAdmin(request).ok;
}

export function hasAdminPermission(admin, requiredPermission) {
  if (!admin) return false;
  if (admin.role === 'super_admin') return true;
  if (!requiredPermission || requiredPermission === 'any') return true;
  const list = Array.isArray(admin.permissions) ? admin.permissions : [];
  if (Array.isArray(requiredPermission)) {
    return requiredPermission.some((p) => list.includes(p));
  }
  return list.includes(requiredPermission);
}

export function requireAdminPermission(request, requiredPermission) {
  const auth = authenticateAdmin(request);
  if (!auth.ok) return auth;
  if (!hasAdminPermission(auth.admin, requiredPermission)) {
    const label = Array.isArray(requiredPermission)
      ? requiredPermission.join(' / ')
      : String(requiredPermission);
    return {
      ok: false,
      errorResponse: jsonResponse(
        {
          error: 'FORBIDDEN',
          requiredPermission,
          message: `Access denied: your admin role lacks "${label}" permission.`,
        },
        { status: 403 },
      ),
    };
  }
  return auth;
}

export function requireSuperAdmin(request) {
  const auth = authenticateAdmin(request);
  if (!auth.ok) return auth;
  if (auth.admin.role !== 'super_admin') {
    return {
      ok: false,
      errorResponse: jsonResponse(
        {
          error: 'FORBIDDEN_SUPER_ADMIN_ONLY',
          message: 'Access denied: this action is restricted to the Super Admin.',
        },
        { status: 403 },
      ),
    };
  }
  return auth;
}

export function jsonResponse(body, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('Content-Type', 'application/json; charset=utf-8');
  for (const [key, value] of Object.entries(NO_CACHE_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(JSON.stringify(body), {
    status: init.status || 200,
    headers,
  });
}

export function sanitizeMember(member) {
  const store = getStore();
  const spec = PLANS[member.plan] || PLANS.tycoon;
  const activity = Array.isArray(member.activity) ? member.activity : [];
  const totalEarned = activity.reduce(
    (sum, item) => (item.direction === 'credit' && !String(item.label || '').startsWith('Refund:') ? sum + item.amount : sum),
    0,
  );

  const depositComments = Object.values(store.receipts)
    .filter((r) => r && r.memberId === member.id)
    .sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')))
    .map((r) => ({
      id: r.id,
      reference: r.reference,
      fileName: r.originalName,
      reviewStatus: r.reviewStatus || (store.payments[r.reference]?.verified ? 'approved' : 'pending'),
      creditedAmount: r.creditedAmount ?? null,
      adminComment: r.adminComment || '',
      adminReviewedAt: r.adminReviewedAt ?? null,
      uploadedAt: r.uploadedAt,
    }));

  return {
    id: member.id,
    fullName: member.fullName,
    username: member.username,
    email: member.email,
    phone: member.phone,
    plan: spec.id,
    planName: spec.name,
    status: member.status === 'active' ? 'active' : 'pending',
    isActive: member.isActive !== false,
    paymentStatus: member.status === 'active' ? 'paid' : 'unpaid',
    movantraReference: member.movantraReference || '',
    walletBalance: Number(member.walletBalance || 0),
    totalEarned,
    foodStreak: Number(member.foodStreak || 0),
    lastMealAt: member.lastMealAt || null,
    lastStreakAt: member.lastStreakAt || null,
    completedCustomJobs: member.completedCustomJobs || {},
    minWithdrawalNaira: getMinWithdrawalNaira(),
    mealPosts: Array.isArray(member.mealPosts) ? member.mealPosts : [],
    withdrawals: Array.isArray(member.withdrawals) ? member.withdrawals : [],
    activity,
    depositComments,
    whatsappGroup: getWhatsAppAccessForMember(member),
    activatedAt: member.activatedAt || null,
    passportResetAt: member.passportResetAt || null,
    planDetails: spec,
  };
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

export function sanitizeDisplayFileName(raw, fallbackExt) {
  const base = typeof raw === 'string' ? raw.trim().replace(/[/\\:*?"<>|\0]/g, '_') : '';
  const cleaned = base.replace(/\s+/g, ' ').slice(0, 80);
  return cleaned || `receipt${fallbackExt}`;
}

export function syncWithdrawalActivityStatus(member, withdrawalId, status) {
  if (!Array.isArray(member.activity)) return;
  for (const act of member.activity) {
    if (act.withdrawalId === withdrawalId) {
      act.status = status;
    }
  }
}

export function refundWithdrawalIdempotent(record, reasonStatus) {
  if (record.refunded) return;
  const store = getStore();
  const member = store.members[record.memberId];
  if (!member) return;
  record.refunded = true;
  record.status = reasonStatus;
  if (reasonStatus === 'rejected') {
    record.rejectedAt = new Date().toISOString();
    record.note = 'Rejected by admin · Refunded to wallet';
  } else {
    record.note = 'Transfer failed · Refunded to wallet';
  }
  member.walletBalance = Number(member.walletBalance || 0) + Number(record.amount || 0);
  syncWithdrawalActivityStatus(member, record.id, reasonStatus);
  member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: `Refund: Withdrawal to ${record.bankName} (${reasonStatus})`,
    amount: record.amount,
    direction: 'credit',
    createdAt: new Date().toISOString(),
  });
}
