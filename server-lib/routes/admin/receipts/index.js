import {
  PLANS,
  getStore,
  jsonResponse,
  requireAdminPermission,
} from '../../../_store.js';

export async function GET(request) {
  const auth = requireAdminPermission(request, 'receipts');
  if (!auth.ok) return auth.errorResponse;

  const store = getStore();
  const receipts = Object.values(store.receipts)
    .filter(Boolean)
    .sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')))
    .map((r) => {
      const m = store.members[r.memberId];
      const payment = store.payments[r.reference];
      const spec = PLANS[m?.plan || payment?.plan || 'tycoon'] || PLANS.tycoon;
      return {
        id: r.id,
        memberId: r.memberId,
        reference: r.reference,
        fileName: r.originalName,
        mimeType: r.mimeType,
        sizeBytes: r.sizeBytes,
        senderNote: r.senderNote || '',
        adminComment: r.adminComment || '',
        adminReviewedAt: r.adminReviewedAt || null,
        creditedAmount: r.creditedAmount ?? null,
        reviewStatus: r.reviewStatus || (payment?.verified ? 'approved' : 'pending'),
        uploadedAt: r.uploadedAt,
        memberName: m?.fullName || 'Member',
        memberEmail: m?.email || '',
        memberStatus: m?.status === 'active' ? 'active' : 'pending',
        memberWalletBalance: Number(m?.walletBalance || 0),
        memberPlan: spec.name,
        amountNaira: spec.amountNaira,
        paymentVerified: Boolean(payment?.verified),
      };
    });

  return jsonResponse({ receipts });
}
