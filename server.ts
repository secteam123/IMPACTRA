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
  paystackTransferCode: string | null;
  paystackReference: string;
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
  paystackReference: string;
  walletBalance: number;
  foodStreak: number;
  lastMealAt: string | null;
  lastStreakAt: string | null;
  completedCustomJobs: Record<string, string>;
  mealPosts: MealPost[];
  withdrawals: WithdrawalRecord[];
  activity: WalletActivity[];
  createdAt: string;
  activatedAt: string | null;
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
const sessionsByToken = new Map<string, string>();
const adminSessionsByToken = new Map<string, number>();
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
  adminSessions: Array<[string, number]>;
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
      adminSessions: Array.from(adminSessionsByToken.entries()),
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
        if (w.paystackReference) withdrawalsByRef.set(w.paystackReference, w);
        if (w.paystackTransferCode) withdrawalsByTransferCode.set(w.paystackTransferCode, w);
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
  } catch (err) {
    console.error('Failed to load persisted store:', err);
  }
}

loadStore();

function getPaystackMode(): 'live' | 'test' | 'unconfigured' {
  const key = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!key) return 'unconfigured';
  if (key.startsWith('sk_live_')) return 'live';
  return 'test';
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

const WHATSAPP_HOSTS = new Set([
  'chat.whatsapp.com',
  'wa.me',
  'api.whatsapp.com',
  'whatsapp.com',
  'www.whatsapp.com',
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REF_RE = /^[A-Za-z0-9_-]{8,80}$/;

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
  sessionsByToken.set(token, memberId);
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
      label: `Payment Confirmed by Paystack (${reference})`,
      amount: 0,
      direction: 'credit',
      adminComment: 'Payment received via Paystack. Waiting for admin review and wallet credit.',
      createdAt: new Date().toISOString(),
    });
  }
  return member;
}

function getPaystackSecretKey(): string {
  return (process.env.PAYSTACK_SECRET_KEY || '').trim();
}

function normalizeWhatsAppUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!WHATSAPP_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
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

function getEnvAdminUsername(): string {
  return (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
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

function verifyAdminCredentials(identifier: string, password: string): boolean {
  const normUser = identifier.trim().toLowerCase();
  if (!normUser || !password) return false;

  const envUser = getEnvAdminUsername();
  const envPass = getEnvAdminPasscode();
  if (envUser && envPass) {
    const userOk = timingSafeEqualString(normUser, envUser);
    const passOk = timingSafeEqualString(password, envPass);
    return userOk && passOk;
  }

  if (adminConfig.adminUsername && adminConfig.adminPasswordSalt && adminConfig.adminPasswordHash) {
    const userOk = timingSafeEqualString(normUser, adminConfig.adminUsername.toLowerCase());
    const passOk = verifyPassword(password, adminConfig.adminPasswordSalt, adminConfig.adminPasswordHash);
    return userOk && passOk;
  }
  return false;
}

function isReservedAdminUsername(username: string): boolean {
  const norm = username.trim().toLowerCase();
  const envUser = getEnvAdminUsername();
  if (envUser && norm === envUser) return true;
  if (adminConfig.adminUsername && norm === adminConfig.adminUsername.toLowerCase()) return true;
  return false;
}

function createAdminSession(): string {
  const token = crypto.randomBytes(32).toString('hex');
  adminSessionsByToken.set(token, Date.now());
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

function requireAdmin(req: Request, res: Response): boolean {
  if (!getAdminToken(req)) {
    res.status(401).json({ error: 'ADMIN_UNAUTHORIZED', message: 'Please log in as admin.' });
    return false;
  }
  return true;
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

app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/api/paystack/upload-receipt' || req.path === '/api/tasks/post-meal') {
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
    paystackConfigured: Boolean(getPaystackSecretKey()),
    paystackMode: getPaystackMode(),
    whatsappGroupConfigured: Boolean(getSafeWhatsAppGroupUrl()),
    minWithdrawalNaira: getMinWithdrawalNaira(),
    plans: PLANS,
    allPlans: getAllPlans(),
  });
});

