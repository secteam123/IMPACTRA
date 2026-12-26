import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type PlanId = 'magnate' | 'tycoon';

interface PlanSpec {
  id: string;
  name: string;
  amountNaira: number;
  amountKobo: number;
  impactBonus: number;
  ambassadorBonus: number;
  postReward: number;
  streakReward: number;
  taskIndirect: number;
  rentRelief: string;
  monthlyCap: string;
  isDefault?: boolean;
}

const PLANS: Record<PlanId, PlanSpec> = {
  magnate: {
    id: 'magnate',
    name: 'Magnate Plan',
    amountNaira: 9500,
    amountKobo: 9500 * 100,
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
    amountKobo: 16500 * 100,
    impactBonus: 25000,
    ambassadorBonus: 15000,
    postReward: 5000,
    streakReward: 500,
    taskIndirect: 30,
    rentRelief: '₦500,000 to ₦1,000,000',
    monthlyCap: '₦450,000',
  },
};

interface MealPost {
  id: string;
  title: string;
  imageUrl: string;
  reward: number;
  streakBonus: number;
  createdAt: string;
}

type WithdrawalStatus = 'pending' | 'approved' | 'paid' | 'failed' | 'rejected';

interface CustomJobSpec {
  id: string;
  title: string;
  description: string;
  category: 'food' | 'streaks' | 'more';
  rewardNaira: number;
  cooldownHours: number;
  targetPlan: 'all' | 'magnate' | 'tycoon';
  createdAt: string;
}

interface WithdrawalRecord {
  id: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  status: WithdrawalStatus;
  movantraTransferCode: string | null;
  movantraReference: string;
  approvedAt: string | null;
  paidAt: string | null;
  rejectedAt: string | null;
  refunded: boolean;
  note: string;
  createdAt: string;
}

interface WalletActivity {
  id: string;
  label: string;
  amount: number;
  direction: 'credit' | 'debit';
  status?: WithdrawalStatus;
  withdrawalId?: string;
  adminComment?: string;
  createdAt: string;
}

interface MemberRecord {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  passwordSalt: string;
  passwordHash: string;
  plan: PlanId;
  status: 'pending' | 'active';
  movantraReference: string;
  walletBalance: number;
  foodStreak: number;
  lastMealAt: string | null;
  lastStreakAt: string | null;
  completedCustomJobs: Record<string, string>;
  mealPosts: MealPost[];
  withdrawals: WithdrawalRecord[];
  activity: WalletActivity[];
  isActive?: boolean;
  tokenVersion?: number;
  passwordResetAt?: string | null;
  createdAt: string;
  activatedAt: string | null;
}

type AdminPermission =
  | 'password_reset'
  | 'receipts'
  | 'tasks'
  | 'users_view'
  | 'users_manage'
  | 'withdrawals'
  | 'settings';

type AdminRole = 'super_admin' | 'sub_admin';
type WhatsAppAccessMode = 'paid_only' | 'receipt_submitted' | 'all_users';

const ADMIN_PERMISSIONS: AdminPermission[] = [
  'password_reset',
  'receipts',
  'tasks',
  'users_view',
  'users_manage',
  'withdrawals',
  'settings',
];

const WHATSAPP_ACCESS_MODES = new Set<WhatsAppAccessMode>([
  'paid_only',
  'receipt_submitted',
  'all_users',
]);

interface AdminRecord {
  id: string;
  username: string;
  label: string;
  email: string | null;
  phone: string | null;
  passwordSalt: string;
  passwordHash: string;
  role: 'sub_admin';
  permissions: AdminPermission[];
  isActive: boolean;
  tokenVersion: number;
  lastLoginAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface AdminSessionMeta {
  adminId: string;
  role: AdminRole;
  username: string;
  tokenVersion: number;
  createdAt: number;
}

interface MemberSessionMeta {
  memberId: string;
  tokenVersion: number;
}

interface AuditLogEntry {
  id: string;
  action: string;
  actor: string;
  actorId: string | null;
  actorIdentifier: string;
  actorRole: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  amountNaira: number | null;
  reference: string | null;
  details: string;
  createdAt: string;
}

interface AuthenticatedAdmin {
  id: string;
  username: string;
  label: string;
  email: string | null;
  phone: string | null;
  role: AdminRole;
  permissions: AdminPermission[];
  isActive: boolean;
  tokenVersion: number;
}

interface PendingPayment {
  reference: string;
  memberId: string;
  plan: PlanId;
  expectedAmountKobo: number;
  verified: boolean;
  createdAt: string;
}

interface ReceiptRecord {
  id: string;
  reference: string;
  memberId: string;
  originalName: string;
  storedFileName: string;
  mimeType: string;
  sizeBytes: number;
  senderNote: string;
  adminComment?: string;
  adminReviewedAt?: string | null;
  creditedAmount?: number | null;
  reviewStatus?: 'pending' | 'approved' | 'rejected';
  uploadedAt: string;
}

interface AdminConfigData {
  adminUsername?: string;
  adminPasswordSalt?: string;
  adminPasswordHash?: string;
  whatsappGroupUrl?: string | null;
  whatsappAccessMode?: WhatsAppAccessMode;
  minWithdrawalNaira?: number;
  customJobs?: CustomJobSpec[];
  customPlans?: Array<PlanSpec & { isDefault?: boolean }>;
  updatedAt?: string;
}

const DEFAULT_MIN_WITHDRAWAL_NAIRA = 25000;

const NIGERIAN_BANK_CODES: Record<string, string> = {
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

// In-memory store for runtime session and payment verification tracking
const membersById = new Map<string, MemberRecord>();
const memberIdByEmail = new Map<string, string>();
const memberIdByUsername = new Map<string, string>();
const paymentsByRef = new Map<string, PendingPayment>();
const pendingTokenToMemberId = new Map<string, string>();
const receiptsByRef = new Map<string, ReceiptRecord>();
const receiptsById = new Map<string, ReceiptRecord>();
const withdrawalsById = new Map<string, WithdrawalRecord>();
const withdrawalsByRef = new Map<string, WithdrawalRecord>();
const withdrawalsByTransferCode = new Map<string, WithdrawalRecord>();
const adminsById = new Map<string, AdminRecord>();
const auditLogs: AuditLogEntry[] = [];
const sessionsByToken = new Map<string, string>();
const sessionMetaByToken = new Map<string, MemberSessionMeta>();
const adminSessionsByToken = new Map<string, number>();
const adminSessionMetaByToken = new Map<string, AdminSessionMeta>();
const sseClients = new Set<Response>();

const DATA_DIR = path.resolve(__dirname, '.data');
const ADMIN_CONFIG_FILE = path.resolve(DATA_DIR, 'admin-config.json');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');
const RECEIPTS_DIR = path.resolve(__dirname, '.receipts');
const MEALS_DIR = path.resolve(__dirname, '.meals');
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_MEAL_BYTES = 8 * 1024 * 1024; // 8 MB
const TASK_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

interface PersistedStore {
  members: MemberRecord[];
  payments: PendingPayment[];
  pendingTokens: Array<[string, string]>;
  receipts: ReceiptRecord[];
  withdrawals: WithdrawalRecord[];
  sessions: Array<[string, string]>;
  sessionMeta?: Array<[string, MemberSessionMeta]>;
  adminSessions: Array<[string, number]>;
  adminSessionMeta?: Array<[string, AdminSessionMeta]>;
  admins?: AdminRecord[];
  auditLogs?: AuditLogEntry[];
}

function saveStore(): void {
  try {
    if (!STORE_FILE.startsWith(DATA_DIR + path.sep)) return;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const snapshot: PersistedStore = {
      members: Array.from(membersById.values()),
      payments: Array.from(paymentsByRef.values()),
      pendingTokens: Array.from(pendingTokenToMemberId.entries()),
      receipts: Array.from(receiptsById.values()),
      withdrawals: Array.from(withdrawalsById.values()),
      sessions: Array.from(sessionsByToken.entries()),
      sessionMeta: Array.from(sessionMetaByToken.entries()),
      adminSessions: Array.from(adminSessionsByToken.entries()),
      adminSessionMeta: Array.from(adminSessionMetaByToken.entries()),
      admins: Array.from(adminsById.values()),
      auditLogs: auditLogs.slice(0, 500),
    };
    const tmpFile = `${STORE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

function loadStore(): void {
  try {
    if (!STORE_FILE.startsWith(DATA_DIR + path.sep)) return;
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) as Partial<PersistedStore>;
    if (Array.isArray(raw.members)) {
      for (const m of raw.members) {
        if (!m || typeof m.id !== 'string') continue;
        membersById.set(m.id, m);
        if (m.email) memberIdByEmail.set(m.email.toLowerCase(), m.id);
        if (m.username) memberIdByUsername.set(m.username.toLowerCase(), m.id);
      }
    }
    if (Array.isArray(raw.payments)) {
      for (const p of raw.payments) {
        if (p && typeof p.reference === 'string') paymentsByRef.set(p.reference, p);
      }
    }
    if (Array.isArray(raw.pendingTokens)) {
      for (const entry of raw.pendingTokens) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string') {
          pendingTokenToMemberId.set(entry[0], entry[1]);
        }
      }
    }
    if (Array.isArray(raw.receipts)) {
      for (const r of raw.receipts) {
        if (!r || typeof r.id !== 'string') continue;
        receiptsById.set(r.id, r);
        if (r.reference) receiptsByRef.set(r.reference, r);
      }
    }
    if (Array.isArray(raw.withdrawals)) {
      for (const w of raw.withdrawals) {
        if (!w || typeof w.id !== 'string') continue;
        withdrawalsById.set(w.id, w);
        if (w.movantraReference) withdrawalsByRef.set(w.movantraReference, w);
        if (w.movantraTransferCode) withdrawalsByTransferCode.set(w.movantraTransferCode, w);
      }
    }
    if (Array.isArray(raw.sessions)) {
      for (const entry of raw.sessions) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string') {
          sessionsByToken.set(entry[0], entry[1]);
        }
      }
    }
    if (Array.isArray(raw.adminSessions)) {
      for (const entry of raw.adminSessions) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number') {
          adminSessionsByToken.set(entry[0], entry[1]);
        }
      }
    }
    if (Array.isArray(raw.sessionMeta)) {
      for (const entry of raw.sessionMeta) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[1]?.memberId) {
          sessionMetaByToken.set(entry[0], entry[1]);
        }
      }
    }
    if (Array.isArray(raw.adminSessionMeta)) {
      for (const entry of raw.adminSessionMeta) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[1]?.adminId) {
          adminSessionMetaByToken.set(entry[0], entry[1]);
        }
      }
    }
    if (Array.isArray(raw.admins)) {
      for (const a of raw.admins) {
        if (a && typeof a.id === 'string') adminsById.set(a.id, a);
      }
    }
    if (Array.isArray(raw.auditLogs)) {
      auditLogs.splice(0, auditLogs.length, ...raw.auditLogs.slice(0, 500));
    }
  } catch (err) {
    console.error('Failed to load persisted store:', err);
  }
}

loadStore();

function getMovantraSecretKey(): string {
  return (process.env.MOVANTRA_SECRET_KEY || '').trim();
}

function getMovantraPublicKey(): string {
  return (process.env.MOVANTRA_PUBLIC_KEY || '').trim();
}

function getMovantraWebhookSecret(): string {
  return (process.env.MOVANTRA_WEBHOOK_SECRET || getMovantraSecretKey() || '').trim();
}

function getMovantraMode(): 'live' | 'test' | 'configured' | 'unconfigured' {
  const key = getMovantraSecretKey();
  if (!key) return 'unconfigured';
  if (key.startsWith('mvt_sk_live_')) return 'live';
  if (key.startsWith('mvt_sk_test_')) return 'test';
  return 'configured';
}

function getMovantraBaseUrl(): string {
  const fallback = 'https://api.movantrapay.com/v1';
  const raw = (process.env.MOVANTRA_API_BASE || process.env.MOVANTRA_API_BASE_URL || fallback)
    .trim()
    .replace(/\/+$/, '');
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString().replace(/\/+$/, '') : fallback;
  } catch {
    return fallback;
  }
}

function getMovantraEndpoint(envName: string, fallbackPath: string): string {
  const raw = (process.env[envName] || fallbackPath).trim();
  return raw.startsWith('/') ? raw : `/${raw}`;
}

async function movantraFetch(
  pathOrTemplate: string,
  options: { method?: string; body?: unknown; params?: Record<string, string> } = {},
) {
  const secretKey = getMovantraSecretKey();
  if (!secretKey) {
    return {
      ok: false,
      httpOk: false,
      status: 500,
      data: null as Record<string, unknown> | null,
      message: 'Movantra Pay is not configured yet. Add MOVANTRA_SECRET_KEY in Settings → Secrets.',
    };
  }
  let resolvedPath = pathOrTemplate;
  if (options.params) {
    for (const [k, v] of Object.entries(options.params)) {
      resolvedPath = resolvedPath.replace(`{${k}}`, encodeURIComponent(v));
    }
  }
  const url = `${getMovantraBaseUrl()}${resolvedPath.startsWith('/') ? resolvedPath : `/${resolvedPath}`}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
    Accept: 'application/json',
  };
  const publicKey = getMovantraPublicKey();
  if (publicKey) headers['X-Movantra-Public-Key'] = publicKey;
  const method = String(options.method || 'GET').toUpperCase();
  const init: RequestInit = { method, headers, signal: AbortSignal.timeout(15000) };
  if (options.body !== undefined && method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  const res = await fetch(url, init);
  const rawText = await res.text();
  let data: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }
  const statusFlag = data?.status;
  const ok =
    res.ok &&
    (statusFlag === undefined || statusFlag === true || statusFlag === 'success' || statusFlag === 'ok');
  const message =
    typeof data?.message === 'string' && data.message.trim()
      ? data.message.trim()
      : typeof data?.error === 'string' && data.error.trim()
        ? data.error.trim()
        : '';
  return { ok, httpOk: res.ok, status: res.status, data, message };
}

function timingSafeHexMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  return bufA.length > 0 && bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function broadcastEvent(type: string): void {
  saveStore();
  const payload = `data: ${JSON.stringify({ type, ts: Date.now() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

function loadAdminConfig(): AdminConfigData {
  try {
    if (!ADMIN_CONFIG_FILE.startsWith(DATA_DIR + path.sep)) return {};
    if (!fs.existsSync(ADMIN_CONFIG_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(ADMIN_CONFIG_FILE, 'utf8')) as AdminConfigData;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

let adminConfig: AdminConfigData = loadAdminConfig();

function persistAdminConfig(next: AdminConfigData): void {
  if (!ADMIN_CONFIG_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid admin config path');
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(ADMIN_CONFIG_FILE, JSON.stringify(next, null, 2), { mode: 0o600 });
  adminConfig = next;
}

const ALLOWED_RECEIPT_TYPES: Record<string, { ext: string; matchesMagic: (buf: Buffer) => boolean }> = {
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

const WHATSAPP_ALLOWED_PREFIXES = ['https://chat.whatsapp.com/', 'https://wa.me/'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REF_RE = /^[A-Za-z0-9_-]{8,80}$/;

function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

function sanitizePermissions(raw: unknown): AdminPermission[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(ADMIN_PERMISSIONS);
  const out: AdminPermission[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && allowed.has(item) && !out.includes(item as AdminPermission)) {
      out.push(item as AdminPermission);
    }
  }
  return out;
}

function generateRandomAdminUsername(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const existing = new Set<string>();
  const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const envUser = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  if (envEmail) existing.add(envEmail);
  if (envUser) existing.add(envUser);
  for (const a of adminsById.values()) {
    if (a.username) existing.add(a.username.toLowerCase());
  }
  for (const m of membersById.values()) {
    if (m.username) existing.add(m.username.toLowerCase());
  }
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const bytes = crypto.randomBytes(8);
    let suffix = '';
    for (let i = 0; i < 8; i += 1) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
    const candidate = `adm_${suffix}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `adm_${crypto.randomBytes(5).toString('hex')}`;
}

function generateRandomStrongPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_+=?';
  const all = upper + lower + digits + symbols;
  const pick = (chars: string) => chars[crypto.randomInt(0, chars.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < Math.max(12, length)) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function sanitizeAdminRecord(a: AdminRecord) {
  return {
    id: a.id,
    username: a.username,
    label: a.label || '',
    email: a.email || null,
    phone: a.phone || null,
    role: 'sub_admin' as const,
    permissions: sanitizePermissions(a.permissions),
    isActive: a.isActive !== false,
    lastLoginAt: a.lastLoginAt || null,
    createdBy: a.createdBy || 'super_admin',
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

function appendAuditLog(entry: {
  actorAdmin?: AuthenticatedAdmin | null;
  actor?: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  targetLabel?: string | null;
  amountNaira?: number | null;
  reference?: string | null;
  details?: string;
}): void {
  const actorAdmin = entry.actorAdmin || null;
  const log: AuditLogEntry = {
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    action: entry.action,
    actor: actorAdmin ? actorAdmin.username : entry.actor || 'system',
    actorId: actorAdmin ? actorAdmin.id : null,
    actorIdentifier: actorAdmin ? actorAdmin.username : entry.actor || 'system',
    actorRole: actorAdmin ? actorAdmin.role : 'system',
    targetType: entry.targetType || null,
    targetId: entry.targetId || null,
    targetLabel: entry.targetLabel || null,
    amountNaira: entry.amountNaira ?? null,
    reference: entry.reference || null,
    details: entry.details || '',
    createdAt: new Date().toISOString(),
  };
  auditLogs.unshift(log);
  if (auditLogs.length > 500) auditLogs.length = 500;
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, storedBuf);
}

function createSessionToken(memberId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const member = membersById.get(memberId);
  sessionsByToken.set(token, memberId);
  sessionMetaByToken.set(token, {
    memberId,
    tokenVersion: Number(member?.tokenVersion || 1),
  });
  saveStore();
  return token;
}

function getAuthenticatedMember(req: Request): { member: MemberRecord; token: string } | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  const memberId = sessionsByToken.get(token);
  if (!memberId) return null;
  const member = membersById.get(memberId);
  if (!member) return null;
  if (member.isActive === false) return null;
  const meta = sessionMetaByToken.get(token);
  if (meta && Number(meta.tokenVersion || 1) !== Number(member.tokenVersion || 1)) {
    return null;
  }
  return { member, token };
}

function getMinWithdrawalNaira(): number {
  const configured = Number(adminConfig.minWithdrawalNaira);
  if (Number.isFinite(configured) && configured >= 1000 && configured <= 10000000) {
    return Math.floor(configured);
  }
  return DEFAULT_MIN_WITHDRAWAL_NAIRA;
}

function getCustomJobs(): CustomJobSpec[] {
  return Array.isArray(adminConfig.customJobs) ? adminConfig.customJobs : [];
}

function getAllPlans(): Array<PlanSpec & { isDefault: boolean }> {
  const defaults: Array<PlanSpec & { isDefault: boolean }> = [
    { ...PLANS.magnate, isDefault: true },
    { ...PLANS.tycoon, isDefault: true },
  ];
  const extras = Array.isArray(adminConfig.customPlans)
    ? adminConfig.customPlans
        .filter((p) => p && p.id !== 'magnate' && p.id !== 'tycoon')
        .map((p) => ({ ...p, isDefault: false }))
    : [];
  return [...defaults, ...extras];
}

function syncWithdrawalActivityStatus(
  member: MemberRecord,
  withdrawalId: string,
  status: WithdrawalStatus,
): void {
  for (const act of member.activity) {
    if (act.withdrawalId === withdrawalId) {
      act.status = status;
    }
  }
}

function refundWithdrawalIdempotent(record: WithdrawalRecord, reasonStatus: 'rejected' | 'failed'): void {
  if (record.refunded) return;
  const member = membersById.get(record.memberId);
  if (!member) return;
  record.refunded = true;
  record.status = reasonStatus;
  if (reasonStatus === 'rejected') {
    record.rejectedAt = new Date().toISOString();
    record.note = 'Rejected by admin · Refunded to wallet';
  } else {
    record.note = 'Transfer failed · Refunded to wallet';
  }
  member.walletBalance += record.amount;
  syncWithdrawalActivityStatus(member, record.id, reasonStatus);
  member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: `Refund: Withdrawal to ${record.bankName} (${reasonStatus})`,
    amount: record.amount,
    direction: 'credit',
    createdAt: new Date().toISOString(),
  });
}

function sanitizeMember(member: MemberRecord) {
  const spec = PLANS[member.plan];
  const totalEarned = member.activity.reduce(
    (sum, item) => (item.direction === 'credit' && !item.label.startsWith('Refund:') ? sum + item.amount : sum),
    0,
  );

  const depositComments = Array.from(receiptsById.values())
    .filter((r) => r.memberId === member.id)
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
    .map((r) => ({
      id: r.id,
      reference: r.reference,
      fileName: r.originalName,
      reviewStatus: r.reviewStatus || (paymentsByRef.get(r.reference)?.verified ? 'approved' : 'pending'),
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
    plan: member.plan,
    planName: spec.name,
    status: member.status,
    paymentStatus: member.status === 'active' ? 'paid' : 'unpaid',
    movantraReference: member.movantraReference,
    walletBalance: member.walletBalance,
    totalEarned,
    foodStreak: member.foodStreak,
    lastMealAt: member.lastMealAt,
    lastStreakAt: member.lastStreakAt,
    completedCustomJobs: member.completedCustomJobs || {},
    minWithdrawalNaira: getMinWithdrawalNaira(),
    mealPosts: member.mealPosts,
    withdrawals: member.withdrawals,
    activity: member.activity,
    depositComments,
    isActive: member.isActive !== false,
    passwordResetAt: member.passwordResetAt ?? null,
    whatsappGroup: getWhatsAppAccessForMember(member),
    activatedAt: member.activatedAt,
    planDetails: spec,
  };
}

function safeCallbackBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback below
    }
  }
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
    .split(',')[0]
    .trim();
  const proto = protoHeader === 'https' ? 'https' : 'http';
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  // Restrict host header characters to prevent header injection
  const safeHost = /^[A-Za-z0-9.\-:]+$/.test(hostHeader) ? hostHeader : 'localhost:3000';
  return `${proto}://${safeHost}`;
}

