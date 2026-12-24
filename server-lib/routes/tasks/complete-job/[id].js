import crypto from 'node:crypto';
import {
  JwtSecretConfigError,
  getAuthenticatedMember,
  getStore,
  jsonResponse,
  jwtConfigErrorResponse,
  sanitizeMember,
  saveStore,
} from '../../../_store.js';

export async function POST(request) {
  let auth = null;
  try {
    auth = getAuthenticatedMember(request);
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }
  if (!auth) {
    return jsonResponse({ error: 'UNAUTHORIZED', message: 'Please log in.' }, { status: 401 });
  }
  if (auth.member.status !== 'active') {
    return jsonResponse(
      {
        error: 'ACCOUNT_PENDING',
        message: 'Your account is waiting for admin approval. Jobs unlock once admin approves your payment.',
      },
      { status: 403 },
    );
  }

  let jobId = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    jobId = decodeURIComponent(segments[segments.length - 1] || '').trim();
  } catch {
    jobId = '';
  }

  const store = getStore();
  const jobs = Array.isArray(store.adminConfig.customJobs) ? store.adminConfig.customJobs : [];
  const job = jobs.find((j) => j && j.id === jobId);
  if (!job) {
    return jsonResponse({ error: 'JOB_NOT_FOUND', message: 'Job not found.' }, { status: 404 });
  }

  const member = auth.member;
  if (!member.completedCustomJobs) member.completedCustomJobs = {};
  const lastCompleted = member.completedCustomJobs[job.id];
  const cooldownMs = Math.max(1, Number(job.cooldownHours || 24)) * 60 * 60 * 1000;
  if (lastCompleted && Date.now() - new Date(lastCompleted).getTime() < cooldownMs) {
    return jsonResponse(
      { error: 'TASK_COOLDOWN', message: 'This job is still on cooldown.' },
      { status: 429 },
    );
  }

  const now = new Date().toISOString();
  member.completedCustomJobs[job.id] = now;
  member.walletBalance = Number(member.walletBalance || 0) + Number(job.rewardNaira || 0);
  if (!Array.isArray(member.activity)) member.activity = [];
  member.activity.unshift({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    label: `Job reward: ${job.title}`,
    amount: Number(job.rewardNaira || 0),
    direction: 'credit',
    createdAt: now,
  });

  store.members[member.id] = member;
  saveStore();

  return jsonResponse({ ok: true, reward: job.rewardNaira, member: sanitizeMember(member) });
}