// Upload payment receipt linked to a pending or verified Paystack reference, then return WhatsApp group URL
app.post(
  '/api/paystack/upload-receipt',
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

    if (!pendingToken) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Payment session expired. Please register again.' });
      return;
    }
    if (!REF_RE.test(reference)) {
      res.status(400).json({ error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' });
      return;
    }

    const memberId = pendingTokenToMemberId.get(pendingToken);
    const member = memberId ? membersById.get(memberId) : undefined;
    const payment = paymentsByRef.get(reference);

    if (!member || !payment || payment.memberId !== member.id) {
      res.status(403).json({
        error: 'FORBIDDEN',
        message: 'Could not verify ownership of this payment reference.',
      });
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
      reference,
      memberId: member.id,
      originalName,
      storedFileName,
      mimeType,
      sizeBytes: fileBuffer.length,
      senderNote,
      uploadedAt: new Date().toISOString(),
    };
    receiptsByRef.set(reference, record);
    receiptsById.set(record.id, record);
    broadcastEvent('receipts:updated');

    const whatsappGroupUrl = getSafeWhatsAppGroupUrl();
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
      whatsappGroupUrl,
      whatsappGroupConfigured: Boolean(whatsappGroupUrl),
      sessionToken,
      member: sanitizeMember(member),
    });
  },
);

