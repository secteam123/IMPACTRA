import { getStore, jsonResponse, requireSuperAdmin } from '../../_store.js';

export async function GET(request) {
  const auth = requireSuperAdmin(request);
  if (!auth.ok) return auth.errorResponse;

  const logs = Array.isArray(getStore().auditLogs) ? getStore().auditLogs : [];
  return jsonResponse({ logs: logs.slice(0, 200) });
}