function isSafeImageUrl(raw: string): boolean {
  if (!raw) return false;
  if (raw.startsWith('/images/')) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function activateMemberIdempotent(reference: string): MemberRecord | null {
  const payment = paymentsByRef.get(reference);
  if (!payment) return null;
  const member = membersById.get(payment.memberId);
  if (!member) return null;

  if (!payment.verified) {
    payment.verified = true;
    member.activity.unshift({
      id: `act_${crypto.randomBytes(6).toString('hex')}`,
      label: `Payment Confirmed by Movantra (${reference})`,
      amount: 0,
      direction: 'credit',
      adminComment: 'Payment received via Movantra Pay. Waiting for admin review and wallet credit.',
      createdAt: new Date().toISOString(),
    });
  }
  return member;
}

function normalizeWhatsAppUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (!WHATSAPP_ALLOWED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'chat.whatsapp.com' && host !== 'wa.me') return null;
    if (!parsed.pathname || parsed.pathname === '/') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function getWhatsAppAccessMode(): WhatsAppAccessMode {
  const mode = adminConfig.whatsappAccessMode;
  return mode && WHATSAPP_ACCESS_MODES.has(mode) ? mode : 'paid_only';
}

function getEffectiveWhatsAppGroup(): { url: string | null; source: 'admin' | 'env' | 'none' } {
  const saved = adminConfig.whatsappGroupUrl ? normalizeWhatsAppUrl(adminConfig.whatsappGroupUrl) : null;
  if (saved) return { url: saved, source: 'admin' };
  const fromEnv = normalizeWhatsAppUrl(process.env.WHATSAPP_GROUP_URL || '');
  if (fromEnv) return { url: fromEnv, source: 'env' };
  return { url: null, source: 'none' };
}

function getSafeWhatsAppGroupUrl(): string | null {
  return getEffectiveWhatsAppGroup().url;
}

function getWhatsAppAccessForMember(member: MemberRecord | null) {
  const effective = getEffectiveWhatsAppGroup();
  const mode = getWhatsAppAccessMode();
  if (!effective.url) {
    return {
      configured: false,
      unlocked: false,
      accessMode: mode,
      url: null,
      reason: 'WhatsApp group link is coming soon.',
    };
  }
  if (!member) {
    return {
      configured: true,
      unlocked: false,
      accessMode: mode,
      url: null,
      reason: 'Log in to access the Impactra WhatsApp community.',
    };
  }
  if (mode === 'all_users') {
    return { configured: true, unlocked: true, accessMode: mode, url: effective.url, reason: null };
  }
  const hasReceipt = Array.from(receiptsById.values()).some((r) => r.memberId === member.id);
  const isPaid = member.status === 'active';
  if (mode === 'receipt_submitted') {
    if (isPaid || hasReceipt) {
      return { configured: true, unlocked: true, accessMode: mode, url: effective.url, reason: null };
    }
    return {
      configured: true,
      unlocked: false,
      accessMode: mode,
      url: null,
      reason: 'Upload your payment receipt to unlock the WhatsApp group invite link.',
    };
  }
  if (isPaid) {
    return { configured: true, unlocked: true, accessMode: mode, url: effective.url, reason: null };
  }
  return {
    configured: true,
    unlocked: false,
    accessMode: mode,
    url: null,
    reason: 'Your WhatsApp group link will unlock once your payment is confirmed and approved by admin.',
  };
}

function getEnvAdminUsername(): string {
  return (
    (process.env.ADMIN_EMAIL || '').trim().toLowerCase() ||
    (process.env.ADMIN_USERNAME || '').trim().toLowerCase()
  );
}

function getEnvAdminPasscode(): string {
  return (
    (process.env.ADMIN_PASSWORD || '').trim() ||
    (process.env.ADMIN_PASSCODE || '').trim()
  );
}

function isAdminConfigured(): boolean {
  const hasEnv = Boolean(getEnvAdminUsername() && getEnvAdminPasscode());
  const hasClaimed = Boolean(
    adminConfig.adminUsername && adminConfig.adminPasswordSalt && adminConfig.adminPasswordHash,
  );
  return hasEnv || hasClaimed;
}

function timingSafeEqualString(a: string, b: string): boolean {
  const aDigest = crypto.createHash('sha256').update(a).digest();
  const bDigest = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aDigest, bDigest);
}

function getSuperAdminProfile(): AuthenticatedAdmin {
  return {
    id: 'super_admin',
    username: getEnvAdminUsername() || adminConfig.adminUsername || 'super_admin',
    label: 'Super Admin',
    email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase() || null,
    phone: null,
    role: 'super_admin',
    permissions: [...ADMIN_PERMISSIONS],
    isActive: true,
    tokenVersion: 1,
  };
}

function verifyAdminLogin(
  identifier: string,
  password: string,
): { ok: true; admin: AuthenticatedAdmin } | { ok: false; reason: 'suspended' | 'invalid' } {
  const raw = identifier.trim();
  const normUser = raw.toLowerCase();
  const normDigits = raw.replace(/\D/g, '');
  if (!normUser || !password) return { ok: false, reason: 'invalid' };

  const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const envUser = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  const envPass = getEnvAdminPasscode();
  if ((envEmail || envUser) && envPass) {
    const emailOk = Boolean(envEmail && timingSafeEqualString(normUser, envEmail));
    const userOk = Boolean(envUser && timingSafeEqualString(normUser, envUser));
    const passOk = timingSafeEqualString(password, envPass);
    if ((emailOk || userOk) && passOk) {
      return { ok: true, admin: getSuperAdminProfile() };
    }
  } else if (adminConfig.adminUsername && adminConfig.adminPasswordSalt && adminConfig.adminPasswordHash) {
    const userOk = timingSafeEqualString(normUser, adminConfig.adminUsername.toLowerCase());
    const passOk = verifyPassword(password, adminConfig.adminPasswordSalt, adminConfig.adminPasswordHash);
    if (userOk && passOk) {
      return { ok: true, admin: getSuperAdminProfile() };
    }
  }

  let matched: AdminRecord | null = null;
  for (const a of adminsById.values()) {
    const byUsername = Boolean(a.username && a.username.toLowerCase() === normUser);
    const byEmail = Boolean(a.email && a.email.toLowerCase() === normUser);
    const byPhone = Boolean(
      a.phone && normDigits.length >= 7 && a.phone.replace(/\D/g, '') === normDigits,
    );
    if (byUsername || byEmail || byPhone) {
      matched = a;
      break;
    }
  }
  if (!matched) return { ok: false, reason: 'invalid' };
  if (!verifyPassword(password, matched.passwordSalt, matched.passwordHash)) {
    return { ok: false, reason: 'invalid' };
  }
  if (matched.isActive === false) return { ok: false, reason: 'suspended' };

  matched.lastLoginAt = new Date().toISOString();
  matched.updatedAt = matched.lastLoginAt;
  saveStore();

  return {
    ok: true,
    admin: {
      id: matched.id,
      username: matched.username,
      label: matched.label || '',
      email: matched.email || null,
      phone: matched.phone || null,
      role: 'sub_admin',
      permissions: sanitizePermissions(matched.permissions),
      isActive: true,
      tokenVersion: Number(matched.tokenVersion || 1),
    },
  };
}

function isReservedAdminUsername(username: string): boolean {
  const norm = username.trim().toLowerCase();
  const envUser = getEnvAdminUsername();
  if (envUser && norm === envUser) return true;
  if (adminConfig.adminUsername && norm === adminConfig.adminUsername.toLowerCase()) return true;
  for (const a of adminsById.values()) {
    if (a.username && a.username.toLowerCase() === norm) return true;
  }
  return false;
}

function createAdminSession(admin?: AuthenticatedAdmin): string {
  const profile = admin || getSuperAdminProfile();
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  adminSessionsByToken.set(token, now);
  adminSessionMetaByToken.set(token, {
    adminId: profile.id,
    role: profile.role,
    username: profile.username,
    tokenVersion: profile.tokenVersion,
    createdAt: now,
  });
  saveStore();
  return token;
}

function getAdminToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || !adminSessionsByToken.has(token)) return null;
  return token;
}

