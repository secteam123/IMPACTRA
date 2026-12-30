import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { API, isSafeWhatsAppUrl } from '../config/routes';
import type {
  CustomJobSpec,
  MemberProfile,
  WhatsAppAccessState,
  WithdrawalStatus,
} from '../types/impactra';

interface DashboardViewProps {
  member: MemberProfile;
  token: string;
  onMemberUpdated: (member: MemberProfile) => void;
  onBackHome: () => void;
  onLogout: () => void;
}

type DashTab = 'home' | 'jobs' | 'history' | 'profile';
type JobFilter = 'all' | 'food' | 'streaks' | 'more';

const TASK_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_MEAL_BYTES = 8 * 1024 * 1024;
const ALLOWED_MEAL_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const NIGERIAN_BANKS = [
  'Access Bank',
  'First Bank of Nigeria',
  'GTBank',
  'Kuda Bank',
  'Moniepoint MFB',
  'OPay',
  'PalmPay',
  'UBA',
  'Wema Bank',
  'Zenith Bank',
];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning,';
  if (hour < 17) return 'Good afternoon,';
  return 'Good evening,';
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'IM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getRemainingMs(iso: string | null, nowMs: number): number {
  if (!iso) return 0;
  const target = new Date(iso).getTime() + TASK_COOLDOWN_MS;
  return Math.max(0, target - nowMs);
}

