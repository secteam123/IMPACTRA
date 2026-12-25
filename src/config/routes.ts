export const ROUTES = {
  home: '/',
  signup: '/signup',
  login: '/login',
  dashboard: '/dashboard',
  admin: '/admin',
  adminLogin: '/admin/login',
  sections: {
    top: '#top',
    earn: '#earn',
    plans: '#plans',
    how: '#how',
    programs: '#programs',
    faq: '#faq',
    adminHash: '#admin',
  },
} as const;

export const API = {
  events: '/api/events',
  configStatus: '/api/config/status',
  configWhatsapp: '/api/config/whatsapp',

  // Member authentication & profile
  authRegister: '/api/auth/register',
  authLogin: '/api/auth/login',
  authLogout: '/api/auth/logout',
  me: '/api/me',
  jobs: '/api/jobs',

  // Movantra Pay payments & receipts
  movantraInitialize: '/api/movantra/initialize',
  movantraSwitchPlan: '/api/movantra/switch-plan',
  movantraVerify: (reference: string) => `/api/movantra/verify/${encodeURIComponent(reference)}`,
  movantraWebhook: '/api/movantra/webhook',
  movantraUploadReceipt: '/api/movantra/upload-receipt',

  // Member tasks & withdrawals
  tasksPostMeal: '/api/tasks/post-meal',
  tasksClaimStreak: '/api/tasks/claim-streak',
  tasksCompleteJob: (id: string) => `/api/tasks/complete-job/${encodeURIComponent(id)}`,
  withdrawals: '/api/withdrawals',

  // Admin auth & management
  adminStatus: '/api/admin/status',
  adminLogin: '/api/admin/login',
  adminClaim: '/api/admin/claim',
  adminLogout: '/api/admin/logout',
  adminOverview: '/api/admin/overview',
  adminSettings: '/api/admin/settings',
  adminWhatsappGroup: '/api/admin/whatsapp-group',
  adminAdmins: '/api/admin/admins',
  adminAdminItem: (id: string) => `/api/admin/admins/${encodeURIComponent(id)}`,
  adminAdminResetPassword: (id: string) => `/api/admin/admins/${encodeURIComponent(id)}/reset-password`,
  adminAuditLogs: '/api/admin/audit-logs',
  adminMembers: '/api/admin/members',
  adminMemberItem: (id: string) => `/api/admin/members/${encodeURIComponent(id)}`,
  adminMemberResetPassword: (id: string) => `/api/admin/members/${encodeURIComponent(id)}/reset-password`,
  adminMemberCredit: (id: string) => `/api/admin/members/${encodeURIComponent(id)}/credit`,
  adminWithdrawals: '/api/admin/withdrawals',
  adminWithdrawalApprove: (id: string) => `/api/admin/withdrawals/${encodeURIComponent(id)}/approve`,
  adminWithdrawalReject: (id: string) => `/api/admin/withdrawals/${encodeURIComponent(id)}/reject`,
  adminJobs: '/api/admin/jobs',
  adminJobItem: (id: string) => `/api/admin/jobs/${encodeURIComponent(id)}`,
  adminJobDelete: (id: string) => `/api/admin/jobs/${encodeURIComponent(id)}`,
  adminPlans: '/api/admin/plans',
  adminPlanDelete: (id: string) => `/api/admin/plans/${encodeURIComponent(id)}`,
  adminReceipts: '/api/admin/receipts',
  adminReceiptReview: (id: string) => `/api/admin/receipts/${encodeURIComponent(id)}/review`,
  adminReceiptFile: (id: string) => `/api/admin/receipts/${encodeURIComponent(id)}/file`,
} as const;

export const WHATSAPP_ALLOWED_PREFIXES = ['https://chat.whatsapp.com/', 'https://wa.me/'];

export function isSafeWhatsAppUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const normalized = parsed.toString().toLowerCase();
    return WHATSAPP_ALLOWED_PREFIXES.some((prefix) => normalized.startsWith(prefix));
  } catch {
    return false;
  }
}
