import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { CustomJobSpec, PlanSpec, WithdrawalRecord } from '../types/impactra';

interface AdminPageProps {
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  onBackHome: () => void;
  onRedirectLogin: () => void;
  onSetBusy: (busy: boolean) => void;
}

type AdminTab = 'overview' | 'members' | 'receipts' | 'withdrawals' | 'jobs' | 'plans';

interface AdminReceiptItem {
  id: string;
  memberId: string;
  reference: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  senderNote: string;
  adminComment: string;
  adminReviewedAt: string | null;
  creditedAmount: number | null;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  uploadedAt: string;
  memberName: string;
  memberEmail: string;
  memberStatus: 'pending' | 'active';
  memberWalletBalance: number;
  memberPlan: string;
  amountNaira: number;
  paymentVerified: boolean;
}

interface AdminMemberItem {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  plan: string;
  planName: string;
  status: 'pending' | 'active';
  walletBalance: number;
  totalEarned: number;
  receiptsCount: number;
  createdAt: string;
  activatedAt: string | null;
}

interface AdminOverview {
  paystackMode?: 'live' | 'test' | 'unconfigured';
  whatsappGroupUrl: string | null;
  whatsappSource: 'admin' | 'env' | 'none';
  envWhatsappConfigured: boolean;
  minWithdrawalNaira: number;
  stats: {
    activeMembers: number;
    pendingMembers: number;
    totalMembers: number;
    totalReceipts: number;
    pendingWithdrawals: number;
    totalJobs: number;
    totalPlans: number;
  };
}

const WHATSAPP_HOSTS = new Set([
  'chat.whatsapp.com',
  'wa.me',
  'api.whatsapp.com',
  'whatsapp.com',
  'www.whatsapp.com',
]);