function getAuthenticatedAdmin(req: Request): AuthenticatedAdmin | null {
  const token = getAdminToken(req);
  if (!token) return null;
  const meta = adminSessionMetaByToken.get(token);
  if (!meta || meta.role === 'super_admin' || meta.adminId === 'super_admin') {
    return getSuperAdminProfile();
  }
  const sub = adminsById.get(meta.adminId);
  if (!sub || sub.isActive === false) return null;
  if (Number(meta.tokenVersion || 1) !== Number(sub.tokenVersion || 1)) return null;
  return {
    id: sub.id,
    username: sub.username,
    label: sub.label || '',
    email: sub.email || null,
    phone: sub.phone || null,
    role: 'sub_admin',
    permissions: sanitizePermissions(sub.permissions),
    isActive: true,
    tokenVersion: Number(sub.tokenVersion || 1),
  };
}

function requireAdmin(req: Request, res: Response): AuthenticatedAdmin | null {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    res.status(401).json({ error: 'ADMIN_UNAUTHORIZED', message: 'Please log in as admin.' });
    return null;
  }
  return admin;
}

function requireSuperAdmin(req: Request, res: Response): AuthenticatedAdmin | null {
  const admin = requireAdmin(req, res);
  if (!admin) return null;
  if (admin.role !== 'super_admin') {
    res.status(403).json({ error: 'FORBIDDEN', message: 'Only the Super Admin can perform this action.' });
    return null;
  }
  return admin;
}

function requireAdminPermission(
  req: Request,
  res: Response,
  required: AdminPermission | AdminPermission[],
): AuthenticatedAdmin | null {
  const admin = requireAdmin(req, res);
  if (!admin) return null;
  if (admin.role === 'super_admin') return admin;
  const list = Array.isArray(required) ? required : [required];
  const hasAny = list.some((p) => admin.permissions.includes(p));
  if (!hasAny) {
    res.status(403).json({
      error: 'FORBIDDEN',
      message: 'You do not have permission to perform this action.',
    });
    return null;
  }
  return admin;
}

function sanitizeDisplayFileName(raw: string, fallbackExt: string): string {
  const base = path.basename(raw.replace(/[\r\n\t\0]/g, '')).trim();
  const cleaned = base.replace(/[^A-Za-z0-9._\- ()]/g, '').slice(0, 80);
  return cleaned || `receipt${fallbackExt}`;
}

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

const app = express();
app.set('trust proxy', 1);

const standardJsonParser = express.json({
  limit: '1mb',
  verify: (req: RawBodyRequest, _res, buf) => {
    req.rawBody = buf;
  },
});

const withdrawalIdempotencyMap = new Map<string, string>();

app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
  }
  if (req.path === '/api/movantra/upload-receipt' || req.path === '/api/tasks/post-meal') {
    next();
    return;
  }
  standardJsonParser(req, res, next);
});

// Real-time Server-Sent Events stream (broadcasts only non-sensitive invalidation signals)
app.get('/api/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

  sseClients.add(res);
  const keepAlive = setInterval(() => {
    try {
      res.write(': keep-alive\n\n');
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

// Public config readiness status (never leaks key material or private group invite URL)
app.get('/api/config/status', (_req: Request, res: Response) => {
  res.json({
    movantraConfigured: Boolean(getMovantraSecretKey()),
    movantraMode: getMovantraMode(),
    movantraPublicKey: getMovantraPublicKey() || null,
    jwtSecretConfigured: (process.env.JWT_SECRET || '').trim().length >= 32,
    whatsappGroupConfigured: Boolean(getSafeWhatsAppGroupUrl()),
    whatsappAccessMode: getWhatsAppAccessMode(),
    minWithdrawalNaira: getMinWithdrawalNaira(),
    plans: PLANS,
    allPlans: getAllPlans(),
  });
});

app.get('/api/config/whatsapp', (req: Request, res: Response) => {
  const auth = getAuthenticatedMember(req);
  res.json(getWhatsAppAccessForMember(auth?.member || null));
});

// Upload payment receipt linked to a pending or verified Movantra reference, then return WhatsApp group URL
app.post(
  '/api/movantra/upload-receipt',
  express.json({ limit: '8mb' }),
  (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const pendingToken = typeof body.pendingToken === 'string' ? body.pendingToken.trim() : '';
    const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
    const fileNameRaw = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const fileBase64Raw = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
    const senderNote =
      typeof body.senderNote === 'string' ? body.senderNote.replace(/[\r\n\0]/g, ' ').trim().slice(0, 120) : '';

    const authMember = getAuthenticatedMember(req);
    let member: MemberRecord | undefined;
    let effectiveRef = reference;

    if (authMember) {
      member = authMember.member;
      if (!effectiveRef) {
        effectiveRef = member.movantraReference || `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
      }
      if (!paymentsByRef.has(effectiveRef)) {
        paymentsByRef.set(effectiveRef, {
          reference: effectiveRef,
          memberId: member.id,
          plan: member.plan,
          expectedAmountKobo: PLANS[member.plan].amountKobo,
          verified: false,
          createdAt: new Date().toISOString(),
        });
      }
    } else {
      if (!pendingToken) {
        res.status(401).json({ error: 'UNAUTHORIZED', message: 'Payment session expired. Please log in to upload your receipt.' });
        return;
      }
      if (!REF_RE.test(effectiveRef)) {
        res.status(400).json({ error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' });
        return;
      }
      const memberId = pendingTokenToMemberId.get(pendingToken);
      member = memberId ? membersById.get(memberId) : undefined;
      const payment = paymentsByRef.get(effectiveRef);
      if (!member || !payment || payment.memberId !== member.id) {
        res.status(403).json({
          error: 'FORBIDDEN',
          message: 'Could not verify ownership of this payment reference.',
        });
        return;
      }
    }
    if (!REF_RE.test(effectiveRef)) {
      res.status(400).json({ error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' });
      return;
    }

    const rule = ALLOWED_RECEIPT_TYPES[mimeType];
    if (!rule) {
      res.status(400).json({
        error: 'INVALID_FILE_TYPE',
        message: 'Please upload a PNG, JPG, WEBP image or a PDF receipt.',
      });
      return;
    }

    if (!fileBase64Raw) {
      res.status(400).json({ error: 'EMPTY_FILE', message: 'Please choose your receipt file.' });
      return;
    }

    // Strip optional data URL prefix if client sent one
    const cleanedBase64 = fileBase64Raw.replace(/^data:[A-Za-z0-9/+\-.]+;base64,/, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
      res.status(400).json({ error: 'INVALID_ENCODING', message: 'Receipt file could not be read.' });
      return;
    }

    const fileBuffer = Buffer.from(cleanedBase64, 'base64');
    if (fileBuffer.length === 0 || fileBuffer.length > MAX_RECEIPT_BYTES) {
      res.status(400).json({
        error: 'INVALID_FILE_SIZE',
        message: 'Receipt file must be under 5 MB.',
      });
      return;
    }

    if (!rule.matchesMagic(fileBuffer)) {
      res.status(400).json({
        error: 'INVALID_FILE_SIGNATURE',
        message: 'The uploaded file content does not match a valid PNG, JPG, WEBP, or PDF receipt.',
      });
      return;
    }

    // Store receipt outside public/dist directories with a server-generated filename and path boundary check
    const receiptId = `rcp_${crypto.randomBytes(8).toString('hex')}`;
    const storedFileName = `${receiptId}${rule.ext}`;
    const resolvedTarget = path.resolve(RECEIPTS_DIR, storedFileName);
    if (!resolvedTarget.startsWith(RECEIPTS_DIR + path.sep)) {
      res.status(400).json({ error: 'INVALID_PATH', message: 'Invalid storage path.' });
      return;
    }

    try {
      fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
      fs.writeFileSync(resolvedTarget, fileBuffer, { mode: 0o600 });
    } catch {
      res.status(500).json({
        error: 'RECEIPT_SAVE_FAILED',
        message: 'Unable to save your receipt right now. Please try again.',
      });
      return;
    }

    const originalName = sanitizeDisplayFileName(fileNameRaw, rule.ext);
    const record: ReceiptRecord = {
      id: receiptId,
      reference: effectiveRef,
      memberId: member.id,
      originalName,
      storedFileName,
      mimeType,
      sizeBytes: fileBuffer.length,
      senderNote,
      uploadedAt: new Date().toISOString(),
    };
    receiptsByRef.set(effectiveRef, record);
    receiptsById.set(record.id, record);
    saveStore();
    broadcastEvent('receipts:updated');

    const waAccess = getWhatsAppAccessForMember(member);
    const sessionToken = createSessionToken(member.id);

    res.json({
      ok: true,
      receipt: {
        id: record.id,
        reference: record.reference,
        fileName: record.originalName,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        senderNote: record.senderNote,
        uploadedAt: record.uploadedAt,
      },
      whatsappGroupUrl: waAccess.unlocked ? waAccess.url : null,
      whatsappGroupConfigured: waAccess.configured,
      whatsappGroup: waAccess,
      sessionToken,
      member: sanitizeMember(member),
    });
  },
);

// Initialize Movantra Pay checkout / dynamic virtual account for Magnate or Tycoon Verification Pass
app.post('/api/movantra/initialize', async (req: Request, res: Response) => {
  const secretKey = getMovantraSecretKey();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const existingAuth = getAuthenticatedMember(req);

  let member: MemberRecord;
  let plan: PlanId;
  let reference: string;

  if (existingAuth && !body.password) {
    const planRaw = typeof body.plan === 'string' ? body.plan.trim().toLowerCase() : existingAuth.member.plan;
    if (planRaw !== 'magnate' && planRaw !== 'tycoon') {
      res.status(400).json({ error: 'INVALID_PLAN', message: 'Please select either Magnate or Tycoon.' });
      return;
    }
    plan = planRaw;
    member = existingAuth.member;
    member.plan = plan;
    reference = `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
    member.movantraReference = reference;
  } else {
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const usernameRaw = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const planRaw = typeof body.plan === 'string' ? body.plan.trim().toLowerCase() : '';

    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'INVALID_NAME', message: 'Please enter your full name.' });
      return;
    }
    const username = usernameRaw || email.split('@')[0] || 'member';
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      res.status(400).json({
        error: 'INVALID_USERNAME',
        message: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
      });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'INVALID_EMAIL', message: 'Please enter a valid email address.' });
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      res.status(400).json({ error: 'INVALID_PHONE', message: 'Please enter a valid phone number.' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ error: 'WEAK_PASSWORD', message: 'Password must be 4 characters or more.' });
      return;
    }
    if (planRaw !== 'magnate' && planRaw !== 'tycoon') {
      res.status(400).json({ error: 'INVALID_PLAN', message: 'Please select either Magnate or Tycoon.' });
      return;
    }

    plan = planRaw;
    const existingId = memberIdByEmail.get(email);
    if (existingId) {
      const existing = membersById.get(existingId);
      if (existing && existing.status === 'active') {
        res.status(409).json({
          error: 'EMAIL_EXISTS',
          message: 'An active Impactra account with this email already exists. Please log in instead.',
        });
        return;
      }
    }
    if (isReservedAdminUsername(username)) {
      res.status(409).json({
        error: 'USERNAME_TAKEN',
        message: 'This username is unavailable. Please choose a different username.',
      });
      return;
    }
    const existingUsernameId = memberIdByUsername.get(username);
    if (existingUsernameId && existingUsernameId !== existingId) {
      res.status(409).json({
        error: 'USERNAME_TAKEN',
        message: 'This username is already taken. Please choose another username.',
      });
      return;
    }

    reference = `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
    const { salt, hash } = hashPassword(password);
    const memberId = existingId || `mem_${crypto.randomBytes(8).toString('hex')}`;
    const prev = existingId ? membersById.get(existingId) : undefined;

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
      movantraReference: reference,
      walletBalance: prev?.walletBalance || 0,
      foodStreak: prev?.foodStreak || 0,
      lastMealAt: prev?.lastMealAt || null,
      lastStreakAt: prev?.lastStreakAt || null,
      completedCustomJobs: prev?.completedCustomJobs || {},
      mealPosts: prev?.mealPosts || [],
      withdrawals: prev?.withdrawals || [],
      activity: prev?.activity || [],
      createdAt: prev?.createdAt || new Date().toISOString(),
      activatedAt: null,
    };

    membersById.set(memberId, member);
    memberIdByEmail.set(email, memberId);
    memberIdByUsername.set(username, memberId);
  }

  const spec = PLANS[plan];
  paymentsByRef.set(reference, {
    reference,
    memberId: member.id,
    plan,
    expectedAmountKobo: spec.amountKobo,
    verified: false,
    createdAt: new Date().toISOString(),
  });

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const pendingToken = crypto.randomBytes(24).toString('hex');
  pendingTokenToMemberId.set(pendingToken, member.id);
  const sessionToken = createSessionToken(member.id);
  saveStore();
  broadcastEvent('members:updated');

  if (!secretKey) {
    res.status(503).json({
      status: false,
      accountCreated: true,
      error: 'MOVANTRA_NOT_CONFIGURED',
      reference,
      pendingToken,
      sessionToken,
      member: sanitizeMember(member),
      message:
        'Your account has been created with Payment Pending! Movantra Pay is not configured yet — you can open your dashboard or log in anytime.',
    });
    return;
  }

  try {
    const vaPath = getMovantraEndpoint('MOVANTRA_VIRTUAL_ACCOUNT_PATH', '/virtual-accounts');
    const amountKobo = spec.amountNaira * 100;
    const customer_ref =
      [body.customer_ref, body.customerRef, body.userId, body.uid, member.id]
        .find((v) => typeof v === 'string' && v.trim())
        ?.trim()
        .slice(0, 80) || `impactra_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const vaPayload = {
      customer_ref,
      type: 'dynamic',
      account_type: 'dynamic',
      amount: amountKobo,
      currency: 'NGN',
      reference,
      expires_at: expiresAt,
      name: member.fullName,
      email: member.email,
      phone: member.phone,
      account_name: member.fullName,
      customer: { customer_ref, name: member.fullName, email: member.email, phone: member.phone },
      metadata: {
        customer_ref,
        member_id: member.id,
        full_name: member.fullName,
        username: member.username,
        phone: member.phone,
        plan,
        plan_name: spec.name,
      },
    };
    const sentPayloadKeys = Object.keys(vaPayload);
    console.log('[movantra] outgoing request', {
      path: vaPath,
      payloadKeys: sentPayloadKeys,
      hasCustomerRef: Boolean(vaPayload.customer_ref),
      customer_ref: vaPayload.customer_ref,
    });
    const result = await movantraFetch(vaPath, {
      method: 'POST',
      body: vaPayload,
    });

    const rawData = (result.data?.data as Record<string, unknown> | undefined) || result.data || {};
    const node = (rawData.virtual_account as Record<string, unknown> | undefined) || rawData;
    const accountNumber = String(node.account_number || node.accountNumber || node.nuban || '').trim();
    if (!result.ok || !accountNumber) {
      res.status(result.httpOk ? 502 : result.status || 502).json({
        status: false,
        accountCreated: true,
        error: 'MOVANTRA_TRANSFER_FAILED',
        reference,
        customer_ref,
        sentPayloadKeys,
        pendingToken,
        sessionToken,
        member: sanitizeMember(member),
        message:
          result.message ||
          'Your account was created, but Movantra Pay could not generate a bank transfer virtual account right now. You can open your dashboard or retry payment later.',
      });
      return;
    }

    const finalRef = String(node.reference || node.tx_ref || reference);
    if (finalRef !== reference) {
      member.movantraReference = finalRef;
      paymentsByRef.set(finalRef, {
        reference: finalRef,
        memberId: member.id,
        plan,
        expectedAmountKobo: spec.amountKobo,
        verified: false,
        createdAt: new Date().toISOString(),
      });
      saveStore();
    }

    const bankObj = node.bank as { name?: string } | undefined;
    res.json({
      status: true,
      accountCreated: true,
      mode: 'bank_transfer',
      reference: finalRef,
      pendingToken,
      sessionToken,
      member: sanitizeMember(member),
      plan,
      firstName: member.fullName.split(/\s+/)[0] || member.fullName,
      accountNumber,
      accountName: String(node.account_name || node.accountName || 'IMPACTRA NETWORK'),
      bankName: String(node.bank_name || node.bankName || bankObj?.name || 'Movantra Virtual Bank'),
      expiresAt: String(node.expires_at || node.account_expires_at || expiresAt),
      displayText: String(node.display_text || 'Send the exact amount to the account number shown.'),
      amountNaira: spec.amountNaira,
      planName: spec.name,
    });
  } catch {
    res.status(502).json({
      status: false,
      accountCreated: true,
      error: 'MOVANTRA_NETWORK_ERROR',
      reference,
      pendingToken,
      sessionToken,
      member: sanitizeMember(member),
      message:
        'Your account was created, but we could not reach Movantra Pay right now. You can open your dashboard or retry payment anytime.',
    });
  }
});

