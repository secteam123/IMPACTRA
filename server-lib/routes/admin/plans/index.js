import crypto from 'node:crypto';
import {
  appendAuditLog,
  getAllPlans,
  getStore,
  jsonResponse,
  parseJsonBody,
  requireAdminPermission,
  saveStore,
} from '../../../_store.js';

export async function GET(request) {
  const auth = requireAdminPermission(request, 'settings');
  if (!auth.ok) return auth.errorResponse;

  return jsonResponse({ plans: getAllPlans() });
}

export async function POST(request) {
  const auth = requireAdminPermission(request, 'settings');
  if (!auth.ok) return auth.errorResponse;

  const parsed = await parseJsonBody(request);
  const body = parsed.data;
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
  const amountNaira = Math.floor(Number(body.amountNaira));
  const impactBonus = Math.max(0, Math.floor(Number(body.impactBonus || 0)));
  const postReward = Math.max(0, Math.floor(Number(body.postReward || 0)));
  const streakReward = Math.max(0, Math.floor(Number(body.streakReward || 0)));
  const monthlyCap = typeof body.monthlyCap === 'string' ? body.monthlyCap.trim().slice(0, 40) : '₦0';

  if (name.length < 2) {
    return jsonResponse({ error: 'INVALID_NAME', message: 'Enter a plan name.' }, { status: 400 });
  }
  if (!Number.isFinite(amountNaira) || amountNaira < 1000) {
    return jsonResponse({ error: 'INVALID_PRICE', message: 'Plan price must be at least ₦1,000.' }, { status: 400 });
  }

  const store = getStore();
  if (!Array.isArray(store.adminConfig.customPlans)) store.adminConfig.customPlans = [];
  const planId = `plan_${crypto.randomBytes(5).toString('hex')}`;
  store.adminConfig.customPlans.push({
    id: planId,
    name,
    amountNaira,
    amountKobo: amountNaira * 100,
    impactBonus,
    ambassadorBonus: 0,
    postReward,
    streakReward,
    taskIndirect: 0,
    rentRelief: 'Standard',
    monthlyCap,
    isDefault: false,
  });
  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'plan.created',
    targetType: 'plan',
    targetId: planId,
    targetLabel: name,
    details: `Created plan "${name}" (₦${amountNaira.toLocaleString()}).`,
  });
  saveStore();

  return jsonResponse({ ok: true, plans: getAllPlans() }, { status: 201 });
}
