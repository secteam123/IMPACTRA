export type PlanId = 'magnate' | 'tycoon';
export type WithdrawalStatus = 'pending' | 'approved' | 'paid' | 'failed' | 'rejected';

export type AdminPermission =
  | 'password_reset'
  | 'receipts'
  | 'tasks'
  | 'users_view'
  | 'users_manage'
  | 'withdrawals'
  | 'settings';

export type AdminRole = 'super_admin' | 'sub_admin';

export type WhatsAppAccessMode = 'paid_only' | 'receipt_submitted' | 'all_users';

export interface WhatsAppAccessState {
  configured: boolean;
  unlocked: boolean;
  accessMode: WhatsAppAccessMode;
  url: string | null;
  reason: 'unlocked' | 'payment_required' | 'receipt_required' | 'not_configured';
}

export interface AdminProfile {
  id: string;
  username: string;
  label: string;
  email: string | null;
  phone: string | null;
  role: AdminRole;
  permissions: AdminPermission[];
  isActive: boolean;
  tokenVersion?: number;
  lastLoginAt: string | null;
  createdBy?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorIdentifier: string;
  actorRole: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  details: string | null;
  createdAt: string;
}

export interface PlanSpec {
  id: string;
  name: string;
  amountNaira: number;
  amountKobo: number;
  impactBonus: number;
  ambassadorBonus: number;
  postReward: number;
  streakReward: number;
  taskIndirect: number;
  rentRelief: string;
  monthlyCap: string;
  isDefault?: boolean;
}

export interface CustomJobSpec {
  id: string;
  title: string;
  description: string;
  category: 'food' | 'streaks' | 'more';
  rewardNaira: number;
  cooldownHours: number;
  targetPlan: 'all' | 'magnate' | 'tycoon';
  createdAt: string;
}

export interface MealPost {
  id: string;
  title: string;
  imageUrl: string;
  reward: number;
  streakBonus: number;
  createdAt: string;
}

export interface WithdrawalRecord {
  id: string;
  memberId?: string;
  memberName?: string;
  memberEmail?: string;
  bankName: string;
  bankCode?: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  status: WithdrawalStatus;
  movantraTransferCode?: string | null;
  approvedAt?: string | null;
  paidAt?: string | null;
  rejectedAt?: string | null;
  note?: string;
  createdAt: string;
}

export interface WalletActivity {
  id: string;
  label: string;
  amount: number;
  direction: 'credit' | 'debit';
  status?: WithdrawalStatus;
  withdrawalId?: string;
  adminComment?: string;
  createdAt: string;
}

export interface DepositComment {
  id: string;
  reference: string;
  fileName: string;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  creditedAmount: number | null;
  adminComment: string;
  adminReviewedAt: string | null;
  uploadedAt: string;
}

export interface MemberProfile {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  plan: PlanId;
  planName: string;
  status: 'pending' | 'active';
  isActive?: boolean;
  paymentStatus?: 'paid' | 'unpaid';
  movantraReference?: string;
  walletBalance: number;
  totalEarned: number;
  foodStreak: number;
  lastMealAt: string | null;
  lastStreakAt: string | null;
  completedCustomJobs: Record<string, string>;
  minWithdrawalNaira: number;
  mealPosts: MealPost[];
  withdrawals: WithdrawalRecord[];
  activity: WalletActivity[];
  depositComments: DepositComment[];
  whatsappGroup?: WhatsAppAccessState;
  activatedAt: string | null;
  passportResetAt?: string | null;
  planDetails: PlanSpec;
}
