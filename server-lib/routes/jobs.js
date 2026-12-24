import {
  JwtSecretConfigError,
  getAuthenticatedMember,
  getStore,
  jsonResponse,
  jwtConfigErrorResponse,
} from '../_store.js';

export async function GET(request) {
  let auth = null;
  try {
    auth = getAuthenticatedMember(request);
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }
  if (!auth) {
    return jsonResponse(
      { error: 'UNAUTHORIZED', message: 'Please log in.' },
      { status: 401 },
    );
  }
  const customJobs = Array.isArray(getStore().adminConfig.customJobs)
    ? getStore().adminConfig.customJobs
    : [];
  const jobs = customJobs.filter(
    (job) => job && (job.targetPlan === 'all' || job.targetPlan === auth.member.plan),
  );
  return jsonResponse({ jobs });
}
