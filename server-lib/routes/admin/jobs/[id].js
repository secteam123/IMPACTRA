import {
  appendAuditLog,
  getStore,
  jsonResponse,
  parseJsonBody,
  requireAdminPermission,
  saveStore,
} from '../../../_store.js';

function extractId(request) {
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    return decodeURIComponent(segments[segments.length - 1] || '').trim();
  } catch {
    return '';
  }
}

export async function PATCH(request) {
  const auth = requireAdminPermission(request, 'tasks');
  if (!auth.ok) return auth.errorResponse;

  const id = extractId(request);
  const store = getStore();
  const current = Array.isArray(store.adminConfig.customJobs) ? store.adminConfig.customJobs : [];
  const job = current.find((j) => j && j.id === id);
  if (!job) {
    return jsonResponse({ error: 'NOT_FOUND', message: 'Task not found.' }, { status: 404 });
  }

  const parsed = await parseJsonBody(request);
  const body = parsed.data;
  if (typeof body.title === 'string' && body.title.trim().length >= 2) {
    job.title = body.title.trim().slice(0, 80);
  }
  if (typeof body.description === 'string') {
    job.description = body.description.trim().slice(0, 240);
  }
  if (['food', 'streaks', 'more'].includes(body.category)) {
    job.category = body.category;
  }
  if (body.rewardNaira !== undefined) {
    const reward = Math.floor(Number(body.rewardNaira));
    if (Number.isFinite(reward) && reward >= 50 && reward <= 1000000) {
      job.rewardNaira = reward;
    }
  }
  if (body.cooldownHours !== undefined) {
    job.cooldownHours = Math.max(1, Math.min(720, Math.floor(Number(body.cooldownHours))));
  }
  if (['all', 'magnate', 'tycoon'].includes(body.targetPlan)) {
    job.targetPlan = body.targetPlan;
  }

  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'task.updated',
    targetType: 'task',
    targetId: job.id,
    targetLabel: job.title,
    details: `Updated task "${job.title}".`,
  });
  saveStore();

  return jsonResponse({ ok: true, job, jobs: store.adminConfig.customJobs });
}

export async function DELETE(request) {
  const auth = requireAdminPermission(request, 'tasks');
  if (!auth.ok) return auth.errorResponse;

  const id = extractId(request);
  const store = getStore();
  const current = Array.isArray(store.adminConfig.customJobs) ? store.adminConfig.customJobs : [];
  const removed = current.find((j) => j && j.id === id);
  store.adminConfig.customJobs = current.filter((j) => j && j.id !== id);
  if (removed) {
    appendAuditLog({
      actorAdmin: auth.admin,
      action: 'task.deleted',
      targetType: 'task',
      targetId: id,
      targetLabel: removed.title,
      details: `Deleted task "${removed.title}".`,
    });
  }
  saveStore();

  return jsonResponse({ ok: true, jobs: store.adminConfig.customJobs });
}