// Initialize Paystack checkout for Magnate or Tycoon Verification Pass
app.post('/api/paystack/initialize', async (req: Request, res: Response) => {
  const secretKey = getPaystackSecretKey();
  const body = req.body && typeof req.body === 'object' ? req.body : {};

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

  const plan: PlanId = planRaw;
  const spec = PLANS[plan];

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

  if (!secretKey) {
    res.status(503).json({
      error: 'PAYSTACK_NOT_CONFIGURED',
      message:
        'Paystack is not configured yet. Add your PAYSTACK_SECRET_KEY in Settings → Secrets to accept live or test Paystack payments.',
    });
    return;
  }

  const reference = `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
  const { salt, hash } = hashPassword(password);
  const memberId = existingId || `mem_${crypto.randomBytes(8).toString('hex')}`;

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
    paystackReference: reference,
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

  membersById.set(memberId, member);
  memberIdByEmail.set(email, memberId);
  memberIdByUsername.set(username, memberId);
  paymentsByRef.set(reference, {
    reference,
    memberId,
    plan,
    expectedAmountKobo: spec.amountKobo,
    verified: false,
    createdAt: new Date().toISOString(),
  });

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const pendingToken = crypto.randomBytes(24).toString('hex');
  pendingTokenToMemberId.set(pendingToken, memberId);
  saveStore();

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
          phone,
          plan,
          plan_name: spec.name,
        },
      }),
    });

    const data = (await paystackRes.json()) as {
      status?: boolean;
      message?: string;
      data?: {
        reference?: string;
        status?: string;
        display_text?: string;
        account_name?: string;
        account_number?: string;
        account_expires_at?: string;
        bank?: { name?: string };
      };
    };

    const tx = data.data;
    if (!paystackRes.ok || !data.status || !tx?.account_number) {
      res.status(502).json({
        error: 'PAYSTACK_TRANSFER_FAILED',
        message:
          data.message ||
          'Paystack could not generate a bank transfer virtual account right now. Please confirm Pay with Transfer is enabled in your Paystack Dashboard.',
      });
      return;
    }

    const sessionToken = createSessionToken(member.id);
    broadcastEvent('members:updated');

    res.json({
      mode: 'bank_transfer',
      reference: tx.reference || reference,
      pendingToken,
      sessionToken,
      member: sanitizeMember(member),
      plan,
      firstName: fullName.split(/\s+/)[0] || fullName,
      accountNumber: tx.account_number,
      accountName: tx.account_name || 'IMPACTRA NETWORK',
      bankName: tx.bank?.name || 'Paystack Virtual Bank',
      expiresAt: tx.account_expires_at || expiresAt,
      displayText: tx.display_text || 'Send the exact amount to the account number shown.',
      amountNaira: spec.amountNaira,
      planName: spec.name,
    });
  } catch {
    res.status(502).json({
      error: 'PAYSTACK_NETWORK_ERROR',
      message: 'Unable to reach Paystack right now. Please check your connection and try again.',
    });
  }
});

// Switch pending plan on the Payment Page and generate a new Paystack virtual account
app.post('/api/paystack/switch-plan', async (req: Request, res: Response) => {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    res.status(503).json({
      error: 'PAYSTACK_NOT_CONFIGURED',
      message: 'Paystack is not configured on the server.',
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
          phone: member.phone,
          plan,
          plan_name: spec.name,
        },
      }),
    });

    const data = (await paystackRes.json()) as {
      status?: boolean;
      message?: string;
      data?: {
        reference?: string;
        display_text?: string;
        account_name?: string;
        account_number?: string;
        account_expires_at?: string;
        bank?: { name?: string };
      };
    };

    const tx = data.data;
    if (!paystackRes.ok || !data.status || !tx?.account_number) {
      res.status(502).json({
        error: 'PAYSTACK_TRANSFER_FAILED',
        message: data.message || 'Could not generate a new Paystack account for the selected plan.',
      });
      return;
    }

    member.plan = plan;
    member.paystackReference = tx.reference || reference;
    paymentsByRef.set(member.paystackReference, {
      reference: member.paystackReference,
      memberId: member.id,
      plan,
      expectedAmountKobo: spec.amountKobo,
      verified: false,
      createdAt: new Date().toISOString(),
    });
    saveStore();

    res.json({
      mode: 'bank_transfer',
      reference: member.paystackReference,
      pendingToken,
      plan,
      firstName: member.fullName.split(/\s+/)[0] || member.fullName,
      accountNumber: tx.account_number,
      accountName: tx.account_name || 'IMPACTRA NETWORK',
      bankName: tx.bank?.name || 'Paystack Virtual Bank',
      expiresAt: tx.account_expires_at || expiresAt,
      displayText: tx.display_text || 'Send the exact amount to the account number shown.',
      amountNaira: spec.amountNaira,
      planName: spec.name,
    });
  } catch {
    res.status(502).json({
      error: 'PAYSTACK_NETWORK_ERROR',
      message: 'Unable to reach Paystack right now.',
    });
  }
});

// Verify Paystack transaction server-side before activating member account
app.get('/api/paystack/verify/:reference', async (req: Request, res: Response) => {
  const reference = String(req.params.reference || '').trim();
  if (!REF_RE.test(reference)) {
    res.status(400).json({ error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' });
    return;
  }

  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    res.status(503).json({
      error: 'PAYSTACK_NOT_CONFIGURED',
      message: 'Paystack secret key is missing on the server.',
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
    res.json({
      verified: true,
      token,
      member: sanitizeMember(member),
    });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      },
    );

    const payload = (await verifyRes.json()) as {
      status?: boolean;
      message?: string;
      data?: {
        status?: string;
        amount?: number;
        currency?: string;
        reference?: string;
      };
    };

    const tx = payload.data;
    if (
      !verifyRes.ok ||
      !payload.status ||
      !tx ||
      tx.status !== 'success' ||
      tx.currency !== 'NGN' ||
      tx.amount !== pending.expectedAmountKobo ||
      tx.reference !== reference
    ) {
      res.status(402).json({
        verified: false,
        error: 'PAYMENT_NOT_CONFIRMED',
        message: 'Payment has not been confirmed yet. If you just paid, please wait a moment and retry.',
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
    res.json({
      verified: true,
      token,
      member: sanitizeMember(member),
    });
  } catch {
    res.status(502).json({
      error: 'PAYSTACK_VERIFY_ERROR',
      message: 'Unable to verify payment with Paystack right now.',
    });
  }
});

// Paystack Webhook with HMAC-SHA512 signature verification
app.post('/api/paystack/webhook', (req: RawBodyRequest, res: Response) => {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    res.status(503).send('Not configured');
    return;
  }

  const signature = String(req.headers['x-paystack-signature'] || '');
  const rawBody = req.rawBody;
  if (!signature || !rawBody) {
    res.status(401).send('Missing signature');
    return;
  }

  const expectedHex = crypto.createHmac('sha512', secretKey).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(401).send('Invalid signature');
    return;
  }

  const event = req.body as {
    event?: string;
    data?: { reference?: string; transfer_code?: string; status?: string; amount?: number; currency?: string };
  };

  if (event?.event === 'charge.success' && event.data?.reference && event.data.status === 'success') {
    const pending = paymentsByRef.get(event.data.reference);
    if (
      pending &&
      event.data.currency === 'NGN' &&
      event.data.amount === pending.expectedAmountKobo
    ) {
      activateMemberIdempotent(event.data.reference);
      broadcastEvent('members:updated');
    }
  } else if (event?.event === 'transfer.success') {
    const w =
      (event.data?.transfer_code && withdrawalsByTransferCode.get(event.data.transfer_code)) ||
      (event.data?.reference && withdrawalsByRef.get(event.data.reference));
    if (w && w.status !== 'paid') {
      w.status = 'paid';
      w.paidAt = new Date().toISOString();
      w.note = 'Paid via Paystack transfer';
      const member = membersById.get(w.memberId);
      if (member) syncWithdrawalActivityStatus(member, w.id, 'paid');
      broadcastEvent('withdrawals:updated');
    }
  } else if (event?.event === 'transfer.failed' || event?.event === 'transfer.reversed') {
    const w =
      (event.data?.transfer_code && withdrawalsByTransferCode.get(event.data.transfer_code)) ||
      (event.data?.reference && withdrawalsByRef.get(event.data.reference));
    if (w && !w.refunded && w.status !== 'paid') {
      refundWithdrawalIdempotent(w, 'failed');
      broadcastEvent('withdrawals:updated');
    }
  }

  res.status(200).send('OK');
});

// Unified login route (supports member email/username + admin username seamlessly)
app.post('/api/auth/login', (req: Request, res: Response) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const identifierRaw =
    typeof body.identifier === 'string'
      ? body.identifier
      : typeof body.email === 'string'
        ? body.email
        : typeof body.username === 'string'
          ? body.username
          : '';
  const identifier = identifierRaw.trim().toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!identifier || !password) {
    res.status(400).json({ error: 'INVALID_CREDENTIALS', message: 'Enter your username or email and password.' });
    return;
  }

  // Check admin credentials first (no separate admin login form exposed to users)
  if (isAdminConfigured() && verifyAdminCredentials(identifier, password)) {
    const adminToken = createAdminSession();
    res.json({ role: 'admin', token: adminToken });
    return;
  }

  const memberId = memberIdByEmail.get(identifier) || memberIdByUsername.get(identifier);
  const member = memberId ? membersById.get(memberId) : undefined;
  if (!member || !verifyPassword(password, member.passwordSalt, member.passwordHash)) {
    res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Incorrect username, email, or password.' });
    return;
  }

  const token = createSessionToken(member.id);
  res.json({ role: 'member', token, member: sanitizeMember(member) });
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
    sessionsByToken.delete(authHeader.slice('Bearer '.length).trim());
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
  const minWithdrawal = getMinWithdrawalNaira();
  const bankCode = NIGERIAN_BANK_CODES[bankName] || '';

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
  if (!Number.isFinite(amount) || amount < minWithdrawal) {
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
  const paystackReference = `IMPW_${crypto.randomBytes(8).toString('hex').toUpperCase()}`;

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
    paystackTransferCode: null,
    paystackReference,
    approvedAt: null,
    paidAt: null,
    rejectedAt: null,
    refunded: false,
    note: 'Pending review (24–48 hrs). Once approved, Paystack pays within 1 hr.',
    createdAt: now,
  };

  auth.member.withdrawals.unshift(record);
  withdrawalsById.set(record.id, record);
  withdrawalsByRef.set(record.paystackReference, record);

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
  res.json({
    configured: isAdminConfigured(),
    envOverride: Boolean(getEnvAdminUsername() && getEnvAdminPasscode()),
    authenticated: Boolean(getAdminToken(req)),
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

  const token = createAdminSession();
  res.json({
    ok: true,
    token,
    configured: true,
    envOverride: false,
  });
});

app.post('/api/admin/logout', (req: Request, res: Response) => {
  const token = getAdminToken(req);
  if (token) {
    adminSessionsByToken.delete(token);
    saveStore();
  }
  res.json({ ok: true });
});

app.get('/api/admin/overview', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const effective = getEffectiveWhatsAppGroup();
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
    paystackMode: getPaystackMode(),
    whatsappGroupUrl: effective.url,
    whatsappSource: effective.source,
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
  if (!requireAdmin(req, res)) return;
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

  try {
    persistAdminConfig({
      ...adminConfig,
      minWithdrawalNaira: nextMin,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not save settings.' });
    return;
  }

  broadcastEvent('settings:updated');
  broadcastEvent('members:updated');
  res.json({
    ok: true,
    minWithdrawalNaira: nextMin,
  });
});

// Admin Members Management: view, manually credit/adjust balance with comment
app.get('/api/admin/members', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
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
  if (!requireAdmin(req, res)) return;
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

  broadcastEvent('members:updated');
  res.json({
    ok: true,
    walletBalance: member.walletBalance,
    previousBalance,
    status: member.status,
    member: sanitizeMember(member),
  });
});

// Admin Withdrawals Review + Real Paystack Transfer Approval
app.get('/api/admin/withdrawals', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const list = Array.from(withdrawalsById.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  res.json({ withdrawals: list });
});

app.post('/api/admin/withdrawals/:id/approve', async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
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

  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    res.status(503).json({
      error: 'PAYSTACK_NOT_CONFIGURED',
      message: 'PAYSTACK_SECRET_KEY is missing. Configure it in Settings → Secrets to approve payouts.',
    });
    return;
  }

  try {
    // Step 1: Create Paystack Transfer Recipient
    const rcptRes = await fetch('https://api.paystack.co/transferrecipient', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'nuban',
        name: record.accountName,
        account_number: record.accountNumber,
        bank_code: record.bankCode,
        currency: 'NGN',
      }),
    });
    const rcptData = (await rcptRes.json()) as {
      status?: boolean;
      message?: string;
      data?: { recipient_code?: string };
    };
    const recipientCode = rcptData.data?.recipient_code;
    if (!rcptRes.ok || !rcptData.status || !recipientCode) {
      res.status(502).json({
        error: 'PAYSTACK_RECIPIENT_FAILED',
        message: rcptData.message || 'Paystack could not verify the bank recipient details.',
      });
      return;
    }

    // Step 2: Initiate real Paystack Transfer (in kobo)
    const txRes = await fetch('https://api.paystack.co/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source: 'balance',
        reason: `Impactra payout (${record.memberName})`,
        amount: record.amount * 100,
        recipient: recipientCode,
        reference: record.paystackReference,
      }),
    });
    const txData = (await txRes.json()) as {
      status?: boolean;
      message?: string;
      data?: { transfer_code?: string; status?: string };
    };
    if (!txRes.ok || !txData.status) {
      res.status(502).json({
        error: 'PAYSTACK_TRANSFER_FAILED',
        message:
          txData.message ||
          'Paystack could not initiate transfer. Confirm Transfers are enabled and your Paystack balance is funded.',
      });
      return;
    }

    const now = new Date().toISOString();
    const transferCode = txData.data?.transfer_code || null;
    record.status = txData.data?.status === 'success' ? 'paid' : 'approved';
    record.approvedAt = now;
    if (record.status === 'paid') record.paidAt = now;
    record.paystackTransferCode = transferCode;
    record.note =
      record.status === 'paid'
        ? 'Paid via Paystack transfer'
        : 'Approved · Paystack pays within 1 hour';
    if (transferCode) {
      withdrawalsByTransferCode.set(transferCode, record);
    }

    const member = membersById.get(record.memberId);
    if (member) syncWithdrawalActivityStatus(member, record.id, record.status);

    broadcastEvent('withdrawals:updated');
    res.json({ ok: true, withdrawal: record });
  } catch {
    res.status(502).json({
      error: 'PAYSTACK_NETWORK_ERROR',
      message: 'Unable to reach Paystack right now. Withdrawal remains pending.',
    });
  }
});

app.post('/api/admin/withdrawals/:id/reject', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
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
  if (!requireAdmin(req, res)) return;
  res.json({ jobs: getCustomJobs() });
});

app.post('/api/admin/jobs', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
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

app.delete('/api/admin/jobs/:id', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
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

  broadcastEvent('jobs:updated');
  res.json({ ok: true, jobs: next });
});

// Admin Plans CRUD (Magnate & Tycoon remain locked as default plans)
app.get('/api/admin/plans', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  res.json({ plans: getAllPlans() });
});

app.post('/api/admin/plans', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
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
  if (!requireAdmin(req, res)) return;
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

  broadcastEvent('plans:updated');
  res.json({ ok: true, plans: getAllPlans() });
});

app.put('/api/admin/whatsapp-group', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';

  let nextSavedUrl: string | null = null;
  if (rawUrl) {
    const validated = normalizeWhatsAppUrl(rawUrl);
    if (!validated) {
      res.status(400).json({
        error: 'INVALID_WHATSAPP_URL',
        message: 'Enter a valid HTTPS WhatsApp group link (for example: https://chat.whatsapp.com/...).',
      });
      return;
    }
    nextSavedUrl = validated;
  }

  try {
    persistAdminConfig({
      ...adminConfig,
      whatsappGroupUrl: nextSavedUrl,
      updatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'SAVE_FAILED', message: 'Could not save WhatsApp group link.' });
    return;
  }

  const effective = getEffectiveWhatsAppGroup();
  broadcastEvent('settings:updated');
  res.json({
    ok: true,
    whatsappGroupUrl: effective.url,
    whatsappSource: effective.source,
  });
});

app.get('/api/admin/receipts', (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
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
  if (!requireAdmin(req, res)) return;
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
  const adminComment = typeof body.adminComment === 'string' ? body.adminComment.trim().slice(0, 300) : '';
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
  if (!requireAdmin(req, res)) return;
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
