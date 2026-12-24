import {
  JwtSecretConfigError,
  NO_CACHE_HEADERS,
  jsonResponse,
  jwtConfigErrorResponse,
} from '../server-lib/_store.js';

import * as eventsRoute from '../server-lib/routes/events.js';
import * as configStatusRoute from '../server-lib/routes/config/status.js';
import * as configWhatsappRoute from '../server-lib/routes/config/whatsapp.js';

import * as authRegisterRoute from '../server-lib/routes/auth/register.js';
import * as authLoginRoute from '../server-lib/routes/auth/login.js';
import * as authLogoutRoute from '../server-lib/routes/auth/logout.js';
import * as meRoute from '../server-lib/routes/me.js';
import * as jobsRoute from '../server-lib/routes/jobs.js';

import * as paystackInitializeRoute from '../server-lib/routes/paystack/initialize.js';
import * as paystackSwitchPlanRoute from '../server-lib/routes/paystack/switch-plan.js';
import * as paystackUploadReceiptRoute from '../server-lib/routes/paystack/upload-receipt.js';
import * as paystackVerifyRoute from '../server-lib/routes/paystack/verify/[reference].js';
import * as paystackWebhookRoute from '../server-lib/routes/paystack/webhook.js';

import * as tasksPostMealRoute from '../server-lib/routes/tasks/post-meal.js';
import * as tasksClaimStreakRoute from '../server-lib/routes/tasks/claim-streak.js';
import * as tasksCompleteJobRoute from '../server-lib/routes/tasks/complete-job/[id].js';

import * as withdrawalsRoute from '../server-lib/routes/withdrawals/index.js';
import * as walletWithdrawRoute from '../server-lib/routes/wallet/withdraw.js';

import * as adminStatusRoute from '../server-lib/routes/admin/status.js';
import * as adminLoginRoute from '../server-lib/routes/admin/login.js';
import * as adminLogoutRoute from '../server-lib/routes/admin/logout.js';
import * as adminClaimRoute from '../server-lib/routes/admin/claim.js';
import * as adminOverviewRoute from '../server-lib/routes/admin/overview.js';
import * as adminSettingsRoute from '../server-lib/routes/admin/settings.js';
import * as adminWhatsappGroupRoute from '../server-lib/routes/admin/whatsapp-group.js';
import * as adminAuditLogsRoute from '../server-lib/routes/admin/audit-logs.js';

import * as adminMembersRoute from '../server-lib/routes/admin/members/index.js';
import * as adminMemberItemRoute from '../server-lib/routes/admin/members/[id]/index.js';
import * as adminMemberCreditRoute from '../server-lib/routes/admin/members/[id]/credit.js';
import * as adminMemberResetPasswordRoute from '../server-lib/routes/admin/members/[id]/reset-password.js';

import * as adminWithdrawalsRoute from '../server-lib/routes/admin/withdrawals/index.js';
import * as adminWithdrawalApproveRoute from '../server-lib/routes/admin/withdrawals/[id]/approve.js';
import * as adminWithdrawalRejectRoute from '../server-lib/routes/admin/withdrawals/[id]/reject.js';

import * as adminJobsRoute from '../server-lib/routes/admin/jobs/index.js';
import * as adminJobItemRoute from '../server-lib/routes/admin/jobs/[id].js';

import * as adminPlansRoute from '../server-lib/routes/admin/plans/index.js';
import * as adminPlanItemRoute from '../server-lib/routes/admin/plans/[id].js';

import * as adminReceiptsRoute from '../server-lib/routes/admin/receipts/index.js';
import * as adminReceiptFileRoute from '../server-lib/routes/admin/receipts/[id]/file.js';
import * as adminReceiptReviewRoute from '../server-lib/routes/admin/receipts/[id]/review.js';

import * as adminAdminsRoute from '../server-lib/routes/admin/admins/index.js';
import * as adminAdminItemRoute from '../server-lib/routes/admin/admins/[id]/index.js';
import * as adminAdminResetPasswordRoute from '../server-lib/routes/admin/admins/[id]/reset-password.js';

const STATIC_ROUTES = new Map([
  ['events', eventsRoute],
  ['config/status', configStatusRoute],
  ['config/whatsapp', configWhatsappRoute],
  ['auth/register', authRegisterRoute],
  ['auth/login', authLoginRoute],
  ['auth/logout', authLogoutRoute],
  ['me', meRoute],
  ['jobs', jobsRoute],
  ['paystack/initialize', paystackInitializeRoute],
  ['paystack/switch-plan', paystackSwitchPlanRoute],
  ['paystack/upload-receipt', paystackUploadReceiptRoute],
  ['paystack/webhook', paystackWebhookRoute],
  ['tasks/post-meal', tasksPostMealRoute],
  ['tasks/claim-streak', tasksClaimStreakRoute],
  ['withdrawals', withdrawalsRoute],
  ['wallet/withdraw', walletWithdrawRoute],
  ['admin/status', adminStatusRoute],
  ['admin/login', adminLoginRoute],
  ['admin/logout', adminLogoutRoute],
  ['admin/claim', adminClaimRoute],
  ['admin/overview', adminOverviewRoute],
  ['admin/settings', adminSettingsRoute],
  ['admin/whatsapp-group', adminWhatsappGroupRoute],
  ['admin/audit-logs', adminAuditLogsRoute],
  ['admin/members', adminMembersRoute],
  ['admin/withdrawals', adminWithdrawalsRoute],
  ['admin/jobs', adminJobsRoute],
  ['admin/plans', adminPlansRoute],
  ['admin/receipts', adminReceiptsRoute],
  ['admin/admins', adminAdminsRoute],
]);

