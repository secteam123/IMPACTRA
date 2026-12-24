import {
  PLANS,
  getStore,
  jsonResponse,
  requireAdminPermission,
} from '../../../_store.js';

export async function GET(request) {
  const auth = requireAdminPermission(request, ['users_view', 'users_manage', 'password_reset']);
  if (!auth.ok) return auth.errorResponse;

  const store = getStore();
  const receipts = Object.values(store.receipts);
  const members = Object.values(store.members)
    .filter(Boolean)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map((m) => {
      const activity = Array.isArray(m.activity) ? m.activity : [];
      const totalEarned = activity.reduce(
        (sum, item) => (item.direction === 'credit' && !String(item.label || '').startsWith('Refund:') ? sum + item.amount : sum),
        0,
      );
      const receiptsCount = receipts.filter((r) => r && r.memberId === m.id).length;
      const spec = PLANS[m.plan] || PLANS.tycoon;
      return {
        id: m.id,
        fullName: m.fullName,
        username: m.username,
        email: m.email,
        phone: m.phone,
        plan: spec.id,
        planName: spec.name,
        status: m.status === 'active' ? 'active' : 'pending',
        isActive: m.isActive !== false,
        walletBalance: Number(m.walletBalance || 0),
        totalEarned,
        receiptsCount,
        createdAt: m.createdAt,
        activatedAt: m.activatedAt || null,
        passportResetAt: m.passportResetAt || null,
      };
    });

  return jsonResponse({ members });
}
