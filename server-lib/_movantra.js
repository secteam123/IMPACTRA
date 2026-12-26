import crypto from 'node:crypto';

const DEFAULT_MOVANTRA_BASE_URL = 'https://api.movantrapay.com/v1';

export function getMovantraSecretKey() {
  return (process.env.MOVANTRA_SECRET_KEY || '').trim();
}

export function getMovantraPublicKey() {
  return (process.env.MOVANTRA_PUBLIC_KEY || '').trim();
}

export function getMovantraWebhookSecret() {
  return (process.env.MOVANTRA_WEBHOOK_SECRET || getMovantraSecretKey() || '').trim();
}

export function getMovantraMode(secretKey = getMovantraSecretKey()) {
  if (!secretKey) return 'unconfigured';
  if (secretKey.startsWith('mvt_sk_live_')) return 'live';
  if (secretKey.startsWith('mvt_sk_test_')) return 'test';
  return 'configured';
}

export function getMovantraBaseUrl() {
  const raw = (
    process.env.MOVANTRA_API_BASE ||
    process.env.MOVANTRA_API_BASE_URL ||
    DEFAULT_MOVANTRA_BASE_URL
  )
    .trim()
    .replace(/\/+$/, '');
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return DEFAULT_MOVANTRA_BASE_URL;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return DEFAULT_MOVANTRA_BASE_URL;
  }
}

export function getMovantraEndpoint(envName, fallbackPath) {
  const raw = (process.env[envName] || fallbackPath).trim();
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  return normalized;
}

export function buildMovantraUrl(pathOrTemplate, params = {}) {
  let resolvedPath = pathOrTemplate;
  for (const [key, value] of Object.entries(params)) {
    resolvedPath = resolvedPath.replace(`{${key}}`, encodeURIComponent(String(value)));
  }
  const base = getMovantraBaseUrl();
  const safePath = resolvedPath.startsWith('/') ? resolvedPath : `/${resolvedPath}`;
  return `${base}${safePath}`;
}