// Switch pending plan on the Payment Page and generate a new Movantra virtual account
app.post('/api/movantra/switch-plan', async (req: Request, res: Response) => {
  if (!getMovantraSecretKey()) {
    res.status(503).json({
      error: 'MOVANTRA_NOT_CONFIGURED',
      message: 'Movantra Pay is not configured on the server.',
    });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const pendingToken = typeof body.pendingToken === 'string' ? body.pendingToken.trim() : '';
  const planRaw = typeof body.plan === 'string' ? body.plan.trim().toLowerCase() : '';

  if (!pendingToken) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Payment session expired. Please register again.' });
    return;
  }
  if (planRaw !== 'magnate' && planRaw !== 'tycoon') {
    res.status(400).json({ error: 'INVALID_PLAN', message: 'Please choose Magnate or Tycoon.' });
    return;
  }

  const memberId = pendingTokenToMemberId.get(pendingToken);
  const member = memberId ? membersById.get(memberId) : undefined;
  if (!member || member.status === 'active') {
    res.status(404).json({ error: 'SESSION_NOT_FOUND', message: 'Pending registration not found.' });
    return;
  }

  const plan: PlanId = planRaw;
  const spec = PLANS[plan];
  const reference = `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  try {
    const vaPath = getMovantraEndpoint('MOVANTRA_VIRTUAL_ACCOUNT_PATH', '/virtual-accounts');
    const amountKobo = spec.amountNaira * 100;
    const customer_ref =
      [body.customer_ref, body.customerRef, body.userId, body.uid, member.id]
        .find((v) => typeof v === 'string' && v.trim())
        ?.trim()
        .slice(0, 80) || `impactra_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const vaPayload = {
      customer_ref,
      type: 'dynamic',
      account_type: 'dynamic',
      amount: amountKobo,
      currency: 'NGN',
      reference,
      expires_at: expiresAt,
      name: member.fullName,
      email: member.email,
      phone: member.phone,
      account_name: member.fullName,
      customer: { customer_ref, name: member.fullName, email: member.email, phone: member.phone },
      metadata: {
        customer_ref,
        member_id: member.id,
        full_name: member.fullName,
        phone: member.phone,
        plan,
        plan_name: spec.name,
      },
    };
    const sentPayloadKeys = Object.keys(vaPayload);
    console.log('[movantra] outgoing request', {
      path: vaPath,
      payloadKeys: sentPayloadKeys,
      hasCustomerRef: Boolean(vaPayload.customer_ref),
      customer_ref: vaPayload.customer_ref,
    });
    const result = await movantraFetch(vaPath, {
      method: 'POST',
      body: vaPayload,
    });

    const rawData = (result.data?.data as Record<string, unknown> | undefined) || result.data || {};
    const node = (rawData.virtual_account as Record<string, unknown> | undefined) || rawData;
    const accountNumber = String(node.account_number || node.accountNumber || node.nuban || '').trim();
    if (!result.ok || !accountNumber) {
      res.status(result.httpOk ? 502 : result.status || 502).json({
        error: 'MOVANTRA_TRANSFER_FAILED',
        customer_ref,
        sentPayloadKeys,
        message: result.message || 'Could not generate a new Movantra account for the selected plan.',
      });
      return;
    }

    const finalRef = String(node.reference || node.tx_ref || reference);
    member.plan = plan;
    member.movantraReference = finalRef;
    paymentsByRef.set(finalRef, {
      reference: finalRef,
      memberId: member.id,
      plan,
      expectedAmountKobo: spec.amountKobo,
      verified: false,
      createdAt: new Date().toISOString(),
    });
    saveStore();

    const bankObj = node.bank as { name?: string } | undefined;
    res.json({
      mode: 'bank_transfer',
      reference: finalRef,
      pendingToken,
      plan,
      firstName: member.fullName.split(/\s+/)[0] || member.fullName,
      accountNumber,
      accountName: String(node.account_name || node.accountName || 'IMPACTRA NETWORK'),
      bankName: String(node.bank_name || node.bankName || bankObj?.name || 'Movantra Virtual Bank'),
      expiresAt: String(node.expires_at || node.account_expires_at || expiresAt),
      displayText: String(node.display_text || 'Send the exact amount to the account number shown.'),
      amountNaira: spec.amountNaira,
      planName: spec.name,
    });
  } catch {
    res.status(502).json({
      error: 'MOVANTRA_NETWORK_ERROR',
      message: 'Unable to reach Movantra Pay right now.',
    });
  }
});