function isSafeWhatsAppHref(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && WHATSAPP_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminPage({
  adminToken,
  onAdminTokenChange,
  onBackHome,
  onRedirectLogin,
  onSetBusy,
}: AdminPageProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [envOverride, setEnvOverride] = useState(false);

  // First-run setup form
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Overview + settings
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [groupLinkInput, setGroupLinkInput] = useState('');
  const [savingLink, setSavingLink] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [minWithdrawInput, setMinWithdrawInput] = useState('25000');
  const [savingMin, setSavingMin] = useState(false);
  const [minFeedback, setMinFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Members management
  const [members, setMembers] = useState<AdminMemberItem[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberFeedback, setMemberFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [creditModalMember, setCreditModalMember] = useState<AdminMemberItem | null>(null);
  const [creditMode, setCreditMode] = useState<'add' | 'set' | 'deduct'>('add');
  const [creditAmountInput, setCreditAmountInput] = useState('');
  const [creditCommentInput, setCreditCommentInput] = useState('');
  const [savingCredit, setSavingCredit] = useState(false);

  // Withdrawals
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [actingWithdrawalId, setActingWithdrawalId] = useState<string | null>(null);
  const [wdrFeedback, setWdrFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Jobs
  const [jobs, setJobs] = useState<CustomJobSpec[]>([]);
  const [jobTitle, setJobTitle] = useState('');
  const [jobDesc, setJobDesc] = useState('');
  const [jobCategory, setJobCategory] = useState<'food' | 'streaks' | 'more'>('more');
  const [jobReward, setJobReward] = useState('1000');
  const [jobCooldown, setJobCooldown] = useState('24');
  const [jobTargetPlan, setJobTargetPlan] = useState<'all' | 'magnate' | 'tycoon'>('all');
  const [savingJob, setSavingJob] = useState(false);
  const [jobFeedback, setJobFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Plans
  const [plans, setPlans] = useState<PlanSpec[]>([]);
  const [planName, setPlanName] = useState('');
  const [planPrice, setPlanPrice] = useState('25000');
  const [planBonus, setPlanBonus] = useState('30000');
  const [planPostReward, setPlanPostReward] = useState('7500');
  const [planStreakReward, setPlanStreakReward] = useState('750');
  const [planCap, setPlanCap] = useState('₦650,000');
  const [savingPlan, setSavingPlan] = useState(false);
  const [planFeedback, setPlanFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Receipts + Deposit Review
  const [receipts, setReceipts] = useState<AdminReceiptItem[]>([]);
  const [previewItem, setPreviewItem] = useState<AdminReceiptItem | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [reviewCreditInput, setReviewCreditInput] = useState('');
  const [reviewCommentInput, setReviewCommentInput] = useState('');
  const [reviewAdditionalCheck, setReviewAdditionalCheck] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingStatus(true);
    fetch('/api/admin/status', {
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    })
      .then((res) => res.json())
      .then((data: { configured?: boolean; envOverride?: boolean; authenticated?: boolean }) => {
        if (cancelled) return;
        const isCfg = Boolean(data.configured);
        setConfigured(isCfg);
        setEnvOverride(Boolean(data.envOverride));
        if (adminToken && data.authenticated === false) {
          onAdminTokenChange(null);
          if (isCfg) onRedirectLogin();
        } else if (!adminToken && isCfg) {
          onRedirectLogin();
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adminToken]);

  const loadAdminData = useCallback(
    async (token: string) => {
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [ovRes, mRes, wRes, jRes, pRes, rRes] = await Promise.all([
          fetch('/api/admin/overview', { headers }),
          fetch('/api/admin/members', { headers }),
          fetch('/api/admin/withdrawals', { headers }),
          fetch('/api/admin/jobs', { headers }),
          fetch('/api/admin/plans', { headers }),
          fetch('/api/admin/receipts', { headers }),
        ]);

        if (ovRes.status === 401) {
          onAdminTokenChange(null);
          return;
        }

        if (ovRes.ok) {
          const data = (await ovRes.json()) as AdminOverview;
          setOverview(data);
          setGroupLinkInput(data.whatsappGroupUrl || '');
          setMinWithdrawInput(String(data.minWithdrawalNaira || 25000));
        }
        if (mRes.ok) {
          const data = (await mRes.json()) as { members?: AdminMemberItem[] };
          setMembers(Array.isArray(data.members) ? data.members : []);
        }
        if (wRes.ok) {
          const data = (await wRes.json()) as { withdrawals?: WithdrawalRecord[] };
          setWithdrawals(Array.isArray(data.withdrawals) ? data.withdrawals : []);
        }
        if (jRes.ok) {
          const data = (await jRes.json()) as { jobs?: CustomJobSpec[] };
          setJobs(Array.isArray(data.jobs) ? data.jobs : []);
        }
        if (pRes.ok) {
          const data = (await pRes.json()) as { plans?: PlanSpec[] };
          setPlans(Array.isArray(data.plans) ? data.plans : []);
        }
        if (rRes.ok) {
          const data = (await rRes.json()) as { receipts?: AdminReceiptItem[] };
          setReceipts(Array.isArray(data.receipts) ? data.receipts : []);
        }
      } catch {
        // Ignore transient network error
      }
    },
    [onAdminTokenChange],
  );

  useEffect(() => {
    if (adminToken) {
      loadAdminData(adminToken);
    }
  }, [adminToken, loadAdminData]);

  // Real-time Server-Sent Events subscription so Admin Dashboard updates live without refresh
  useEffect(() => {
    if (!adminToken) return;
    const es = new EventSource('/api/events');
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as { type?: string };
        if (
          msg.type === 'withdrawals:updated' ||
          msg.type === 'receipts:updated' ||
          msg.type === 'jobs:updated' ||
          msg.type === 'plans:updated' ||
          msg.type === 'settings:updated' ||
          msg.type === 'members:updated'
        ) {
          loadAdminData(adminToken);
        }
      } catch {
        // Ignore malformed
      }
    };
    return () => {
      es.close();
    };
  }, [adminToken, loadAdminData]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    };
  }, [previewBlobUrl]);

  const handleClaimAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanedUser = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(cleanedUser)) {
      setAuthError('Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).');
      return;
    }
    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setSubmittingAuth(true);
    onSetBusy(true);
    try {
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanedUser, password }),
      });
      const data = (await res.json()) as { token?: string; message?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.message || 'Could not save account.');
        return;
      }
      setUsername('');
      setPassword('');
      setConfirmPassword('');
      setConfigured(true);
      onAdminTokenChange(data.token);
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setSubmittingAuth(false);
      onSetBusy(false);
    }
  };

  const handleSaveGroupLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setLinkFeedback(null);
    setSavingLink(true);
    onSetBusy(true);

    try {
      const res = await fetch('/api/admin/whatsapp-group', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ url: groupLinkInput.trim() }),
      });
      const data = (await res.json()) as {
        whatsappGroupUrl?: string | null;
        whatsappSource?: 'admin' | 'env' | 'none';
        message?: string;
      };
      if (!res.ok) {
        setLinkFeedback({ kind: 'err', text: data.message || 'Could not save WhatsApp group link.' });
        return;
      }
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              whatsappGroupUrl: data.whatsappGroupUrl ?? null,
              whatsappSource: data.whatsappSource ?? 'none',
            }
          : prev,
      );
      setGroupLinkInput(data.whatsappGroupUrl || '');
      setLinkFeedback({ kind: 'ok', text: 'WhatsApp group link saved.' });
    } catch {
      setLinkFeedback({ kind: 'err', text: 'Network error while saving link.' });
    } finally {
      setSavingLink(false);
      onSetBusy(false);
    }
  };

  const handleSaveMinWithdrawal = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setMinFeedback(null);
    setSavingMin(true);
    onSetBusy(true);

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ minWithdrawalNaira: Number(minWithdrawInput) }),
      });
      const data = (await res.json()) as { minWithdrawalNaira?: number; message?: string };
      if (!res.ok || !data.minWithdrawalNaira) {
        setMinFeedback({ kind: 'err', text: data.message || 'Could not update minimum withdrawal.' });
        return;
      }
      setOverview((prev) =>
        prev ? { ...prev, minWithdrawalNaira: data.minWithdrawalNaira! } : prev,
      );
      setMinFeedback({
        kind: 'ok',
        text: `Minimum withdrawal updated live to ₦${data.minWithdrawalNaira.toLocaleString()}.`,
      });
    } catch {
      setMinFeedback({ kind: 'err', text: 'Network error while saving.' });
    } finally {
      setSavingMin(false);
      onSetBusy(false);
    }
  };


  const handleOpenCreditModal = (member: AdminMemberItem) => {
    setCreditModalMember(member);
    setCreditMode('add');
    setCreditAmountInput('');
    setCreditCommentInput('');
    setMemberFeedback(null);
  };

  const handleSubmitMemberCredit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !creditModalMember) return;
    setSavingCredit(true);
    onSetBusy(true);
    try {
      const res = await fetch(`/api/admin/members/${encodeURIComponent(creditModalMember.id)}/credit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mode: creditMode,
          amountNaira: Number(creditAmountInput),
          comment: creditCommentInput.trim(),
        }),
      });
      const data = (await res.json()) as { walletBalance?: number; message?: string };
      if (!res.ok) {
        setMemberFeedback({ kind: 'err', text: data.message || 'Could not update member balance.' });
        return;
      }
      setMemberFeedback({
        kind: 'ok',
        text: `${creditModalMember.fullName}'s balance updated live to ₦${(data.walletBalance ?? 0).toLocaleString()}.`,
      });
      setCreditModalMember(null);
      loadAdminData(adminToken);
    } catch {
      setMemberFeedback({ kind: 'err', text: 'Network error while updating balance.' });
    } finally {
      setSavingCredit(false);
      onSetBusy(false);
    }
  };


  const handleApproveWithdrawal = async (w: WithdrawalRecord) => {
    if (!adminToken || actingWithdrawalId) return;
    setWdrFeedback(null);
    setActingWithdrawalId(w.id);
    onSetBusy(true);
    try {
      const res = await fetch(`/api/admin/withdrawals/${encodeURIComponent(w.id)}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as { withdrawal?: WithdrawalRecord; message?: string };
      if (!res.ok || !data.withdrawal) {
        setWdrFeedback({
          kind: 'err',
          text: data.message || 'Paystack could not initiate payout. Withdrawal stays pending.',
        });
        return;
      }
      setWdrFeedback({
        kind: 'ok',
        text: `Approved ₦${w.amount.toLocaleString()} for ${w.memberName}. Paystack pays within 1 hour.`,
      });
      loadAdminData(adminToken);
    } catch {
      setWdrFeedback({ kind: 'err', text: 'Network error contacting server.' });
    } finally {
      setActingWithdrawalId(null);
      onSetBusy(false);
    }
  };

  const handleRejectWithdrawal = async (w: WithdrawalRecord) => {
    if (!adminToken || actingWithdrawalId) return;
    setWdrFeedback(null);
    setActingWithdrawalId(w.id);
    onSetBusy(true);
    try {
      const res = await fetch(`/api/admin/withdrawals/${encodeURIComponent(w.id)}/reject`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setWdrFeedback({ kind: 'err', text: data.message || 'Could not reject withdrawal.' });
        return;
      }
      setWdrFeedback({
        kind: 'ok',
        text: `Rejected withdrawal and refunded ₦${w.amount.toLocaleString()} to ${w.memberName}.`,
      });
      loadAdminData(adminToken);
    } catch {
      setWdrFeedback({ kind: 'err', text: 'Network error.' });
    } finally {
      setActingWithdrawalId(null);
      onSetBusy(false);
    }
  };

  const handleCreateJob = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setJobFeedback(null);
    setSavingJob(true);
    onSetBusy(true);
    try {
      const res = await fetch('/api/admin/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: jobTitle,
          description: jobDesc,
          category: jobCategory,
          rewardNaira: Number(jobReward),
          cooldownHours: Number(jobCooldown),
          targetPlan: jobTargetPlan,
        }),
      });
      const data = (await res.json()) as { jobs?: CustomJobSpec[]; message?: string };
      if (!res.ok) {
        setJobFeedback({ kind: 'err', text: data.message || 'Could not post job.' });
        return;
      }
      setJobTitle('');
      setJobDesc('');
      if (Array.isArray(data.jobs)) setJobs(data.jobs);
      setJobFeedback({ kind: 'ok', text: 'Job posted live to member Job Space!' });
    } catch {
      setJobFeedback({ kind: 'err', text: 'Network error.' });
    } finally {
      setSavingJob(false);
      onSetBusy(false);
    }
  };

  const handleDeleteJob = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/jobs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const data = (await res.json()) as { jobs?: CustomJobSpec[] };
      if (Array.isArray(data.jobs)) setJobs(data.jobs);
    }
  };

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPlanFeedback(null);
    setSavingPlan(true);
    onSetBusy(true);
    try {
      const res = await fetch('/api/admin/plans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: planName,
          amountNaira: Number(planPrice),
          impactBonus: Number(planBonus),
          postReward: Number(planPostReward),
          streakReward: Number(planStreakReward),
          monthlyCap: planCap,
        }),
      });
      const data = (await res.json()) as { plans?: PlanSpec[]; message?: string };
      if (!res.ok) {
        setPlanFeedback({ kind: 'err', text: data.message || 'Could not add plan.' });
        return;
      }
      setPlanName('');
      if (Array.isArray(data.plans)) setPlans(data.plans);
      setPlanFeedback({ kind: 'ok', text: 'Plan added! Magnate and Tycoon remain as default plans.' });
    } catch {
      setPlanFeedback({ kind: 'err', text: 'Network error.' });
    } finally {
      setSavingPlan(false);
      onSetBusy(false);
    }
  };

  const handleDeletePlan = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/plans/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const data = (await res.json()) as { plans?: PlanSpec[] };
      if (Array.isArray(data.plans)) setPlans(data.plans);
    }
  };

  const handleOpenPreview = async (item: AdminReceiptItem) => {
    if (!adminToken) return;
    setPreviewItem(item);
    setReviewFeedback(null);
    setReviewCreditInput(item.creditedAmount == null ? String(item.amountNaira || '') : '');
    setReviewCommentInput(item.adminComment || '');
    setReviewAdditionalCheck(false);
    setLoadingPreview(true);
    setPreviewBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    try {
      const res = await fetch(`/api/admin/receipts/${encodeURIComponent(item.id)}/file`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        setPreviewBlobUrl(null);
        return;
      }
      const blob = await res.blob();
      setPreviewBlobUrl(URL.createObjectURL(blob));
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleReviewReceipt = async (action: 'approve' | 'comment' | 'reject') => {
    if (!adminToken || !previewItem) return;
    setReviewFeedback(null);
    setSubmittingReview(true);
    onSetBusy(true);
    try {
      const res = await fetch(`/api/admin/receipts/${encodeURIComponent(previewItem.id)}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          action,
          creditAmount: reviewCreditInput.trim() === '' ? 0 : Number(reviewCreditInput),
          adminComment: reviewCommentInput.trim(),
          allowAdditionalCredit: reviewAdditionalCheck,
        }),
      });
      const data = (await res.json()) as {
        receipt?: {
          reviewStatus: 'pending' | 'approved' | 'rejected';
          adminComment: string;
          adminReviewedAt: string | null;
          creditedAmount: number | null;
        };
        memberWalletBalance?: number;
        memberStatus?: 'pending' | 'active';
        message?: string;
      };
      if (!res.ok || !data.receipt) {
        setReviewFeedback({ kind: 'err', text: data.message || 'Could not save deposit review.' });
        return;
      }

      setPreviewItem((prev) =>
        prev
          ? {
              ...prev,
              reviewStatus: data.receipt!.reviewStatus,
              adminComment: data.receipt!.adminComment,
              adminReviewedAt: data.receipt!.adminReviewedAt,
              creditedAmount: data.receipt!.creditedAmount,
              memberWalletBalance: data.memberWalletBalance ?? prev.memberWalletBalance,
              memberStatus: data.memberStatus ?? prev.memberStatus,
              paymentVerified: data.memberStatus === 'active' || prev.paymentVerified,
            }
          : prev,
      );
      setReviewFeedback({
        kind: 'ok',
        text:
          action === 'approve'
            ? 'Deposit approved & member updated live!'
            : action === 'reject'
              ? 'Deposit marked as rejected with your note.'
              : 'Comment saved on this deposit.',
      });
      setReviewCreditInput('');
      setReviewAdditionalCheck(false);
      loadAdminData(adminToken);
    } catch {
      setReviewFeedback({ kind: 'err', text: 'Network error saving review.' });
    } finally {
      setSubmittingReview(false);
      onSetBusy(false);
    }
  };

  const handleClosePreview = () => {
    setPreviewItem(null);
    setReviewFeedback(null);
    setPreviewBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const handleLogout = async () => {
    if (adminToken) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    onAdminTokenChange(null);
    setOverview(null);
    setMembers([]);
    setReceipts([]);
    setWithdrawals([]);
  };

  const filteredMembers = members.filter((m) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      m.fullName.toLowerCase().includes(q) ||
      m.username.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q)
    );
  });

  const activeWhatsappHref = isSafeWhatsAppHref(overview?.whatsappGroupUrl ?? null)
    ? overview!.whatsappGroupUrl!
    : null;

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-36 -left-32 size-[26rem] rounded-full bg-[#f6ae1b]/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-28 top-[30%] size-[18rem] rounded-full bg-[#1ea83f]/20"
      />

      <header className="relative z-10 mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
        <button type="button" onClick={onBackHome} className="cursor-pointer shrink-0">
          <img
            alt="Impactra"
            src="/images/logo-header.png"
            width={374}
            height={91}
            className="h-9 w-auto sm:h-11"
          />
        </button>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-primary hover:text-flame"
          >
            <span aria-hidden="true">←</span>
            <span>Home</span>
          </button>
          {adminToken && (
            <button
              type="button"
              onClick={handleLogout}
              className="cursor-pointer rounded-xl border-2 border-primary bg-white px-4 py-2 text-xs font-bold text-primary hover:bg-[#fff3cf]"
            >
              Log out
            </button>
          )}
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-5 pb-16 pt-4 sm:px-8">
        {loadingStatus ? (
          <div className="mx-auto max-w-md rounded-[1.85rem] border-2 border-primary bg-white p-8 text-center shadow-[5px_5px_0_0_var(--primary)]">
            <p className="text-sm font-bold text-primary">Loading...</p>
          </div>
        ) : !adminToken && !configured ? (
          <div className="mx-auto max-w-md rounded-[1.85rem] border-2 border-primary bg-white p-7 shadow-[5px_5px_0_0_var(--primary)] sm:p-9">
            <span className="eyebrow">First-run setup</span>
            <h1 className="mt-4 font-display text-3xl font-black text-primary">Create admin login</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Choose your admin username and password once. After this, sign in directly through the normal Impactra login form.
            </p>
            {authError && (
              <div role="alert" className="mt-4 rounded-xl border-2 border-flame bg-background px-4 py-3 text-xs font-bold text-flame">
                {authError}
              </div>
            )}
            <form onSubmit={handleClaimAdmin} className="mt-6 grid gap-4">
              <div>
                <label htmlFor="admin-username" className="mb-1.5 block text-sm font-bold text-primary">Admin username</label>
                <input id="admin-username" type="text" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Choose a username" className="h-12 w-full rounded-xl border border-input bg-white px-4 text-sm text-primary outline-none focus:border-primary" />
              </div>
              <div>
                <label htmlFor="admin-pass" className="mb-1.5 block text-sm font-bold text-primary">Admin password</label>
                <div className="relative">
                  <input id="admin-pass" type={showPassword ? 'text' : 'password'} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 6 characters" className="h-12 w-full rounded-xl border border-input bg-white px-4 pr-16 text-sm text-primary outline-none focus:border-primary" />
                  <button type="button" onClick={() => setShowPassword((prev) => !prev)} className="absolute inset-y-0 right-3 cursor-pointer text-xs font-bold text-muted-foreground">
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="admin-pass-confirm" className="mb-1.5 block text-sm font-bold text-primary">Confirm password</label>
                <input id="admin-pass-confirm" type={showPassword ? 'text' : 'password'} required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter admin password" className="h-12 w-full rounded-xl border border-input bg-white px-4 text-sm text-primary outline-none focus:border-primary" />
              </div>
              <button type="submit" disabled={submittingAuth} className="mt-1 inline-flex h-13 w-full cursor-pointer items-center justify-center rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold disabled:opacity-60">
                {submittingAuth ? 'Saving...' : 'Create Admin Account'}
              </button>
            </form>
          </div>
        ) : !adminToken ? (
          <div className="mx-auto max-w-md rounded-[1.85rem] border-2 border-primary bg-white p-8 text-center shadow-[5px_5px_0_0_var(--primary)]">
            <p className="text-sm font-bold text-primary">Redirecting to login...</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hero Stats Banner */}
            <section className="royal-surface rounded-[2rem] p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-widest text-sun">Impactra Admin</p>
                {overview?.paystackMode === 'live' ? (
                  <span className="rounded-full bg-leaf px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    Paystack Live
                  </span>
                ) : overview?.paystackMode === 'test' ? (
                  <span className="rounded-full bg-sun px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-primary">
                    Paystack Test Key
                  </span>
                ) : (
                  <span className="rounded-full bg-flame px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    Paystack Key Missing
                  </span>
                )}
              </div>
              <h1 className="mt-1 font-display text-3xl font-black text-white sm:text-4xl">
                Control Center
              </h1>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-xl bg-white/10 px-4 py-3">
                  <p className="text-[11px] text-footer-foreground">Active Members</p>
                  <p className="font-display text-2xl font-black text-white tabular-nums">{overview?.stats.activeMembers ?? 0}</p>
                </div>
                <div className="rounded-xl bg-white/10 px-4 py-3">
                  <p className="text-[11px] text-footer-foreground">Pending Payouts</p>
                  <p className="font-display text-2xl font-black text-sun tabular-nums">{overview?.stats.pendingWithdrawals ?? 0}</p>
                </div>
                <div className="rounded-xl bg-white/10 px-4 py-3">
                  <p className="text-[11px] text-footer-foreground">Receipts</p>
                  <p className="font-display text-2xl font-black text-white tabular-nums">{overview?.stats.totalReceipts ?? 0}</p>
                </div>
                <div className="rounded-xl bg-white/10 px-4 py-3">
                  <p className="text-[11px] text-footer-foreground">Jobs</p>
                  <p className="font-display text-2xl font-black text-white tabular-nums">{overview?.stats.totalJobs ?? 2}</p>
                </div>
                <div className="rounded-xl bg-white/10 px-4 py-3">
                  <p className="text-[11px] text-footer-foreground">Min Withdraw</p>
                  <p className="font-display text-xl font-black text-sun tabular-nums">
                    ₦{(overview?.minWithdrawalNaira ?? 25000).toLocaleString()}
                  </p>
                </div>
              </div>
            </section>

            {/* Admin Tabs */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'overview', label: 'Settings & WhatsApp' },
                  { id: 'members', label: `Members (${members.length})` },
                  { id: 'receipts', label: `Deposits & Receipts (${receipts.length})` },
                  { id: 'withdrawals', label: `Withdrawals (${overview?.stats.pendingWithdrawals ?? 0})` },
                  { id: 'jobs', label: 'Post Jobs' },
                  { id: 'plans', label: 'Plans' },
                ] as Array<{ id: AdminTab; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`cursor-pointer rounded-full px-4 py-2 text-xs font-extrabold transition-all ${
                    tab === item.id
                      ? 'bg-primary text-white shadow-sm'
                      : 'border border-input bg-white text-primary hover:bg-[#fff3cf]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {tab === 'overview' && (
              <div className="grid gap-6 lg:grid-cols-2">
                {/* Minimum Withdrawal Settings */}
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">Payout rules</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">
                    Minimum Withdrawal
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Default is <strong>₦25,000</strong>. Changes update all members in real time. Withdrawals take 24–48 hrs; once approved, Paystack pays within 1 hour.
                  </p>

                  {minFeedback && (
                    <div
                      role="status"
                      className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${
                        minFeedback.kind === 'ok'
                          ? 'border-leaf bg-[#effaf1] text-primary'
                          : 'border-flame bg-background text-flame'
                      }`}
                    >
                      {minFeedback.text}
                    </div>
                  )}

                  <form onSubmit={handleSaveMinWithdrawal} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label htmlFor="min-wdr-amt" className="mb-1.5 block text-xs font-bold text-primary">
                        Minimum Amount (₦)
                      </label>
                      <input
                        id="min-wdr-amt"
                        type="number"
                        min={1000}
                        max={10000000}
                        required
                        value={minWithdrawInput}
                        onChange={(e) => setMinWithdrawInput(e.target.value)}
                        className="h-12 w-full rounded-xl border border-input bg-[#fff3cf]/60 px-4 text-sm font-bold text-primary outline-none focus:border-primary focus:bg-white tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingMin}
                      className="inline-flex h-12 cursor-pointer items-center justify-center rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold disabled:opacity-60"
                    >
                      {savingMin ? 'Saving...' : 'Update live'}
                    </button>
                  </form>

                  {!envOverride && (
                    <p className="mt-4 text-xs text-muted-foreground">
                      Tip: Set <code className="font-mono font-bold">ADMIN_USERNAME</code> and{' '}
                      <code className="font-mono font-bold">ADMIN_PASSCODE</code> in <strong>Settings → Secrets</strong> before sharing publicly.
                    </p>
                  )}
                </section>

                {/* WhatsApp Group Link Manager */}
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">WhatsApp group</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">
                    Group Invite Link
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Members see this link right after uploading their receipt.
                  </p>

                  {linkFeedback && (
                    <div
                      role="status"
                      className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${
                        linkFeedback.kind === 'ok'
                          ? 'border-leaf bg-[#effaf1] text-primary'
                          : 'border-flame bg-background text-flame'
                      }`}
                    >
                      {linkFeedback.text}
                    </div>
                  )}

                  <form onSubmit={handleSaveGroupLink} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label htmlFor="wa-group-url" className="mb-1.5 block text-xs font-bold text-primary">
                        WhatsApp Group URL
                      </label>
                      <input
                        id="wa-group-url"
                        type="url"
                        value={groupLinkInput}
                        onChange={(e) => setGroupLinkInput(e.target.value)}
                        placeholder="https://chat.whatsapp.com/YourInviteCode"
                        className="h-12 w-full rounded-xl border border-input bg-[#fff3cf]/60 px-4 text-sm text-primary outline-none focus:border-primary focus:bg-white"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingLink}
                      className="inline-flex h-12 cursor-pointer items-center justify-center rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold disabled:opacity-60"
                    >
                      {savingLink ? 'Saving...' : 'Save link'}
                    </button>
                  </form>

                  {activeWhatsappHref && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-leaf/40 bg-[#effaf1] p-4">
                      <p className="min-w-0 truncate font-mono text-xs font-bold text-primary">
                        {activeWhatsappHref}
                      </p>
                      <a
                        href={activeWhatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 shrink-0 items-center rounded-xl bg-[#16a34a] px-4 text-xs font-extrabold text-white shadow-[0_3px_0_0_#0b6a28]"
                      >
                        Join Group →
                      </a>
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === 'members' && (
              <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-display text-2xl font-black text-primary">
                      Members
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Credit, set, or adjust any member&apos;s balance with a comment visible in their History.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search name, username, or email..."
                    className="h-10 w-full rounded-xl border border-input bg-[#fff3cf]/50 px-3.5 text-xs text-primary outline-none focus:border-primary sm:w-64"
                  />
                </div>

                {memberFeedback && (
                  <div
                    role="status"
                    className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${
                      memberFeedback.kind === 'ok'
                        ? 'border-leaf bg-[#effaf1] text-primary'
                        : 'border-flame bg-background text-flame'
                    }`}
                  >
                    {memberFeedback.text}
                  </div>
                )}

                {filteredMembers.length === 0 ? (
                  <p className="mt-5 rounded-2xl bg-[#fff3cf] p-5 text-sm text-muted-foreground">
                    No members match your search yet.
                  </p>
                ) : (
                  <div className="mt-5 grid gap-4">
                    {filteredMembers.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-2xl border border-input bg-[#fff3cf]/65 p-4 text-xs"
                      >
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-base font-black text-primary">
                                {m.fullName}
                              </span>
                              <span className="text-muted-foreground">@{m.username}</span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                  m.status === 'active'
                                    ? 'bg-leaf text-white'
                                    : 'bg-sun text-primary'
                                }`}
                              >
                                {m.status}
                              </span>
                              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                                {m.planName}
                              </span>
                            </div>
                            <p className="text-muted-foreground">
                              {m.email} · {m.phone}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 pt-0.5 text-primary">
                              <span>
                                Balance:{' '}
                                <strong className="font-display text-sm text-leaf tabular-nums">
                                  ₦{m.walletBalance.toLocaleString()}
                                </strong>
                              </span>
                              <span>
                                Total earned:{' '}
                                <strong className="tabular-nums">₦{m.totalEarned.toLocaleString()}</strong>
                              </span>
                              <span>
                                Receipts: <strong>{m.receiptsCount}</strong>
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenCreditModal(m)}
                            className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white shadow-[0_2px_0_0_#0b6a28] hover:brightness-105"
                          >
                            Credit / Adjust Balance
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === 'withdrawals' && (
              <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-black text-primary">
                      Withdrawal Requests
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Approve to send via Paystack Transfer (pays within 1 hour), leave as pending, or reject & refund.
                    </p>
                  </div>
                </div>

                {wdrFeedback && (
                  <div
                    role="status"
                    className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${
                      wdrFeedback.kind === 'ok'
                        ? 'border-leaf bg-[#effaf1] text-primary'
                        : 'border-flame bg-background text-flame'
                    }`}
                  >
                    {wdrFeedback.text}
                  </div>
                )}

                {withdrawals.length === 0 ? (
                  <p className="mt-5 rounded-2xl bg-[#fff3cf] p-5 text-sm text-muted-foreground">
                    No withdrawal requests yet. New requests appear here live in real time.
                  </p>
                ) : (
                  <div className="mt-5 grid gap-3">
                    {withdrawals.map((w) => (
                      <div
                        key={w.id}
                        className="flex flex-col gap-3 rounded-2xl border border-input bg-[#fff3cf]/70 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-base font-black text-primary">
                              ₦{w.amount.toLocaleString()}
                            </span>
                            <span className="font-bold text-primary">· {w.memberName}</span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                w.status === 'paid'
                                  ? 'bg-leaf text-white'
                                  : w.status === 'approved'
                                    ? 'bg-primary text-white'
                                    : w.status === 'pending'
                                      ? 'bg-sun text-primary'
                                      : 'bg-flame text-white'
                              }`}
                            >
                              {w.status}
                            </span>
                          </div>
                          <p className="text-primary">
                            <strong>{w.bankName}</strong> · {w.accountNumber} · {w.accountName}
                          </p>
                          <p className="text-muted-foreground">
                            {new Date(w.createdAt).toLocaleString()} · {w.note}
                          </p>
                        </div>

                        {w.status === 'pending' && (
                          <div className="flex shrink-0 flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={actingWithdrawalId === w.id}
                              onClick={() => handleApproveWithdrawal(w)}
                              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white shadow-[0_2px_0_0_#0b6a28] hover:brightness-105 disabled:opacity-60"
                            >
                              {actingWithdrawalId === w.id ? 'Processing...' : 'Approve & Pay'}
                            </button>
                            <button
                              type="button"
                              disabled={actingWithdrawalId === w.id}
                              onClick={() => handleRejectWithdrawal(w)}
                              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-flame bg-white px-4 text-xs font-bold text-flame hover:bg-flame hover:text-white disabled:opacity-60"
                            >
                              Reject & Refund
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === 'jobs' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">Add task</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">Post New Job</h2>
                  {jobFeedback && (
                    <div
                      className={`mt-3 rounded-xl border-2 px-4 py-2.5 text-xs font-bold ${
                        jobFeedback.kind === 'ok'
                          ? 'border-leaf bg-[#effaf1] text-primary'
                          : 'border-flame bg-background text-flame'
                      }`}
                    >
                      {jobFeedback.text}
                    </div>
                  )}
                  <form onSubmit={handleCreateJob} className="mt-4 grid gap-3">
                    <div>
                      <label htmlFor="job-title" className="mb-1 block text-xs font-bold text-primary">Job title</label>
                      <input id="job-title" type="text" required value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="e.g. Share Today's Flyer" className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                    </div>
                    <div>
                      <label htmlFor="job-desc" className="mb-1 block text-xs font-bold text-primary">Description</label>
                      <textarea id="job-desc" required rows={2} value={jobDesc} onChange={(e) => setJobDesc(e.target.value)} placeholder="Describe what members should do to claim the reward." className="w-full rounded-xl border border-input p-3 text-sm outline-none focus:border-primary" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="job-reward" className="mb-1 block text-xs font-bold text-primary">Reward (₦)</label>
                        <input id="job-reward" type="number" min={50} required value={jobReward} onChange={(e) => setJobReward(e.target.value)} className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                      </div>
                      <div>
                        <label htmlFor="job-cool" className="mb-1 block text-xs font-bold text-primary">Timer (hours)</label>
                        <input id="job-cool" type="number" min={1} max={720} required value={jobCooldown} onChange={(e) => setJobCooldown(e.target.value)} className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="job-cat" className="mb-1 block text-xs font-bold text-primary">Category</label>
                        <select id="job-cat" value={jobCategory} onChange={(e) => setJobCategory(e.target.value as 'food' | 'streaks' | 'more')} className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm outline-none focus:border-primary">
                          <option value="more">More</option>
                          <option value="food">Food posts</option>
                          <option value="streaks">Streaks</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="job-plan" className="mb-1 block text-xs font-bold text-primary">Target plan</label>
                        <select id="job-plan" value={jobTargetPlan} onChange={(e) => setJobTargetPlan(e.target.value as 'all' | 'magnate' | 'tycoon')} className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm outline-none focus:border-primary">
                          <option value="all">All plans</option>
                          <option value="magnate">Magnate only</option>
                          <option value="tycoon">Tycoon only</option>
                        </select>
                      </div>
                    </div>
                    <button type="submit" disabled={savingJob} className="mt-2 inline-flex h-12 cursor-pointer items-center justify-center rounded-xl px-5 text-sm font-bold gold-sheen text-gold-foreground shadow-gold disabled:opacity-60">
                      {savingJob ? 'Posting...' : 'Post Job Live'}
                    </button>
                  </form>
                </section>

                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <h2 className="font-display text-2xl font-black text-primary">Active Jobs</h2>
                  <div className="mt-4 grid gap-3">
                    {/* Locked Default Tasks */}
                    <div className="rounded-2xl border border-leaf/40 bg-[#effaf1] p-4 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-black text-primary">Post What You Eat</span>
                        <span className="rounded-full bg-leaf px-2.5 py-0.5 text-[10px] font-extrabold text-white">DEFAULT</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">₦2,500 (Magnate) · ₦5,000 (Tycoon) · 24h timer</p>
                    </div>
                    <div className="rounded-2xl border border-leaf/40 bg-[#effaf1] p-4 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-black text-primary">Food Streak</span>
                        <span className="rounded-full bg-leaf px-2.5 py-0.5 text-[10px] font-extrabold text-white">DEFAULT</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">₦250 (Magnate) · ₦500 (Tycoon) · 24h timer</p>
                    </div>

                    {jobs.map((job) => (
                      <div key={job.id} className="flex items-start justify-between gap-3 rounded-2xl border border-input bg-[#fff3cf]/70 p-4 text-xs">
                        <div>
                          <p className="font-display text-sm font-black text-primary">{job.title}</p>
                          <p className="mt-0.5 text-muted-foreground">{job.description}</p>
                          <p className="mt-1 font-bold text-primary">
                            ₦{job.rewardNaira.toLocaleString()} · {job.cooldownHours}h timer · {job.targetPlan}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteJob(job.id)}
                          className="cursor-pointer rounded-lg border border-flame px-2.5 py-1 text-[11px] font-bold text-flame hover:bg-flame hover:text-white"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {tab === 'plans' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">Add plan</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">Create Extra Plan</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Magnate (₦9,500) and Tycoon (₦16,500) always remain protected as default plans.
                  </p>
                  {planFeedback && (
                    <div
                      className={`mt-3 rounded-xl border-2 px-4 py-2.5 text-xs font-bold ${
                        planFeedback.kind === 'ok'
                          ? 'border-leaf bg-[#effaf1] text-primary'
                          : 'border-flame bg-background text-flame'
                      }`}
                    >
                      {planFeedback.text}
                    </div>
                  )}
                  <form onSubmit={handleCreatePlan} className="mt-4 grid gap-3">
                    <div>
                      <label htmlFor="plan-name" className="mb-1 block text-xs font-bold text-primary">Plan name</label>
                      <input id="plan-name" type="text" required value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder="e.g. Executive Plan" className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="plan-price" className="mb-1 block text-xs font-bold text-primary">Price (₦)</label>
                        <input id="plan-price" type="number" min={500} required value={planPrice} onChange={(e) => setPlanPrice(e.target.value)} className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                      </div>
                      <div>
                        <label htmlFor="plan-bonus" className="mb-1 block text-xs font-bold text-primary">Impact Bonus (₦)</label>
                        <input id="plan-bonus" type="number" min={0} value={planBonus} onChange={(e) => setPlanBonus(e.target.value)} className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="plan-post" className="mb-1 block text-xs font-bold text-primary">Post Reward (₦)</label>
                        <input id="plan-post" type="number" min={0} value={planPostReward} onChange={(e) => setPlanPostReward(e.target.value)} className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                      </div>
                      <div>
                        <label htmlFor="plan-streak" className="mb-1 block text-xs font-bold text-primary">Streak Reward (₦)</label>
                        <input id="plan-streak" type="number" min={0} value={planStreakReward} onChange={(e) => setPlanStreakReward(e.target.value)} className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="plan-cap" className="mb-1 block text-xs font-bold text-primary">Monthly Cap</label>
                      <input id="plan-cap" type="text" value={planCap} onChange={(e) => setPlanCap(e.target.value)} className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                    </div>
                    <button type="submit" disabled={savingPlan} className="mt-2 inline-flex h-12 cursor-pointer items-center justify-center rounded-xl px-5 text-sm font-bold gold-sheen text-gold-foreground shadow-gold disabled:opacity-60">
                      {savingPlan ? 'Saving...' : 'Add Plan Live'}
                    </button>
                  </form>
                </section>

                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <h2 className="font-display text-2xl font-black text-primary">All Plans</h2>
                  <div className="mt-4 grid gap-3">
                    {plans.map((p) => (
                      <div
                        key={p.id}
                        className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-xs ${
                          p.isDefault ? 'border-leaf/40 bg-[#effaf1]' : 'border-input bg-[#fff3cf]/70'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-black text-primary">{p.name}</span>
                            {p.isDefault && (
                              <span className="rounded-full bg-leaf px-2.5 py-0.5 text-[10px] font-extrabold text-white">DEFAULT</span>
                            )}
                          </div>
                          <p className="mt-1 font-bold text-primary">
                            ₦{p.amountNaira.toLocaleString()} · Post ₦{p.postReward.toLocaleString()} · Streak ₦{p.streakReward.toLocaleString()}
                          </p>
                          <p className="text-muted-foreground">
                            Impact bonus ₦{p.impactBonus.toLocaleString()} · Cap {p.monthlyCap}
                          </p>
                        </div>
                        {!p.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleDeletePlan(p.id)}
                            className="cursor-pointer rounded-lg border border-flame px-2.5 py-1 text-[11px] font-bold text-flame hover:bg-flame hover:text-white"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {tab === 'receipts' && (
              <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                <h2 className="font-display text-2xl font-black text-primary">
                  Deposits &amp; Payment Receipts
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Review each member&apos;s uploaded receipt, add a comment on their deposit, and credit their wallet balance.
                </p>
                {receipts.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-[#fff3cf] p-5 text-sm text-muted-foreground">
                    No payment receipts uploaded yet.
                  </p>
                ) : (
                  <div className="mt-5 grid gap-3">
                    {receipts.map((item) => (
                      <div key={item.id} className="flex flex-col gap-3 rounded-2xl border border-input bg-[#fff3cf]/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-black text-primary">{item.memberName}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                item.reviewStatus === 'approved'
                                  ? 'bg-leaf text-white'
                                  : item.reviewStatus === 'rejected'
                                    ? 'bg-flame text-white'
                                    : 'bg-sun text-primary'
                              }`}
                            >
                              {item.reviewStatus}
                            </span>
                            {item.creditedAmount != null && item.creditedAmount > 0 && (
                              <span className="rounded-full bg-[#dcefd8] px-2 py-0.5 text-[10px] font-extrabold text-[#0d5f25]">
                                Credited ₦{item.creditedAmount.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <p className="text-muted-foreground">
                            {item.memberEmail} · {item.memberPlan} (₦{item.amountNaira.toLocaleString()}) · Balance ₦{item.memberWalletBalance.toLocaleString()}
                          </p>
                          <p className="font-mono text-[11px] text-primary">
                            Ref: {item.reference} · {item.fileName} ({formatFileSize(item.sizeBytes)})
                          </p>
                          {item.senderNote && (
                            <p className="text-primary"><strong>Member note:</strong> {item.senderNote}</p>
                          )}
                          {item.adminComment && (
                            <p className="rounded-lg bg-white px-2.5 py-1.5 text-primary">
                              <strong className="text-leaf">Admin comment:</strong> {item.adminComment}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(item)}
                          className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary px-4 text-xs font-extrabold text-white hover:brightness-110"
                        >
                          Review &amp; Credit
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {/* Receipt Preview & Deposit Credit/Comment Modal */}
      {previewItem && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={handleClosePreview}>
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-brand" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-black text-primary">{previewItem.memberName}</h3>
                <p className="font-mono text-xs text-muted-foreground">
                  {previewItem.reference} · {previewItem.memberPlan} (₦{previewItem.amountNaira.toLocaleString()}) · Balance ₦{previewItem.memberWalletBalance.toLocaleString()}
                </p>
              </div>
              <button type="button" onClick={handleClosePreview} className="cursor-pointer rounded-xl border border-input px-3 py-1.5 text-xs font-bold text-primary hover:bg-[#fff3cf]">
                Close
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-input bg-[#fff3cf]/50 p-4 text-center">
              {loadingPreview ? (
                <p className="py-10 text-sm font-bold text-primary">Loading receipt...</p>
              ) : previewBlobUrl ? (
                previewItem.mimeType === 'application/pdf' ? (
                  <div className="space-y-3 py-6">
                    <p className="text-sm font-bold text-primary">PDF Receipt Ready</p>
                    <a href={previewBlobUrl} download={previewItem.fileName} className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-xs font-bold text-white">
                      Download PDF
                    </a>
                  </div>
                ) : (
                  <img src={previewBlobUrl} alt={`Receipt uploaded by ${previewItem.memberName}`} className="mx-auto max-h-[40vh] w-auto rounded-xl object-contain" />
                )
              ) : (
                <p className="py-6 text-sm text-flame">Could not load receipt file.</p>
              )}
            </div>

            {previewItem.senderNote && (
              <p className="mt-3 rounded-xl bg-[#fff3cf] px-3.5 py-2 text-xs text-primary">
                <strong>Member note:</strong> {previewItem.senderNote}
              </p>
            )}

            <div className="mt-4 rounded-2xl border-2 border-primary/20 bg-[#f9fafb] p-4">
              <h4 className="font-display text-base font-black text-primary">
                Deposit Review, Credit &amp; Comment
              </h4>
              {reviewFeedback && (
                <div
                  role="status"
                  className={`mt-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                    reviewFeedback.kind === 'ok'
                      ? 'border-leaf bg-[#effaf1] text-primary'
                      : 'border-flame bg-white text-flame'
                  }`}
                >
                  {reviewFeedback.text}
                </div>
              )}

              <div className="mt-3 grid gap-3">
                <div>
                  <label htmlFor="rev-credit" className="mb-1 block text-xs font-bold text-primary">
                    Amount to credit member (₦)
                  </label>
                  <input
                    id="rev-credit"
                    type="number"
                    min={0}
                    max={100000000}
                    value={reviewCreditInput}
                    onChange={(e) => setReviewCreditInput(e.target.value)}
                    placeholder={
                      previewItem.creditedAmount != null
                        ? `Already credited ₦${previewItem.creditedAmount.toLocaleString()}`
                        : `e.g. ${previewItem.amountNaira}`
                    }
                    className="h-11 w-full rounded-xl border border-input bg-white px-3.5 text-sm font-bold text-primary outline-none focus:border-primary tabular-nums"
                  />
                  {previewItem.creditedAmount != null && (
                    <label className="mt-2 flex items-center gap-2 text-[11px] font-medium text-primary">
                      <input
                        type="checkbox"
                        checked={reviewAdditionalCheck}
                        onChange={(e) => setReviewAdditionalCheck(e.target.checked)}
                      />
                      <span>Add as additional credit on top of ₦{previewItem.creditedAmount.toLocaleString()}</span>
                    </label>
                  )}
                </div>

                <div>
                  <label htmlFor="rev-comment" className="mb-1 block text-xs font-bold text-primary">
                    Admin comment on deposit (visible to member)
                  </label>
                  <textarea
                    id="rev-comment"
                    rows={2}
                    maxLength={300}
                    value={reviewCommentInput}
                    onChange={(e) => setReviewCommentInput(e.target.value)}
                    placeholder="e.g. Receipt verified — ₦9,500 credited to your wallet."
                    className="w-full rounded-xl border border-input bg-white p-3 text-xs text-primary outline-none focus:border-primary"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submittingReview}
                    onClick={() => handleReviewReceipt('approve')}
                    className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white shadow-[0_2px_0_0_#0b6a28] hover:brightness-105 disabled:opacity-60"
                  >
                    {submittingReview ? 'Saving...' : 'Approve & Credit'}
                  </button>
                  <button
                    type="button"
                    disabled={submittingReview}
                    onClick={() => handleReviewReceipt('comment')}
                    className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-primary bg-white px-4 text-xs font-bold text-primary hover:bg-[#fff3cf] disabled:opacity-60"
                  >
                    Save Comment
                  </button>
                  <button
                    type="button"
                    disabled={submittingReview}
                    onClick={() => handleReviewReceipt('reject')}
                    className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-flame bg-white px-4 text-xs font-bold text-flame hover:bg-flame hover:text-white disabled:opacity-60"
                  >
                    Reject
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Member Balance Credit / Adjustment Modal */}
      {creditModalMember && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
          onClick={() => setCreditModalMember(null)}
        >
          <form
            onSubmit={handleSubmitMemberCredit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-brand"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-black text-primary">
                  Credit / Adjust Balance
                </h3>
                <p className="text-xs text-muted-foreground">
                  {creditModalMember.fullName} · Current: ₦{creditModalMember.walletBalance.toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreditModalMember(null)}
                className="cursor-pointer rounded-xl border border-input px-3 py-1 text-xs font-bold text-primary hover:bg-[#fff3cf]"
              >
                Close
              </button>
            </div>

            <div className="mt-4 grid gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-primary">Action</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'add', label: 'Add (+)' },
                      { id: 'set', label: 'Set (=)' },
                      { id: 'deduct', label: 'Deduct (-)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCreditMode(opt.id)}
                      className={`h-10 cursor-pointer rounded-xl text-xs font-extrabold transition-colors ${
                        creditMode === opt.id
                          ? 'bg-primary text-white'
                          : 'border border-input bg-[#fff3cf]/60 text-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="cred-amt" className="mb-1 block text-xs font-bold text-primary">
                  Amount (₦)
                </label>
                <input
                  id="cred-amt"
                  type="number"
                  required
                  min={creditMode === 'set' ? 0 : 1}
                  max={100000000}
                  value={creditAmountInput}
                  onChange={(e) => setCreditAmountInput(e.target.value)}
                  placeholder="Enter amount in Naira"
                  className="h-11 w-full rounded-xl border border-input bg-white px-3.5 text-sm font-bold text-primary outline-none focus:border-primary tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="cred-comment" className="mb-1 block text-xs font-bold text-primary">
                  Comment / reason (visible to member)
                </label>
                <textarea
                  id="cred-comment"
                  rows={2}
                  maxLength={300}
                  value={creditCommentInput}
                  onChange={(e) => setCreditCommentInput(e.target.value)}
                  placeholder="e.g. Manual deposit verified after bank alert check."
                  className="w-full rounded-xl border border-input bg-white p-3 text-xs text-primary outline-none focus:border-primary"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingCredit}
              className="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-leaf px-5 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] hover:brightness-105 disabled:opacity-60"
            >
              {savingCredit ? 'Updating...' : 'Apply Balance Update'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