// Order matters: more specific sub-routes before /:id catch-all routes.
const DYNAMIC_ROUTES = [
  { pattern: /^paystack\/verify\/([^/]+)$/, mod: paystackVerifyRoute },
  { pattern: /^tasks\/complete-job\/([^/]+)$/, mod: tasksCompleteJobRoute },
  { pattern: /^admin\/members\/([^/]+)\/credit$/, mod: adminMemberCreditRoute },
  { pattern: /^admin\/members\/([^/]+)\/reset-password$/, mod: adminMemberResetPasswordRoute },
  { pattern: /^admin\/members\/([^/]+)$/, mod: adminMemberItemRoute },
  { pattern: /^admin\/withdrawals\/([^/]+)\/approve$/, mod: adminWithdrawalApproveRoute },
  { pattern: /^admin\/withdrawals\/([^/]+)\/reject$/, mod: adminWithdrawalRejectRoute },
  { pattern: /^admin\/jobs\/([^/]+)$/, mod: adminJobItemRoute },
  { pattern: /^admin\/plans\/([^/]+)$/, mod: adminPlanItemRoute },
  { pattern: /^admin\/receipts\/([^/]+)\/file$/, mod: adminReceiptFileRoute },
  { pattern: /^admin\/receipts\/([^/]+)\/review$/, mod: adminReceiptReviewRoute },
  { pattern: /^admin\/admins\/([^/]+)\/reset-password$/, mod: adminAdminResetPasswordRoute },
  { pattern: /^admin\/admins\/([^/]+)$/, mod: adminAdminItemRoute },
];

function applyNoCacheHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(NO_CACHE_HEADERS)) {
    // Keep SSE no-transform directive if the route already configured text/event-stream
    if (key === 'Cache-Control' && headers.get('Content-Type')?.includes('text/event-stream')) {
      headers.set(key, `${value}, no-transform`);
    } else {
      headers.set(key, value);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function normalizeRoutePath(raw) {
  const cleaned = String(raw || '')
    .split('?')[0]
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '');
  if (!cleaned || cleaned === 'index' || cleaned === 'api' || cleaned === 'api/index') return '';
  if (cleaned.startsWith('api/')) return cleaned.slice(4);
  return cleaned;
}

function resolveRouteAndUrl(request) {
  const originalUrl = new URL(request.url);
  const pathParam = originalUrl.searchParams.get('__path');
  const rawPath = pathParam !== null ? pathParam : originalUrl.pathname;
  const routePath = normalizeRoutePath(rawPath);

  // Guard against traversal attempts
  const segments = routePath.split('/').filter(Boolean);
  if (segments.some((seg) => seg === '..' || seg === '.')) {
    return { routePath: null, rebuiltUrl: null };
  }

  const nextParams = new URLSearchParams(originalUrl.searchParams);
  nextParams.delete('__path');
  const query = nextParams.toString();
  const rebuiltUrl = `${originalUrl.origin}/api/${routePath}${query ? `?${query}` : ''}`;
  return { routePath, rebuiltUrl };
}

async function buildForwardRequest(request, rebuiltUrl) {
  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const init = {
    method,
    headers: new Headers(request.headers),
  };
  if (hasBody) {
    // Preserve exact raw bytes so Paystack HMAC-SHA512 webhook signature verification stays intact
    init.body = await request.arrayBuffer();
  }
  return new Request(rebuiltUrl, init);
}

function matchRouteModule(routePath) {
  const staticMod = STATIC_ROUTES.get(routePath);
  if (staticMod) return staticMod;
  for (const entry of DYNAMIC_ROUTES) {
    if (entry.pattern.test(routePath)) {
      return entry.mod;
    }
  }
  return null;
}

function getAllowedMethods(mod) {
  return ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].filter(
    (m) => typeof mod[m] === 'function',
  );
}

async function dispatch(request) {
  try {
    const { routePath, rebuiltUrl } = resolveRouteAndUrl(request);
    if (!routePath || !rebuiltUrl) {
      return jsonResponse(
        { ok: false, error: 'NOT_FOUND', message: 'API route not found' },
        { status: 404 },
      );
    }

    const method = request.method.toUpperCase();
    const mod = matchRouteModule(routePath);
    if (!mod) {
      return jsonResponse(
        { ok: false, error: 'NOT_FOUND', message: 'API route not found' },
        { status: 404 },
      );
    }

    if (method === 'OPTIONS') {
      const allowed = getAllowedMethods(mod);
      return new Response(null, {
        status: 204,
        headers: {
          ...NO_CACHE_HEADERS,
          Allow: [...allowed, 'OPTIONS'].join(', '),
        },
      });
    }

    const handler = mod[method];
    if (typeof handler !== 'function') {
      const allowed = getAllowedMethods(mod);
      return jsonResponse(
        { ok: false, error: 'METHOD_NOT_ALLOWED', message: `Method ${method} is not allowed on /api/${routePath}.` },
        {
          status: 405,
          headers: { Allow: [...allowed, 'OPTIONS'].join(', ') },
        },
      );
    }

    const forwardRequest = await buildForwardRequest(request, rebuiltUrl);
    const response = await handler(forwardRequest);
    return applyNoCacheHeaders(response);
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    console.error('[api/index] Unexpected error:', err instanceof Error ? err.message : String(err));
    return jsonResponse(
      {
        ok: false,
        error: 'SERVER_ERROR',
        message: 'Internal server error. Check Vercel Function Logs and environment variables.',
      },
      { status: 500 },
    );
  }
}

export async function GET(request) {
  return dispatch(request);
}

export async function POST(request) {
  return dispatch(request);
}

export async function PUT(request) {
  return dispatch(request);
}

export async function PATCH(request) {
  return dispatch(request);
}

export async function DELETE(request) {
  return dispatch(request);
}

export async function OPTIONS(request) {
  return dispatch(request);
}