// Verify Movantra transaction server-side before activating member account
app.get('/api/movantra/verify/:reference', async (req: Request, res: Response) => {
  const reference = String(req.params.reference || '').trim();
  if (!REF_RE.test(reference)) {
    res.status(400).json({ error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' });
    return;
  }

  if (!getMovantraSecretKey()) {
    res.status(503).json({
      error: 'MOVANTRA_NOT_CONFIGURED',
      message: 'Movantra secret key is missing on the server.',
    });
    return;
  }

  const pending = paymentsByRef.get(reference);
  if (!pending) {
    res.status(404).json({
      error: 'PAYMENT_NOT_FOUND',
      message: 'Payment reference was not found. Please start registration again.',
    });
    return;
  }

  if (pending.verified) {
    const member = membersById.get(pending.memberId);
    if (!member) {
      res.status(404).json({ error: 'MEMBER_NOT_FOUND', message: 'Account not found.' });
      return;
    }
    const token = createSessionToken(member.id);
    res.json({ verified: true, token, member: sanitizeMember(member) });
    return;
  }

  try {
    const verifyPath = getMovantraEndpoint('MOVANTRA_VERIFY_PATH', '/transactions/verify/{reference}');
    const result = await movantraFetch(verifyPath, { method: 'GET', params: { reference } });
    const rawData = (result.data?.data as Record<string, unknown> | undefined) || result.data || {};
    const tx = (rawData.transaction as Record<string, unknown> | undefined) || rawData;
    const rawStatus = String(tx.status || tx.payment_status || '').trim().toLowerCase();
    const isSuccess =
      rawStatus === 'success' || rawStatus === 'successful' || rawStatus === 'paid' || rawStatus === 'completed';
    const currency = String(tx.currency || 'NGN').trim().toUpperCase();
    const amountKobo = Number(tx.amount_kobo ?? tx.amountKobo ?? tx.amount ?? 0);
    const txRef = String(tx.reference || tx.tx_ref || '').trim();

    if (
      !result.ok ||
      !isSuccess ||
      currency !== 'NGN' ||
      Math.round(amountKobo) !== pending.expectedAmountKobo ||
      (txRef && txRef !== reference)
    ) {
      res.status(402).json({
        verified: false,
        error: 'PAYMENT_NOT_CONFIRMED',
        message:
          result.message ||
          'Payment has not been confirmed yet. If you just paid, please wait a moment and retry.',
      });
      return;
    }

    const member = activateMemberIdempotent(reference);
    if (!member) {
      res.status(404).json({ error: 'MEMBER_NOT_FOUND', message: 'Account could not be activated.' });
      return;
    }

    broadcastEvent('members:updated');
    const token = createSessionToken(member.id);
    res.json({ verified: true, token, member: sanitizeMember(member) });
  } catch {
    res.status(502).json({
      error: 'MOVANTRA_VERIFY_ERROR',
      message: 'Unable to verify payment with Movantra Pay right now.',
    });
  }
});

// Movantra Webhook with constant-time HMAC signature verification
app.post('/api/movantra/webhook', (req: RawBodyRequest, res: Response) => {
  const webhookSecret = getMovantraWebhookSecret();
  if (!webhookSecret) {
    res.status(503).send('Not configured');
    return;
  }

  const signature = String(
    req.headers['x-movantra-signature'] ||
      req.headers['movantra-signature'] ||
      req.headers['x-webhook-signature'] ||
      '',
  )
    .trim()
    .replace(/^sha(?:256|512)=/i, '');
  const rawBody = req.rawBody;
  if (!signature || !rawBody) {
    res.status(401).send('Missing signature');
    return;
  }

  const sha256Hex = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const sha512Hex = crypto.createHmac('sha512', webhookSecret).update(rawBody).digest('hex');
  if (!timingSafeHexMatch(signature, sha256Hex) && !timingSafeHexMatch(signature, sha512Hex)) {
    res.status(401).send('Invalid signature');
    return;
  }

  const event = req.body as {
    event?: string;
    type?: string;
    data?: {
      reference?: string;
      tx_ref?: string;
      transfer_code?: string;
      status?: string;
      amount?: number;
      amount_kobo?: number;
      currency?: string;
    };
  };
  const eventName = String(event?.event || event?.type || '').trim().toLowerCase();
  const data = event?.data || {};
  const status = String(data.status || '').trim().toLowerCase();
  const ref = String(data.reference || data.tx_ref || '').trim();
  const transferCode = String(data.transfer_code || '').trim();

  const isChargeSuccess =
    (eventName === 'charge.success' ||
      eventName === 'payment.success' ||
      eventName === 'transaction.success' ||
      eventName === 'collection.success') &&
    (status === 'success' || status === 'successful' || status === 'paid' || status === 'completed');

  const isTransferSuccess =
    eventName === 'transfer.success' || eventName === 'payout.success' || eventName === 'payout.completed';
  const isTransferFailed =
    eventName === 'transfer.failed' ||
    eventName === 'transfer.reversed' ||
    eventName === 'payout.failed' ||
    eventName === 'payout.reversed';

  if (isChargeSuccess && ref) {
    const pending = paymentsByRef.get(ref);
    const amountKobo = Number(data.amount_kobo ?? data.amount ?? 0);
    if (
      pending &&
      String(data.currency || 'NGN').toUpperCase() === 'NGN' &&
      Math.round(amountKobo) === pending.expectedAmountKobo
    ) {
      activateMemberIdempotent(ref);
      broadcastEvent('members:updated');
    }
  } else if (isTransferSuccess) {
    const w =
      (transferCode && withdrawalsByTransferCode.get(transferCode)) ||
      (ref && withdrawalsByRef.get(ref));
    if (w && w.status !== 'paid') {
      w.status = 'paid';
      w.paidAt = new Date().toISOString();
      w.note = 'Paid via Movantra transfer';
      const member = membersById.get(w.memberId);
      if (member) syncWithdrawalActivityStatus(member, w.id, 'paid');
      broadcastEvent('withdrawals:updated');
    }
  } else if (isTransferFailed) {
    const w =
      (transferCode && withdrawalsByTransferCode.get(transferCode)) ||
      (ref && withdrawalsByRef.get(ref));
    if (w && !w.refunded && w.status !== 'paid') {
      refundWithdrawalIdempotent(w, 'failed');
      broadcastEvent('withdrawals:updated');
    }
  }

  res.status(200).send('OK');
});

// Register unpaid member account immediately (before Movantra checkout)
app.post('/api/auth/register', (req: Request, res: Response) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const usernameRaw = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const planRaw = typeof body.plan === 'string' ? body.plan.trim().toLowerCase() : '';

  if (fullName.length < 2 || fullName.length > 100) {
    res.status(400).json({ ok: false, error: 'INVALID_NAME', message: 'Please enter your full name.' });
    return;
  }
  const username = usernameRaw || email.split('@')[0] || 'member';
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    res.status(400).json({
      ok: false,
      error: 'INVALID_USERNAME',
      message: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
    });
    return;
  }
  if (isReservedAdminUsername(username)) {
    res.status(409).json({
      ok: false,
      error: 'USERNAME_TAKEN',
      message: 'This username is unavailable. Please choose a different username.',
    });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ ok: false, error: 'INVALID_EMAIL', message: 'Please enter a valid email address.' });
    return;
  }
  if (phone.replace(/\D/g, '').length < 10) {
    res.status(400).json({ ok: false, error: 'INVALID_PHONE', message: 'Please enter a valid phone number.' });
    return;
  }
  if (password.length < 4) {
    res.status(400).json({ ok: false, error: 'WEAK_PASSWORD', message: 'Password must be 4 characters or more.' });
    return;
  }
  if (planRaw !== 'magnate' && planRaw !== 'tycoon') {
    res.status(400).json({ ok: false, error: 'INVALID_PLAN', message: 'Please select either Magnate or Tycoon.' });
    return;
  }

  const plan: PlanId = planRaw;
  const existingId = memberIdByEmail.get(email);
  const existing = existingId ? membersById.get(existingId) : undefined;
  if (existing && existing.status === 'active') {
    res.status(409).json({
      ok: false,
      error: 'EMAIL_EXISTS',
      message: 'An active Impactra account with this email already exists. Please log in instead.',
    });
    return;
  }
  const existingUsernameId = memberIdByUsername.get(username);
  if (existingUsernameId && existingUsernameId !== existingId) {
    res.status(409).json({
      ok: false,
      error: 'USERNAME_TAKEN',
      message: 'This username is already taken. Please choose another username.',
    });
    return;
  }

  const { salt, hash } = hashPassword(password);
  const memberId = existingId || `mem_${crypto.randomBytes(8).toString('hex')}`;
  const reference = existing?.movantraReference || `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;

  const member: MemberRecord = {
    id: memberId,
    fullName,
    username,
    email,
    phone,
    passwordSalt: salt,
    passwordHash: hash,
    plan,
    status: 'pending',
    movantraReference: reference,
    walletBalance: existing?.walletBalance || 0,
    foodStreak: existing?.foodStreak || 0,
    lastMealAt: existing?.lastMealAt || null,
    lastStreakAt: existing?.lastStreakAt || null,
    completedCustomJobs: existing?.completedCustomJobs || {},
    mealPosts: existing?.mealPosts || [],
    withdrawals: existing?.withdrawals || [],
    activity: existing?.activity || [],
    createdAt: existing?.createdAt || new Date().toISOString(),
    activatedAt: null,
  };

  membersById.set(memberId, member);
  memberIdByEmail.set(email, memberId);
  memberIdByUsername.set(username, memberId);
  paymentsByRef.set(reference, {
    reference,
    memberId,
    plan,
    expectedAmountKobo: PLANS[plan].amountKobo,
    verified: false,
    createdAt: new Date().toISOString(),
  });
  const pendingToken = crypto.randomBytes(24).toString('hex');
  pendingTokenToMemberId.set(pendingToken, memberId);
  const token = createSessionToken(member.id);
  saveStore();
  broadcastEvent('members:updated');

  res.status(201).json({
    ok: true,
    role: 'member',
    token,
    sessionToken: token,
    pendingToken,
    reference,
    member: sanitizeMember(member),
  });
});

// Dedicated admin login alias (in addition to unified /api/auth/login)
app.post('/api/admin/login', (req: Request, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const identifier = String(body.identifier ?? body.email ?? body.username ?? body.phone ?? '').trim();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!identifier || !password) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_CREDENTIALS',
        message: 'Enter your admin username, email, or phone and password.',
      });
      return;
    }
    const verified = verifyAdminLogin(identifier, password);
    if (!verified.ok) {
      if (verified.reason === 'suspended') {
        res.status(403).json({
          ok: false,
          error: 'ACCOUNT_SUSPENDED',
          message: 'This admin account is suspended.',
        });
        return;
      }
      res.status(401).json({
        ok: false,
        error: 'INVALID_CREDENTIALS',
        message: 'Incorrect admin username, email, phone, or password.',
      });
      return;
    }
    const token = createAdminSession(verified.admin);
    res.json({ ok: true, role: 'admin', token, admin: verified.admin });
  } catch (err) {
    console.error('[/api/admin/login] Unexpected error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({
      ok: false,
      error: 'SERVER_ERROR',
      message: 'A server error occurred while logging in. Please check server logs.',
    });
  }
});

// Unified login route (supports member email/username + super_admin/sub_admin username/email/phone)
app.post('/api/auth/login', (req: Request, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const identifierRaw =
      typeof body.identifier === 'string'
        ? body.identifier
        : typeof body.email === 'string'
          ? body.email
          : typeof body.username === 'string'
            ? body.username
            : typeof body.phone === 'string'
              ? body.phone
              : '';
    const identifier = identifierRaw.trim().toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_CREDENTIALS',
        message: 'Enter your username, email, or phone and password.',
      });
      return;
    }

    const adminCheck = verifyAdminLogin(identifierRaw, password);
    if (adminCheck.ok) {
      const adminToken = createAdminSession(adminCheck.admin);
      res.json({ ok: true, role: 'admin', token: adminToken, admin: adminCheck.admin });
      return;
    }
    if (adminCheck.reason === 'suspended') {
      res.status(403).json({
        ok: false,
        error: 'ACCOUNT_SUSPENDED',
        message: 'This admin account has been suspended. Contact the Super Admin.',
      });
      return;
    }

    const memberId = memberIdByEmail.get(identifier) || memberIdByUsername.get(identifier);
    const member = memberId ? membersById.get(memberId) : undefined;
    if (!member || !verifyPassword(password, member.passwordSalt, member.passwordHash)) {
      res.status(401).json({
        ok: false,
        error: 'INVALID_CREDENTIALS',
        message: 'Incorrect username, email, phone, or password.',
      });
      return;
    }
    if (member.isActive === false) {
      res.status(403).json({
        ok: false,
        error: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended. Please contact support.',
      });
      return;
    }

    const token = createSessionToken(member.id);
    res.json({ ok: true, role: 'member', token, member: sanitizeMember(member) });
  } catch (err) {
    console.error('[/api/auth/login] Unexpected error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({
      ok: false,
      error: 'SERVER_ERROR',
      message: 'A server error occurred while logging in. Please check server logs.',
    });
  }
});

app.get('/api/me', (req: Request, res: Response) => {
  const auth = getAuthenticatedMember(req);
  if (!auth) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please log in.' });
    return;
  }
  res.json({ member: sanitizeMember(auth.member) });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice('Bearer '.length).trim();
    sessionsByToken.delete(t);
    sessionMetaByToken.delete(t);
    saveStore();
  }
  res.json({ ok: true });
});

// Post What You Eat reward submission (supports validated meal photo upload up to 8 MB + 24h cooldown)
app.post(
  '/api/tasks/post-meal',
  express.json({ limit: '12mb' }),
  (req: Request, res: Response) => {
    const auth = getAuthenticatedMember(req);
    if (!auth) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please log in to post meals.' });
      return;
    }
    if (auth.member.status !== 'active') {
      res.status(403).json({
        error: 'ACCOUNT_PENDING',
        message: 'Your account is waiting for admin approval. Tasks unlock as soon as admin approves your deposit.',
      });
      return;
    }

    if (auth.member.lastMealAt) {
      const elapsed = Date.now() - new Date(auth.member.lastMealAt).getTime();
      if (elapsed < TASK_COOLDOWN_MS) {
        res.status(429).json({
          error: 'TASK_COOLDOWN',
          message: 'Post What You Eat is already done for today. Check back when the timer opens.',
          nextOpenAt: new Date(new Date(auth.member.lastMealAt).getTime() + TASK_COOLDOWN_MS).toISOString(),
        });
        return;
      }
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const titleRaw = typeof body.title === 'string' ? body.title.trim() : '';
    const fileNameRaw = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const fileBase64Raw = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';

    const allowedMealMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!allowedMealMimes.has(mimeType)) {
      res.status(400).json({
        error: 'INVALID_IMAGE_TYPE',
        message: 'Please add a JPG, PNG, or WEBP photo of your meal.',
      });
      return;
    }
    const rule = ALLOWED_RECEIPT_TYPES[mimeType];
    if (!rule || !fileBase64Raw) {
      res.status(400).json({ error: 'EMPTY_IMAGE', message: 'Please choose a photo of your meal.' });
      return;
    }

    const cleanedBase64 = fileBase64Raw.replace(/^data:[A-Za-z0-9/+\-.]+;base64,/, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
      res.status(400).json({ error: 'INVALID_ENCODING', message: 'Meal photo could not be read.' });
      return;
    }

    const fileBuffer = Buffer.from(cleanedBase64, 'base64');
    if (fileBuffer.length === 0 || fileBuffer.length > MAX_MEAL_BYTES) {
      res.status(400).json({ error: 'INVALID_FILE_SIZE', message: 'Meal photo must be under 8 MB.' });
      return;
    }

    if (!rule.matchesMagic(fileBuffer)) {
      res.status(400).json({
        error: 'INVALID_IMAGE_SIGNATURE',
        message: 'The selected file does not match a valid JPG, PNG, or WEBP photo.',
      });
      return;
    }

    // Save meal photo privately outside public/dist directories with server-generated filename
    const mealId = `meal_${crypto.randomBytes(8).toString('hex')}`;
    const storedFileName = `${mealId}${rule.ext}`;
    const resolvedTarget = path.resolve(MEALS_DIR, storedFileName);
    if (!resolvedTarget.startsWith(MEALS_DIR + path.sep)) {
      res.status(400).json({ error: 'INVALID_PATH', message: 'Invalid storage path.' });
      return;
    }

    try {
      fs.mkdirSync(MEALS_DIR, { recursive: true });
      fs.writeFileSync(resolvedTarget, fileBuffer, { mode: 0o600 });
    } catch {
      res.status(500).json({ error: 'MEAL_SAVE_FAILED', message: 'Could not save your meal photo right now.' });
      return;
    }

    const spec = PLANS[auth.member.plan];
    const now = new Date().toISOString();
    const displayName = sanitizeDisplayFileName(fileNameRaw || titleRaw, rule.ext);

    auth.member.walletBalance += spec.postReward;
    auth.member.lastMealAt = now;

    const post: MealPost = {
      id: mealId,
      title: titleRaw ? titleRaw.slice(0, 120) : displayName,
      imageUrl: '/images/earn-meal.webp',
      reward: spec.postReward,
      streakBonus: 0,
      createdAt: now,
    };

    auth.member.mealPosts.unshift(post);
    auth.member.activity.unshift({
      id: `act_${crypto.randomBytes(6).toString('hex')}`,
      label: 'Post What You Eat',
      amount: spec.postReward,
      direction: 'credit',
      createdAt: now,
    });

    broadcastEvent('members:updated');
    res.json({
      ok: true,
      reward: spec.postReward,
      post,
      member: sanitizeMember(auth.member),
    });
  },
);

// Daily Food Streak claim (separate 24h cooldown)
app.post('/api/tasks/claim-streak', (req: Request, res: Response) => {
  const auth = getAuthenticatedMember(req);
  if (!auth) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please log in to claim your streak.' });
    return;
  }
  if (auth.member.status !== 'active') {
    res.status(403).json({
      error: 'ACCOUNT_PENDING',
      message: 'Your account is waiting for admin approval. Tasks unlock as soon as admin approves your deposit.',
    });
    return;
  }

  if (auth.member.lastStreakAt) {
    const elapsed = Date.now() - new Date(auth.member.lastStreakAt).getTime();
    if (elapsed < TASK_COOLDOWN_MS) {
      res.status(429).json({
        error: 'TASK_COOLDOWN',
        message: 'Food Streak is already done for today. Check back when the timer opens.',
        nextOpenAt: new Date(new Date(auth.member.lastStreakAt).getTime() + TASK_COOLDOWN_MS).toISOString(),
      });
      return;
    }
  }

  const spec = PLANS[auth.member.plan];
  const now = new Date().toISOString();
  auth.member.foodStreak += 1;
  auth.member.walletBalance += spec.streakReward;
  auth.member.lastStreakAt = now;

  auth.member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: `Food Streak (Day ${auth.member.foodStreak})`,
    amount: spec.streakReward,
    direction: 'credit',
    createdAt: now,
  });

  broadcastEvent('members:updated');
  res.json({
    ok: true,
    reward: spec.streakReward,
    member: sanitizeMember(auth.member),
  });
});

// Public authenticated member jobs list
app.get('/api/jobs', (req: Request, res: Response) => {
  const auth = getAuthenticatedMember(req);
  if (!auth) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please log in.' });
    return;
  }
  const jobs = getCustomJobs().filter(
    (job) => job.targetPlan === 'all' || job.targetPlan === auth.member.plan,
  );
  res.json({ jobs });
});

// Complete an admin-posted custom job
app.post('/api/tasks/complete-job/:id', (req: Request, res: Response) => {
  const auth = getAuthenticatedMember(req);
  if (!auth) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please log in.' });
    return;
  }
  if (auth.member.status !== 'active') {
    res.status(403).json({
      error: 'ACCOUNT_PENDING',
      message: 'Your account is waiting for admin approval. Tasks unlock as soon as admin approves your deposit.',
    });
    return;
  }
  const jobId = String(req.params.id || '').trim();
  const job = getCustomJobs().find((j) => j.id === jobId);
  if (!job) {
    res.status(404).json({ error: 'JOB_NOT_FOUND', message: 'Task not found.' });
    return;
  }
  if (job.targetPlan !== 'all' && job.targetPlan !== auth.member.plan) {
    res.status(403).json({ error: 'PLAN_MISMATCH', message: 'This task is not available for your plan.' });
    return;
  }

  if (!auth.member.completedCustomJobs) {
    auth.member.completedCustomJobs = {};
  }
  const cooldownMs = Math.max(1, job.cooldownHours) * 60 * 60 * 1000;
  const lastAt = auth.member.completedCustomJobs[job.id];
  if (lastAt && Date.now() - new Date(lastAt).getTime() < cooldownMs) {
    res.status(429).json({
      error: 'TASK_COOLDOWN',
      message: `${job.title} is already completed. Check back when the timer resets.`,
    });
    return;
  }

  const now = new Date().toISOString();
  auth.member.completedCustomJobs[job.id] = now;
  auth.member.walletBalance += job.rewardNaira;
  auth.member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: job.title,
    amount: job.rewardNaira,
    direction: 'credit',
    createdAt: now,
  });

  broadcastEvent('members:updated');
  res.json({
    ok: true,
    reward: job.rewardNaira,
    member: sanitizeMember(auth.member),
  });
});

// Withdrawal request (default minimum ₦25,000, configurable by admin, starts as 'pending' until approved)
app.post('/api/withdrawals', (req: Request, res: Response) => {
  const auth = getAuthenticatedMember(req);
  if (!auth) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please log in.' });
    return;
  }
  if (auth.member.status !== 'active') {
    res.status(403).json({
      error: 'ACCOUNT_PENDING',
      message: 'Your account is waiting for admin approval before withdrawals can be requested.',
    });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const bankName = typeof body.bankName === 'string' ? body.bankName.trim() : '';
  const accountNumber = typeof body.accountNumber === 'string' ? body.accountNumber.replace(/\D/g, '') : '';
  const accountName = typeof body.accountName === 'string' ? body.accountName.trim() : '';
  const amount = Number(body.amount);
  const idemRaw =
    typeof body.idempotencyKey === 'string'
      ? body.idempotencyKey.trim()
      : String(req.headers['idempotency-key'] || '').trim();
  const idemKey = /^[A-Za-z0-9_-]{8,100}$/.test(idemRaw) ? `${auth.member.id}:${idemRaw}` : '';
  const minWithdrawal = getMinWithdrawalNaira();
  const bankCode = NIGERIAN_BANK_CODES[bankName] || '';

  if (idemKey && withdrawalIdempotencyMap.has(idemKey)) {
    const existingId = withdrawalIdempotencyMap.get(idemKey)!;
    const existing = withdrawalsById.get(existingId);
    res.json({
      ok: true,
      deduplicated: true,
      withdrawal: existing || null,
      member: sanitizeMember(auth.member),
    });
    return;
  }

  if (!bankCode) {
    res.status(400).json({ error: 'INVALID_BANK', message: 'Please select a supported Nigerian bank.' });
    return;
  }
  if (accountNumber.length !== 10) {
    res.status(400).json({ error: 'INVALID_ACCOUNT', message: 'Account number must be 10 digits.' });
    return;
  }
  if (accountName.length < 2) {
    res.status(400).json({ error: 'INVALID_NAME', message: 'Please confirm your account name.' });
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount < minWithdrawal) {
    res.status(400).json({
      error: 'MIN_WITHDRAWAL',
      message: `Minimum withdrawal is ₦${minWithdrawal.toLocaleString()}.`,
    });
    return;
  }
  if (amount > auth.member.walletBalance) {
    res.status(400).json({ error: 'INSUFFICIENT_BALANCE', message: 'Amount exceeds your available wallet balance.' });
    return;
  }

  const roundedAmount = Math.floor(amount);
  const now = new Date().toISOString();
  auth.member.walletBalance -= roundedAmount;

  const wdrId = `wdr_${crypto.randomBytes(6).toString('hex')}`;
  if (idemKey) withdrawalIdempotencyMap.set(idemKey, wdrId);
  const movantraReference = `IMPW_${crypto.randomBytes(8).toString('hex').toUpperCase()}`;

  const record: WithdrawalRecord = {
    id: wdrId,
    memberId: auth.member.id,
    memberName: auth.member.fullName,
    memberEmail: auth.member.email,
    bankName,
    bankCode,
    accountNumber,
    accountName,
    amount: roundedAmount,
    status: 'pending',
    movantraTransferCode: null,
    movantraReference,
    approvedAt: null,
    paidAt: null,
    rejectedAt: null,
    refunded: false,
    note: 'Pending review (24–48 hrs). Once approved, Movantra pays within 1 hr.',
    createdAt: now,
  };

  auth.member.withdrawals.unshift(record);
  withdrawalsById.set(record.id, record);
  withdrawalsByRef.set(record.movantraReference, record);

  auth.member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: `Withdrawal to ${bankName} (${accountNumber})`,
    amount: roundedAmount,
    direction: 'debit',
    status: 'pending',
    withdrawalId: record.id,
    createdAt: now,
  });

  broadcastEvent('withdrawals:updated');
  res.json({
    withdrawal: record,
    member: sanitizeMember(auth.member),
  });
});

// Admin Panel API routes
app.get('/api/admin/status', (req: Request, res: Response) => {
  const admin = getAuthenticatedAdmin(req);
  res.json({
    configured: isAdminConfigured() || adminsById.size > 0,
    envOverride: Boolean(getEnvAdminUsername() && getEnvAdminPasscode()),
    jwtSecretConfigured: (process.env.JWT_SECRET || '').trim().length >= 32,
    authenticated: Boolean(admin),
    admin,
  });
});

// One-time bootstrap claim when ADMIN_USERNAME / ADMIN_PASSCODE env vars are unset
app.post('/api/admin/claim', (req: Request, res: Response) => {
  if (isAdminConfigured()) {
    res.status(409).json({
      error: 'ADMIN_ALREADY_CONFIGURED',
      message: 'Admin account is already set up. Sign in from the normal login page.',
    });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    res.status(400).json({
      error: 'INVALID_ADMIN_USERNAME',
      message: 'Admin username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({
      error: 'WEAK_ADMIN_PASSWORD',
      message: 'Admin password must be between 6 and 128 characters.',
    });
    return;
  }

  const { salt, hash } = hashPassword(password);
  try {
    persistAdminConfig({
      ...adminConfig,
      adminUsername: username,
      adminPasswordSalt: salt,
      adminPasswordHash: hash,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not save admin credentials.' });
    return;
  }

  const superProfile = getSuperAdminProfile();
  const token = createAdminSession(superProfile);
  res.json({
    ok: true,
    token,
    configured: true,
    envOverride: false,
    admin: superProfile,
  });
});

app.post('/api/admin/logout', (req: Request, res: Response) => {
  const token = getAdminToken(req);
  if (token) {
    adminSessionsByToken.delete(token);
    adminSessionMetaByToken.delete(token);
    saveStore();
  }
  res.json({ ok: true });
});

app.get('/api/admin/overview', (req: Request, res: Response) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const effective = getEffectiveWhatsAppGroup();
  const canViewSettings = admin.role === 'super_admin' || admin.permissions.includes('settings');
  let activeMembers = 0;
  let pendingMembers = 0;
  for (const member of membersById.values()) {
    if (member.status === 'active') activeMembers += 1;
    else pendingMembers += 1;
  }
  let pendingWithdrawals = 0;
  for (const w of withdrawalsById.values()) {
    if (w.status === 'pending') pendingWithdrawals += 1;
  }

  res.json({
    admin,
    movantraMode: getMovantraMode(),
    whatsappGroupUrl: canViewSettings ? effective.url : null,
    whatsappSource: effective.source,
    whatsappAccessMode: getWhatsAppAccessMode(),
    whatsappGroupConfigured: Boolean(effective.url),
    envWhatsappConfigured: Boolean(normalizeWhatsAppUrl(process.env.WHATSAPP_GROUP_URL || '')),
    minWithdrawalNaira: getMinWithdrawalNaira(),
    stats: {
      activeMembers,
      pendingMembers,
      totalMembers: membersById.size,
      totalReceipts: receiptsById.size,
      pendingWithdrawals,
      totalJobs: 2 + getCustomJobs().length,
      totalPlans: getAllPlans().length,
    },
  });
});

app.put('/api/admin/settings', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'settings');
  if (!admin) return;
  const body = req.body && typeof req.body === 'object' ? req.body : {};

  let nextMin = getMinWithdrawalNaira();
  if (body.minWithdrawalNaira !== undefined) {
    const minAmt = Number(body.minWithdrawalNaira);
    if (!Number.isFinite(minAmt) || minAmt < 1000 || minAmt > 10000000) {
      res.status(400).json({
        error: 'INVALID_MIN_WITHDRAWAL',
        message: 'Minimum withdrawal must be between ₦1,000 and ₦10,000,000.',
      });
      return;
    }
    nextMin = Math.floor(minAmt);
  }

  let nextMode = getWhatsAppAccessMode();
  if (body.whatsappAccessMode !== undefined) {
    if (!WHATSAPP_ACCESS_MODES.has(body.whatsappAccessMode as WhatsAppAccessMode)) {
      res.status(400).json({
        error: 'INVALID_ACCESS_MODE',
        message: 'Choose paid_only, receipt_submitted, or all_users.',
      });
      return;
    }
    nextMode = body.whatsappAccessMode as WhatsAppAccessMode;
  }

  let nextWaUrl = adminConfig.whatsappGroupUrl ?? null;
  if (body.whatsappGroupUrl !== undefined) {
    const rawUrl = typeof body.whatsappGroupUrl === 'string' ? body.whatsappGroupUrl.trim() : '';
    if (!rawUrl) {
      nextWaUrl = null;
    } else {
      const validated = normalizeWhatsAppUrl(rawUrl);
      if (!validated) {
        res.status(400).json({
          error: 'INVALID_WHATSAPP_URL',
          message: 'Enter a valid link starting with https://chat.whatsapp.com/ or https://wa.me/.',
        });
        return;
      }
      nextWaUrl = validated;
    }
  }

  try {
    persistAdminConfig({
      ...adminConfig,
      minWithdrawalNaira: nextMin,
      whatsappAccessMode: nextMode,
      whatsappGroupUrl: nextWaUrl,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not save settings.' });
    return;
  }

  appendAuditLog({
    actorAdmin: admin,
    action: 'settings.updated',
    targetType: 'settings',
    details: `Updated settings (minWithdrawal: ₦${nextMin.toLocaleString()}, whatsappAccessMode: ${nextMode}).`,
  });
  saveStore();
  broadcastEvent('settings:updated');
  broadcastEvent('members:updated');
  const effective = getEffectiveWhatsAppGroup();
  res.json({
    ok: true,
    minWithdrawalNaira: nextMin,
    whatsappAccessMode: nextMode,
    whatsappGroupUrl: effective.url,
    whatsappSource: effective.source,
  });
});

// Admin Members Management: view, manually credit/adjust balance with comment
app.get('/api/admin/members', (req: Request, res: Response) => {
  if (!requireAdminPermission(req, res, ['users_view', 'users_manage', 'password_reset'])) return;
  const list = Array.from(membersById.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((m) => {
      const safe = sanitizeMember(m);
      return {
        id: safe.id,
        fullName: safe.fullName,
        username: safe.username,
        email: safe.email,
        phone: safe.phone,
        plan: safe.plan,
        planName: safe.planName,
        status: safe.status,
        isActive: safe.isActive,
        walletBalance: safe.walletBalance,
        totalEarned: safe.totalEarned,
        receiptsCount: safe.depositComments.length,
        createdAt: m.createdAt,
        activatedAt: m.activatedAt,
      };
    });

  res.json({ members: list });
});

app.post('/api/admin/members/:id/credit', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, ['users_manage', 'receipts', 'withdrawals']);
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  const member = membersById.get(id);
  if (!member) {
    res.status(404).json({ error: 'MEMBER_NOT_FOUND', message: 'Member not found.' });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const mode = body.mode === 'set' || body.mode === 'deduct' ? body.mode : 'add';
  const rawAmount = Number(body.amountNaira);
  const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 300) : '';

  if (!Number.isFinite(rawAmount) || rawAmount < 0 || rawAmount > 100000000) {
    res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Enter a valid amount in Naira.' });
    return;
  }
  const amount = Math.floor(rawAmount);
  if ((mode === 'add' || mode === 'deduct') && amount <= 0) {
    res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Amount must be greater than ₦0.' });
    return;
  }

  const previousBalance = member.walletBalance;
  let delta = 0;
  let direction: 'credit' | 'debit' = 'credit';
  let label = 'Admin Deposit Credit';

  if (mode === 'add') {
    member.walletBalance += amount;
    delta = amount;
    direction = 'credit';
    label = 'Admin Credit';
  } else if (mode === 'deduct') {
    const deducted = Math.min(member.walletBalance, amount);
    member.walletBalance -= deducted;
    delta = deducted;
    direction = 'debit';
    label = 'Admin Adjustment (Debit)';
  } else {
    member.walletBalance = amount;
    const diff = amount - previousBalance;
    delta = Math.abs(diff);
    direction = diff >= 0 ? 'credit' : 'debit';
    label = `Admin Balance Update (₦${amount.toLocaleString()})`;
  }

  if (delta > 0 || comment) {
    member.activity.unshift({
      id: `act_${crypto.randomBytes(6).toString('hex')}`,
      label,
      amount: delta,
      direction,
      adminComment: comment || undefined,
      createdAt: new Date().toISOString(),
    });
  }

  if ((mode === 'add' || mode === 'set') && body.approveAccount !== false && member.status !== 'active') {
    member.status = 'active';
    member.activatedAt = new Date().toISOString();
  }

  appendAuditLog({
    actorAdmin: admin,
    action: `member.wallet.${mode}`,
    targetType: 'member',
    targetId: member.id,
    targetLabel: member.username || member.email,
    amountNaira: delta,
    details: `${label} (previous: ₦${previousBalance.toLocaleString()}, new: ₦${member.walletBalance.toLocaleString()}).${comment ? ` Note: ${comment}` : ''}`,
  });
  broadcastEvent('members:updated');
  res.json({
    ok: true,
    walletBalance: member.walletBalance,
    previousBalance,
    status: member.status,
    member: sanitizeMember(member),
  });
});

// Admin Withdrawals Review + Real Movantra Transfer Approval
app.get('/api/admin/withdrawals', (req: Request, res: Response) => {
  if (!requireAdminPermission(req, res, 'withdrawals')) return;
  const list = Array.from(withdrawalsById.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  res.json({ withdrawals: list });
});

app.post('/api/admin/withdrawals/:id/approve', async (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'withdrawals');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  const record = withdrawalsById.get(id);
  if (!record) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Withdrawal request not found.' });
    return;
  }
  if (record.status !== 'pending') {
    res.status(409).json({
      error: 'INVALID_STATE',
      message: `This withdrawal is already ${record.status}.`,
    });
    return;
  }

  if (!getMovantraSecretKey()) {
    res.status(503).json({
      error: 'MOVANTRA_NOT_CONFIGURED',
      message: 'MOVANTRA_SECRET_KEY is missing. Configure it in Settings → Secrets to approve payouts.',
    });
    return;
  }

  try {
    const transferPath = getMovantraEndpoint('MOVANTRA_TRANSFER_PATH', '/transfers');
    const trResult = await movantraFetch(transferPath, {
      method: 'POST',
      body: {
        amount: record.amount * 100,
        currency: 'NGN',
        bank_code: record.bankCode,
        account_number: record.accountNumber,
        account_name: record.accountName,
        reference: record.movantraReference,
        reason: `Impactra payout (${record.memberName})`,
        narration: `Impactra payout (${record.memberName})`,
      },
    });
    if (!trResult.ok) {
      res.status(trResult.httpOk ? 502 : trResult.status || 502).json({
        error: 'MOVANTRA_TRANSFER_FAILED',
        message:
          trResult.message ||
          'Movantra Pay could not initiate transfer. Confirm Transfers are enabled and your Movantra balance is funded.',
      });
      return;
    }

    const rawData = (trResult.data?.data as Record<string, unknown> | undefined) || trResult.data || {};
    const transferNode = (rawData.transfer as Record<string, unknown> | undefined) || rawData;
    const rawStatus = String(transferNode.status || '').trim().toLowerCase();
    const isPaid =
      rawStatus === 'success' || rawStatus === 'successful' || rawStatus === 'paid' || rawStatus === 'completed';
    const transferCode = String(transferNode.transfer_code || transferNode.transferCode || transferNode.id || '').trim() || null;

    const now = new Date().toISOString();
    record.status = isPaid ? 'paid' : 'approved';
    record.approvedAt = now;
    if (isPaid) record.paidAt = now;
    record.movantraTransferCode = transferCode;
    record.note = isPaid
      ? 'Paid via Movantra transfer'
      : 'Approved · Movantra pays within 1 hour';
    if (transferCode) {
      withdrawalsByTransferCode.set(transferCode, record);
    }

    const member = membersById.get(record.memberId);
    if (member) syncWithdrawalActivityStatus(member, record.id, record.status);

    broadcastEvent('withdrawals:updated');
    res.json({ ok: true, withdrawal: record });
  } catch {
    res.status(502).json({
      error: 'MOVANTRA_NETWORK_ERROR',
      message: 'Unable to reach Movantra Pay right now. Withdrawal remains pending.',
    });
  }
});

app.post('/api/admin/withdrawals/:id/reject', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'withdrawals');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  const record = withdrawalsById.get(id);
  if (!record) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Withdrawal request not found.' });
    return;
  }
  if (record.status !== 'pending') {
    res.status(409).json({
      error: 'INVALID_STATE',
      message: `Cannot reject a withdrawal that is already ${record.status}.`,
    });
    return;
  }

  refundWithdrawalIdempotent(record, 'rejected');
  broadcastEvent('withdrawals:updated');
  res.json({ ok: true, withdrawal: record });
});

// Admin Jobs CRUD (default tasks remain untouched)
app.get('/api/admin/jobs', (req: Request, res: Response) => {
  if (!requireAdminPermission(req, res, 'tasks')) return;
  res.json({ jobs: getCustomJobs() });
});

app.post('/api/admin/jobs', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'tasks');
  if (!admin) return;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 220) : '';
  const category =
    body.category === 'food' || body.category === 'streaks' || body.category === 'more'
      ? body.category
      : 'more';
  const targetPlan =
    body.targetPlan === 'magnate' || body.targetPlan === 'tycoon' ? body.targetPlan : 'all';
  const rewardNaira = Number(body.rewardNaira);
  const cooldownHours = Number(body.cooldownHours);

  if (title.length < 3 || description.length < 5) {
    res.status(400).json({ error: 'INVALID_JOB', message: 'Enter a clear job title and description.' });
    return;
  }
  if (!Number.isFinite(rewardNaira) || rewardNaira < 50 || rewardNaira > 1000000) {
    res.status(400).json({ error: 'INVALID_REWARD', message: 'Reward must be between ₦50 and ₦1,000,000.' });
    return;
  }
  if (!Number.isFinite(cooldownHours) || cooldownHours < 1 || cooldownHours > 720) {
    res.status(400).json({ error: 'INVALID_COOLDOWN', message: 'Timer must be between 1 and 720 hours.' });
    return;
  }

  const job: CustomJobSpec = {
    id: `job_${crypto.randomBytes(6).toString('hex')}`,
    title,
    description,
    category,
    rewardNaira: Math.floor(rewardNaira),
    cooldownHours: Math.floor(cooldownHours),
    targetPlan,
    createdAt: new Date().toISOString(),
  };

  try {
    persistAdminConfig({
      ...adminConfig,
      customJobs: [job, ...getCustomJobs()],
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not save job.' });
    return;
  }

  broadcastEvent('jobs:updated');
  res.json({ ok: true, job, jobs: getCustomJobs() });
});

app.patch('/api/admin/jobs/:id', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'tasks');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  const jobs = getCustomJobs();
  const idx = jobs.findIndex((j) => j.id === id);
  if (idx < 0) {
    res.status(404).json({ error: 'JOB_NOT_FOUND', message: 'Task not found.' });
    return;
  }
  const existing = jobs[idx];
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const next: CustomJobSpec = {
    ...existing,
    title: typeof body.title === 'string' && body.title.trim().length >= 3 ? body.title.trim().slice(0, 80) : existing.title,
    description:
      typeof body.description === 'string' && body.description.trim().length >= 5
        ? body.description.trim().slice(0, 220)
        : existing.description,
    category:
      body.category === 'food' || body.category === 'streaks' || body.category === 'more'
        ? body.category
        : existing.category,
    targetPlan:
      body.targetPlan === 'magnate' || body.targetPlan === 'tycoon' || body.targetPlan === 'all'
        ? body.targetPlan
        : existing.targetPlan,
    rewardNaira:
      body.rewardNaira !== undefined && Number.isFinite(Number(body.rewardNaira))
        ? Math.max(50, Math.min(1000000, Math.floor(Number(body.rewardNaira))))
        : existing.rewardNaira,
    cooldownHours:
      body.cooldownHours !== undefined && Number.isFinite(Number(body.cooldownHours))
        ? Math.max(1, Math.min(720, Math.floor(Number(body.cooldownHours))))
        : existing.cooldownHours,
  };
  const updated = [...jobs];
  updated[idx] = next;
  persistAdminConfig({ ...adminConfig, customJobs: updated, updatedAt: new Date().toISOString() });
  appendAuditLog({
    actorAdmin: admin,
    action: 'job.updated',
    targetType: 'job',
    targetId: id,
    targetLabel: next.title,
    details: `Updated task "${next.title}" (₦${next.rewardNaira.toLocaleString()}).`,
  });
  broadcastEvent('jobs:updated');
  res.json({ ok: true, job: next, jobs: updated });
});

app.delete('/api/admin/jobs/:id', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'tasks');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  const next = getCustomJobs().filter((j) => j.id !== id);
  try {
    persistAdminConfig({
      ...adminConfig,
      customJobs: next,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not delete job.' });
    return;
  }

  appendAuditLog({ actorAdmin: admin, action: 'job.deleted', targetType: 'job', targetId: id, details: `Deleted task ${id}.` });
  broadcastEvent('jobs:updated');
  res.json({ ok: true, jobs: next });
});

// Admin Plans CRUD (Magnate & Tycoon remain locked as default plans)
app.get('/api/admin/plans', (req: Request, res: Response) => {
  if (!requireAdminPermission(req, res, 'settings')) return;
  res.json({ plans: getAllPlans() });
});

app.post('/api/admin/plans', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'settings');
  if (!admin) return;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
  const amountNaira = Number(body.amountNaira);
  const impactBonus = Number(body.impactBonus) || 0;
  const ambassadorBonus = Number(body.ambassadorBonus) || 0;
  const postReward = Number(body.postReward) || 0;
  const streakReward = Number(body.streakReward) || 0;
  const monthlyCap = typeof body.monthlyCap === 'string' ? body.monthlyCap.trim().slice(0, 40) : '₦0';

  if (name.length < 2) {
    res.status(400).json({ error: 'INVALID_PLAN', message: 'Enter a valid plan name.' });
    return;
  }
  if (!Number.isFinite(amountNaira) || amountNaira < 500 || amountNaira > 10000000) {
    res.status(400).json({ error: 'INVALID_PRICE', message: 'Plan price must be between ₦500 and ₦10,000,000.' });
    return;
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const id = slug && slug !== 'magnate' && slug !== 'tycoon' ? `${slug}-${crypto.randomBytes(2).toString('hex')}` : `plan_${crypto.randomBytes(4).toString('hex')}`;

  const plan: PlanSpec & { isDefault: boolean } = {
    id,
    name,
    amountNaira: Math.floor(amountNaira),
    amountKobo: Math.floor(amountNaira) * 100,
    impactBonus: Math.max(0, Math.floor(impactBonus)),
    ambassadorBonus: Math.max(0, Math.floor(ambassadorBonus)),
    postReward: Math.max(0, Math.floor(postReward)),
    streakReward: Math.max(0, Math.floor(streakReward)),
    taskIndirect: 20,
    rentRelief: 'Eligibility based on plan',
    monthlyCap: monthlyCap || '₦0',
    isDefault: false,
  };

  const existingExtras = Array.isArray(adminConfig.customPlans) ? adminConfig.customPlans : [];
  try {
    persistAdminConfig({
      ...adminConfig,
      customPlans: [...existingExtras, plan],
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not save plan.' });
    return;
  }

  broadcastEvent('plans:updated');
  res.json({ ok: true, plan, plans: getAllPlans() });
});

app.delete('/api/admin/plans/:id', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'settings');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  if (id === 'magnate' || id === 'tycoon') {
    res.status(400).json({ error: 'CANNOT_DELETE_DEFAULT', message: 'Default plans (Magnate and Tycoon) cannot be deleted.' });
    return;
  }
  const existingExtras = Array.isArray(adminConfig.customPlans) ? adminConfig.customPlans : [];
  const next = existingExtras.filter((p) => p.id !== id);
  try {
    persistAdminConfig({
      ...adminConfig,
      customPlans: next,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not delete plan.' });
    return;
  }

  appendAuditLog({ actorAdmin: admin, action: 'plan.deleted', targetType: 'plan', targetId: id, details: `Deleted plan ${id}.` });
  broadcastEvent('plans:updated');
  res.json({ ok: true, plans: getAllPlans() });
});

app.put('/api/admin/whatsapp-group', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'settings');
  if (!admin) return;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';

  let nextSavedUrl: string | null = null;
  if (rawUrl) {
    const validated = normalizeWhatsAppUrl(rawUrl);
    if (!validated) {
      res.status(400).json({
        error: 'INVALID_WHATSAPP_URL',
        message: 'Enter a valid HTTPS WhatsApp link starting with https://chat.whatsapp.com/ or https://wa.me/.',
      });
      return;
    }
    nextSavedUrl = validated;
  }

  let nextAccessMode = getWhatsAppAccessMode();
  if (body.accessMode !== undefined) {
    if (!WHATSAPP_ACCESS_MODES.has(body.accessMode as WhatsAppAccessMode)) {
      res.status(400).json({
        error: 'INVALID_ACCESS_MODE',
        message: 'Choose paid_only, receipt_submitted, or all_users.',
      });
      return;
    }
    nextAccessMode = body.accessMode as WhatsAppAccessMode;
  }

  try {
    persistAdminConfig({
      ...adminConfig,
      whatsappGroupUrl: nextSavedUrl,
      whatsappAccessMode: nextAccessMode,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not save WhatsApp group link.' });
    return;
  }

  appendAuditLog({
    actorAdmin: admin,
    action: 'whatsapp.updated',
    targetType: 'settings',
    details: `Updated WhatsApp invite (${nextSavedUrl ? 'set' : 'cleared'}, mode: ${nextAccessMode}).`,
  });
  saveStore();
  const effective = getEffectiveWhatsAppGroup();
  broadcastEvent('settings:updated');
  res.json({
    ok: true,
    whatsappGroupUrl: effective.url,
    whatsappSource: effective.source,
    whatsappAccessMode: nextAccessMode,
  });
});

app.get('/api/admin/receipts', (req: Request, res: Response) => {
  if (!requireAdminPermission(req, res, 'receipts')) return;
  const items = Array.from(receiptsById.values())
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
    .map((receipt) => {
      const member = membersById.get(receipt.memberId);
      const payment = paymentsByRef.get(receipt.reference);
      const reviewStatus =
        receipt.reviewStatus || (payment?.verified || member?.status === 'active' ? 'approved' : 'pending');
      return {
        id: receipt.id,
        memberId: receipt.memberId,
        reference: receipt.reference,
        fileName: receipt.originalName,
        mimeType: receipt.mimeType,
        sizeBytes: receipt.sizeBytes,
        senderNote: receipt.senderNote,
        adminComment: receipt.adminComment || '',
        adminReviewedAt: receipt.adminReviewedAt ?? null,
        creditedAmount: receipt.creditedAmount ?? null,
        reviewStatus,
        uploadedAt: receipt.uploadedAt,
        memberName: member?.fullName || 'Unknown',
        memberEmail: member?.email || '',
        memberStatus: member?.status || 'pending',
        memberWalletBalance: member?.walletBalance ?? 0,
        memberPlan: payment ? PLANS[payment.plan].name : member ? PLANS[member.plan].name : 'Plan',
        amountNaira: payment ? PLANS[payment.plan].amountNaira : 0,
        paymentVerified: Boolean(payment?.verified || member?.status === 'active'),
      };
    });

  res.json({ receipts: items });
});

app.post('/api/admin/receipts/:id/review', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'receipts');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  const receipt = receiptsById.get(id);
  if (!receipt) {
    res.status(404).json({ error: 'RECEIPT_NOT_FOUND', message: 'Receipt not found.' });
    return;
  }

  const member = membersById.get(receipt.memberId);
  if (!member) {
    res.status(404).json({ error: 'MEMBER_NOT_FOUND', message: 'Member account no longer exists.' });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const action = body.action === 'approve' || body.action === 'reject' ? body.action : 'comment';
  const adminComment =
    typeof body.adminComment === 'string'
      ? body.adminComment.trim().slice(0, 300)
      : typeof body.comment === 'string'
        ? body.comment.trim().slice(0, 300)
        : '';
  const hasCredit = body.creditAmount !== undefined && body.creditAmount !== null && body.creditAmount !== '';
  const creditAmount = hasCredit ? Number(body.creditAmount) : 0;

  if (hasCredit && (!Number.isFinite(creditAmount) || creditAmount < 0 || creditAmount > 100000000)) {
    res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Enter a valid credit amount in Naira.' });
    return;
  }

  const now = new Date().toISOString();
  receipt.adminComment = adminComment;
  receipt.adminReviewedAt = now;

  const payment = paymentsByRef.get(receipt.reference);

  if (action === 'approve') {
    receipt.reviewStatus = 'approved';
    const amtToCredit = Math.floor(creditAmount);
    if (payment && !payment.verified) {
      payment.verified = true;
    }
    if (member.status !== 'active') {
      member.status = 'active';
      member.activatedAt = now;
    }
    if (amtToCredit > 0 && receipt.creditedAmount == null) {
      member.walletBalance += amtToCredit;
      receipt.creditedAmount = amtToCredit;
      member.activity.unshift({
        id: `act_${crypto.randomBytes(6).toString('hex')}`,
        label: `Deposit Approved (${receipt.reference})`,
        amount: amtToCredit,
        direction: 'credit',
        adminComment: adminComment || undefined,
        createdAt: now,
      });
    } else if (amtToCredit > 0 && receipt.creditedAmount != null && body.allowAdditionalCredit === true) {
      member.walletBalance += amtToCredit;
      receipt.creditedAmount = (receipt.creditedAmount || 0) + amtToCredit;
      member.activity.unshift({
        id: `act_${crypto.randomBytes(6).toString('hex')}`,
        label: `Additional Deposit Credit (${receipt.reference})`,
        amount: amtToCredit,
        direction: 'credit',
        adminComment: adminComment || undefined,
        createdAt: now,
      });
    } else if (adminComment) {
      member.activity.unshift({
        id: `act_${crypto.randomBytes(6).toString('hex')}`,
        label: `Deposit Approved Note (${receipt.reference})`,
        amount: 0,
        direction: 'credit',
        adminComment,
        createdAt: now,
      });
    }
  } else if (action === 'reject') {
    receipt.reviewStatus = 'rejected';
    member.activity.unshift({
      id: `act_${crypto.randomBytes(6).toString('hex')}`,
      label: `Deposit Review Update (${receipt.reference})`,
      amount: 0,
      direction: 'debit',
      adminComment: adminComment || 'Receipt could not be verified. Please re-upload a clear receipt.',
      createdAt: now,
    });
  } else {
    // Comment only
    if (adminComment) {
      member.activity.unshift({
        id: `act_${crypto.randomBytes(6).toString('hex')}`,
        label: `Admin Note on Deposit (${receipt.reference})`,
        amount: 0,
        direction: 'credit',
        adminComment,
        createdAt: now,
      });
    }
  }

  appendAuditLog({
    actorAdmin: admin,
    action: `receipt.${action}`,
    targetType: 'receipt',
    targetId: receipt.id,
    targetLabel: receipt.reference,
    amountNaira: action === 'approve' && creditAmount > 0 ? Math.floor(creditAmount) : null,
    details: `${action} receipt ${receipt.reference} for ${member.username || member.email}.${adminComment ? ` Comment: ${adminComment}` : ''}`,
  });
  broadcastEvent('receipts:updated');
  broadcastEvent('members:updated');
  res.json({
    ok: true,
    receipt: {
      id: receipt.id,
      reviewStatus: receipt.reviewStatus || 'pending',
      adminComment: receipt.adminComment || '',
      adminReviewedAt: receipt.adminReviewedAt,
      creditedAmount: receipt.creditedAmount ?? null,
    },
    memberWalletBalance: member.walletBalance,
    memberStatus: member.status,
  });
});

app.get('/api/admin/receipts/:id/file', (req: Request, res: Response) => {
  if (!requireAdminPermission(req, res, 'receipts')) return;
  const id = String(req.params.id || '').trim();
  const record = receiptsById.get(id);
  if (!record) {
    res.status(404).json({ error: 'RECEIPT_NOT_FOUND', message: 'Receipt not found.' });
    return;
  }

  const resolvedPath = path.resolve(RECEIPTS_DIR, record.storedFileName);
  if (!resolvedPath.startsWith(RECEIPTS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'Receipt file is missing.' });
    return;
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', record.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${record.originalName.replace(/"/g, '')}"`);
  fs.createReadStream(resolvedPath).pipe(res);
});

