import { getStore, jsonResponse, requireAdminPermission } from '../../../_store.js';

export async function GET(request) {
  const auth = requireAdminPermission(request, 'withdrawals');
  if (!auth.ok) return auth.errorResponse;

  const withdrawals = Object.values(getStore().withdrawals)
    .filter(Boolean)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return jsonResponse({ withdrawals });
}
