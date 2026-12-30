import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { API, isSafeWhatsAppUrl as isSafeWhatsAppHref } from '../config/routes';
import type {
  AdminPermission,
  AdminProfile,
  AuditLogEntry,
  CustomJobSpec,
  PlanSpec,
  WhatsAppAccessMode,
  WithdrawalRecord,
} from '../types/impactra';

interface AdminPageProps {
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  onBackHome: () => void;
  onRedirectLogin: () => void;
  onSetBusy: (busy: boolean) => void;
}

type AdminTab =
  | 'overview'
  | 'members'
  | 'receipts'
  | 'withdrawals'
  | 'jobs'
  | 'plans'
  | 'admins'
  | 'audit';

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
  isActive?: boolean;
  walletBalance: number;
  totalEarned: number;
  receiptsCount: number;
  createdAt: string;
  activatedAt: string | null;
  passportResetAt?: string | null;
}

interface AdminOverview {
  admin?: AdminProfile;
  movantraMode?: 'live' | 'test' | 'configured' | 'unconfigured';
  whatsappGroupUrl: string | null;
  whatsappSource: 'admin' | 'env' | 'none';
  whatsappAccessMode?: WhatsAppAccessMode;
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
    totalSubAdmins?: number;
  };
}

const PERMISSION_META: Array<{ id: AdminPermission; label: string; desc: string }> = [
  { id: 'password_reset', label: 'Password Reset', desc: 'Generate one-time temp passwords for users' },
  { id: 'receipts', label: 'Receipts', desc: 'View, approve, and reject payment receipts' },
  { id: 'tasks', label: 'Tasks & Jobs', desc: 'Create, edit, and delete user tasks' },
  { id: 'users_view', label: 'View Users', desc: 'View registered users and payment status' },
  { id: 'users_manage', label: 'Manage Users', desc: 'Edit profiles, suspend/activate, reset verification' },
  { id: 'withdrawals', label: 'Withdrawals', desc: 'View, approve, or reject withdrawal requests' },
  { id: 'settings', label: 'Settings', desc: 'Update WhatsApp link, payout rules, and plans' },
];