// Super Admin: Sub-Admin Management
app.get('/api/admin/admins', (req: Request, res: Response) => {
  if (!requireSuperAdmin(req, res)) return;
  const list = Array.from(adminsById.values())
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map(sanitizeAdminRecord);
  res.json({ admins: list, availablePermissions: ADMIN_PERMISSIONS });
});

const SUB_ADMIN_ROLE_MAP: Record<string, { label: string; permissions: AdminPermission[] }> = {
  receipt_officer: { label: 'Receipt Officer', permissions: ['receipts', 'users_view'] },
  task_manager: { label: 'Task Manager', permissions: ['tasks', 'users_view'] },
  support_agent: { label: 'Support Agent', permissions: ['password_reset', 'users_view'] },
  payout_officer: { label: 'Payout Officer', permissions: ['withdrawals', 'users_view'] },
  full_ops: {
    label: 'Full Ops',
    permissions: ['password_reset', 'receipts', 'tasks', 'users_view', 'users_manage', 'withdrawals'],
  },
};

app.post('/api/admin/admins', (req: Request, res: Response) => {
  const actor = requireSuperAdmin(req, res);
  if (!actor) return;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const roleKey = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
  const roleSpec = SUB_ADMIN_ROLE_MAP[roleKey] || null;
  const permissions = roleSpec
    ? sanitizePermissions(roleSpec.permissions)
    : sanitizePermissions(body.permissions);
  const label = roleSpec
    ? roleSpec.label
    : typeof body.label === 'string'
      ? body.label.trim().slice(0, 80)
      : '';

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    res.status(400).json({
      error: 'INVALID_USERNAME',
      message: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
    });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'INVALID_EMAIL', message: 'Enter a valid email address.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'WEAK_PASSWORD', message: 'Password must be between 6 and 128 characters.' });
    return;
  }
  if (permissions.length === 0) {
    res.status(400).json({ error: 'ROLE_REQUIRED', message: 'Select a valid role for this admin.' });
    return;
  }
  if (isReservedAdminUsername(username) || memberIdByUsername.has(username)) {
    res.status(409).json({ error: 'USERNAME_TAKEN', message: 'This username is already in use.' });
    return;
  }
  if (Array.from(adminsById.values()).some((a) => a.email && a.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'EMAIL_EXISTS', message: 'Another admin already uses this email.' });
    return;
  }

  const { salt, hash } = hashPassword(password);
  const now = new Date().toISOString();
  const id = `adm_${crypto.randomBytes(6).toString('hex')}`;
  const record: AdminRecord = {
    id,
    username,
    label,
    email,
    phone: null,
    passwordSalt: salt,
    passwordHash: hash,
    role: 'sub_admin',
    permissions,
    isActive: true,
    tokenVersion: 1,
    lastLoginAt: null,
    createdBy: actor.username,
    createdAt: now,
    updatedAt: now,
  };
  adminsById.set(id, record);
  appendAuditLog({
    actorAdmin: actor,
    action: 'admin.created',
    targetType: 'admin',
    targetId: id,
    targetLabel: username,
    details: `Created sub-admin ${username}${label ? ` (${label})` : ''} with roles: ${permissions.join(', ')}.`,
  });
  saveStore();
  res.status(201).json({
    ok: true,
    admin: sanitizeAdminRecord(record),
  });
});

