import {
  appendAuditLog,
  getAllPlans,
  getStore,
  jsonResponse,
  requireAdminPermission,
  saveStore,
} from '../../../_store.js';

export async function DELETE(request) {
  const auth = requireAdminPermission(request, 'settings');
  if (!auth.ok) return auth.errorResponse;

  let id = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    id = decodeURIComponent(segments[segments.length - 1] || '').trim();
  } catch {
    id = '';
  }

  if (id === 'magnate' || id === 'tycoon') {
    return jsonResponse({ error: 'PROTECTED_PLAN', message: 'Default plans cannot be deleted.' }, { status: 400 });
  }

  const store = getStore();
  const current = Array.isArray(store.adminConfig.customPlans) ? store.adminConfig.customPlans : [];
  const removed = current.find((p) => p && p.id === id);
  store.adminConfig.customPlans = current.filter((p) => p && p.id !== id);
  if (removed) {
    appendAuditLog({
      actorAdmin: auth.admin,
      action: 'plan.deleted',
      targetType: 'plan',
      targetId: id,
      targetLabel: removed.name,
      details: `Deleted plan "${removed.name}".`,
    });
  }
  saveStore();

  return jsonResponse({ ok: true, plans: getAllPlans() });
}