const ROLE_OPTIONS: Array<{ id: string; name: string; perms: AdminPermission[] }> = [
  { id: 'receipt_officer', name: 'Receipt Officer', perms: ['receipts', 'users_view'] },
  { id: 'task_manager', name: 'Task Manager', perms: ['tasks', 'users_view'] },
  { id: 'support_agent', name: 'Support Agent', perms: ['password_reset', 'users_view'] },
  { id: 'payout_officer', name: 'Payout Officer', perms: ['withdrawals', 'users_view'] },
  {
    id: 'full_ops',
    name: 'Full Ops',
    perms: ['password_reset', 'receipts', 'tasks', 'users_view', 'users_manage', 'withdrawals'],
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function hasPerm(admin: AdminProfile | null, perm: AdminPermission | AdminPermission[]): boolean {
  if (!admin) return false;
  if (admin.role === 'super_admin') return true;
  if (Array.isArray(perm)) return perm.some((p) => admin.permissions.includes(p));
  return admin.permissions.includes(perm);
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
  const [currentAdmin, setCurrentAdmin] = useState<AdminProfile | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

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
  const [groupAccessMode, setGroupAccessMode] = useState<WhatsAppAccessMode>('paid_only');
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

  const [editMemberModal, setEditMemberModal] = useState<AdminMemberItem | null>(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberEmail, setEditMemberEmail] = useState('');
  const [editMemberPhone, setEditMemberPhone] = useState('');
  const [editMemberPlan, setEditMemberPlan] = useState('tycoon');
  const [editMemberStatus, setEditMemberStatus] = useState<'pending' | 'active'>('pending');
  const [editMemberActive, setEditMemberActive] = useState(true);
  const [editMemberResetPassport, setEditMemberResetPassport] = useState(false);
  const [savingMemberEdit, setSavingMemberEdit] = useState(false);
  const [memberTempCreds, setMemberTempCreds] = useState<{ username: string; password: string; notice: string } | null>(null);
  const [deleteMemberModal, setDeleteMemberModal] = useState<AdminMemberItem | null>(null);
  const [deletingMember, setDeletingMember] = useState(false);
  const [deleteMemberError, setDeleteMemberError] = useState<string | null>(null);
  const [approvingMemberId, setApprovingMemberId] = useState<string | null>(null);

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

  // Sub-Admin Management (Super Admin only)
  const [subAdmins, setSubAdmins] = useState<AdminProfile[]>([]);
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [showNewAdminPassword, setShowNewAdminPassword] = useState(false);
  const [newAdminRole, setNewAdminRole] = useState('receipt_officer');
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [revealedCreds, setRevealedCreds] = useState<{
    title: string;
    username: string;
    password: string;
    notice: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [editAdminTarget, setEditAdminTarget] = useState<AdminProfile | null>(null);
  const [editAdminLabel, setEditAdminLabel] = useState('');
  const [editAdminEmail, setEditAdminEmail] = useState('');
  const [editAdminPhone, setEditAdminPhone] = useState('');
  const [editAdminPerms, setEditAdminPerms] = useState<AdminPermission[]>([]);
  const [editAdminActive, setEditAdminActive] = useState(true);
  const [savingAdminEdit, setSavingAdminEdit] = useState(false);

  // Audit logs (Super Admin only)
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const buildAdminHeaders = useCallback(
    (token: string | null, includeJson = false): Record<string, string> => {
      const h: Record<string, string> = {};
      if (includeJson) h['Content-Type'] = 'application/json';
      if (token && token !== 'cookie') h.Authorization = `Bearer ${token}`;
      return h;
    },
    [],
  );

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingStatus(true);
    setStatusError(null);
    fetch(API.adminStatus, {
      credentials: 'include',
      cache: 'no-store',
      headers: buildAdminHeaders(adminToken),
    })
      .then(async (res) => {
        const rawText = await res.text();
        let data: {
          configured?: boolean;
          envOverride?: boolean;
          authenticated?: boolean;
          admin?: AdminProfile | null;
          message?: string;
        } = {};
        if (rawText) {
          try {
            data = JSON.parse(rawText);
          } catch {
            if (!cancelled) {
              setStatusError(
                `Unable to read server status (HTTP ${res.status}). Check Vercel Function Logs and environment variables.`,
              );
            }
            return;
          }
        }
        if (cancelled) return;
        if (res.status === 500) {
          setStatusError(
            data.message || 'Server misconfigured: JWT_SECRET is missing or shorter than 32 characters.',
          );
        }
        const isCfg = Boolean(data.configured);
        setConfigured(isCfg);
        setEnvOverride(Boolean(data.envOverride));
        if (data.authenticated) {
          setCurrentAdmin(data.admin ?? null);
          if (!adminToken) onAdminTokenChange('cookie');
        } else {
          setCurrentAdmin(null);
          if (adminToken) onAdminTokenChange(null);
          if (isCfg && res.status !== 500) onRedirectLogin();
        }
      })
      .catch(() => {
        if (!cancelled) setStatusError('Network error checking admin status.');
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adminToken, buildAdminHeaders, onAdminTokenChange, onRedirectLogin]);

  const loadAdminData = useCallback(
    async (token: string) => {
      try {
        const headers = buildAdminHeaders(token);
        const ovRes = await fetch(API.adminOverview, { credentials: 'include', cache: 'no-store', headers });
        if (ovRes.status === 401) {
          setCurrentAdmin(null);
          onAdminTokenChange(null);
          return;
        }
        if (!ovRes.ok) return;

        const ovData = (await ovRes.json()) as AdminOverview;
        setOverview(ovData);
        const adm = ovData.admin ?? null;
        if (adm) setCurrentAdmin(adm);
        if (hasPerm(adm, 'settings')) {
          setGroupLinkInput(ovData.whatsappGroupUrl || '');
          setGroupAccessMode(ovData.whatsappAccessMode || 'paid_only');
          setMinWithdrawInput(String(ovData.minWithdrawalNaira || 25000));
        }

        const tasks: Array<Promise<void>> = [];

        if (hasPerm(adm, ['users_view', 'users_manage', 'password_reset'])) {
          tasks.push(
            fetch(API.adminMembers, { credentials: 'include', cache: 'no-store', headers })
              .then(async (r) => {
                if (r.ok) {
                  const d = (await r.json()) as { members?: AdminMemberItem[] };
                  setMembers(Array.isArray(d.members) ? d.members : []);
                }
              })
              .catch(() => {}),
          );
        } else {
          setMembers([]);
        }

        if (hasPerm(adm, 'withdrawals')) {
          tasks.push(
            fetch(API.adminWithdrawals, { credentials: 'include', cache: 'no-store', headers })
              .then(async (r) => {
                if (r.ok) {
                  const d = (await r.json()) as { withdrawals?: WithdrawalRecord[] };
                  setWithdrawals(Array.isArray(d.withdrawals) ? d.withdrawals : []);
                }
              })
              .catch(() => {}),
          );
        } else {
          setWithdrawals([]);
        }

        if (hasPerm(adm, 'tasks')) {
          tasks.push(
            fetch(API.adminJobs, { credentials: 'include', cache: 'no-store', headers })
              .then(async (r) => {
                if (r.ok) {
                  const d = (await r.json()) as { jobs?: CustomJobSpec[] };
                  setJobs(Array.isArray(d.jobs) ? d.jobs : []);
                }
              })
              .catch(() => {}),
          );
        } else {
          setJobs([]);
        }

        if (hasPerm(adm, 'settings')) {
          tasks.push(
            fetch(API.adminPlans, { credentials: 'include', cache: 'no-store', headers })
              .then(async (r) => {
                if (r.ok) {
                  const d = (await r.json()) as { plans?: PlanSpec[] };
                  setPlans(Array.isArray(d.plans) ? d.plans : []);
                }
              })
              .catch(() => {}),
          );
        } else {
          setPlans([]);
        }

        if (hasPerm(adm, 'receipts')) {
          tasks.push(
            fetch(API.adminReceipts, { credentials: 'include', cache: 'no-store', headers })
              .then(async (r) => {
                if (r.ok) {
                  const d = (await r.json()) as { receipts?: AdminReceiptItem[] };
                  setReceipts(Array.isArray(d.receipts) ? d.receipts : []);
                }
              })
              .catch(() => {}),
          );
        } else {
          setReceipts([]);
        }

        if (adm?.role === 'super_admin') {
          tasks.push(
            fetch(API.adminAdmins, { credentials: 'include', cache: 'no-store', headers })
              .then(async (r) => {
                if (r.ok) {
                  const d = (await r.json()) as { admins?: AdminProfile[] };
                  setSubAdmins(Array.isArray(d.admins) ? d.admins : []);
                }
              })
              .catch(() => {}),
          );
          tasks.push(
            fetch(API.adminAuditLogs, { credentials: 'include', cache: 'no-store', headers })
              .then(async (r) => {
                if (r.ok) {
                  const d = (await r.json()) as { logs?: AuditLogEntry[] };
                  setAuditLogs(Array.isArray(d.logs) ? d.logs : []);
                }
              })
              .catch(() => {}),
          );
        } else {
          setSubAdmins([]);
          setAuditLogs([]);
        }

        await Promise.all(tasks);
      } catch {
        // Ignore transient network error
      }
    },
    [buildAdminHeaders, onAdminTokenChange],
  );

  useEffect(() => {
    if (!adminToken) return;
    loadAdminData(adminToken);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadAdminData(adminToken);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [adminToken, loadAdminData]);

  // Compute permitted tabs dynamically
  const visibleTabs: Array<{ id: AdminTab; label: string }> = [];
  if (hasPerm(currentAdmin, 'settings')) visibleTabs.push({ id: 'overview', label: 'Settings & WhatsApp' });
  if (hasPerm(currentAdmin, ['users_view', 'users_manage', 'password_reset'])) {
    visibleTabs.push({ id: 'members', label: `Members (${members.length})` });
  }
  if (hasPerm(currentAdmin, 'receipts')) {
    visibleTabs.push({ id: 'receipts', label: `Deposits & Receipts (${receipts.length})` });
  }
  if (hasPerm(currentAdmin, 'withdrawals')) {
    visibleTabs.push({ id: 'withdrawals', label: `Withdrawals (${overview?.stats.pendingWithdrawals ?? 0})` });
  }
  if (hasPerm(currentAdmin, 'tasks')) visibleTabs.push({ id: 'jobs', label: 'Post Jobs' });
  if (hasPerm(currentAdmin, 'settings')) visibleTabs.push({ id: 'plans', label: 'Plans' });
  if (currentAdmin?.role === 'super_admin') {
    visibleTabs.push({ id: 'admins', label: `Manage Admins (${subAdmins.length})` });
    visibleTabs.push({ id: 'audit', label: 'Audit Log' });
  }

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === tab)) {
      setTab(visibleTabs[0].id);
    }
  }, [currentAdmin, tab, visibleTabs.length]);

  useEffect(() => {
    if (!adminToken) return;
    const es = new EventSource(API.events);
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
      const res = await fetch(API.adminClaim, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanedUser, password }),
      });
      const data = (await res.json()) as { token?: string; admin?: AdminProfile; message?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.message || 'Could not save account.');
        return;
      }
      setUsername('');
      setPassword('');
      setConfirmPassword('');
      setConfigured(true);
      if (data.admin) setCurrentAdmin(data.admin);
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
      const res = await fetch(API.adminWhatsappGroup, {
        method: 'PUT',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
        body: JSON.stringify({ url: groupLinkInput.trim(), accessMode: groupAccessMode }),
      });
      const data = (await res.json()) as {
        whatsappGroupUrl?: string | null;
        whatsappSource?: 'admin' | 'env' | 'none';
        whatsappAccessMode?: WhatsAppAccessMode;
        message?: string;
      };
      if (!res.ok) {
        setLinkFeedback({ kind: 'err', text: data.message || 'Could not save WhatsApp group settings.' });
        return;
      }
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              whatsappGroupUrl: data.whatsappGroupUrl ?? null,
              whatsappSource: data.whatsappSource ?? 'none',
              whatsappAccessMode: data.whatsappAccessMode ?? groupAccessMode,
            }
          : prev,
      );
      setGroupLinkInput(data.whatsappGroupUrl || '');
      setLinkFeedback({ kind: 'ok', text: 'WhatsApp group settings updated live!' });
      loadAdminData(adminToken);
    } catch {
      setLinkFeedback({ kind: 'err', text: 'Network error while saving settings.' });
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
      const res = await fetch(API.adminSettings, {
        method: 'PUT',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
        body: JSON.stringify({ minWithdrawalNaira: Number(minWithdrawInput) }),
      });
      const data = (await res.json()) as { minWithdrawalNaira?: number; message?: string };
      if (!res.ok || !data.minWithdrawalNaira) {
        setMinFeedback({ kind: 'err', text: data.message || 'Could not update minimum withdrawal.' });
        return;
      }
      setOverview((prev) => (prev ? { ...prev, minWithdrawalNaira: data.minWithdrawalNaira! } : prev));
      setMinFeedback({
        kind: 'ok',
        text: `Minimum withdrawal updated live to ₦${data.minWithdrawalNaira.toLocaleString()}.`,
      });
      loadAdminData(adminToken);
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
      const res = await fetch(API.adminMemberCredit(creditModalMember.id), {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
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

  const handleOpenEditMember = (m: AdminMemberItem) => {
    setEditMemberModal(m);
    setEditMemberName(m.fullName);
    setEditMemberEmail(m.email);
    setEditMemberPhone(m.phone);
    setEditMemberPlan(m.plan);
    setEditMemberStatus(m.status);
    setEditMemberActive(m.isActive !== false);
    setEditMemberResetPassport(false);
    setMemberFeedback(null);
  };

  const handleSaveEditMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !editMemberModal) return;
    setSavingMemberEdit(true);
    onSetBusy(true);
    try {
      const res = await fetch(API.adminMemberItem(editMemberModal.id), {
        method: 'PATCH',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
        body: JSON.stringify({
          fullName: editMemberName.trim(),
          email: editMemberEmail.trim(),
          phone: editMemberPhone.trim(),
          plan: editMemberPlan,
          status: editMemberStatus,
          isActive: editMemberActive,
          resetVerification: editMemberResetPassport,
        }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setMemberFeedback({ kind: 'err', text: data.message || 'Could not update member.' });
        return;
      }
      setMemberFeedback({ kind: 'ok', text: `Updated ${editMemberName}'s profile.` });
      setEditMemberModal(null);
      loadAdminData(adminToken);
    } catch {
      setMemberFeedback({ kind: 'err', text: 'Network error updating member.' });
    } finally {
      setSavingMemberEdit(false);
      onSetBusy(false);
    }
  };

  const handleResetMemberPassword = async (m: AdminMemberItem) => {
    if (!adminToken) return;
    setMemberFeedback(null);
    try {
      const res = await fetch(API.adminMemberResetPassword(m.id), {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken),
      });
      const data = (await res.json()) as {
        username?: string;
        temporaryPassword?: string;
        notice?: string;
        message?: string;
      };
      if (!res.ok || !data.temporaryPassword) {
        setMemberFeedback({ kind: 'err', text: data.message || 'Could not reset member password.' });
        return;
      }
      setMemberTempCreds({
        username: data.username || m.username,
        password: data.temporaryPassword,
        notice: data.notice || 'Share this temporary password securely — it will not be shown again.',
      });
      loadAdminData(adminToken);
    } catch {
      setMemberFeedback({ kind: 'err', text: 'Network error resetting password.' });
    }
  };

  const handleOpenDeleteMember = (m: AdminMemberItem) => {
    setDeleteMemberError(null);
    setDeleteMemberModal(m);
  };

  const handleConfirmDeleteMember = async () => {
    if (!adminToken || !deleteMemberModal || deletingMember) return;
    const target = deleteMemberModal;
    setDeleteMemberError(null);
    setMemberFeedback(null);
    setDeletingMember(true);
    onSetBusy(true);
    try {
      const res = await fetch(API.adminMemberItem(target.id), {
        method: 'DELETE',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        deletedMemberId?: string;
      };
      if (!res.ok || data.ok === false) {
        setDeleteMemberError(data.message || 'Could not permanently delete this user.');
        return;
      }

      setMembers((prev) => prev.filter((item) => item.id !== target.id));
      setReceipts((prev) => prev.filter((item) => item.memberId !== target.id));
      setWithdrawals((prev) => prev.filter((item) => item.memberId !== target.id));
      if (editMemberModal?.id === target.id) setEditMemberModal(null);
      if (creditModalMember?.id === target.id) setCreditModalMember(null);
      setDeleteMemberModal(null);
      setMemberFeedback({
        kind: 'ok',
        text: data.message || `Permanently deleted ${target.fullName} (${target.email}).`,
      });
      loadAdminData(adminToken);
    } catch {
      setDeleteMemberError('Network error deleting user. Please try again.');
    } finally {
      setDeletingMember(false);
      onSetBusy(false);
    }
  };

  const handleApproveMember = async (m: AdminMemberItem) => {
    if (!adminToken || approvingMemberId) return;
    setMemberFeedback(null);
    setApprovingMemberId(m.id);
    onSetBusy(true);
    try {
      const res = await fetch(API.adminMemberItem(m.id), {
        method: 'PATCH',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
        body: JSON.stringify({ status: 'active' }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!res.ok || data.ok === false) {
        setMemberFeedback({ kind: 'err', text: data.message || 'Could not approve this member.' });
        return;
      }
      setMembers((prev) => prev.map((item) => (item.id === m.id ? { ...item, status: 'active' } : item)));
      setMemberFeedback({
        kind: 'ok',
        text: `Approved ${m.fullName} (@${m.username}). Their dashboard is now unlocked.`,
      });
      loadAdminData(adminToken);
    } catch {
      setMemberFeedback({ kind: 'err', text: 'Network error approving member.' });
    } finally {
      setApprovingMemberId(null);
      onSetBusy(false);
    }
  };

  const handleApproveWithdrawal = async (w: WithdrawalRecord) => {
    if (!adminToken || actingWithdrawalId) return;
    setWdrFeedback(null);
    setActingWithdrawalId(w.id);
    onSetBusy(true);
    try {
      const res = await fetch(API.adminWithdrawalApprove(w.id), {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken),
      });
      const data = (await res.json()) as { withdrawal?: WithdrawalRecord; message?: string };
      if (!res.ok || !data.withdrawal) {
        setWdrFeedback({
          kind: 'err',
          text: data.message || 'Payment provider could not initiate payout. Withdrawal stays pending.',
        });
        return;
      }
      setWdrFeedback({
        kind: 'ok',
        text: `Approved ₦${w.amount.toLocaleString()} for ${w.memberName}. Payout will be sent within 1 hour.`,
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
      const res = await fetch(API.adminWithdrawalReject(w.id), {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken),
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
      const res = await fetch(API.adminJobs, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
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
      loadAdminData(adminToken);
    } catch {
      setJobFeedback({ kind: 'err', text: 'Network error.' });
    } finally {
      setSavingJob(false);
      onSetBusy(false);
    }
  };

  const handleDeleteJob = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(API.adminJobDelete(id), {
      method: 'DELETE',
      credentials: 'include',
      cache: 'no-store',
      headers: buildAdminHeaders(adminToken),
    });
    if (res.ok) {
      const data = (await res.json()) as { jobs?: CustomJobSpec[] };
      if (Array.isArray(data.jobs)) setJobs(data.jobs);
      loadAdminData(adminToken);
    }
  };

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPlanFeedback(null);
    setSavingPlan(true);
    onSetBusy(true);
    try {
      const res = await fetch(API.adminPlans, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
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
      loadAdminData(adminToken);
    } catch {
      setPlanFeedback({ kind: 'err', text: 'Network error.' });
    } finally {
      setSavingPlan(false);
      onSetBusy(false);
    }
  };

  const handleDeletePlan = async (id: string) => {
    if (!adminToken) return;
    const res = await fetch(API.adminPlanDelete(id), {
      method: 'DELETE',
      credentials: 'include',
      cache: 'no-store',
      headers: buildAdminHeaders(adminToken),
    });
    if (res.ok) {
      const data = (await res.json()) as { plans?: PlanSpec[] };
      if (Array.isArray(data.plans)) setPlans(data.plans);
      loadAdminData(adminToken);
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
      const res = await fetch(API.adminReceiptFile(item.id), {
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken),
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
      const res = await fetch(API.adminReceiptReview(previewItem.id), {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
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

  // Sub-Admin CRUD handlers
  const togglePerm = (list: AdminPermission[], perm: AdminPermission): AdminPermission[] =>
    list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm];

  const handleCreateSubAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setAdminFeedback(null);

    const username = newAdminUsername.trim().toLowerCase();
    const email = newAdminEmail.trim().toLowerCase();
    const password = newAdminPassword;
    const roleSpec = ROLE_OPTIONS.find((r) => r.id === newAdminRole);

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      setAdminFeedback({
        kind: 'err',
        text: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAdminFeedback({ kind: 'err', text: 'Enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      setAdminFeedback({ kind: 'err', text: 'Password must be at least 6 characters.' });
      return;
    }
    if (!roleSpec) {
      setAdminFeedback({ kind: 'err', text: 'Select a role.' });
      return;
    }

    setCreatingAdmin(true);
    onSetBusy(true);
    try {
      const res = await fetch(API.adminAdmins, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
        body: JSON.stringify({
          username,
          email,
          password,
          role: roleSpec.id,
        }),
      });
      const data = (await res.json()) as {
        admin?: AdminProfile;
        message?: string;
      };
      if (!res.ok || !data.admin) {
        setAdminFeedback({ kind: 'err', text: data.message || 'Could not create sub-admin.' });
        return;
      }
      setNewAdminUsername('');
      setNewAdminEmail('');
      setNewAdminPassword('');
      setShowNewAdminPassword(false);
      setNewAdminRole('receipt_officer');
      setAdminFeedback({
        kind: 'ok',
        text: `Created ${roleSpec.name} account "${data.admin.username}" (${email}).`,
      });
      loadAdminData(adminToken);
    } catch {
      setAdminFeedback({ kind: 'err', text: 'Network error creating admin.' });
    } finally {
      setCreatingAdmin(false);
      onSetBusy(false);
    }
  };

  const handleOpenEditAdmin = (adm: AdminProfile) => {
    setEditAdminTarget(adm);
    setEditAdminLabel(adm.label || '');
    setEditAdminEmail(adm.email || '');
    setEditAdminPhone(adm.phone || '');
    setEditAdminPerms([...adm.permissions]);
    setEditAdminActive(adm.isActive !== false);
    setAdminFeedback(null);
  };

  const handleSaveEditAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken || !editAdminTarget) return;
    setSavingAdminEdit(true);
    onSetBusy(true);
    try {
      const res = await fetch(API.adminAdminItem(editAdminTarget.id), {
        method: 'PATCH',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken, true),
        body: JSON.stringify({
          label: editAdminLabel.trim(),
          email: editAdminEmail.trim(),
          phone: editAdminPhone.trim(),
          permissions: editAdminPerms,
          isActive: editAdminActive,
        }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setAdminFeedback({ kind: 'err', text: data.message || 'Could not update sub-admin.' });
        return;
      }
      setAdminFeedback({ kind: 'ok', text: `Updated sub-admin ${editAdminTarget.username}.` });
      setEditAdminTarget(null);
      loadAdminData(adminToken);
    } catch {
      setAdminFeedback({ kind: 'err', text: 'Network error updating sub-admin.' });
    } finally {
      setSavingAdminEdit(false);
      onSetBusy(false);
    }
  };

  const handleResetSubAdminPassword = async (adm: AdminProfile) => {
    if (!adminToken) return;
    setAdminFeedback(null);
    try {
      const res = await fetch(API.adminAdminResetPassword(adm.id), {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken),
      });
      const data = (await res.json()) as {
        credentials?: { username: string; password: string };
        notice?: string;
        message?: string;
      };
      if (!res.ok || !data.credentials) {
        setAdminFeedback({ kind: 'err', text: data.message || 'Could not reset admin password.' });
        return;
      }
      setRevealedCreds({
        title: `Password Reset · ${adm.username}`,
        username: data.credentials.username,
        password: data.credentials.password,
        notice: data.notice || 'Save these credentials now — previous sessions have been logged out.',
      });
      loadAdminData(adminToken);
    } catch {
      setAdminFeedback({ kind: 'err', text: 'Network error resetting password.' });
    }
  };

  const handleDeleteSubAdmin = async (adm: AdminProfile) => {
    if (!adminToken) return;
    const res = await fetch(API.adminAdminItem(adm.id), {
      method: 'DELETE',
      credentials: 'include',
      cache: 'no-store',
      headers: buildAdminHeaders(adminToken),
    });
    const data = (await res.json()) as { message?: string };
    if (!res.ok) {
      setAdminFeedback({ kind: 'err', text: data.message || 'Could not delete sub-admin.' });
      return;
    }
    setAdminFeedback({ kind: 'ok', text: `Deleted sub-admin ${adm.username}.` });
    loadAdminData(adminToken);
  };

  const handleLogout = async () => {
    if (adminToken) {
      fetch(API.adminLogout, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: buildAdminHeaders(adminToken),
      }).catch(() => {});
    }
    onAdminTokenChange(null);
    setCurrentAdmin(null);
    setOverview(null);
    setMembers([]);
    setReceipts([]);
    setWithdrawals([]);
    setSubAdmins([]);
    setAuditLogs([]);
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
      <div aria-hidden="true" className="pointer-events-none fixed -bottom-36 -left-32 size-[26rem] rounded-full bg-[#f6ae1b]/25" />
      <div aria-hidden="true" className="pointer-events-none fixed -right-28 top-[30%] size-[18rem] rounded-full bg-[#1ea83f]/20" />

      <header className="relative z-10 mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
        <button type="button" onClick={onBackHome} className="cursor-pointer shrink-0">
          <img alt="Impactra" src="/images/logo-header.png" width={374} height={91} className="h-9 w-auto sm:h-11" />
        </button>

        <div className="flex items-center gap-3">
          <button type="button" onClick={onBackHome} className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-primary hover:text-flame">
            <span aria-hidden="true">←</span>
            <span>Home</span>
          </button>
          {adminToken && (
            <button type="button" onClick={handleLogout} className="cursor-pointer rounded-xl border-2 border-primary bg-white px-4 py-2 text-xs font-bold text-primary hover:bg-[#fff3cf]">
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
        ) : statusError ? (
          <div className="mx-auto max-w-lg rounded-[1.85rem] border-2 border-flame bg-white p-8 text-center shadow-[5px_5px_0_0_var(--flame)]">
            <h1 className="font-display text-2xl font-black text-flame">Server Configuration Needed</h1>
            <p className="mt-2 text-sm text-primary">{statusError}</p>
            <p className="mt-3 text-xs text-muted-foreground">
              Set a strong random <code className="font-mono font-bold">JWT_SECRET</code> (32+ characters) in your server / Vercel Environment Variables and redeploy.
            </p>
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
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold uppercase tracking-widest text-sun">Impactra Admin</p>
                  {currentAdmin && (
                    <span className="rounded-full bg-white/15 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                      {currentAdmin.role === 'super_admin' ? 'Super Admin' : `Sub-Admin · ${currentAdmin.username}`}
                    </span>
                  )}
                </div>
                {overview?.movantraMode === 'live' ? (
                  <span className="rounded-full bg-leaf px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">Payments Live</span>
                ) : overview?.movantraMode === 'test' ? (
                  <span className="rounded-full bg-sun px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-primary">Payments Test Mode</span>
                ) : overview?.movantraMode === 'configured' ? (
                  <span className="rounded-full bg-leaf px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">Payments Ready</span>
                ) : (
                  <span className="rounded-full bg-flame px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">Payment Key Missing</span>
                )}
              </div>
              <h1 className="mt-1 font-display text-3xl font-black text-white sm:text-4xl">Control Center</h1>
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
                  <p className="font-display text-2xl font-black text-white tabular-nums">{overview?.stats.totalJobs ?? 0}</p>
                </div>
                <div className="rounded-xl bg-white/10 px-4 py-3">
                  <p className="text-[11px] text-footer-foreground">Min Withdraw</p>
                  <p className="font-display text-xl font-black text-sun tabular-nums">₦{(overview?.minWithdrawalNaira ?? 25000).toLocaleString()}</p>
                </div>
              </div>
            </section>

            {/* RBAC-Filtered Admin Tabs */}
            <div className="flex flex-wrap gap-2">
              {visibleTabs.map((item) => (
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

            {tab === 'overview' && hasPerm(currentAdmin, 'settings') && (
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">Payout rules</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">Minimum Withdrawal</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Default is <strong>₦25,000</strong>. Changes update all members in real time.
                  </p>
                  {minFeedback && (
                    <div role="status" className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${minFeedback.kind === 'ok' ? 'border-leaf bg-[#effaf1] text-primary' : 'border-flame bg-background text-flame'}`}>
                      {minFeedback.text}
                    </div>
                  )}
                  <form onSubmit={handleSaveMinWithdrawal} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label htmlFor="min-wdr-amt" className="mb-1.5 block text-xs font-bold text-primary">Minimum Amount (₦)</label>
                      <input id="min-wdr-amt" type="number" min={1000} max={10000000} required value={minWithdrawInput} onChange={(e) => setMinWithdrawInput(e.target.value)} className="h-12 w-full rounded-xl border border-input bg-[#fff3cf]/60 px-4 text-sm font-bold text-primary outline-none focus:border-primary focus:bg-white tabular-nums" />
                    </div>
                    <button type="submit" disabled={savingMin} className="inline-flex h-12 cursor-pointer items-center justify-center rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold disabled:opacity-60">
                      {savingMin ? 'Saving...' : 'Update live'}
                    </button>
                  </form>
                  {!envOverride && (
                    <p className="mt-4 text-xs text-muted-foreground">
                      Tip: Set <code className="font-mono font-bold">ADMIN_EMAIL</code> and <code className="font-mono font-bold">ADMIN_PASSWORD</code> in Vercel Environment Variables.
                    </p>
                  )}
                </section>

                {/* Platform Settings -> WhatsApp Group */}
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">Platform Settings</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">WhatsApp Group</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Configure the invite URL and control who sees the unlocked <strong>Join WhatsApp Group</strong> button.
                  </p>
                  {linkFeedback && (
                    <div role="status" className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${linkFeedback.kind === 'ok' ? 'border-leaf bg-[#effaf1] text-primary' : 'border-flame bg-background text-flame'}`}>
                      {linkFeedback.text}
                    </div>
                  )}
                  <form onSubmit={handleSaveGroupLink} className="mt-5 grid gap-3">
                    <div>
                      <label htmlFor="wa-group-url" className="mb-1.5 block text-xs font-bold text-primary">WhatsApp Invite URL</label>
                      <input id="wa-group-url" type="url" value={groupLinkInput} onChange={(e) => setGroupLinkInput(e.target.value)} placeholder="https://chat.whatsapp.com/YourInviteCode" className="h-12 w-full rounded-xl border border-input bg-[#fff3cf]/60 px-4 text-sm text-primary outline-none focus:border-primary focus:bg-white" />
                      <p className="mt-1 text-[11px] text-muted-foreground">Must start with https://chat.whatsapp.com/ or https://wa.me/</p>
                    </div>
                    <div>
                      <label htmlFor="wa-access-mode" className="mb-1.5 block text-xs font-bold text-primary">Who Can Access</label>
                      <select id="wa-access-mode" value={groupAccessMode} onChange={(e) => setGroupAccessMode(e.target.value as WhatsAppAccessMode)} className="h-12 w-full rounded-xl border border-input bg-white px-4 text-sm font-semibold text-primary outline-none focus:border-primary">
                        <option value="paid_only">Paid / Approved Members Only (default)</option>
                        <option value="receipt_submitted">After Receipt Upload (or Paid)</option>
                        <option value="all_users">All Logged-in Users</option>
                      </select>
                    </div>
                    <button type="submit" disabled={savingLink} className="inline-flex h-12 w-fit cursor-pointer items-center justify-center rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold disabled:opacity-60">
                      {savingLink ? 'Saving...' : 'Save WhatsApp Settings'}
                    </button>
                  </form>
                  {activeWhatsappHref && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-leaf/40 bg-[#effaf1] p-4">
                      <p className="min-w-0 truncate font-mono text-xs font-bold text-primary">{activeWhatsappHref}</p>
                      <a href={activeWhatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 shrink-0 items-center rounded-xl bg-[#16a34a] px-4 text-xs font-extrabold text-white shadow-[0_3px_0_0_#0b6a28]">
                        Test Link →
                      </a>
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === 'members' && hasPerm(currentAdmin, ['users_view', 'users_manage', 'password_reset']) && (
              <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-display text-2xl font-black text-primary">Members</h2>
                    <p className="text-xs text-muted-foreground">View member status, adjust balances, manage profiles, or issue temporary passwords.</p>
                  </div>
                  <input type="search" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} placeholder="Search name, username, or email..." className="h-10 w-full rounded-xl border border-input bg-[#fff3cf]/50 px-3.5 text-xs text-primary outline-none focus:border-primary sm:w-64" />
                </div>

                {memberFeedback && (
                  <div role="status" className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${memberFeedback.kind === 'ok' ? 'border-leaf bg-[#effaf1] text-primary' : 'border-flame bg-background text-flame'}`}>
                    {memberFeedback.text}
                  </div>
                )}

                {filteredMembers.length === 0 ? (
                  <p className="mt-5 rounded-2xl bg-[#fff3cf] p-5 text-sm text-muted-foreground">No members match your search yet.</p>
                ) : (
                  <div className="mt-5 grid gap-4">
                    {filteredMembers.map((m) => (
                      <div key={m.id} className="rounded-2xl border border-input bg-[#fff3cf]/65 p-4 text-xs">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-base font-black text-primary">{m.fullName}</span>
                              <span className="text-muted-foreground">@{m.username}</span>
                              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${m.status === 'active' ? 'bg-leaf text-white' : 'bg-sun text-primary'}`}>
                                {m.status}
                              </span>
                              {m.isActive === false && (
                                <span className="rounded-full bg-flame px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                                  Suspended
                                </span>
                              )}
                              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold text-primary">{m.planName}</span>
                            </div>
                            <p className="text-muted-foreground">{m.email} · {m.phone}</p>
                            <div className="flex flex-wrap items-center gap-3 pt-0.5 text-primary">
                              <span>Balance: <strong className="font-display text-sm text-leaf tabular-nums">₦{m.walletBalance.toLocaleString()}</strong></span>
                              <span>Total earned: <strong className="tabular-nums">₦{m.totalEarned.toLocaleString()}</strong></span>
                              <span>Receipts: <strong>{m.receiptsCount}</strong></span>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {hasPerm(currentAdmin, 'users_manage') && m.status !== 'active' && (
                              <button
                                type="button"
                                disabled={approvingMemberId === m.id}
                                onClick={() => handleApproveMember(m)}
                                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-[#16a34a] px-3.5 text-xs font-extrabold text-white shadow-[0_2px_0_0_#0b6a28] hover:brightness-105 disabled:opacity-60"
                              >
                                {approvingMemberId === m.id ? 'Approving...' : 'Approve'}
                              </button>
                            )}
                            {hasPerm(currentAdmin, ['users_manage', 'receipts', 'withdrawals']) && (
                              <button type="button" onClick={() => handleOpenCreditModal(m)} className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-leaf px-3.5 text-xs font-extrabold text-white shadow-[0_2px_0_0_#0b6a28] hover:brightness-105">
                                Credit / Adjust
                              </button>
                            )}
                            {hasPerm(currentAdmin, 'users_manage') && (
                              <button type="button" onClick={() => handleOpenEditMember(m)} className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl border border-primary bg-white px-3.5 text-xs font-bold text-primary hover:bg-[#fff3cf]">
                                Edit User
                              </button>
                            )}
                            {hasPerm(currentAdmin, 'password_reset') && (
                              <button type="button" onClick={() => handleResetMemberPassword(m)} className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl border border-flame bg-white px-3.5 text-xs font-bold text-flame hover:bg-flame hover:text-white">
                                Reset Password
                              </button>
                            )}
                            {hasPerm(currentAdmin, 'users_manage') && (
                              <button type="button" onClick={() => handleOpenDeleteMember(m)} className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-red-600 px-3.5 text-xs font-extrabold text-white shadow-[0_2px_0_0_#991b1b] hover:bg-red-700">
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === 'withdrawals' && hasPerm(currentAdmin, 'withdrawals') && (
              <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                <h2 className="font-display text-2xl font-black text-primary">Withdrawal Requests</h2>
                <p className="text-xs text-muted-foreground">Approve to send via bank transfer (pays within 1 hour), or reject & refund.</p>
                {wdrFeedback && (
                  <div role="status" className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${wdrFeedback.kind === 'ok' ? 'border-leaf bg-[#effaf1] text-primary' : 'border-flame bg-background text-flame'}`}>
                    {wdrFeedback.text}
                  </div>
                )}
                {withdrawals.length === 0 ? (
                  <p className="mt-5 rounded-2xl bg-[#fff3cf] p-5 text-sm text-muted-foreground">No withdrawal requests yet.</p>
                ) : (
                  <div className="mt-5 grid gap-3">
                    {withdrawals.map((w) => (
                      <div key={w.id} className="flex flex-col gap-3 rounded-2xl border border-input bg-[#fff3cf]/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-base font-black text-primary">₦{w.amount.toLocaleString()}</span>
                            <span className="font-bold text-primary">· {w.memberName}</span>
                            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${w.status === 'paid' ? 'bg-leaf text-white' : w.status === 'approved' ? 'bg-primary text-white' : w.status === 'pending' ? 'bg-sun text-primary' : 'bg-flame text-white'}`}>
                              {w.status}
                            </span>
                          </div>
                          <p className="text-primary"><strong>{w.bankName}</strong> · {w.accountNumber} · {w.accountName}</p>
                          <p className="text-muted-foreground">{new Date(w.createdAt).toLocaleString()} · {w.note}</p>
                        </div>
                        {w.status === 'pending' && (
                          <div className="flex shrink-0 flex-wrap gap-2">
                            <button type="button" disabled={actingWithdrawalId === w.id} onClick={() => handleApproveWithdrawal(w)} className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white shadow-[0_2px_0_0_#0b6a28] hover:brightness-105 disabled:opacity-60">
                              {actingWithdrawalId === w.id ? 'Processing...' : 'Approve & Pay'}
                            </button>
                            <button type="button" disabled={actingWithdrawalId === w.id} onClick={() => handleRejectWithdrawal(w)} className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-flame bg-white px-4 text-xs font-bold text-flame hover:bg-flame hover:text-white disabled:opacity-60">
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

            {tab === 'jobs' && hasPerm(currentAdmin, 'tasks') && (
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">Add task</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">Post New Job</h2>
                  {jobFeedback && (
                    <div className={`mt-3 rounded-xl border-2 px-4 py-2.5 text-xs font-bold ${jobFeedback.kind === 'ok' ? 'border-leaf bg-[#effaf1] text-primary' : 'border-flame bg-background text-flame'}`}>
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
                          <p className="mt-1 font-bold text-primary">₦{job.rewardNaira.toLocaleString()} · {job.cooldownHours}h timer · {job.targetPlan}</p>
                        </div>
                        <button type="button" onClick={() => handleDeleteJob(job.id)} className="cursor-pointer rounded-lg border border-flame px-2.5 py-1 text-[11px] font-bold text-flame hover:bg-flame hover:text-white">
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {tab === 'plans' && hasPerm(currentAdmin, 'settings') && (
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">Add plan</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">Create Extra Plan</h2>
                  <p className="mt-1 text-xs text-muted-foreground">Magnate (₦9,500) and Tycoon (₦16,500) always remain protected as default plans.</p>
                  {planFeedback && (
                    <div className={`mt-3 rounded-xl border-2 px-4 py-2.5 text-xs font-bold ${planFeedback.kind === 'ok' ? 'border-leaf bg-[#effaf1] text-primary' : 'border-flame bg-background text-flame'}`}>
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
                      <div key={p.id} className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-xs ${p.isDefault ? 'border-leaf/40 bg-[#effaf1]' : 'border-input bg-[#fff3cf]/70'}`}>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-black text-primary">{p.name}</span>
                            {p.isDefault && <span className="rounded-full bg-leaf px-2.5 py-0.5 text-[10px] font-extrabold text-white">DEFAULT</span>}
                          </div>
                          <p className="mt-1 font-bold text-primary">₦{p.amountNaira.toLocaleString()} · Post ₦{p.postReward.toLocaleString()} · Streak ₦{p.streakReward.toLocaleString()}</p>
                          <p className="text-muted-foreground">Impact bonus ₦{p.impactBonus.toLocaleString()} · Cap {p.monthlyCap}</p>
                        </div>
                        {!p.isDefault && (
                          <button type="button" onClick={() => handleDeletePlan(p.id)} className="cursor-pointer rounded-lg border border-flame px-2.5 py-1 text-[11px] font-bold text-flame hover:bg-flame hover:text-white">
                            Delete
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {tab === 'receipts' && hasPerm(currentAdmin, 'receipts') && (
              <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                <h2 className="font-display text-2xl font-black text-primary">Deposits &amp; Payment Receipts</h2>
                <p className="mt-1 text-xs text-muted-foreground">Review each member&apos;s uploaded receipt, add a comment, and credit their wallet balance.</p>
                {receipts.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-[#fff3cf] p-5 text-sm text-muted-foreground">No payment receipts uploaded yet.</p>
                ) : (
                  <div className="mt-5 grid gap-3">
                    {receipts.map((item) => (
                      <div key={item.id} className="flex flex-col gap-3 rounded-2xl border border-input bg-[#fff3cf]/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-black text-primary">{item.memberName}</span>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${item.reviewStatus === 'approved' ? 'bg-leaf text-white' : item.reviewStatus === 'rejected' ? 'bg-flame text-white' : 'bg-sun text-primary'}`}>
                              {item.reviewStatus}
                            </span>
                            {item.creditedAmount != null && item.creditedAmount > 0 && (
                              <span className="rounded-full bg-[#dcefd8] px-2 py-0.5 text-[10px] font-extrabold text-[#0d5f25]">
                                Credited ₦{item.creditedAmount.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <p className="text-muted-foreground">{item.memberEmail} · {item.memberPlan} (₦{item.amountNaira.toLocaleString()}) · Balance ₦{item.memberWalletBalance.toLocaleString()}</p>
                          <p className="font-mono text-[11px] text-primary">Ref: {item.reference} · {item.fileName} ({formatFileSize(item.sizeBytes)})</p>
                          {item.senderNote && <p className="text-primary"><strong>Member note:</strong> {item.senderNote}</p>}
                          {item.adminComment && (
                            <p className="rounded-lg bg-white px-2.5 py-1.5 text-primary"><strong className="text-leaf">Admin comment:</strong> {item.adminComment}</p>
                          )}
                        </div>
                        <button type="button" onClick={() => handleOpenPreview(item)} className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary px-4 text-xs font-extrabold text-white hover:brightness-110">
                          Review &amp; Credit
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Super Admin Only: Manage Admins / Staff */}
            {tab === 'admins' && currentAdmin?.role === 'super_admin' && (
              <div className="space-y-6">
                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <span className="eyebrow">Super Admin Only</span>
                  <h2 className="mt-3 font-display text-2xl font-black text-primary">Create Sub-Admin</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Enter username, email, password, and role.
                  </p>

                  {adminFeedback && (
                    <div role="status" className={`mt-4 rounded-xl border-2 px-4 py-3 text-xs font-bold ${adminFeedback.kind === 'ok' ? 'border-leaf bg-[#effaf1] text-primary' : 'border-flame bg-background text-flame'}`}>
                      {adminFeedback.text}
                    </div>
                  )}

                  <form onSubmit={handleCreateSubAdmin} className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="new-adm-username" className="mb-1.5 block text-xs font-bold text-primary">Username</label>
                      <input
                        id="new-adm-username"
                        type="text"
                        required
                        autoComplete="off"
                        maxLength={32}
                        value={newAdminUsername}
                        onChange={(e) => setNewAdminUsername(e.target.value)}
                        placeholder="e.g. receipt_staff"
                        className="h-11 w-full rounded-xl border border-input px-3.5 text-sm text-primary outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label htmlFor="new-adm-email" className="mb-1.5 block text-xs font-bold text-primary">Email</label>
                      <input
                        id="new-adm-email"
                        type="email"
                        required
                        autoComplete="off"
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="admin@impactra.com"
                        className="h-11 w-full rounded-xl border border-input px-3.5 text-sm text-primary outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label htmlFor="new-adm-password" className="mb-1.5 block text-xs font-bold text-primary">Password</label>
                      <div className="relative">
                        <input
                          id="new-adm-password"
                          type={showNewAdminPassword ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          minLength={6}
                          maxLength={128}
                          value={newAdminPassword}
                          onChange={(e) => setNewAdminPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          className="h-11 w-full rounded-xl border border-input px-3.5 pr-16 text-sm text-primary outline-none focus:border-primary"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewAdminPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-xs font-bold text-primary/70 hover:text-primary"
                        >
                          {showNewAdminPassword ? 'Hide' : 'Show'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="new-adm-role" className="mb-1.5 block text-xs font-bold text-primary">Role</label>
                      <select
                        id="new-adm-role"
                        value={newAdminRole}
                        onChange={(e) => setNewAdminRole(e.target.value)}
                        className="h-11 w-full rounded-xl border border-input bg-white px-3.5 text-sm font-semibold text-primary outline-none focus:border-primary"
                      >
                        {ROLE_OPTIONS.map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <button type="submit" disabled={creatingAdmin} className="inline-flex h-12 w-fit cursor-pointer items-center justify-center rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold disabled:opacity-60">
                        {creatingAdmin ? 'Creating...' : 'Create Admin'}
                      </button>
                    </div>
                  </form>
                </section>

                <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                  <h2 className="font-display text-2xl font-black text-primary">Sub-Admins &amp; Staff ({subAdmins.length})</h2>
                  {subAdmins.length === 0 ? (
                    <p className="mt-4 rounded-2xl bg-[#fff3cf] p-5 text-sm text-muted-foreground">No sub-admins created yet.</p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b-2 border-primary/20 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                            <th className="py-2.5 pr-3">Username</th>
                            <th className="py-2.5 pr-3">Label</th>
                            <th className="py-2.5 pr-3">Email</th>
                            <th className="py-2.5 pr-3">Phone</th>
                            <th className="py-2.5 pr-3">Permissions</th>
                            <th className="py-2.5 pr-3">Status</th>
                            <th className="py-2.5 pr-3">Last Login</th>
                            <th className="py-2.5">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {subAdmins.map((adm) => (
                            <tr key={adm.id} className="align-top">
                              <td className="py-3 pr-3 font-mono font-bold text-primary">{adm.username}</td>
                              <td className="py-3 pr-3 text-primary">{adm.label || '—'}</td>
                              <td className="py-3 pr-3 text-muted-foreground">{adm.email || 'Not added'}</td>
                              <td className="py-3 pr-3 text-muted-foreground">{adm.phone || 'Not added'}</td>
                              <td className="py-3 pr-3">
                                <div className="flex flex-wrap gap-1">
                                  {adm.permissions.map((perm) => (
                                    <span key={perm} className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                                      {perm}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 pr-3">
                                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${adm.isActive ? 'bg-leaf text-white' : 'bg-flame text-white'}`}>
                                  {adm.isActive ? 'Active' : 'Suspended'}
                                </span>
                              </td>
                              <td className="py-3 pr-3 text-[11px] text-muted-foreground">
                                {adm.lastLoginAt ? new Date(adm.lastLoginAt).toLocaleString() : 'Never'}
                              </td>
                              <td className="py-3">
                                <div className="flex flex-wrap gap-1.5">
                                  <button type="button" onClick={() => handleOpenEditAdmin(adm)} className="cursor-pointer rounded-lg border border-primary bg-white px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-[#fff3cf]">
                                    Edit
                                  </button>
                                  <button type="button" onClick={() => handleResetSubAdminPassword(adm)} className="cursor-pointer rounded-lg border border-sun bg-[#fff3cf] px-2.5 py-1 text-[11px] font-bold text-primary hover:brightness-95">
                                    Reset Pass
                                  </button>
                                  <button type="button" onClick={() => handleDeleteSubAdmin(adm)} className="cursor-pointer rounded-lg border border-flame bg-white px-2.5 py-1 text-[11px] font-bold text-flame hover:bg-flame hover:text-white">
                                    Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Super Admin Only: Audit Log */}
            {tab === 'audit' && currentAdmin?.role === 'super_admin' && (
              <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)]">
                <span className="eyebrow">Super Admin Only</span>
                <h2 className="mt-3 font-display text-2xl font-black text-primary">Audit Log</h2>
                <p className="mt-1 text-xs text-muted-foreground">Tracks sensitive admin actions with actor, target, details, and server timestamp.</p>
                {auditLogs.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-[#fff3cf] p-5 text-sm text-muted-foreground">No audit entries recorded yet.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b-2 border-primary/20 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                          <th className="py-2.5 pr-3">Time</th>
                          <th className="py-2.5 pr-3">Actor</th>
                          <th className="py-2.5 pr-3">Action</th>
                          <th className="py-2.5 pr-3">Target</th>
                          <th className="py-2.5">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="align-top">
                            <td className="py-2.5 pr-3 text-[11px] text-muted-foreground whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</td>
                            <td className="py-2.5 pr-3 font-mono font-bold text-primary">
                              {log.actorIdentifier} <span className="font-sans text-[10px] font-semibold text-muted-foreground">({log.actorRole})</span>
                            </td>
                            <td className="py-2.5 pr-3">
                              <span className="rounded-full bg-[#fff3cf] px-2 py-0.5 font-mono text-[10px] font-bold text-primary">{log.action}</span>
                            </td>
                            <td className="py-2.5 pr-3 text-primary">{log.targetLabel || log.targetId || '—'}</td>
                            <td className="py-2.5 text-muted-foreground">{log.details || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {/* One-Time Sub-Admin Credentials Reveal Modal */}
      {revealedCreds && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setRevealedCreds(null)}>
          <div className="w-full max-w-md rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-brand" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-xl font-black text-primary">{revealedCreds.title}</h3>
            <p className="mt-2 rounded-xl border border-sun bg-[#fff3cf] px-3.5 py-2.5 text-xs font-bold text-primary">
              {revealedCreds.notice}
            </p>
            <div className="mt-4 space-y-3 rounded-2xl border border-input bg-[#f9fafb] p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Username</p>
                  <p className="font-mono text-sm font-black text-primary">{revealedCreds.username}</p>
                </div>
                <button type="button" onClick={() => copyText('user', revealedCreds.username)} className="cursor-pointer rounded-lg border border-primary bg-white px-3 py-1.5 text-[11px] font-bold text-primary hover:bg-[#fff3cf]">
                  {copiedField === 'user' ? 'Copied!' : 'Copy Username'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Password</p>
                  <p className="truncate font-mono text-sm font-black text-leaf">{revealedCreds.password}</p>
                </div>
                <button type="button" onClick={() => copyText('pass', revealedCreds.password)} className="shrink-0 cursor-pointer rounded-lg border border-leaf bg-white px-3 py-1.5 text-[11px] font-bold text-leaf hover:bg-[#effaf1]">
                  {copiedField === 'pass' ? 'Copied!' : 'Copy Password'}
                </button>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => copyText('both', `Username: ${revealedCreds.username}\nPassword: ${revealedCreds.password}`)}
                className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white"
              >
                {copiedField === 'both' ? 'Copied Both!' : 'Copy Both'}
              </button>
              <button type="button" onClick={() => setRevealedCreds(null)} className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-input px-4 text-xs font-bold text-primary hover:bg-[#fff3cf]">
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* One-Time Member Temporary Password Modal */}
      {memberTempCreds && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setMemberTempCreds(null)}>
          <div className="w-full max-w-md rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-brand" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-xl font-black text-primary">Temporary Member Password</h3>
            <p className="mt-2 rounded-xl border border-sun bg-[#fff3cf] px-3.5 py-2.5 text-xs font-bold text-primary">{memberTempCreds.notice}</p>
            <div className="mt-4 rounded-2xl border border-input bg-[#f9fafb] p-4 text-xs">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Username</p>
              <p className="font-mono text-sm font-black text-primary">{memberTempCreds.username}</p>
              <p className="mt-2 text-[10px] font-bold uppercase text-muted-foreground">Temporary Password</p>
              <p className="font-mono text-sm font-black text-leaf">{memberTempCreds.password}</p>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => copyText('memberPass', `Username: ${memberTempCreds.username}\nTemp Password: ${memberTempCreds.password}`)}
                className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white"
              >
                {copiedField === 'memberPass' ? 'Copied!' : 'Copy Credentials'}
              </button>
              <button type="button" onClick={() => setMemberTempCreds(null)} className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border border-input px-4 text-xs font-bold text-primary hover:bg-[#fff3cf]">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Sub-Admin Modal */}
      {editAdminTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setEditAdminTarget(null)}>
          <form onSubmit={handleSaveEditAdmin} onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-brand">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-black text-primary">Edit Admin · {editAdminTarget.username}</h3>
                <p className="text-xs text-muted-foreground">Add optional email/phone for login, update roles, or suspend.</p>
              </div>
              <button type="button" onClick={() => setEditAdminTarget(null)} className="cursor-pointer rounded-xl border border-input px-3 py-1 text-xs font-bold text-primary hover:bg-[#fff3cf]">
                Close
              </button>
            </div>
            <div className="mt-4 grid gap-3">
              <div>
                <label htmlFor="ed-adm-label" className="mb-1 block text-xs font-bold text-primary">Label / Name</label>
                <input id="ed-adm-label" type="text" maxLength={80} value={editAdminLabel} onChange={(e) => setEditAdminLabel(e.target.value)} className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ed-adm-email" className="mb-1 block text-xs font-bold text-primary">Email (optional)</label>
                  <input id="ed-adm-email" type="email" value={editAdminEmail} onChange={(e) => setEditAdminEmail(e.target.value)} placeholder="staff@example.com" className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                </div>
                <div>
                  <label htmlFor="ed-adm-phone" className="mb-1 block text-xs font-bold text-primary">Phone (optional)</label>
                  <input id="ed-adm-phone" type="tel" value={editAdminPhone} onChange={(e) => setEditAdminPhone(e.target.value)} placeholder="+23480..." className="h-11 w-full rounded-xl border border-input px-3.5 text-sm outline-none focus:border-primary" />
                </div>
              </div>
              <label className="flex items-center gap-2 rounded-xl border border-input bg-[#fff3cf]/50 px-3.5 py-2.5 text-xs font-bold text-primary">
                <input type="checkbox" checked={editAdminActive} onChange={(e) => setEditAdminActive(e.target.checked)} className="accent-leaf" />
                <span>Account Active (uncheck to suspend immediately)</span>
              </label>
              <div>
                <p className="mb-1.5 text-xs font-bold text-primary">Permissions</p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {PERMISSION_META.map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-input px-3 py-2 text-xs font-semibold text-primary">
                      <input type="checkbox" checked={editAdminPerms.includes(p.id)} onChange={() => setEditAdminPerms((prev) => togglePerm(prev, p.id))} className="accent-leaf" />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <button type="submit" disabled={savingAdminEdit} className="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-leaf px-5 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] disabled:opacity-60">
              {savingAdminEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </div>
      )}

      {/* Edit Member Modal */}
      {editMemberModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setEditMemberModal(null)}>
          <form onSubmit={handleSaveEditMember} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-brand">
            <div className="flex items-start justify-between gap-4">
              <h3 className="font-display text-xl font-black text-primary">Edit Member</h3>
              <button type="button" onClick={() => setEditMemberModal(null)} className="cursor-pointer rounded-xl border border-input px-3 py-1 text-xs font-bold text-primary hover:bg-[#fff3cf]">Close</button>
            </div>
            <div className="mt-4 grid gap-3 text-xs">
              <div>
                <label htmlFor="ed-mem-name" className="mb-1 block font-bold text-primary">Full Name</label>
                <input id="ed-mem-name" type="text" required value={editMemberName} onChange={(e) => setEditMemberName(e.target.value)} className="h-10 w-full rounded-xl border border-input px-3 outline-none focus:border-primary" />
              </div>
              <div>
                <label htmlFor="ed-mem-email" className="mb-1 block font-bold text-primary">Email</label>
                <input id="ed-mem-email" type="email" required value={editMemberEmail} onChange={(e) => setEditMemberEmail(e.target.value)} className="h-10 w-full rounded-xl border border-input px-3 outline-none focus:border-primary" />
              </div>
              <div>
                <label htmlFor="ed-mem-phone" className="mb-1 block font-bold text-primary">Phone</label>
                <input id="ed-mem-phone" type="tel" required value={editMemberPhone} onChange={(e) => setEditMemberPhone(e.target.value)} className="h-10 w-full rounded-xl border border-input px-3 outline-none focus:border-primary" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ed-mem-plan" className="mb-1 block font-bold text-primary">Plan</label>
                  <select id="ed-mem-plan" value={editMemberPlan} onChange={(e) => setEditMemberPlan(e.target.value)} className="h-10 w-full rounded-xl border border-input bg-white px-3">
                    <option value="magnate">Magnate</option>
                    <option value="tycoon">Tycoon</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ed-mem-status" className="mb-1 block font-bold text-primary">Payment Status</label>
                  <select id="ed-mem-status" value={editMemberStatus} onChange={(e) => setEditMemberStatus(e.target.value as 'pending' | 'active')} className="h-10 w-full rounded-xl border border-input bg-white px-3">
                    <option value="pending">Pending (Unpaid)</option>
                    <option value="active">Active (Paid)</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 font-bold text-primary">
                <input type="checkbox" checked={editMemberActive} onChange={(e) => setEditMemberActive(e.target.checked)} className="accent-leaf" />
                <span>Account Active (uncheck to suspend)</span>
              </label>
              <label className="flex items-center gap-2 font-semibold text-flame">
                <input type="checkbox" checked={editMemberResetPassport} onChange={(e) => setEditMemberResetPassport(e.target.checked)} className="accent-flame" />
                <span>Reset verification / passport upload status</span>
              </label>
            </div>
            <button type="submit" disabled={savingMemberEdit} className="mt-5 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-leaf px-5 text-sm font-extrabold text-white disabled:opacity-60">
              {savingMemberEdit ? 'Saving...' : 'Save Member'}
            </button>
          </form>
        </div>
      )}

      {/* Permanent Delete User Confirmation Modal */}
      {deleteMemberModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-member-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
          onClick={() => {
            if (!deletingMember) {
              setDeleteMemberModal(null);
              setDeleteMemberError(null);
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[1.85rem] border-2 border-red-600 bg-white p-6 shadow-[5px_5px_0_0_#991b1b]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="inline-block rounded-full bg-red-100 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-red-700">
                  Irreversible Action
                </span>
                <h3 id="delete-member-title" className="mt-2 font-display text-xl font-black text-primary">
                  Delete User Permanently?
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingMember}
                onClick={() => {
                  setDeleteMemberModal(null);
                  setDeleteMemberError(null);
                }}
                className="cursor-pointer rounded-xl border border-input px-3 py-1 text-xs font-bold text-primary hover:bg-[#fff3cf] disabled:opacity-50"
              >
                Close
              </button>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              This action is <strong className="text-red-700">permanent and cannot be undone</strong>. The user account, wallet balance, payment records, uploaded receipts, and withdrawal requests will all be permanently removed.
            </p>

            <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-red-700">Confirm User Details</p>
              <p className="mt-1.5 font-display text-base font-black text-primary">{deleteMemberModal.fullName}</p>
              <p className="font-semibold text-primary">@{deleteMemberModal.username}</p>
              <p className="text-muted-foreground">{deleteMemberModal.email}</p>
            </div>

            {deleteMemberError && (
              <div role="alert" className="mt-3 rounded-xl border-2 border-red-600 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
                {deleteMemberError}
              </div>
            )}

            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingMember}
                onClick={() => {
                  setDeleteMemberModal(null);
                  setDeleteMemberError(null);
                }}
                className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border border-input bg-white px-4 text-xs font-bold text-primary hover:bg-[#fff3cf] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingMember}
                onClick={handleConfirmDeleteMember}
                className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl bg-red-600 px-4 text-xs font-extrabold text-white shadow-[0_3px_0_0_#991b1b] hover:bg-red-700 disabled:opacity-60"
              >
                {deletingMember ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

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
              <p className="mt-3 rounded-xl bg-[#fff3cf] px-3.5 py-2 text-xs text-primary"><strong>Member note:</strong> {previewItem.senderNote}</p>
            )}

            <div className="mt-4 rounded-2xl border-2 border-primary/20 bg-[#f9fafb] p-4">
              <h4 className="font-display text-base font-black text-primary">Deposit Review, Credit &amp; Comment</h4>
              {reviewFeedback && (
                <div role="status" className={`mt-2 rounded-xl border px-3 py-2 text-xs font-bold ${reviewFeedback.kind === 'ok' ? 'border-leaf bg-[#effaf1] text-primary' : 'border-flame bg-white text-flame'}`}>
                  {reviewFeedback.text}
                </div>
              )}
              <div className="mt-3 grid gap-3">
                <div>
                  <label htmlFor="rev-credit" className="mb-1 block text-xs font-bold text-primary">Amount to credit member (₦)</label>
                  <input id="rev-credit" type="number" min={0} max={100000000} value={reviewCreditInput} onChange={(e) => setReviewCreditInput(e.target.value)} placeholder={previewItem.creditedAmount != null ? `Already credited ₦${previewItem.creditedAmount.toLocaleString()}` : `e.g. ${previewItem.amountNaira}`} className="h-11 w-full rounded-xl border border-input bg-white px-3.5 text-sm font-bold text-primary outline-none focus:border-primary tabular-nums" />
                  {previewItem.creditedAmount != null && (
                    <label className="mt-2 flex items-center gap-2 text-[11px] font-medium text-primary">
                      <input type="checkbox" checked={reviewAdditionalCheck} onChange={(e) => setReviewAdditionalCheck(e.target.checked)} />
                      <span>Add as additional credit on top of ₦{previewItem.creditedAmount.toLocaleString()}</span>
                    </label>
                  )}
                </div>
                <div>
                  <label htmlFor="rev-comment" className="mb-1 block text-xs font-bold text-primary">Admin comment on deposit (visible to member)</label>
                  <textarea id="rev-comment" rows={2} maxLength={300} value={reviewCommentInput} onChange={(e) => setReviewCommentInput(e.target.value)} placeholder="e.g. Receipt verified — ₦9,500 credited to your wallet." className="w-full rounded-xl border border-input bg-white p-3 text-xs text-primary outline-none focus:border-primary" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={submittingReview} onClick={() => handleReviewReceipt('approve')} className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-xl bg-leaf px-4 text-xs font-extrabold text-white shadow-[0_2px_0_0_#0b6a28] hover:brightness-105 disabled:opacity-60">
                    {submittingReview ? 'Saving...' : 'Approve & Credit'}
                  </button>
                  <button type="button" disabled={submittingReview} onClick={() => handleReviewReceipt('comment')} className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-primary bg-white px-4 text-xs font-bold text-primary hover:bg-[#fff3cf] disabled:opacity-60">
                    Save Comment
                  </button>
                  <button type="button" disabled={submittingReview} onClick={() => handleReviewReceipt('reject')} className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-flame bg-white px-4 text-xs font-bold text-flame hover:bg-flame hover:text-white disabled:opacity-60">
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
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setCreditModalMember(null)}>
          <form onSubmit={handleSubmitMemberCredit} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-brand">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-black text-primary">Credit / Adjust Balance</h3>
                <p className="text-xs text-muted-foreground">{creditModalMember.fullName} · Current: ₦{creditModalMember.walletBalance.toLocaleString()}</p>
              </div>
              <button type="button" onClick={() => setCreditModalMember(null)} className="cursor-pointer rounded-xl border border-input px-3 py-1 text-xs font-bold text-primary hover:bg-[#fff3cf]">Close</button>
            </div>
            <div className="mt-4 grid gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-primary">Action</label>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'add', label: 'Add (+)' },
                    { id: 'set', label: 'Set (=)' },
                    { id: 'deduct', label: 'Deduct (-)' },
                  ] as const).map((opt) => (
                    <button key={opt.id} type="button" onClick={() => setCreditMode(opt.id)} className={`h-10 cursor-pointer rounded-xl text-xs font-extrabold transition-colors ${creditMode === opt.id ? 'bg-primary text-white' : 'border border-input bg-[#fff3cf]/60 text-primary'}`}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="cred-amt" className="mb-1 block text-xs font-bold text-primary">Amount (₦)</label>
                <input id="cred-amt" type="number" required min={creditMode === 'set' ? 0 : 1} max={100000000} value={creditAmountInput} onChange={(e) => setCreditAmountInput(e.target.value)} placeholder="Enter amount in Naira" className="h-11 w-full rounded-xl border border-input bg-white px-3.5 text-sm font-bold text-primary outline-none focus:border-primary tabular-nums" />
              </div>
              <div>
                <label htmlFor="cred-comment" className="mb-1 block text-xs font-bold text-primary">Comment / reason (visible to member)</label>
                <textarea id="cred-comment" rows={2} maxLength={300} value={creditCommentInput} onChange={(e) => setCreditCommentInput(e.target.value)} placeholder="e.g. Manual deposit verified after bank alert check." className="w-full rounded-xl border border-input bg-white p-3 text-xs text-primary outline-none focus:border-primary" />
              </div>
            </div>
            <button type="submit" disabled={savingCredit} className="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-leaf px-5 text-sm font-extrabold text-white shadow-[0_3px_0_0_#0b6a28] hover:brightness-105 disabled:opacity-60">
              {savingCredit ? 'Updating...' : 'Apply Balance Update'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