app.patch('/api/admin/admins/:id', (req: Request, res: Response) => {
  const actor = requireSuperAdmin(req, res);
  if (!actor) return;
  const id = String(req.params.id || '').trim();
  if (!id || id === 'super_admin') {
    res.status(403).json({ error: 'FORBIDDEN', message: 'The Super Admin account cannot be modified here.' });
    return;
  }
  const record = adminsById.get(id);
  if (!record) {
    res.status(404).json({ error: 'ADMIN_NOT_FOUND', message: 'Sub-admin not found.' });
    return;
  }
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (body.label !== undefined) record.label = typeof body.label === 'string' ? body.label.trim().slice(0, 80) : '';
  if (body.email !== undefined) {
    const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (emailRaw && !EMAIL_RE.test(emailRaw)) {
      res.status(400).json({ error: 'INVALID_EMAIL', message: 'Enter a valid email address or leave it blank.' });
      return;
    }
    if (emailRaw && Array.from(adminsById.values()).some((a) => a.id !== id && a.email?.toLowerCase() === emailRaw)) {
      res.status(409).json({ error: 'EMAIL_EXISTS', message: 'Another admin already uses this email.' });
      return;
    }
    record.email = emailRaw || null;
  }
  if (body.phone !== undefined) {
    const phoneRaw = typeof body.phone === 'string' ? normalizePhone(body.phone) : '';
    if (phoneRaw) {
      const digits = phoneRaw.replace(/\D/g, '');
      if (digits.length < 7) {
        res.status(400).json({ error: 'INVALID_PHONE', message: 'Enter a valid phone number or leave it blank.' });
        return;
      }
      if (Array.from(adminsById.values()).some((a) => a.id !== id && a.phone?.replace(/\D/g, '') === digits)) {
        res.status(409).json({ error: 'PHONE_EXISTS', message: 'Another admin already uses this phone number.' });
        return;
      }
    }
    record.phone = phoneRaw || null;
  }
  if (body.permissions !== undefined) {
    const nextPerms = sanitizePermissions(body.permissions);
    if (nextPerms.length === 0) {
      res.status(400).json({ error: 'PERMISSIONS_REQUIRED', message: 'Assign at least one permission.' });
      return;
    }
    record.permissions = nextPerms;
  }
  if (body.isActive !== undefined) {
    const nextActive = Boolean(body.isActive);
    if (record.isActive && !nextActive) record.tokenVersion = Number(record.tokenVersion || 1) + 1;
    record.isActive = nextActive;
  }
  record.updatedAt = new Date().toISOString();
  appendAuditLog({
    actorAdmin: actor,
    action: 'admin.updated',
    targetType: 'admin',
    targetId: id,
    targetLabel: record.username,
    details: `Updated sub-admin ${record.username} (active: ${record.isActive}).`,
  });
  saveStore();
  res.json({ ok: true, admin: sanitizeAdminRecord(record) });
});

