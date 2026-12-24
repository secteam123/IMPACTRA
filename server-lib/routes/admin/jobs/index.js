import crypto from 'node:crypto';
import {
  appendAuditLog,
  getStore,
  jsonResponse,
  parseJsonBody,
  requireAdminPermission,
  saveStore,
} from '../../../_store.js';

export async function GET(request) {
  const auth = requireAdminPermission(request, 'tasks');
  if (!auth.ok) return auth.errorResponse;

  const jobs = Array.isArray(getStore().adminConfig.customJobs) ? getStore().adminConfig.customJobs : [];
  return jsonResponse({ jobs });
}

export async function POST(request) {
  const auth = requireAdminPermission(request, 'tasks');
  if (!auth.ok) return auth.errorResponse;

  const parsed = await parseJsonBody(request);
  const body = parsed.data;
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '';
  const category = ['food', 'streaks', 'more'].includes(body.category) ? body.category : 'more';
  const rewardNaira = Math.floor(Number(body.rewardNaira));
  const cooldownHours = Math.max(1, Math.min(720, Math.floor(Number(body.cooldownHours || 24))));
  const targetPlan = ['all', 'magnate', 'tycoon'].includes(body.targetPlan) ? body.targetPlan : 'all';

  if (title.length < 2) {
    return jsonResponse({ error: 'INVALID_TITLE', message: 'Enter a job title.' }, { status: 400 });
  }
  if (!Number.isFinite(rewardNaira) || rewardNaira < 50 || rewardNaira > 1000000) {
    return jsonResponse({ error: 'INVALID_REWARD', message: 'Reward must be between ₦50 and ₦1,000,000.' }, { status: 400 });
  }

  const store = getStore();
  if (!Array.isArray(store.adminConfig.customJobs)) store.adminConfig.customJobs = [];
  const job = {
    id: `job_${crypto.randomBytes(6).toString('hex')}`,
    title,
    description: description || 'Complete this task and earn your reward.',
    category,
    rewardNaira,
    cooldownHours,
    targetPlan,
    createdAt: new Date().toISOString(),
  };
  store.adminConfig.customJobs.unshift(job);
  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'task.created',
    targetType: 'task',
    targetId: job.id,
    targetLabel: job.title,
    details: `Created task "${job.title}" (₦${rewardNaira.toLocaleString()}, ${cooldownHours}h, ${targetPlan}).`,
  });
  saveStore();

  return jsonResponse({ ok: true, job, jobs: store.adminConfig.customJobs }, { status: 201 });
}