export function resolveCustomerRef(...candidates) {
  for (const raw of candidates) {
    if (typeof raw === 'string' && raw.trim()) {
      const cleaned = raw.trim().slice(0, 80);
      if (cleaned) return cleaned;
    }
  }
  return `impactra_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

/**
 * Build a standardized Movantra virtual account payload guaranteeing a non-empty snake_case `customer_ref`.
 * @param {{
 *   customerRefCandidates?: unknown[],
 *   memberId?: string,
 *   fullName?: string,
 *   username?: string,
 *   email?: string,
 *   phone?: string,
 *   amountNaira: number,
 *   reference: string,
 *   expiresAt: string,
 *   plan: string,
 *   planName: string,
 * }} options
 */
export function buildMovantraVirtualAccountPayload({
  customerRefCandidates = [],
  memberId = '',
  fullName = 'Member',
  username = '',
  email = '',
  phone = '',
  amountNaira,
  reference,
  expiresAt,
  plan,
  planName,
}) {
  const customer_ref = resolveCustomerRef(...customerRefCandidates, memberId, reference);
  const safeName = String(fullName || 'Member').trim() || 'Member';
  const safeEmail = String(email || '').trim().toLowerCase();
  const safePhone = String(phone || '').trim();
  const amountKobo = Math.round(Number(amountNaira || 0) * 100);

  const payload = {
    customer_ref,
    type: 'dynamic',
    account_type: 'dynamic',
    amount: amountKobo,
    currency: 'NGN',
    reference,
    expires_at: expiresAt,
    name: safeName,
    email: safeEmail,
    phone: safePhone,
    account_name: safeName,
    customer: {
      customer_ref,
      name: safeName,
      email: safeEmail,
      phone: safePhone,
    },
    metadata: {
      customer_ref,
      member_id: memberId || customer_ref,
      full_name: safeName,
      ...(username ? { username } : {}),
      phone: safePhone,
      plan,
      plan_name: planName,
    },
  };

  return { customer_ref, payload };
}

export async function movantraRequest(pathOrTemplate, { method = 'GET', body, params } = {}) {
  const secretKey = getMovantraSecretKey();
  const sentPayloadKeys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : [];
  const customerRefSent = Boolean(
    body && typeof body === 'object' && typeof body.customer_ref === 'string' && body.customer_ref.trim(),
  );
  if (!secretKey) {
    return {
      ok: false,
      httpOk: false,
      status: 500,
      configured: false,
      data: null,
      sentPayloadKeys,
      customerRefSent,
      endpointPath: '',
      message: 'Movantra Pay is not configured yet. Add MOVANTRA_SECRET_KEY in Vercel Environment Variables.',
    };
  }

  const url = buildMovantraUrl(pathOrTemplate, params);
  let endpointPath = pathOrTemplate;
  try {
    endpointPath = new URL(url).pathname;
  } catch {
    endpointPath = pathOrTemplate;
  }

  const headers = {
    Authorization: `Bearer ${secretKey}`,
    Accept: 'application/json',
  };
  const publicKey = getMovantraPublicKey();
  if (publicKey) {
    headers['X-Movantra-Public-Key'] = publicKey;
  }

  const init = {
    method: String(method || 'GET').toUpperCase(),
    headers,
    signal: AbortSignal.timeout(15000),
  };
  if (body !== undefined && init.method !== 'GET' && init.method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
    console.log('[movantra] outgoing request', {
      runtime: process.env.VERCEL ? 'vercel' : 'preview',
      method: init.method,
      endpointPath,
      payloadKeys: sentPayloadKeys,
      hasCustomerRef: customerRefSent,
      customer_ref: customerRefSent ? body.customer_ref : null,
    });
  }

  const res = await fetch(url, init);
  const rawText = await res.text();
  let data = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  const statusFlag = data?.status;
  const apiSucceeded =
    res.ok &&
    (statusFlag === undefined || statusFlag === true || statusFlag === 'success' || statusFlag === 'ok');
  const message =
    typeof data?.message === 'string' && data.message.trim()
      ? data.message.trim()
      : typeof data?.error === 'string' && data.error.trim()
        ? data.error.trim()
        : '';

  if (!apiSucceeded) {
    console.error('[movantra] API rejected request', {
      runtime: process.env.VERCEL ? 'vercel' : 'preview',
      status: res.status,
      endpointPath,
      payloadKeys: sentPayloadKeys,
      hasCustomerRef: customerRefSent,
      message,
    });
  }

  return {
    ok: apiSucceeded,
    httpOk: res.ok,
    status: res.status,
    configured: true,
    data,
    sentPayloadKeys,
    customerRefSent,
    endpointPath,
    message,
  };
}

export function extractVirtualAccount(payload, fallbackReference, fallbackExpiresAt) {
  const node = payload?.data?.virtual_account || payload?.data || payload;
  const accountNumber =
    node?.account_number || node?.accountNumber || node?.nuban || '';
  if (!accountNumber || typeof accountNumber !== 'string') return null;
  return {
    reference: String(node?.reference || node?.tx_ref || node?.transaction_reference || fallbackReference),
    accountNumber: accountNumber.trim(),
    accountName: String(node?.account_name || node?.accountName || 'IMPACTRA NETWORK').trim(),
    bankName: String(
      node?.bank_name || node?.bankName || node?.bank?.name || 'Movantra Virtual Bank',
    ).trim(),
    expiresAt: String(node?.expires_at || node?.account_expires_at || node?.expiresAt || fallbackExpiresAt),
    displayText: String(
      node?.display_text || node?.instructions || 'Send the exact amount to the account number shown.',
    ).trim(),
  };
}

export function extractCheckoutUrl(payload) {
  const node = payload?.data || payload;
  const candidate =
    node?.checkout_url || node?.checkoutUrl || node?.authorization_url || node?.payment_url || node?.url || '';
  if (typeof candidate !== 'string' || !candidate.trim()) return '';
  try {
    const parsed = new URL(candidate.trim());
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function extractVerificationResult(payload) {
  const node = payload?.data?.transaction || payload?.data || payload;
  if (!node || typeof node !== 'object') return null;
  const rawStatus = String(node.status || node.payment_status || '').trim().toLowerCase();
  const isSuccess = rawStatus === 'success' || rawStatus === 'successful' || rawStatus === 'paid' || rawStatus === 'completed';
  const currency = String(node.currency || 'NGN').trim().toUpperCase();
  const rawAmount = Number(node.amount_kobo ?? node.amountKobo ?? node.amount ?? 0);
  const reference = String(node.reference || node.tx_ref || node.transaction_reference || '').trim();
  const metadata =
    node.metadata && typeof node.metadata === 'object' && !Array.isArray(node.metadata) ? node.metadata : {};
  const email = String(node.customer?.email || node.email || '').trim().toLowerCase();
  return {
    isSuccess,
    rawStatus,
    currency,
    amountKobo: Number.isFinite(rawAmount) ? Math.round(rawAmount) : 0,
    reference,
    metadata,
    email,
  };
}

export function extractTransferResult(payload) {
  const node = payload?.data?.transfer || payload?.data || payload;
  const rawStatus = String(node?.status || '').trim().toLowerCase();
  return {
    paid: rawStatus === 'success' || rawStatus === 'successful' || rawStatus === 'paid' || rawStatus === 'completed',
    transferCode: String(node?.transfer_code || node?.transferCode || node?.id || '').trim() || null,
    reference: String(node?.reference || node?.tx_ref || '').trim() || null,
  };
}

function timingSafeEqualUtf8(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyMovantraWebhookSignature(rawBody, signatureHeader) {
  const secret = getMovantraWebhookSecret();
  if (!secret) {
    return { ok: false, status: 500, reason: 'Webhook secret not configured' };
  }
  const normalizedSig = String(signatureHeader || '')
    .trim()
    .replace(/^sha(?:256|512)=/i, '');
  if (!normalizedSig || !rawBody) {
    return { ok: false, status: 401, reason: 'Missing signature' };
  }

  const expectedSha256 = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const expectedSha512 = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
  const matched =
    timingSafeEqualUtf8(normalizedSig.toLowerCase(), expectedSha256.toLowerCase()) ||
    timingSafeEqualUtf8(normalizedSig.toLowerCase(), expectedSha512.toLowerCase());

  if (!matched) {
    return { ok: false, status: 401, reason: 'Invalid signature' };
  }
  return { ok: true };
}