app.delete('/api/admin/admins/:id', (req: Request, res: Response) => {
  const actor = requireSuperAdmin(req, res);
  if (!actor) return;
  const id = String(req.params.id || '').trim();
  if (!id || id === 'super_admin' || id === actor.id) {
    res.status(403).json({ error: 'FORBIDDEN', message: 'This admin account cannot be deleted.' });
    return;
  }
  const existing = adminsById.get(id);
  if (!existing) {
    res.status(404).json({ error: 'ADMIN_NOT_FOUND', message: 'Sub-admin not found.' });
    return;
  }
  adminsById.delete(id);
  appendAuditLog({
    actorAdmin: actor,
    action: 'admin.deleted',
    targetType: 'admin',
    targetId: id,
    targetLabel: existing.username,
    details: `Deleted sub-admin ${existing.username}.`,
  });
  saveStore();
  res.json({ ok: true, deletedId: id });
});

app.post('/api/admin/admins/:id/reset-password', (req: Request, res: Response) => {
  const actor = requireSuperAdmin(req, res);
  if (!actor) return;
  const id = String(req.params.id || '').trim();
  if (!id || id === 'super_admin') {
    res.status(403).json({ error: 'FORBIDDEN', message: 'The Super Admin password is controlled via environment variables.' });
    return;
  }
  const record = adminsById.get(id);
  if (!record) {
    res.status(404).json({ error: 'ADMIN_NOT_FOUND', message: 'Sub-admin not found.' });
    return;
  }
  const plainPassword = generateRandomStrongPassword(14);
  const { salt, hash } = hashPassword(plainPassword);
  record.passwordSalt = salt;
  record.passwordHash = hash;
  record.tokenVersion = Number(record.tokenVersion || 1) + 1;
  record.updatedAt = new Date().toISOString();
  appendAuditLog({
    actorAdmin: actor,
    action: 'admin.password_reset',
    targetType: 'admin',
    targetId: id,
    targetLabel: record.username,
    details: `Reset password for sub-admin ${record.username} and revoked active sessions.`,
  });
  saveStore();
  res.json({
    ok: true,
    admin: sanitizeAdminRecord(record),
    credentials: { username: record.username, password: plainPassword },
    notice: 'Save this new password now — it will not be shown again. All old sessions were revoked.',
  });
});

app.get('/api/admin/audit-logs', (req: Request, res: Response) => {
  if (!requireSuperAdmin(req, res)) return;
  const limitRaw = Number(req.query.limit || 200);
  const limit = Number.isFinite(limitRaw) ? Math.max(10, Math.min(500, Math.floor(limitRaw))) : 200;
  res.json({ logs: auditLogs.slice(0, limit) });
});

app.patch('/api/admin/members/:id', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'users_manage');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  const member = membersById.get(id);
  if (!member) {
    res.status(404).json({ error: 'MEMBER_NOT_FOUND', message: 'Member not found.' });
    return;
  }
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (typeof body.fullName === 'string' && body.fullName.trim().length >= 2) {
    member.fullName = body.fullName.trim().slice(0, 100);
  }
  if (typeof body.phone === 'string') {
    const cleaned = normalizePhone(body.phone);
    if (cleaned.replace(/\D/g, '').length >= 7) member.phone = cleaned;
  }
  if (typeof body.email === 'string') {
    const emailRaw = body.email.trim().toLowerCase();
    if (!EMAIL_RE.test(emailRaw)) {
      res.status(400).json({ error: 'INVALID_EMAIL', message: 'Enter a valid email address.' });
      return;
    }
    const existingId = memberIdByEmail.get(emailRaw);
    if (existingId && existingId !== id) {
      res.status(409).json({ error: 'EMAIL_EXISTS', message: 'Another member already uses this email.' });
      return;
    }
    memberIdByEmail.delete(member.email.toLowerCase());
    member.email = emailRaw;
    memberIdByEmail.set(emailRaw, id);
  }
  if (body.isActive !== undefined) {
    const nextActive = Boolean(body.isActive);
    if (member.isActive !== false && !nextActive) member.tokenVersion = Number(member.tokenVersion || 1) + 1;
    member.isActive = nextActive;
  }
  if (body.resetVerification === true) {
    member.status = 'pending';
    member.activatedAt = null;
  }
  appendAuditLog({
    actorAdmin: admin,
    action: 'member.updated',
    targetType: 'member',
    targetId: id,
    targetLabel: member.username || member.email,
    details: `Updated member ${member.username || member.email}.`,
  });
  broadcastEvent('members:updated');
  res.json({ ok: true, member: sanitizeMember(member) });
});

app.delete('/api/admin/members/:id', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'users_manage');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  if (!id) {
    res.status(400).json({ ok: false, error: 'INVALID_MEMBER_ID', message: 'Valid member ID is required.' });
    return;
  }
  const member = membersById.get(id);
  if (!member) {
    res.status(404).json({ ok: false, error: 'MEMBER_NOT_FOUND', message: 'Member not found.' });
    return;
  }

  const memberEmail = String(member.email || '').trim().toLowerCase();
  const memberUsername = String(member.username || '').trim().toLowerCase();
  const memberRef = String(member.movantraReference || '').trim();

  if (memberEmail && memberIdByEmail.get(memberEmail) === id) {
    memberIdByEmail.delete(memberEmail);
  }
  if (memberUsername && memberIdByUsername.get(memberUsername) === id) {
    memberIdByUsername.delete(memberUsername);
  }

  // Revoke active member sessions and pending tokens
  for (const [token, mappedId] of sessionsByToken.entries()) {
    if (mappedId === id) {
      sessionsByToken.delete(token);
      sessionMetaByToken.delete(token);
    }
  }
  for (const [pendingTok, mappedId] of pendingTokenToMemberId.entries()) {
    if (mappedId === id) {
      pendingTokenToMemberId.delete(pendingTok);
    }
  }

  // Remove associated payments
  let removedPayments = 0;
  for (const [ref, payment] of paymentsByRef.entries()) {
    if (payment.memberId === id || (memberRef && ref === memberRef)) {
      paymentsByRef.delete(ref);
      removedPayments += 1;
    }
  }

  // Remove associated receipts and safely delete stored receipt files
  let removedReceipts = 0;
  for (const [receiptId, receipt] of receiptsById.entries()) {
    if (receipt.memberId === id) {
      if (receipt.reference && receiptsByRef.get(receipt.reference)?.id === receiptId) {
        receiptsByRef.delete(receipt.reference);
      }
      if (typeof receipt.storedFileName === 'string' && receipt.storedFileName) {
        try {
          const resolvedPath = path.resolve(RECEIPTS_DIR, receipt.storedFileName);
          if (resolvedPath.startsWith(RECEIPTS_DIR + path.sep) && fs.existsSync(resolvedPath)) {
            fs.unlinkSync(resolvedPath);
          }
        } catch {
          // Best-effort cleanup
        }
      }
      receiptsById.delete(receiptId);
      removedReceipts += 1;
    }
  }

  // Remove associated withdrawals
  let removedWithdrawals = 0;
  for (const [withdrawalId, withdrawal] of withdrawalsById.entries()) {
    if (withdrawal.memberId === id) {
      if (withdrawal.movantraReference && withdrawalsByRef.get(withdrawal.movantraReference)?.id === withdrawalId) {
        withdrawalsByRef.delete(withdrawal.movantraReference);
      }
      if (
        withdrawal.movantraTransferCode &&
        withdrawalsByTransferCode.get(withdrawal.movantraTransferCode)?.id === withdrawalId
      ) {
        withdrawalsByTransferCode.delete(withdrawal.movantraTransferCode);
      }
      withdrawalsById.delete(withdrawalId);
      removedWithdrawals += 1;
    }
  }

  for (const [idemKey] of withdrawalIdempotencyMap.entries()) {
    if (idemKey.startsWith(`${id}:`)) {
      withdrawalIdempotencyMap.delete(idemKey);
    }
  }

  membersById.delete(id);

  appendAuditLog({
    actorAdmin: admin,
    action: 'member.deleted',
    targetType: 'member',
    targetId: id,
    targetLabel: memberUsername || memberEmail || id,
    details: `Permanently deleted user ${member.fullName || memberUsername} (${memberEmail || 'no email'}) along with ${removedPayments} payment(s), ${removedReceipts} receipt(s), and ${removedWithdrawals} withdrawal(s).`,
  });
  saveStore();
  broadcastEvent('members:updated');

  res.json({
    ok: true,
    deletedMemberId: id,
    removed: {
      payments: removedPayments,
      receipts: removedReceipts,
      withdrawals: removedWithdrawals,
    },
    message: `Permanently deleted ${member.fullName || memberUsername || 'user'} and all associated records.`,
  });
});

app.post('/api/admin/members/:id/reset-password', (req: Request, res: Response) => {
  const admin = requireAdminPermission(req, res, 'password_reset');
  if (!admin) return;
  const id = String(req.params.id || '').trim();
  const member = membersById.get(id);
  if (!member) {
    res.status(404).json({ error: 'MEMBER_NOT_FOUND', message: 'Member not found.' });
    return;
  }
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const provided = typeof body.newPassword === 'string' ? body.newPassword : '';
  let plainPassword = '';
  if (provided) {
    if (provided.length < 6 || provided.length > 128) {
      res.status(400).json({ error: 'WEAK_PASSWORD', message: 'Password must be between 6 and 128 characters.' });
      return;
    }
    plainPassword = provided;
  } else {
    plainPassword = generateRandomStrongPassword(12);
  }
  const { salt, hash } = hashPassword(plainPassword);
  member.passwordSalt = salt;
  member.passwordHash = hash;
  member.tokenVersion = Number(member.tokenVersion || 1) + 1;
  member.passwordResetAt = new Date().toISOString();
  appendAuditLog({
    actorAdmin: admin,
    action: 'member.password_reset',
    targetType: 'member',
    targetId: id,
    targetLabel: member.username || member.email,
    details: `Reset password for member ${member.username || member.email} and revoked existing sessions.`,
  });
  saveStore();
  res.json({
    ok: true,
    memberId: member.id,
    username: member.username,
    email: member.email,
    temporaryPassword: plainPassword,
    notice: 'Share this temporary password securely with the user — it will not be shown again.',
  });
});

// Unknown API routes return JSON 404
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'NOT_FOUND', message: 'Endpoint not found.' });
});

// Global error handler
app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    res.status(413).json({
      error: 'FILE_TOO_LARGE',
      message: 'Uploaded file is too large. Please choose a smaller file.',
    });
    return;
  }
  if (err) {
    res.status(500).json({ error: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Impactra server listening on http://localhost:${port}`);
  });
}

startServer();