function formatCooldown(ms: number): string {
  const totalMins = Math.floor(ms / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

function FileUploadIcon({ className = 'size-6' }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M14 2.5H8A3.5 3.5 0 0 0 4.5 6v12A3.5 3.5 0 0 0 8 21.5h8a3.5 3.5 0 0 0 3.5-3.5V8l-5.5-5.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M14 2.5V8h5.5M12 16.5v-5m0 0-2.2 2.2M12 11.5l2.2 2.2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StarSparkIcon({ className = 'size-6' }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="m11.5 3.5 2.1 4.8 5.2.6-3.9 3.5 1.1 5.1-4.5-2.6-4.5 2.6 1.1-5.1-3.9-3.5 5.2-.6 2.1-4.8Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="m17.5 16.5 2.5 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function CheckCircleOutlineIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="m8.5 12.2 2.3 2.3 4.7-4.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function WithdrawIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 3a9 9 0 1 0 8.5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M20.5 3.5v5h-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 8v8m-2-5.5h3.2a1.6 1.6 0 1 1 0 3.2h-2.4a1.6 1.6 0 1 0 0 3.2H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function BriefcaseIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3.5" y="7" width="17" height="12.5" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3.5 12h17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function DashboardView({
  member,
  token,
  onMemberUpdated,
  onBackHome,
  onLogout,
}: DashboardViewProps) {
  const [tab, setTab] = useState<DashTab>('home');
  const [jobFilter, setJobFilter] = useState<JobFilter>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Post What You Eat modal state
  const [mealModalOpen, setMealModalOpen] = useState(false);
  const [mealFile, setMealFile] = useState<File | null>(null);
  const [mealPreviewUrl, setMealPreviewUrl] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [postingMeal, setPostingMeal] = useState(false);
  const [claimingStreak, setClaimingStreak] = useState(false);
  const [taskBanner, setTaskBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Withdraw sheet modal state
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [bankName, setBankName] = useState(NIGERIAN_BANKS[0]);
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const minWithdrawal = member.minWithdrawalNaira || 25000;
  const [withdrawAmount, setWithdrawAmount] = useState(() => String(minWithdrawal));
  const [withdrawMsg, setWithdrawMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);

  // Admin-posted custom jobs (live real-time)
  const [customJobs, setCustomJobs] = useState<CustomJobSpec[]>([]);
  const [completingJobId, setCompletingJobId] = useState<string | null>(null);

  // Unpaid/Pending payment actions directly inside Dashboard
  const [retryPayLoading, setRetryPayLoading] = useState(false);
  const [pendingAccount, setPendingAccount] = useState<{
    reference: string;
    accountNumber: string;
    accountName: string;
    bankName: string;
    amountNaira: number;
    planName: string;
  } | null>(null);
  const [pendingCopied, setPendingCopied] = useState(false);
  const [pendingPayNote, setPendingPayNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingReceiptFile, setPendingReceiptFile] = useState<File | null>(null);
  const [pendingReceiptNote, setPendingReceiptNote] = useState('');
  const [uploadingPendingReceipt, setUploadingPendingReceipt] = useState(false);
  const [unlockedWhatsappUrl, setUnlockedWhatsappUrl] = useState<string | null>(null);
  const [whatsappAccess, setWhatsappAccess] = useState<WhatsAppAccessState | null>(
    member.whatsappGroup ?? null,
  );

  const authHeaders = useCallback(
    (includeJson = false): Record<string, string> => {
      const h: Record<string, string> = {};
      if (includeJson) h['Content-Type'] = 'application/json';
      if (token && token !== 'cookie') h.Authorization = `Bearer ${token}`;
      return h;
    },
    [token],
  );

  const refreshMember = useCallback(async () => {
    try {
      const res = await fetch(API.me, {
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { member?: MemberProfile };
      if (data.member) onMemberUpdated(data.member);
    } catch {
      // Ignore transient error
    }
  }, [authHeaders, onLogout, onMemberUpdated]);

  const refreshWhatsappAccess = useCallback(async () => {
    try {
      const res = await fetch(API.configWhatsapp, {
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { whatsappGroup?: WhatsAppAccessState };
      if (data.whatsappGroup) {
        setWhatsappAccess(data.whatsappGroup);
        if (data.whatsappGroup.unlocked && isSafeWhatsAppUrl(data.whatsappGroup.url)) {
          setUnlockedWhatsappUrl(data.whatsappGroup.url);
        } else {
          setUnlockedWhatsappUrl(null);
        }
      }
    } catch {
      // Ignore transient error
    }
  }, [authHeaders]);

  const refreshJobs = useCallback(async () => {
    try {
      const res = await fetch(API.jobs, {
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { jobs?: CustomJobSpec[] };
      if (Array.isArray(data.jobs)) setCustomJobs(data.jobs);
    } catch {
      // Ignore transient error
    }
  }, [authHeaders]);

  const handleRetryMovantra = async () => {
    setPendingPayNote(null);
    setRetryPayLoading(true);
    try {
      const res = await fetch(API.movantraInitialize, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(true),
        body: JSON.stringify({
          plan: member.plan,
          customer_ref:
            member.id ||
            `impactra_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      const data = (await res.json()) as {
        reference?: string;
        accountNumber?: string;
        accountName?: string;
        bankName?: string;
        amountNaira?: number;
        planName?: string;
        message?: string;
      };
      if (!res.ok || !data.accountNumber || !data.reference) {
        setPendingPayNote({
          kind: 'err',
          text: data.message || 'Virtual transfer account is unavailable right now. You can upload a receipt after transferring manually.',
        });
        return;
      }
      setPendingAccount({
        reference: data.reference,
        accountNumber: data.accountNumber,
        accountName: data.accountName || 'IMPACTRA NETWORK',
        bankName: data.bankName || 'Virtual Bank',
        amountNaira: data.amountNaira || member.planDetails.amountNaira,
        planName: data.planName || member.planName,
      });
      setPendingPayNote({
        kind: 'ok',
        text: 'Transfer account generated! Send the exact amount, then upload your receipt below.',
      });
    } catch {
      setPendingPayNote({ kind: 'err', text: 'Could not reach the payment provider right now. Please try again.' });
    } finally {
      setRetryPayLoading(false);
    }
  };

  const handleUploadDashboardReceipt = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingReceiptFile) {
      setPendingPayNote({ kind: 'err', text: 'Choose your receipt image (JPG/PNG/WEBP) or PDF first.' });
      return;
    }
    setPendingPayNote(null);
    setUploadingPendingReceipt(true);
    try {
      const fileBase64 = await readFileAsBase64(pendingReceiptFile);
      const res = await fetch(API.movantraUploadReceipt, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(true),
        body: JSON.stringify({
          reference: pendingAccount?.reference || member.movantraReference || '',
          fileName: pendingReceiptFile.name,
          mimeType: pendingReceiptFile.type.toLowerCase(),
          fileBase64,
          senderNote: pendingReceiptNote.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        member?: MemberProfile;
        whatsappGroupUrl?: string | null;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setPendingPayNote({ kind: 'err', text: data.message || 'Receipt upload failed. Please try again.' });
        return;
      }
      if (data.member) onMemberUpdated(data.member);
      if (isSafeWhatsAppUrl(data.whatsappGroupUrl ?? null)) {
        setUnlockedWhatsappUrl(data.whatsappGroupUrl!);
      }
      await refreshWhatsappAccess();
      setPendingReceiptFile(null);
      setPendingReceiptNote('');
      setPendingPayNote({
        kind: 'ok',
        text: 'Receipt uploaded! Admin will review your payment and unlock your account.',
      });
    } catch {
      setPendingPayNote({ kind: 'err', text: 'Network error while uploading your receipt.' });
    } finally {
      setUploadingPendingReceipt(false);
    }
  };

  useEffect(() => {
    refreshMember();
    refreshJobs();
    refreshWhatsappAccess();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshMember();
        refreshJobs();
        refreshWhatsappAccess();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [refreshMember, refreshJobs, refreshWhatsappAccess]);

  // Real-time updates via Server-Sent Events (instant sync for approvals, jobs, plans, min withdrawal)
  useEffect(() => {
    const es = new EventSource(API.events);
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as { type?: string };
        if (
          msg.type === 'settings:updated' ||
          msg.type === 'withdrawals:updated' ||
          msg.type === 'members:updated' ||
          msg.type === 'plans:updated'
        ) {
          refreshMember();
          refreshWhatsappAccess();
        }
        if (msg.type === 'jobs:updated') {
          refreshJobs();
        }
      } catch {
        // Ignore malformed messages
      }
    };
    return () => {
      es.close();
    };
  }, [refreshMember, refreshJobs, refreshWhatsappAccess]);

  // Tick timer every 30s so cooldown countdown updates live
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (mealPreviewUrl) URL.revokeObjectURL(mealPreviewUrl);
    };
  }, [mealPreviewUrl]);

  const mealRemainingMs = getRemainingMs(member.lastMealAt, nowMs);
  const streakRemainingMs = getRemainingMs(member.lastStreakAt, nowMs);
  const mealDone = mealRemainingMs > 0;
  const streakDone = streakRemainingMs > 0;
  const doneCount = (mealDone ? 1 : 0) + (streakDone ? 1 : 0);

  const firstName = member.fullName.trim().split(/\s+/)[0] || member.username || 'Member';
  const planBadgeLabel = member.plan.toUpperCase();

  const handleSelectMealFile = (file: File | null) => {
    setTaskBanner(null);
    if (!file) {
      setMealFile(null);
      setMealPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    const mime = file.type.toLowerCase();
    if (!ALLOWED_MEAL_MIMES.has(mime)) {
      setTaskBanner({ kind: 'err', text: 'Please add a JPG, PNG, or WEBP photo of your meal.' });
      return;
    }
    if (file.size === 0 || file.size > MAX_MEAL_BYTES) {
      setTaskBanner({ kind: 'err', text: 'Meal photo must be under 8 MB.' });
      return;
    }

    setMealFile(file);
    setMealPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const closeMealModal = () => {
    setMealModalOpen(false);
    setMealFile(null);
    setMealPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const handleSubmitMeal = async (e: FormEvent) => {
    e.preventDefault();
    if (!mealFile) return;

    setTaskBanner(null);
    setPostingMeal(true);

    try {
      const fileBase64 = await readFileAsBase64(mealFile);
      const res = await fetch(API.tasksPostMeal, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(true),
        body: JSON.stringify({
          fileName: mealFile.name,
          mimeType: mealFile.type.toLowerCase(),
          fileBase64,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reward?: number;
        member?: MemberProfile;
        message?: string;
      };

      if (!res.ok || !data.member) {
        setTaskBanner({ kind: 'err', text: data.message || 'Could not post your meal right now.' });
        return;
      }

      onMemberUpdated(data.member);
      await refreshMember();
      setNowMs(Date.now());
      closeMealModal();
      setTab('jobs');
      setTaskBanner({
        kind: 'ok',
        text: `Post What You Eat done. ₦${(data.reward ?? member.planDetails.postReward).toLocaleString()} added to your balance.`,
      });
    } catch {
      setTaskBanner({ kind: 'err', text: 'Network error. Please try again.' });
    } finally {
      setPostingMeal(false);
    }
  };

  const handleClaimStreak = async () => {
    if (streakDone || claimingStreak) return;
    setTaskBanner(null);
    setClaimingStreak(true);

    try {
      const res = await fetch(API.tasksClaimStreak, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(true),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reward?: number;
        member?: MemberProfile;
        message?: string;
      };

      if (!res.ok || !data.member) {
        setTaskBanner({ kind: 'err', text: data.message || 'Could not claim streak bonus right now.' });
        return;
      }

      onMemberUpdated(data.member);
      await refreshMember();
      setNowMs(Date.now());
      setTaskBanner({
        kind: 'ok',
        text: `Food Streak done. ₦${(data.reward ?? member.planDetails.streakReward).toLocaleString()} added to your balance.`,
      });
    } catch {
      setTaskBanner({ kind: 'err', text: 'Network error. Please try again.' });
    } finally {
      setClaimingStreak(false);
    }
  };

  const handleWithdraw = async (e: FormEvent) => {
    e.preventDefault();
    if (withdrawing) return;
    setWithdrawMsg(null);
    setWithdrawing(true);

    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `wdr_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;

    try {
      const res = await fetch(API.withdrawals, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          ...authHeaders(true),
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          bankName,
          accountNumber,
          accountName,
          amount: Number(withdrawAmount),
          idempotencyKey,
        }),
      });
      const data = (await res.json()) as {
        member?: MemberProfile;
        withdrawal?: { amount: number };
        message?: string;
      };

      if (!res.ok || !data.member) {
        setWithdrawMsg({ kind: 'err', text: data.message || 'Withdrawal request failed.' });
        return;
      }

      onMemberUpdated(data.member);
      await refreshMember();
      setAccountNumber('');
      setWithdrawMsg({
        kind: 'ok',
        text: `Withdrawal of ₦${(data.withdrawal?.amount || 0).toLocaleString()} is pending review (24–48 hrs). Once approved by admin, payouts are sent within 1 hour.`,
      });
    } catch {
      setWithdrawMsg({ kind: 'err', text: 'Network error. Please try again.' });
    } finally {
      setWithdrawing(false);
    }
  };

  const handleCompleteCustomJob = async (job: CustomJobSpec) => {
    if (completingJobId) return;
    setTaskBanner(null);
    setCompletingJobId(job.id);
    try {
      const res = await fetch(API.tasksCompleteJob(job.id), {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reward?: number;
        member?: MemberProfile;
        message?: string;
      };
      if (!res.ok || !data.member) {
        setTaskBanner({ kind: 'err', text: data.message || 'Could not complete task right now.' });
        return;
      }
      onMemberUpdated(data.member);
      await refreshMember();
      setNowMs(Date.now());
      setTaskBanner({
        kind: 'ok',
        text: `${job.title} done. ₦${(data.reward ?? job.rewardNaira).toLocaleString()} added to your balance.`,
      });
    } catch {
      setTaskBanner({ kind: 'err', text: 'Network error. Please try again.' });
    } finally {
      setCompletingJobId(null);
    }
  };

  const filteredCustomJobs = customJobs.filter(
    (job) => jobFilter === 'all' || job.category === jobFilter,
  );

  const statusBadge = (status?: WithdrawalStatus) => {
    if (!status) return null;
    const map: Record<WithdrawalStatus, { label: string; cls: string }> = {
      pending: { label: 'Pending', cls: 'bg-[#fff3cf] text-primary border border-sun' },
      approved: { label: 'Approved · Paying ≤1h', cls: 'bg-[#e6f2fc] text-primary border border-primary/40' },
      paid: { label: 'Paid', cls: 'bg-[#dcefd8] text-[#0d5f25] border border-leaf/40' },
      rejected: { label: 'Rejected · Refunded', cls: 'bg-background text-flame border border-flame/40' },
      failed: { label: 'Failed · Refunded', cls: 'bg-background text-flame border border-flame/40' },
    };
    const info = map[status];
    return (
      <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold ${info.cls}`}>
        {info.label}
      </span>
    );
  };


  const showFoodCard = jobFilter === 'all' || jobFilter === 'food';
  const showStreakCard = jobFilter === 'all' || jobFilter === 'streaks';

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-background pb-28 text-foreground">
      {/* Decorative curved green arc matching screenshots */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-24 -top-12 size-[22rem] rounded-full border-[3.5rem] border-[#1ea83f]/22"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -left-24 size-[20rem] rounded-full bg-[#f6ae1b]/18"
      />

      {/* Top Mobile-First Sticky Header (shown cleanly across dashboard) */}
      {tab !== 'jobs' && (
        <header className="sticky top-0 z-30 border-b border-border/80 bg-background/92 backdrop-blur-lg">
          <div className="mx-auto flex h-16 max-w-lg items-center justify-between gap-4 px-4 sm:max-w-2xl sm:px-6">
            <button type="button" onClick={onBackHome} className="cursor-pointer shrink-0">
              <img
                alt="Impactra"
                className="h-9 w-auto"
                width={374}
                height={91}
                src="/images/logo-header.png"
              />
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setTab('profile')}
                aria-label="Open profile"
                className="grid size-10 cursor-pointer place-items-center rounded-full bg-leaf text-sm font-extrabold text-white shadow-sm"
              >
                {getInitials(member.fullName)}
              </button>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="grid size-10 cursor-pointer place-items-center rounded-full border border-input bg-[#fff9e8] text-primary transition-colors hover:bg-[#fff3cf]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </div>
        </header>
      )}

      <main className="relative z-10 mx-auto max-w-lg px-4 pt-6 sm:max-w-2xl sm:px-6">
        {tab === 'home' && (
          <div className="space-y-6">
            {/* Greeting */}
            <div>
              <p className="text-lg font-medium text-muted-foreground">{getGreeting()}</p>
              <h1 className="font-display text-3xl font-black tracking-tight text-primary sm:text-4xl">
                {firstName}
              </h1>
            </div>

            {member.status === 'pending' && (
              <section className="space-y-4 rounded-[1.5rem] border-2 border-sun bg-[#fff3cf] p-5 text-xs leading-relaxed text-primary shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-base font-black text-primary">
                      Payment Pending · Account Unpaid
                    </p>
                    <p className="mt-0.5 text-primary/85">
                      {member.fullName} (@{member.username}) · {member.email}
                    </p>
                  </div>
                  <span className="rounded-full bg-flame px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    {member.planName} · ₦{member.planDetails.amountNaira.toLocaleString()}
                  </span>
                </div>

                <p className="text-primary/90">
                  Paid tasks and withdrawals stay locked until your payment is confirmed or approved by admin. Complete your bank transfer or upload your transfer receipt below:
                </p>

                {pendingPayNote && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3 py-2 font-bold ${
                      pendingPayNote.kind === 'ok'
                        ? 'border-leaf bg-[#effaf1] text-primary'
                        : 'border-flame bg-white text-flame'
                    }`}
                  >
                    {pendingPayNote.text}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRetryMovantra}
                    disabled={retryPayLoading}
                    className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-primary px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-60"
                  >
                    {retryPayLoading ? 'Preparing account...' : 'Pay / Get transfer account'}
                  </button>
                  {unlockedWhatsappUrl && (
                    <a
                      href={unlockedWhatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-10 items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white hover:brightness-105"
                    >
                      Join WhatsApp group →
                    </a>
                  )}
                  {Array.isArray(member.depositComments) && member.depositComments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab('history')}
                      className="inline-flex h-10 cursor-pointer items-center font-extrabold text-leaf hover:underline"
                    >
                      View deposit notes in History →
                    </button>
                  )}
                </div>

                {pendingAccount && (
                  <div className="rounded-xl border-2 border-primary/25 bg-white p-3.5 text-primary">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          {pendingAccount.bankName} · {pendingAccount.accountName}
                        </p>
                        <p className="font-display text-2xl font-black tabular-nums tracking-wide text-primary">
                          {pendingAccount.accountNumber}
                        </p>
                        <p className="text-[11px] font-bold text-leaf">
                          Exact amount: ₦{pendingAccount.amountNaira.toLocaleString()} ({pendingAccount.planName})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(pendingAccount.accountNumber);
                            setPendingCopied(true);
                            window.setTimeout(() => setPendingCopied(false), 1800);
                          } catch {}
                        }}
                        className="cursor-pointer rounded-lg border border-primary px-3 py-1.5 text-[11px] font-extrabold text-primary hover:bg-[#fff3cf]"
                      >
                        {pendingCopied ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleUploadDashboardReceipt} className="grid gap-2.5 rounded-xl border border-input bg-white/80 p-3.5">
                  <p className="text-xs font-extrabold text-primary">Upload Manual Payment Receipt</p>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => setPendingReceiptFile(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-primary file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-leaf file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
                  />
                  <input
                    type="text"
                    maxLength={120}
                    value={pendingReceiptNote}
                    onChange={(e) => setPendingReceiptNote(e.target.value)}
                    placeholder="Sender name or transfer note (optional)"
                    className="h-9 w-full rounded-lg border border-input bg-white px-3 text-xs text-primary outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    disabled={uploadingPendingReceipt || !pendingReceiptFile}
                    className="inline-flex h-10 w-fit cursor-pointer items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {uploadingPendingReceipt ? 'Uploading receipt...' : 'Submit receipt for review'}
                  </button>
                </form>
              </section>
            )}

            {/* Balance Card with green outline and faded Impactra emblem watermark */}
            <section className="relative overflow-hidden rounded-[1.85rem] border-2 border-leaf bg-white p-6 shadow-soft">
              <img
                src="/images/loader-mark.png"
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute -right-4 top-2 w-44 opacity-[0.14] select-none"
              />

              <div className="relative flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-muted-foreground">
                    Available Balance
                  </p>
                  <p className="mt-1.5 font-display text-[2.6rem] font-black leading-none text-primary tabular-nums">
                    ₦{member.walletBalance.toLocaleString()}
                  </p>
                </div>

                <span
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider ${
                    member.status === 'pending' ? 'bg-sun text-primary' : 'bg-leaf text-white'
                  }`}
                >
                  {member.status === 'pending' ? 'Pending' : planBadgeLabel}
                </span>
              </div>

              <div className="relative mt-5 border-t border-border pt-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Total earned</p>
                    <p className="mt-0.5 font-display text-xl font-black text-primary tabular-nums">
                      ₦{member.totalEarned.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Food streak</p>
                    <p className="mt-0.5 font-display text-xl font-black text-primary tabular-nums">
                      {member.foodStreak} day{member.foodStreak === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="relative mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setWithdrawMsg(null);
                    setWithdrawAmount(String(minWithdrawal));
                    setWithdrawModalOpen(true);
                  }}
                  className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-leaf px-4 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] transition-all hover:brightness-105 active:translate-y-0.5"
                >
                  <WithdrawIcon className="size-4.5" />
                  <span>Withdraw</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTaskBanner(null);
                    setTab('jobs');
                    window.scrollTo({ top: 0, behavior: 'auto' });
                  }}
                  className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-full border border-input bg-white px-4 text-sm font-extrabold text-primary transition-colors hover:bg-[#fff3cf]"
                >
                  <BriefcaseIcon className="size-4.5" />
                  <span>Job Space</span>
                </button>
              </div>
            </section>

            {/* Today's Tasks Card */}
            <section className="rounded-[1.85rem] border border-border bg-white p-5 shadow-soft sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-black text-primary">Today&apos;s tasks</h2>
                <span className="text-sm font-extrabold text-leaf tabular-nums">
                  {doneCount} of 2 done
                </span>
              </div>

              {/* Progress bar */}
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#fff3cf]">
                <div
                  className="h-full rounded-full bg-leaf transition-all duration-300"
                  style={{ width: `${(doneCount / 2) * 100}%` }}
                />
              </div>

              <div className="mt-4 grid gap-3">
                {/* Post What You Eat row */}
                <button
                  type="button"
                  onClick={() => {
                    setTaskBanner(null);
                    if (mealDone) {
                      setTab('jobs');
                    } else {
                      setMealModalOpen(true);
                    }
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#ead9a2] bg-[#fff3cf] p-3.5 text-left transition-colors hover:border-leaf"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`grid size-11 shrink-0 place-items-center rounded-full ${
                        mealDone ? 'bg-[#d6ecc8] text-leaf' : 'bg-leaf text-white'
                      }`}
                    >
                      {mealDone ? (
                        <CheckCircleOutlineIcon className="size-5.5" />
                      ) : (
                        <FileUploadIcon className="size-5.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-display text-base font-black text-primary">
                        Post What You Eat
                      </p>
                      <p className="text-xs font-medium text-muted-foreground">
                        {mealDone ? 'Done for today' : 'Ready now'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-display text-base font-black text-leaf tabular-nums">
                    ₦{member.planDetails.postReward.toLocaleString()}
                  </span>
                </button>

                {/* Food Streak row */}
                <button
                  type="button"
                  onClick={() => {
                    setTaskBanner(null);
                    setTab('jobs');
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#ead9a2] bg-[#fff3cf] p-3.5 text-left transition-colors hover:border-leaf"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`grid size-11 shrink-0 place-items-center rounded-full ${
                        streakDone ? 'bg-[#d6ecc8] text-leaf' : 'bg-leaf text-white'
                      }`}
                    >
                      {streakDone ? (
                        <CheckCircleOutlineIcon className="size-5.5" />
                      ) : (
                        <StarSparkIcon className="size-5.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-display text-base font-black text-primary">
                        Food Streak
                      </p>
                      <p className="text-xs font-medium text-muted-foreground">
                        {streakDone ? 'Done for today' : 'Ready now'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-display text-base font-black text-leaf tabular-nums">
                    ₦{member.planDetails.streakReward.toLocaleString()}
                  </span>
                </button>
              </div>
            </section>

            {/* Join WhatsApp Group Card (live server-checked, zero caching) */}
            {(() => {
              const wp = whatsappAccess ?? member.whatsappGroup ?? null;
              const safeUrl = wp?.unlocked && isSafeWhatsAppUrl(wp.url) ? wp.url : null;
              const isConfigured = wp ? wp.configured : false;
              return (
                <section className="rounded-[1.85rem] border-2 border-leaf/60 bg-white p-5 shadow-soft sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-leaf">
                        Official Community
                      </p>
                      <h2 className="mt-1 font-display text-xl font-black text-primary">
                        Join WhatsApp Group
                      </h2>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                        safeUrl
                          ? 'bg-[#dcefd8] text-[#0d5f25]'
                          : isConfigured
                            ? 'bg-sun/35 text-primary'
                            : 'bg-[#f1f5f9] text-muted-foreground'
                      }`}
                    >
                      {safeUrl ? 'Unlocked' : isConfigured ? 'Locked' : 'Coming Soon'}
                    </span>
                  </div>

                  {safeUrl ? (
                    <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Connect with verified Impactra members, announcements, and live payout updates.
                      </p>
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-leaf px-5 text-xs font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] transition-all hover:brightness-105"
                      >
                        <span>Join WhatsApp Group</span>
                        <span aria-hidden="true">→</span>
                      </a>
                    </div>
                  ) : !isConfigured ? (
                    <p className="mt-2.5 rounded-2xl border border-input bg-[#fff9e8] px-4 py-3 text-xs font-medium text-muted-foreground">
                      WhatsApp group link coming soon — please check back shortly.
                    </p>
                  ) : (
                    <p className="mt-2.5 rounded-2xl border border-sun bg-[#fff3cf] px-4 py-3 text-xs font-semibold text-primary">
                      Complete payment or upload your receipt for Admin approval to unlock the WhatsApp Group.
                    </p>
                  )}
                </section>
              );
            })()}
          </div>
        )}

        {tab === 'jobs' && (
          <div className="space-y-5 pt-2">
            <div>
              <span className="eyebrow">Job Space</span>
              <h1 className="mt-4 font-display text-4xl font-black leading-[1.05] tracking-tight text-primary sm:text-[2.7rem]">
                Eat, post <span className="text-flame">and get rewarded.</span>
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Finish a task and its reward goes straight into your balance. Each one opens again after its timer.
              </p>
            </div>

            {/* Filter Chips */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'food', label: 'Food posts' },
                  { id: 'streaks', label: 'Streaks' },
                  { id: 'more', label: 'More' },
                ] as Array<{ id: JobFilter; label: string }>
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setJobFilter(chip.id)}
                  className={`cursor-pointer rounded-full px-4 py-2 text-xs font-extrabold transition-all ${
                    jobFilter === chip.id
                      ? 'bg-leaf text-white shadow-sm'
                      : 'border border-input bg-[#fff9e8] text-primary hover:bg-[#fff3cf]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Task Result Banner */}
            {taskBanner && (
              <div
                role="status"
                className={`rounded-2xl border px-4 py-3 text-sm font-bold ${
                  taskBanner.kind === 'ok'
                    ? 'border-[#b7dfb7] bg-[#dcefd8] text-[#0d5f25]'
                    : 'border-flame bg-white text-flame'
                }`}
              >
                {taskBanner.text}
              </div>
            )}

            {/* Post What You Eat Task Card */}
            {showFoodCard && (
              <article className="overflow-hidden rounded-[1.85rem] border-2 border-leaf bg-white shadow-soft">
                <div className="relative flex h-40 flex-col items-center justify-center bg-primary px-5">
                  <span className="absolute left-4 top-4 rounded-full bg-[#092b4a]/80 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-sun">
                    Food Post
                  </span>
                  <span className="absolute right-4 top-4 rounded-full bg-leaf px-3 py-1 text-xs font-extrabold text-white tabular-nums">
                    ₦{member.planDetails.postReward.toLocaleString()}
                  </span>
                  <FileUploadIcon className="size-13 text-white" />
                </div>

                <div className="p-5">
                  <h2 className="font-display text-xl font-black text-primary">
                    Post What You Eat
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Snap your meal, post the photo and get rewarded.
                  </p>

                  {mealDone ? (
                    <button
                      type="button"
                      disabled
                      className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-input bg-[#fafaf8] px-5 text-sm font-bold text-muted-foreground tabular-nums"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span>Opens in {formatCooldown(mealRemainingMs)}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setTaskBanner(null);
                        setMealModalOpen(true);
                      }}
                      className="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-leaf px-5 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] transition-all hover:brightness-105 active:translate-y-0.5"
                    >
                      Post your meal
                    </button>
                  )}
                </div>
              </article>
            )}

            {/* Food Streak Task Card */}
            {showStreakCard && (
              <article className="overflow-hidden rounded-[1.85rem] border-2 border-leaf bg-white shadow-soft">
                <div className="relative flex h-40 flex-col items-center justify-center bg-primary px-5">
                  <span className="absolute left-4 top-4 rounded-full bg-[#092b4a]/80 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-sun">
                    Streak
                  </span>
                  <span className="absolute right-4 top-4 rounded-full bg-leaf px-3 py-1 text-xs font-extrabold text-white tabular-nums">
                    ₦{member.planDetails.streakReward.toLocaleString()}
                  </span>
                  <StarSparkIcon className="size-13 text-white" />
                </div>

                <div className="p-5">
                  <h2 className="font-display text-xl font-black text-primary">Food Streak</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Keep your daily streak alive ({member.foodStreak} day{member.foodStreak === 1 ? '' : 's'}) and collect your bonus.
                  </p>

                  {streakDone ? (
                    <button
                      type="button"
                      disabled
                      className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-input bg-[#fafaf8] px-5 text-sm font-bold text-muted-foreground tabular-nums"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span>Opens in {formatCooldown(streakRemainingMs)}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={claimingStreak}
                      onClick={handleClaimStreak}
                      className="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-leaf px-5 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] transition-all hover:brightness-105 active:translate-y-0.5 disabled:opacity-60"
                    >
                      {claimingStreak
                        ? 'Claiming bonus...'
                        : `Claim streak bonus`}
                    </button>
                  )}
                </div>
              </article>
            )}

            {/* Admin-posted custom jobs (synced live via SSE) */}
            {filteredCustomJobs.map((job) => {
              const lastIso = member.completedCustomJobs?.[job.id] ?? null;
              const remMs = lastIso
                ? Math.max(0, new Date(lastIso).getTime() + job.cooldownHours * 3600000 - nowMs)
                : 0;
              const done = remMs > 0;
              return (
                <article
                  key={job.id}
                  className="overflow-hidden rounded-[1.85rem] border-2 border-leaf bg-white shadow-soft"
                >
                  <div className="relative flex h-36 flex-col items-center justify-center bg-primary px-5">
                    <span className="absolute left-4 top-4 rounded-full bg-[#092b4a]/80 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-sun">
                      {job.category === 'food' ? 'Food Post' : job.category === 'streaks' ? 'Streak' : 'Bonus Task'}
                    </span>
                    <span className="absolute right-4 top-4 rounded-full bg-leaf px-3 py-1 text-xs font-extrabold text-white tabular-nums">
                      ₦{job.rewardNaira.toLocaleString()}
                    </span>
                    <BriefcaseIcon className="size-11 text-white" />
                  </div>
                  <div className="p-5">
                    <h2 className="font-display text-xl font-black text-primary">{job.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{job.description}</p>
                    {done ? (
                      <button
                        type="button"
                        disabled
                        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-input bg-[#fafaf8] px-5 text-sm font-bold text-muted-foreground tabular-nums"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>Opens in {formatCooldown(remMs)}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={completingJobId === job.id}
                        onClick={() => handleCompleteCustomJob(job)}
                        className="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-leaf px-5 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] transition-all hover:brightness-105 disabled:opacity-60"
                      >
                        {completingJobId === job.id
                          ? 'Completing...'
                          : `Claim ₦${job.rewardNaira.toLocaleString()}`}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

            {jobFilter === 'more' && filteredCustomJobs.length === 0 && (
              <div className="rounded-[1.85rem] border border-border bg-white p-6 text-center shadow-soft">
                <p className="font-display text-lg font-black text-primary">More tasks coming soon</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Check back soon for bonus tasks posted by admin.
                </p>
                <button
                  type="button"
                  onClick={() => setJobFilter('all')}
                  className="mt-4 inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-leaf px-5 text-xs font-extrabold text-white"
                >
                  View all tasks
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-5">
            <div>
              <span className="eyebrow">History</span>
              <h1 className="mt-3 font-display text-3xl font-black text-primary">Wallet Activity</h1>
            </div>

            {Array.isArray(member.depositComments) && member.depositComments.length > 0 && (
              <section className="rounded-[1.85rem] border-2 border-primary bg-white p-5 shadow-soft">
                <h2 className="font-display text-lg font-black text-primary">Deposit Reviews &amp; Notes</h2>
                <ul className="mt-3 space-y-2.5">
                  {member.depositComments.map((dep) => (
                    <li
                      key={dep.id}
                      className="rounded-2xl border border-[#ead9a2] bg-[#fff3cf]/70 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-primary">{dep.reference}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            dep.reviewStatus === 'approved'
                              ? 'bg-leaf text-white'
                              : dep.reviewStatus === 'rejected'
                                ? 'bg-flame text-white'
                                : 'bg-sun text-primary'
                          }`}
                        >
                          {dep.reviewStatus}
                        </span>
                      </div>
                      {dep.creditedAmount != null && dep.creditedAmount > 0 && (
                        <p className="mt-1 font-extrabold text-leaf">
                          Credited: ₦{dep.creditedAmount.toLocaleString()}
                        </p>
                      )}
                      {dep.adminComment && (
                        <p className="mt-1.5 rounded-xl bg-white px-3 py-2 text-primary">
                          <strong className="text-muted-foreground">Admin note:</strong> {dep.adminComment}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {dep.fileName} · {new Date(dep.adminReviewedAt || dep.uploadedAt).toLocaleString()}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rounded-[1.85rem] border border-border bg-white p-5 shadow-soft">
              {member.activity.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No wallet activity yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {member.activity.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 py-3.5">
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-sm font-bold text-primary">{item.label}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs text-muted-foreground">
                            {new Date(item.createdAt).toLocaleString()}
                          </span>
                          {statusBadge(item.status)}
                        </div>
                        {item.adminComment && (
                          <p className="rounded-xl border border-[#ead9a2] bg-[#fff3cf]/70 px-2.5 py-1.5 text-[11px] font-medium text-primary">
                            <strong className="text-muted-foreground">Admin:</strong> {item.adminComment}
                          </p>
                        )}
                        {item.status === 'pending' && (
                          <p className="text-[11px] font-medium text-muted-foreground">
                            Withdrawals take 24–48 hrs. Once approved, payouts are sent within 1 hr.
                          </p>
                        )}
                      </div>
                      {item.amount > 0 ? (
                        <span
                          className={`shrink-0 font-display text-base font-black tabular-nums ${
                            item.direction === 'credit' ? 'text-leaf' : 'text-flame'
                          }`}
                        >
                          {item.direction === 'credit' ? '+' : '-'}₦{item.amount.toLocaleString()}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#fff3cf] px-2.5 py-0.5 text-[10px] font-extrabold text-primary">
                          Note
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {tab === 'profile' && (
          <div className="space-y-5">
            <section className="rounded-[1.85rem] border-2 border-leaf bg-white p-6 shadow-soft">
              <div className="flex items-center gap-4">
                <div className="grid size-14 shrink-0 place-items-center rounded-full bg-leaf text-lg font-black text-white">
                  {getInitials(member.fullName)}
                </div>
                <div className="min-w-0">
                  <h1 className="truncate font-display text-2xl font-black text-primary">
                    {member.fullName}
                  </h1>
                  <p className="truncate text-xs text-muted-foreground">@{member.username}</p>
                  <span className="mt-1 inline-block rounded-full bg-leaf px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
                    {planBadgeLabel}
                  </span>
                </div>
              </div>

              <div className="mt-5 grid gap-3 border-t border-border pt-4 text-xs text-primary">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Email</span>
                  <span className="truncate font-bold">{member.email}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Phone</span>
                  <span className="font-bold">{member.phone}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Food streak</span>
                  <span className="font-bold text-leaf tabular-nums">
                    {member.foodStreak} day{member.foodStreak === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setWithdrawMsg(null);
                    setWithdrawModalOpen(true);
                  }}
                  className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-leaf px-4 text-xs font-extrabold text-white"
                >
                  Withdraw
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full border border-input bg-white px-4 text-xs font-extrabold text-primary hover:bg-[#fff3cf]"
                >
                  Log out
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Fixed Floating Bottom Navigation Pill matching exact screenshots */}
      <nav
        aria-label="Dashboard navigation"
        className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 rounded-full border border-[#ead9a2] bg-[#fff9e8]/95 p-1.5 shadow-[0_12px_32px_rgba(5,70,124,0.16)] backdrop-blur-lg"
      >
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => {
              setTab('home');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[11px] font-extrabold transition-all ${
              tab === 'home' ? 'bg-leaf text-white shadow-sm' : 'text-primary/80 hover:text-primary'
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill={tab === 'home' ? 'currentColor' : 'none'} aria-hidden="true">
              <path
                d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5.5H5.5A1.5 1.5 0 0 1 4 19v-8.5Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </svg>
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTaskBanner(null);
              setTab('jobs');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[11px] font-extrabold transition-all ${
              tab === 'jobs' ? 'bg-leaf text-white shadow-sm' : 'text-primary/80 hover:text-primary'
            }`}
          >
            <BriefcaseIcon className="size-5" />
            <span>Job Space</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('history');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[11px] font-extrabold transition-all ${
              tab === 'history' ? 'bg-leaf text-white shadow-sm' : 'text-primary/80 hover:text-primary'
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5v-17Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <path d="M9 8.5h6M9 12.5h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            <span>History</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('profile');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[11px] font-extrabold transition-all ${
              tab === 'profile' ? 'bg-leaf text-white shadow-sm' : 'text-primary/80 hover:text-primary'
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.7" />
              <path d="M5 19.5c1.5-3.3 4-5 7-5s5.5 1.7 7 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            <span>Profile</span>
          </button>
        </div>
      </nav>

      {/* Post What You Eat Bottom Sheet Modal matching exact screenshot */}
      {mealModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={closeMealModal}
        >
          <form
            onSubmit={handleSubmitMeal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-[2rem] bg-white p-6 pb-8 shadow-2xl sm:rounded-[2rem]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-black text-primary">
                  Post What You Eat
                </h2>
                <p className="mt-0.5 text-sm font-extrabold text-leaf tabular-nums">
                  ₦{member.planDetails.postReward.toLocaleString()} reward
                </p>
              </div>
              <button
                type="button"
                onClick={closeMealModal}
                aria-label="Close"
                className="grid size-8 cursor-pointer place-items-center rounded-full text-primary hover:bg-[#fff3cf]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <p className="mt-2 text-sm text-muted-foreground">
              Snap your meal, post the photo and get rewarded.
            </p>

            {taskBanner?.kind === 'err' && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-flame bg-background px-3.5 py-2.5 text-xs font-bold text-flame"
              >
                {taskBanner.text}
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleSelectMealFile(e.dataTransfer.files?.[0] ?? null);
              }}
              className={`mt-5 rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                dragOver || mealFile ? 'border-leaf bg-[#effaf1]' : 'border-leaf bg-[#fff3cf]'
              }`}
            >
              <input
                id="meal-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleSelectMealFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />

              {mealFile && mealPreviewUrl ? (
                <div className="space-y-3">
                  <img
                    src={mealPreviewUrl}
                    alt="Meal preview"
                    className="mx-auto max-h-48 w-auto rounded-xl border border-input bg-white object-contain"
                  />
                  <p className="truncate text-xs font-bold text-primary">{mealFile.name}</p>
                  <label
                    htmlFor="meal-photo-input"
                    className="inline-flex cursor-pointer items-center rounded-full border border-primary bg-white px-3.5 py-1.5 text-xs font-bold text-primary hover:bg-[#fff3cf]"
                  >
                    Change photo
                  </label>
                </div>
              ) : (
                <label htmlFor="meal-photo-input" className="block cursor-pointer py-4">
                  <FileUploadIcon className="mx-auto size-10 text-leaf" />
                  <span className="mt-3 block text-base font-extrabold text-primary">
                    Add a photo of your meal
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    JPG, PNG or WEBP, up to 8 MB
                  </span>
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={!mealFile || postingMeal}
              className="mt-5 inline-flex h-13 w-full cursor-pointer items-center justify-center rounded-full bg-leaf px-6 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:bg-leaf/45 disabled:shadow-none"
            >
              {postingMeal
                ? 'Claiming reward...'
                : `Claim ₦${member.planDetails.postReward.toLocaleString()}`}
            </button>
          </form>
        </div>
      )}

      {/* Withdraw Bottom Sheet Modal */}
      {withdrawModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setWithdrawModalOpen(false)}
        >
          <form
            onSubmit={handleWithdraw}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-[2rem] bg-white p-6 pb-8 shadow-2xl sm:rounded-[2rem]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-black text-primary">Withdraw</h2>
                <p className="mt-0.5 text-xs font-bold text-muted-foreground">
                  Available: <span className="text-leaf">₦{member.walletBalance.toLocaleString()}</span> · Min ₦{minWithdrawal.toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWithdrawModalOpen(false)}
                aria-label="Close"
                className="grid size-8 cursor-pointer place-items-center rounded-full text-primary hover:bg-[#fff3cf]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-[#ead9a2] bg-[#fff3cf] px-3.5 py-2.5 text-[11px] leading-relaxed text-primary">
              Withdrawals stay <strong>Pending</strong> in History while reviewed (<strong>24 to 48 hours</strong>). Once approved by admin, <strong>payouts are sent within 1 hour</strong>.
            </div>

            {withdrawMsg && (
              <div
                className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                  withdrawMsg.kind === 'ok'
                    ? 'border-leaf bg-[#effaf1] text-primary'
                    : 'border-flame bg-background text-flame'
                }`}
              >
                {withdrawMsg.text}
              </div>
            )}

            <div className="mt-4 grid gap-3">
              <div>
                <label htmlFor="wdr-bank" className="mb-1 block text-xs font-bold text-primary">
                  Bank
                </label>
                <select
                  id="wdr-bank"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-input bg-[#fff3cf]/50 px-3 text-sm text-primary outline-none focus:border-primary"
                >
                  {NIGERIAN_BANKS.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="wdr-acct" className="mb-1 block text-xs font-bold text-primary">
                  Account number
                </label>
                <input
                  id="wdr-acct"
                  type="text"
                  required
                  maxLength={10}
                  inputMode="numeric"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="0123456789"
                  className="h-11 w-full rounded-xl border border-input bg-white px-3.5 text-sm tabular-nums text-primary outline-none focus:border-primary"
                />
              </div>
              <div>
                <label htmlFor="wdr-name" className="mb-1 block text-xs font-bold text-primary">
                  Account name
                </label>
                <input
                  id="wdr-name"
                  type="text"
                  required
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder={member.fullName}
                  className="h-11 w-full rounded-xl border border-input bg-white px-3.5 text-sm text-primary outline-none focus:border-primary"
                />
              </div>
              <div>
                <label htmlFor="wdr-amt" className="mb-1 block text-xs font-bold text-primary">
                  Amount (₦)
                </label>
                <input
                  id="wdr-amt"
                  type="number"
                  required
                  min={minWithdrawal}
                  max={member.walletBalance}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="h-11 w-full rounded-xl border border-input bg-white px-3.5 text-sm tabular-nums text-primary outline-none focus:border-primary"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={withdrawing || member.walletBalance < minWithdrawal}
              className="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-leaf px-6 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {withdrawing
                ? 'Submitting...'
                : member.walletBalance < minWithdrawal
                  ? `Minimum ₦${minWithdrawal.toLocaleString()} required`
                  : 'Request withdrawal'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
