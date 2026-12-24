export type PlanId = 'magnate' | 'tycoon';
export type WithdrawalStatus = 'pending' | 'approved' | 'paid' | 'failed' | 'rejected';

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
  paystackTransferCode?: string | null;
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
  activatedAt: string | null;
  planDetails: PlanSpec;
}
