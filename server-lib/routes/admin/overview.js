import {
  authenticateAdmin,
  getAllPlans,
  getEffectiveWhatsAppGroup,
  getMinWithdrawalNaira,
  getMovantraMode,
  getStore,
  hasAdminPermission,
  jsonResponse,
  normalizeWhatsAppUrl,
} from '../../_store.js';

export async function GET(request) {
  const auth = authenticateAdmin(request);
  if (!auth.ok) return auth.errorResponse;

  const store = getStore();
  const members = Object.values(store.members);
  const activeMembers = members.filter((m) => m && m.status === 'active').length;
  const pendingMembers = members.filter((m) => m && m.status !== 'active').length;
  const pendingWithdrawals = Object.values(store.withdrawals).filter((w) => w && w.status === 'pending').length;
  const wp = getEffectiveWhatsAppGroup();
  const customJobs = Array.isArray(store.adminConfig.customJobs) ? store.adminConfig.customJobs : [];
  const canSeeSettings = hasAdminPermission(auth.admin, 'settings');

  return jsonResponse({
    admin: auth.admin,
    movantraMode: getMovantraMode(),
    whatsappGroupUrl: canSeeSettings ? wp.url : null,
    whatsappSource: wp.source,
    whatsappAccessMode: wp.accessMode,
    envWhatsappConfigured: Boolean(normalizeWhatsAppUrl(process.env.WHATSAPP_GROUP_URL || '')),
    minWithdrawalNaira: getMinWithdrawalNaira(),
    stats: {
      activeMembers,
      pendingMembers,
      totalMembers: members.length,
      totalReceipts: Object.keys(store.receipts).length,
      pendingWithdrawals,
      totalJobs: customJobs.length,
      totalPlans: getAllPlans().length,
      totalSubAdmins: Object.keys(store.admins || {}).length,
    },
  });
}
