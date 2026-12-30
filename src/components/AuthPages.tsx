import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { API, isSafeWhatsAppUrl } from '../config/routes';
import type { MemberProfile, PlanId } from '../types/impactra';

interface VirtualAccountDetails {
  reference: string;
  pendingToken: string;
  plan: PlanId;
  firstName: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  expiresAt: string;
  displayText: string;
  amountNaira: number;
  planName: string;
}

type PaymentStep = 'pay' | 'receipt' | 'whatsapp';

interface UploadedReceiptInfo {
  id: string;
  reference: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  senderNote: string;
  uploadedAt: string;
}

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const ALLOWED_RECEIPT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

interface AuthPagesProps {
  mode: 'signup' | 'login';
  initialPlan: PlanId;
  movantraConfigured: boolean;
  onSwitchMode: (mode: 'signup' | 'login') => void;
  onBackHome: () => void;
  onAuthenticated: (token: string, member: MemberProfile) => void;
  onAdminAuthenticated: (token: string) => void;
  onOpenFirstRunSetup: () => void;
  onSetBusy: (busy: boolean) => void;
}

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00';
  const totalSeconds = Math.floor(msRemaining / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function CheckCircleIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="size-4.5 shrink-0 text-gold"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
      <path d="m8.5 12.2 2.4 2.4 4.6-4.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 3l18 18M10.58 10.58a2 2 0 1 0 2.83 2.83M9.88 5.09A9.77 9.77 0 0 1 12 4.86c5.05 0 9 4.78 9.65 5.65.17.23.17.75 0 .98-.46.63-1.48 1.9-2.85 3.04M6.53 6.53C4.47 7.83 3 9.74 2.35 10.51c-.17.23-.17.75 0 .98C3 12.36 6.95 17.14 12 17.14c1.38 0 2.68-.31 3.84-.82"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15.58 12c0 1.98-1.6 3.58-3.58 3.58S8.42 13.98 8.42 12s1.6-3.58 3.58-3.58 3.58 1.6 3.58 3.58Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 20.27c3.53 0 6.82-2.08 9.11-5.68.9-1.41.9-3.78 0-5.19-2.29-3.6-5.58-5.68-9.11-5.68-3.53 0-6.82 2.08-9.11 5.68-.9 1.41-.9 3.78 0 5.19 2.29 3.6 5.58 5.68 9.11 5.68Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeMiterlimit="10"
        strokeWidth="1.8"
        d="M14.43 5.93L20.5 12l-6.07 6.07M3.5 12h16.83"
      />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ShieldCheckIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-4 shrink-0 text-gold">
      <path d="M12 2.5 4.5 5.6v5.7c0 5 3.2 9.4 7.5 10.7 4.3-1.3 7.5-5.7 7.5-10.7V5.6L12 2.5Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="m8.8 12 2.2 2.2 4.3-4.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AuthPages({
  mode,
  initialPlan,
  movantraConfigured,
  onSwitchMode,
  onBackHome,
  onAuthenticated,
  onAdminAuthenticated,
  onOpenFirstRunSetup,
  onSetBusy,
}: AuthPagesProps) {
  const [plan, setPlan] = useState<PlanId>(initialPlan);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);

  // Exact Payment Page state (one-time Movantra Bank Transfer -> Receipt Upload -> WhatsApp Group)
  const [virtualAccount, setVirtualAccount] = useState<VirtualAccountDetails | null>(null);
  const [paymentStep, setPaymentStep] = useState<PaymentStep>('pay');
  const [verifiedSession, setVerifiedSession] = useState<{ token: string; member: MemberProfile } | null>(null);
  const [memberSession, setMemberSession] = useState<{ token: string; member: MemberProfile } | null>(null);
  const [msLeft, setMsLeft] = useState(0);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [switchingPlan, setSwitchingPlan] = useState(false);
  const [awaitingApproval, setAwaitingApproval] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Receipt upload & WhatsApp group state
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [senderNote, setSenderNote] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [uploadedReceipt, setUploadedReceipt] = useState<UploadedReceiptInfo | null>(null);
  const [whatsappGroupUrl, setWhatsappGroupUrl] = useState<string | null>(null);

  useEffect(() => {
    setPlan(initialPlan);
  }, [initialPlan]);

  useEffect(() => {
    setError(null);
    setStatusNote(null);
    if (mode === 'login') {
      setVirtualAccount(null);
      setPaymentStep('pay');
      setVerifiedSession(null);
      setAwaitingApproval(false);
      setReceiptFile(null);
      setUploadedReceipt(null);
      setWhatsappGroupUrl(null);

      // Check only for first-run setup state; once configured, no setup option is ever rendered
      fetch(API.adminStatus, { credentials: 'include', cache: 'no-store' })
        .then((res) => res.json())
        .then((data: { configured?: boolean }) => {
          setNeedsFirstRunSetup(data.configured === false);
        })
        .catch(() => {
          setNeedsFirstRunSetup(false);
        });
    }
  }, [mode]);

  // Revoke object URL preview when replaced or unmounted
  useEffect(() => {
    return () => {
      if (receiptPreviewUrl) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
    };
  }, [receiptPreviewUrl]);

  // Countdown timer for virtual account expiration
  useEffect(() => {
    if (!virtualAccount) return;
    const expiryTime = new Date(virtualAccount.expiresAt).getTime();
    const tick = () => setMsLeft(Math.max(0, expiryTime - Date.now()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [virtualAccount]);

  // Automatic background polling: check payment status silently + poll /api/me for ADMIN approval (never skip approval)
  useEffect(() => {
    if (!virtualAccount) return;
    let cancelled = false;

    const checkOnce = async () => {
      // 1. Check if admin has approved this account (status === 'active')
      const activeToken = verifiedSession?.token || memberSession?.token || '';
      if (activeToken) {
        try {
          const meHeaders: HeadersInit = {};
          if (activeToken !== 'cookie') meHeaders.Authorization = `Bearer ${activeToken}`;
          const meRes = await fetch(API.me, {
            credentials: 'include',
            cache: 'no-store',
            headers: meHeaders,
          });
          if (meRes.ok && !cancelled) {
            const meData = (await meRes.json()) as { member?: MemberProfile };
            if (meData.member?.status === 'active') {
              onAuthenticated(activeToken, meData.member);
              return;
            }
          }
        } catch {
          // Silent retry
        }
      }

      // 2. Silently check payment transfer confirmation (records payment without unlocking dashboard or leaving screen)
      if (!verifiedSession && !cancelled) {
        try {
          const res = await fetch(API.movantraVerify(virtualAccount.reference), {
            credentials: 'include',
            cache: 'no-store',
          });
          if (!res.ok || cancelled) return;
          const data = (await res.json()) as {
            verified?: boolean;
            token?: string;
            member?: MemberProfile;
          };
          if (data.verified && data.token && data.member && !cancelled) {
            setVerifiedSession({ token: data.token, member: data.member });
            setAwaitingApproval(true);
            setStatusNote(
              'Loading... Please stay on this page while we finish setting up your account.',
            );
            if (data.member.status === 'active') {
              onAuthenticated(data.token, data.member);
            }
          }
        } catch {
          // Silent retry
        }
      }
    };

    const timer = window.setInterval(checkOnce, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [virtualAccount, verifiedSession, memberSession, onAuthenticated]);

  const resetPaymentFlow = () => {
    setVirtualAccount(null);
    setPaymentStep('pay');
    setVerifiedSession(null);
    setAwaitingApproval(false);
    setReceiptFile(null);
    setReceiptPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setSenderNote('');
    setUploadedReceipt(null);
    setWhatsappGroupUrl(null);
    setError(null);
    setStatusNote(null);
  };

  const handleSelectReceiptFile = (file: File | null) => {
    setError(null);
    if (!file) {
      setReceiptFile(null);
      setReceiptPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    const mime = file.type.toLowerCase();
    if (!ALLOWED_RECEIPT_MIMES.has(mime)) {
      setError('Please upload a PNG, JPG, WEBP image or a PDF receipt.');
      return;
    }
    if (file.size === 0 || file.size > MAX_RECEIPT_BYTES) {
      setError('Receipt file must be under 5 MB.');
      return;
    }

    setReceiptFile(file);
    setReceiptPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return mime.startsWith('image/') ? URL.createObjectURL(file) : null;
    });
  };

  const handleCopyAccount = async () => {
    if (!virtualAccount) return;
    try {
      await navigator.clipboard.writeText(virtualAccount.accountNumber);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 1800);
    } catch {
      // Ignore if blocked
    }
  };

  const handleSwitchPendingPlan = async (targetPlan: PlanId) => {
    if (!virtualAccount || virtualAccount.plan === targetPlan || switchingPlan || verifiedSession) return;
    setError(null);
    setStatusNote(null);
    setSwitchingPlan(true);
    onSetBusy(true);

    try {
      const res = await fetch(API.movantraSwitchPlan, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pendingToken: virtualAccount.pendingToken,
          plan: targetPlan,
          customer_ref:
            memberSession?.member?.id ||
            virtualAccount.reference ||
            `impactra_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      const data = (await res.json()) as Partial<VirtualAccountDetails> & { message?: string };

      if (!res.ok || !data.accountNumber || !data.reference) {
        setError(data.message || 'Could not update your plan right now.');
        return;
      }

      setPlan(targetPlan);
      setVirtualAccount({
        reference: data.reference,
        pendingToken: data.pendingToken || virtualAccount.pendingToken,
        plan: targetPlan,
        firstName: data.firstName || virtualAccount.firstName,
        accountNumber: data.accountNumber,
        accountName: data.accountName || 'IMPACTRA NETWORK',
        bankName: data.bankName || 'Virtual Bank',
        expiresAt: data.expiresAt || new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        displayText: data.displayText || 'Send the exact amount to the account number shown.',
        amountNaira: data.amountNaira || (targetPlan === 'magnate' ? 9500 : 16500),
        planName: data.planName || (targetPlan === 'magnate' ? 'Magnate Plan' : 'Tycoon Plan'),
      });
    } catch {
      setError('Unable to reach the payment provider right now. Please try again.');
    } finally {
      setSwitchingPlan(false);
      onSetBusy(false);
    }
  };

  const handleManualVerify = async (_stayForApproval: boolean) => {
    if (!virtualAccount) return;
    setError(null);
    setAwaitingApproval(true);
    setCheckingPayment(true);
    setStatusNote(
      'Please wait while we verify your payment. Stay on this page...',
    );

    try {
      // First check if account is active
      const activeToken = verifiedSession?.token || memberSession?.token || '';
      if (activeToken) {
        const meHeaders: HeadersInit = {};
        if (activeToken !== 'cookie') meHeaders.Authorization = `Bearer ${activeToken}`;
        const meRes = await fetch(API.me, {
          credentials: 'include',
          cache: 'no-store',
          headers: meHeaders,
        });
        if (meRes.ok) {
          const meData = (await meRes.json()) as { member?: MemberProfile };
          if (meData.member?.status === 'active') {
            onAuthenticated(activeToken, meData.member);
            return;
          }
        }
      }

      const res = await fetch(API.movantraVerify(virtualAccount.reference), {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        verified?: boolean;
        token?: string;
        member?: MemberProfile;
        message?: string;
      };

      if (res.ok && data.verified && data.token && data.member) {
        setVerifiedSession({ token: data.token, member: data.member });
        if (data.member.status === 'active') {
          onAuthenticated(data.token, data.member);
          return;
        }
        setStatusNote(
          'Loading... Please stay on this page while we continue checking.',
        );
        return;
      }

      setStatusNote(
        'Loading... Please stay on this page while we continue checking.',
      );
    } catch {
      setStatusNote(
        'Loading... Please wait a moment while we continue checking.',
      );
    } finally {
      setCheckingPayment(false);
    }
  };

  const handleReceiptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!virtualAccount) return;
    if (!receiptFile) {
      setError('Please select your payment receipt image or PDF first.');
      return;
    }

    setError(null);
    setUploadingReceipt(true);
    onSetBusy(true);

    try {
      const fileBase64 = await readFileAsBase64(receiptFile);
      const res = await fetch(API.movantraUploadReceipt, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pendingToken: virtualAccount.pendingToken,
          reference: virtualAccount.reference,
          fileName: receiptFile.name,
          mimeType: receiptFile.type.toLowerCase(),
          fileBase64,
          senderNote: senderNote.trim(),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        receipt?: UploadedReceiptInfo;
        whatsappGroupUrl?: string | null;
        sessionToken?: string;
        member?: MemberProfile;
        message?: string;
      };

      if (!res.ok || !data.ok || !data.receipt) {
        setError(data.message || 'Could not upload your receipt right now. Please try again.');
        return;
      }

      if (data.sessionToken && data.member) {
        setMemberSession({ token: data.sessionToken, member: data.member });
      }
      setUploadedReceipt(data.receipt);
      setWhatsappGroupUrl(isSafeWhatsAppUrl(data.whatsappGroupUrl ?? null) ? data.whatsappGroupUrl! : null);
      setStatusNote(null);
      setPaymentStep('whatsapp');
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      setError('Network error while uploading your receipt. Please try again.');
    } finally {
      setUploadingReceipt(false);
      onSetBusy(false);
    }
  };

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusNote(null);
    setSubmitting(true);
    onSetBusy(true);

    try {
      // Step 1: Always create & save the unpaid member account FIRST before connecting to Movantra Pay
      const regRes = await fetch(API.authRegister, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          username,
          email,
          phone,
          password,
          plan,
        }),
      });
      const regData = (await regRes.json()) as {
        ok?: boolean;
        token?: string;
        sessionToken?: string;
        pendingToken?: string;
        reference?: string;
        member?: MemberProfile;
        message?: string;
      };

      if (!regRes.ok || !regData.member || !(regData.token || regData.sessionToken)) {
        setError(regData.message || 'Could not create your account. Please check your details and try again.');
        return;
      }

      const savedToken = regData.token || regData.sessionToken || '';
      const savedMember = regData.member;
      setMemberSession({ token: savedToken, member: savedMember });

      // Step 2: Attempt to generate Movantra bank transfer details (account stays saved even if this fails)
      const res = await fetch(API.movantraInitialize, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${savedToken}`,
        },
        body: JSON.stringify({
          plan,
          customer_ref:
            savedMember.id ||
            regData.reference ||
            `impactra_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      const data = (await res.json()) as Partial<VirtualAccountDetails> & {
        sessionToken?: string;
        member?: MemberProfile;
        message?: string;
      };

      if (!res.ok || !data.accountNumber || !data.reference || !data.pendingToken) {
        setStatusNote(
          data.message ||
            'Your account has been created with Payment Pending! Bank transfer details are unavailable right now — open your dashboard to view details, upload a receipt, or retry payment anytime.',
        );
        return;
      }

      setVirtualAccount({
        reference: data.reference,
        pendingToken: data.pendingToken,
        plan: data.plan || plan,
        firstName: data.firstName || fullName.trim().split(/\s+/)[0] || 'Member',
        accountNumber: data.accountNumber,
        accountName: data.accountName || 'IMPACTRA NETWORK',
        bankName: data.bankName || 'Virtual Bank',
        expiresAt: data.expiresAt || new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        displayText: data.displayText || 'Send the exact amount to the account number shown.',
        amountNaira: data.amountNaira || (plan === 'magnate' ? 9500 : 16500),
        planName: data.planName || (plan === 'magnate' ? 'Magnate Plan' : 'Tycoon Plan'),
      });
      setPaymentStep('pay');
      setVerifiedSession(null);
      setMemberSession({
        token: data.sessionToken || savedToken,
        member: data.member || savedMember,
      });
      setUploadedReceipt(null);
      setWhatsappGroupUrl(null);
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      setError('Network error while connecting. If your account was created, you can log in right away.');
    } finally {
      setSubmitting(false);
      onSetBusy(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    onSetBusy(true);

    try {
      const res = await fetch(API.authLogin, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: email.trim(), password }),
      });

      const rawText = await res.text();
      let data: {
        ok?: boolean;
        role?: 'admin' | 'member';
        token?: string;
        member?: MemberProfile;
        message?: string;
      } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          setError(
            res.status === 404
              ? 'Login endpoint not found (/api/auth/login). Check Vercel deployment and vercel.json rewrites.'
              : `Login server error (HTTP ${res.status}). Check Vercel Function Logs and environment variables.`,
          );
          return;
        }
      }

      if (!res.ok || !data.token) {
        setError(
          data.message ||
            (res.status >= 500
              ? `Server error (HTTP ${res.status}) while logging in. Check Vercel environment variables.`
              : 'Incorrect username, email, phone, or password.'),
        );
        return;
      }

      if (data.role === 'admin') {
        setPassword('');
        onAdminAuthenticated(data.token);
        return;
      }

      if (!data.member) {
        setError('Unable to load account details.');
        return;
      }

      onAuthenticated(data.token, data.member);
    } catch {
      setError('Network error reaching /api/auth/login. Check your connection and try again.');
    } finally {
      setSubmitting(false);
      onSetBusy(false);
    }
  };

  const isSignup = mode === 'signup';
  const isPaymentStep = isSignup && virtualAccount !== null;
  const isReceiptStep = isPaymentStep && paymentStep === 'receipt';
  const isWhatsappStep = isPaymentStep && paymentStep === 'whatsapp';

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      {/* Subtle Decorative Background Circles matching screenshots */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-36 -left-32 size-[28rem] rounded-full bg-[#f6ae1b]/30"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-44 -left-4 size-[22rem] rounded-full bg-[#f4431c]/18"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-28 top-[36%] size-[20rem] rounded-full bg-[#1ea83f]/22"
      />

      {/* Top Minimal Header */}
      <header className="relative z-10 mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
        <button
          type="button"
          onClick={onBackHome}
          aria-label="Impactra home"
          className="cursor-pointer shrink-0"
        >
          <img
            alt="Impactra"
            src="/images/logo-header.png"
            width={374}
            height={91}
            className="h-9 w-auto sm:h-11"
          />
        </button>

        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-primary transition-colors hover:text-flame"
        >
          <span aria-hidden="true">←</span>
          <span>Home</span>
        </button>
      </header>

      {/* Main Split Layout */}
      <main className="relative z-10 mx-auto grid max-w-6xl items-start gap-10 px-5 pb-16 pt-6 sm:px-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14 lg:pt-10">
        {/* Left Story / Image Column */}
        <section className="max-w-lg">
          <span className="eyebrow">
            {isWhatsappStep
              ? "You're all set"
              : isReceiptStep
                ? 'Receipt upload'
                : isPaymentStep
                  ? 'Secure payment'
                  : isSignup
                    ? 'Create your account'
                    : 'Welcome back'}
          </span>

          <h1 className="mt-5 font-display text-4xl font-black leading-[1.06] tracking-tight text-primary sm:text-[3.25rem]">
            {isWhatsappStep
              ? 'Join our WhatsApp group.'
              : isReceiptStep
                ? 'Upload your payment receipt.'
                : isPaymentStep
                  ? 'Pay your Verification Pass.'
                  : isSignup
                    ? 'Start your Impactra journey.'
                    : 'Welcome back to Impactra.'}
          </h1>

          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            {isWhatsappStep
              ? 'Your receipt has been uploaded safely. Tap the button to enter the official Impactra WhatsApp group.'
              : isReceiptStep
                ? 'Attach a screenshot or PDF of your bank transfer receipt to unlock the Impactra WhatsApp group link.'
                : isPaymentStep
                  ? 'Send the exact amount to the account number shown, then upload your receipt to join our WhatsApp group.'
                  : isSignup
                    ? 'Fill in your details, choose your plan and your payment account number shows on the next page.'
                    : "Log in to finish today's tasks, check your wallet and withdraw to your bank."}
          </p>

          <ul className="mt-6 grid gap-2.5 text-sm font-semibold text-primary">
            {isWhatsappStep ? (
              <>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Receipt linked to your reference</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Instant WhatsApp group access</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Dashboard opens once payment confirms</span>
                </li>
              </>
            ) : isReceiptStep ? (
              <>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>PNG, JPG, WEBP or PDF (max 5 MB)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Stored securely for verification</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>WhatsApp group opens right after upload</span>
                </li>
              </>
            ) : isPaymentStep ? (
              <>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>One-time bank transfer account number</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Tap &ldquo;I have paid&rdquo; and wait on this page</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Your dashboard will load automatically</span>
                </li>
              </>
            ) : isSignup ? (
              <>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Two plans: Magnate and Tycoon</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>No email confirmation needed</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Your dashboard opens automatically once ready</span>
                </li>
              </>
            ) : (
              <>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Daily food post and streak rewards</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Withdraw to your Nigerian bank</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircleIcon />
                  <span>Your ambassador link in one tap</span>
                </li>
              </>
            )}
          </ul>

          {/* Rounded Photo Card with Scrim */}
          <div className="relative mt-8 overflow-hidden rounded-[1.75rem] border border-border bg-primary shadow-soft">
            <img
              src={isPaymentStep || !isSignup ? '/images/hero-member.webp' : '/images/earn-meal.webp'}
              alt={
                isPaymentStep || !isSignup
                  ? 'An Impactra member working from her phone'
                  : 'A member taking a photo of her meal'
              }
              className="aspect-[4/3.6] w-full object-cover object-center"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#062c4f]/90 via-[#062c4f]/40 to-transparent px-5 pb-4 pt-12">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white">
                Igniting Potential · Transforming Lives
              </p>
            </div>
          </div>
        </section>

        {/* Right Form Card (Exact White Sticker Frame) */}
        <section className="rounded-[1.85rem] border-2 border-primary bg-white p-6 shadow-[5px_5px_0_0_var(--primary)] sm:p-9 lg:min-h-[640px]">
          {isPaymentStep && virtualAccount && paymentStep === 'whatsapp' ? (
            /* Step 3: Receipt Uploaded -> Join WhatsApp Group */
            <div className="grid gap-5">
              <div className="flex flex-col items-start gap-3">
                <span className="grid size-14 place-items-center rounded-2xl bg-[#effaf1] border-2 border-leaf text-leaf">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <h2 className="font-display text-2xl font-black text-primary sm:text-[1.9rem]">
                    Receipt uploaded!
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Thank you, {virtualAccount.firstName}. Tap below to join the Impactra WhatsApp group.
                  </p>
                </div>
              </div>

              {uploadedReceipt && (
                <div className="grid gap-2 rounded-2xl border border-input bg-[#fff3cf] p-4 text-xs text-primary">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Receipt file</span>
                    <span className="truncate font-bold">{uploadedReceipt.fileName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Plan</span>
                    <span className="font-bold">
                      {virtualAccount.planName} · ₦{virtualAccount.amountNaira.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Reference</span>
                    <span className="font-mono font-bold">{uploadedReceipt.reference}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Payment status</span>
                    <span
                      className={`font-extrabold ${
                        verifiedSession ? 'text-leaf' : 'text-primary'
                      }`}
                    >
                      {verifiedSession ? 'Payment confirmed' : 'Pending bank confirmation'}
                    </span>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border-2 border-flame bg-background px-4 py-3 text-xs font-bold text-flame"
                >
                  {error}
                </div>
              )}

              {statusNote && (
                <div className="rounded-xl border-2 border-sun bg-background px-4 py-3 text-xs font-bold text-primary">
                  {statusNote}
                </div>
              )}

              {whatsappGroupUrl ? (
                <a
                  href={whatsappGroupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-14 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#16a34a] px-6 text-sm font-extrabold text-white shadow-[0_4px_0_0_#0b6a28] transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2Zm5.78 13.97c-.24.68-1.41 1.3-1.94 1.38-.5.07-1.13.1-1.82-.12-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-2.99 0-1.42.74-2.12 1.01-2.41.26-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.14.07.14.12.31.02.5-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.35 1.46.29.15.46.12.63-.07.17-.2.72-.84.91-1.13.2-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.15.48.22.55.34.08.12.08.7-.16 1.38Z" />
                  </svg>
                  <span>Join WhatsApp Group</span>
                  <ArrowRightIcon />
                </a>
              ) : (
                <div className="rounded-2xl border-2 border-sun bg-background px-4 py-4 text-xs leading-relaxed text-primary">
                  <p className="font-extrabold">WhatsApp group link not set yet</p>
                  <p className="mt-1">
                    Add your official invite link as{' '}
                    <code className="font-mono font-bold">WHATSAPP_GROUP_URL</code> in{' '}
                    <strong>Settings → Secrets</strong> (for example:{' '}
                    <code className="font-mono">https://chat.whatsapp.com/...</code>) so members go straight into the group after uploading their receipt.
                  </p>
                </div>
              )}

              {(verifiedSession || memberSession) ? (
                <button
                  type="button"
                  onClick={() => {
                    const active = verifiedSession || memberSession!;
                    onAuthenticated(active.token, active.member);
                  }}
                  className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-primary bg-white px-5 text-sm font-bold text-primary transition-colors hover:bg-[#fff3cf]"
                >
                  <span>Open my dashboard</span>
                  <ArrowRightIcon />
                </button>
              ) : (
                <div className="grid gap-3">
                  <button
                    type="button"
                    disabled={checkingPayment}
                    onClick={() => handleManualVerify(false)}
                    className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-xl border-2 border-primary bg-white px-4 text-xs font-bold text-primary transition-colors hover:bg-[#fff3cf] disabled:opacity-60"
                  >
                    {checkingPayment ? 'Checking payment...' : 'Check payment status'}
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 text-xs font-bold text-primary">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStatusNote(null);
                    setPaymentStep('receipt');
                  }}
                  className="cursor-pointer hover:text-flame hover:underline"
                >
                  ← Replace receipt
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetPaymentFlow();
                    onBackHome();
                  }}
                  className="cursor-pointer hover:text-flame hover:underline"
                >
                  Back to home
                </button>
              </div>
            </div>
          ) : isPaymentStep && virtualAccount && paymentStep === 'receipt' ? (
            /* Step 2: Upload Payment Receipt */
            <form onSubmit={handleReceiptSubmit} className="grid gap-4">
              <div>
                <h2 className="font-display text-2xl font-black text-primary sm:text-[1.9rem]">
                  Upload receipt, {virtualAccount.firstName}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Upload your bank transfer receipt to unlock the WhatsApp group link.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-primary px-4 py-3 text-white">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-sun">
                    {virtualAccount.planName}
                  </p>
                  <p className="font-display text-xl font-black tabular-nums">
                    ₦{virtualAccount.amountNaira.toLocaleString()}
                  </p>
                </div>
                <div className="text-right">
                  <span
                    className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
                      verifiedSession ? 'bg-leaf text-white' : 'bg-sun text-primary'
                    }`}
                  >
                    {verifiedSession ? 'Payment Confirmed' : 'Transfer Sent'}
                  </span>
                  <p className="mt-1 font-mono text-[10px] text-footer-foreground">
                    Ref: {virtualAccount.reference}
                  </p>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border-2 border-flame bg-background px-4 py-3 text-xs font-bold text-flame"
                >
                  {error}
                </div>
              )}

              {statusNote && (
                <div className="rounded-xl border-2 border-sun bg-background px-4 py-3 text-xs font-bold text-primary">
                  {statusNote}
                </div>
              )}

              {/* Drag-and-drop / File Picker Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  handleSelectReceiptFile(dropped);
                }}
                className={`relative rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                  dragOver
                    ? 'border-leaf bg-[#effaf1]'
                    : receiptFile
                      ? 'border-leaf bg-[#effaf1]'
                      : 'border-primary/45 bg-[#fff3cf]'
                }`}
              >
                <input
                  id="receipt-file-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => handleSelectReceiptFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />

                {receiptFile ? (
                  <div className="grid gap-3">
                    {receiptPreviewUrl ? (
                      <img
                        src={receiptPreviewUrl}
                        alt="Selected payment receipt preview"
                        className="mx-auto max-h-52 w-auto rounded-xl border border-input object-contain bg-white"
                      />
                    ) : (
                      <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-white border border-input text-primary font-display font-black text-sm">
                        PDF
                      </div>
                    )}
                    <div className="text-xs text-primary">
                      <p className="truncate font-extrabold">{receiptFile.name}</p>
                      <p className="mt-0.5 text-muted-foreground">{formatFileSize(receiptFile.size)}</p>
                    </div>
                    <label
                      htmlFor="receipt-file-input"
                      className="mx-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary bg-white px-3 py-1.5 text-xs font-bold text-primary hover:bg-[#fff3cf]"
                    >
                      Change file
                    </label>
                  </div>
                ) : (
                  <label htmlFor="receipt-file-input" className="block cursor-pointer py-3">
                    <span className="mx-auto grid size-12 place-items-center rounded-full bg-white text-primary shadow-sm">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path
                          d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className="mt-3 block text-sm font-extrabold text-primary">
                      Tap to upload payment receipt
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      PNG, JPG, WEBP or PDF · Maximum 5 MB
                    </span>
                  </label>
                )}
              </div>

              <div>
                <label htmlFor="receipt-sender-note" className="mb-1.5 block text-xs font-bold text-primary">
                  Sender name / transfer note (optional)
                </label>
                <input
                  id="receipt-sender-note"
                  type="text"
                  maxLength={120}
                  value={senderNote}
                  onChange={(e) => setSenderNote(e.target.value)}
                  placeholder="Account name you transferred from"
                  className="h-11 w-full rounded-xl border border-input bg-white px-4 text-sm text-primary placeholder:text-muted-foreground/70 outline-none transition-colors focus:border-primary"
                />
              </div>

              <button
                type="submit"
                disabled={uploadingReceipt || !receiptFile}
                className="inline-flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{uploadingReceipt ? 'Uploading receipt...' : 'Upload receipt & join WhatsApp'}</span>
                {!uploadingReceipt && <ArrowRightIcon />}
              </button>

              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheckIcon />
                <span>Your receipt is stored privately and only linked to your payment reference.</span>
              </p>

              <div className="flex items-center justify-between pt-2 text-xs font-bold text-primary">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setPaymentStep('pay');
                  }}
                  className="cursor-pointer hover:text-flame hover:underline"
                >
                  ← Back to account details
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetPaymentFlow();
                    onBackHome();
                  }}
                  className="cursor-pointer hover:text-flame hover:underline"
                >
                  Log out
                </button>
              </div>
            </form>
          ) : isPaymentStep && virtualAccount ? (
            /* Step 1: Exact Payment Page with Movantra Pay virtual account */
            <div className="grid gap-4">
              <div>
                <h2 className="font-display text-2xl font-black text-primary sm:text-[1.9rem]">
                  Hello {virtualAccount.firstName}, make your transfer
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">Your plan</p>
              </div>

              {/* Plan Switcher Row */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={switchingPlan || awaitingApproval || Boolean(verifiedSession)}
                  onClick={() => handleSwitchPendingPlan('magnate')}
                  className={`cursor-pointer rounded-2xl px-4 py-3 text-left transition-all disabled:opacity-70 ${
                    virtualAccount.plan === 'magnate'
                      ? 'bg-leaf text-white'
                      : 'border border-input bg-[#fff3cf] text-primary hover:border-primary'
                  }`}
                >
                  <span className="block text-[11px] font-extrabold uppercase tracking-wide">
                    MAGNATE
                  </span>
                  <span className="mt-0.5 block font-display text-base font-black tabular-nums">
                    ₦9,500
                  </span>
                </button>
                <button
                  type="button"
                  disabled={switchingPlan || awaitingApproval || Boolean(verifiedSession)}
                  onClick={() => handleSwitchPendingPlan('tycoon')}
                  className={`cursor-pointer rounded-2xl px-4 py-3 text-left transition-all disabled:opacity-70 ${
                    virtualAccount.plan === 'tycoon'
                      ? 'bg-leaf text-white'
                      : 'border border-input bg-[#fff3cf] text-primary hover:border-primary'
                  }`}
                >
                  <span className="block text-[11px] font-extrabold uppercase tracking-wide">
                    TYCOON
                  </span>
                  <span className="mt-0.5 block font-display text-base font-black tabular-nums">
                    ₦16,500
                  </span>
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border-2 border-flame bg-background px-4 py-3 text-xs font-bold text-flame"
                >
                  {error}
                </div>
              )}

              {statusNote && (
                <div className="rounded-xl border-2 border-sun bg-background px-4 py-3 text-xs font-bold text-primary">
                  {statusNote}
                </div>
              )}

              {/* Royal Blue PAY EXACTLY Card */}
              <div className="rounded-2xl bg-primary px-5 py-4 text-white">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-sun">
                  Pay exactly
                </p>
                <p className="mt-1 font-display text-4xl font-black leading-none tabular-nums">
                  ₦{virtualAccount.amountNaira.toLocaleString()}
                </p>
                <p className="mt-1.5 text-xs font-medium text-footer-foreground">
                  {virtualAccount.planName} Verification Pass
                </p>
              </div>

              {/* Stacked Soft Cream Bank Detail Boxes */}
              <div className="grid gap-2.5">
                <div className="rounded-2xl border border-input bg-[#fff3cf] px-4 py-3">
                  <p className="text-[11px] font-medium text-muted-foreground">Bank</p>
                  <p className="text-base font-extrabold text-primary">{virtualAccount.bankName}</p>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-2xl border border-input bg-[#fff3cf] px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-muted-foreground">Account number</p>
                    <p className="font-display text-2xl font-black tracking-[0.08em] text-primary tabular-nums sm:text-[1.7rem]">
                      {virtualAccount.accountNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAccount}
                    aria-label="Copy account number"
                    title={copiedAccount ? 'Copied!' : 'Copy account number'}
                    className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-leaf text-white transition-all hover:brightness-105 active:scale-95"
                  >
                    {copiedAccount ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : (
                      <CopyIcon />
                    )}
                  </button>
                </div>

                <div className="rounded-2xl border border-input bg-[#fff3cf] px-4 py-3">
                  <p className="text-[11px] font-medium text-muted-foreground">Account name</p>
                  <p className="text-sm font-extrabold uppercase text-primary">
                    {virtualAccount.accountName}
                  </p>
                </div>
              </div>

              {/* Countdown Bar */}
              <div className="flex items-center gap-2 rounded-xl bg-[#fff3cf] px-4 py-2.5 text-xs font-bold text-primary">
                <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
                  <circle cx="12" cy="13" r="8" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M12 9v4l2.5 1.5M9.5 2.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <span className="tabular-nums">
                  Closes in {formatCountdown(msLeft)}. Pay before the time runs out.
                </span>
              </div>

              {/* Waiting Indicator */}
              <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                <span
                  aria-hidden="true"
                  className="inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-leaf/25 border-t-leaf"
                />
                <span>
                  {awaitingApproval
                    ? 'Loading... Please wait on this page.'
                    : 'Waiting for your payment. After transferring, tap “I have paid” and stay on this page.'}
                </span>
              </div>

              {/* Primary Confirm Button */}
              <button
                type="button"
                onClick={() => handleManualVerify(true)}
                disabled={checkingPayment || awaitingApproval}
                className="inline-flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-75"
              >
                {checkingPayment || awaitingApproval ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-white/40 border-t-white"
                    />
                    <span>Loading...</span>
                  </>
                ) : (
                  <>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>I have paid</span>
                  </>
                )}
              </button>

              {/* Payment Trust Footer */}
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheckIcon />
                <span>Secure bank transfer. Impactra never sees your card or PIN.</span>
              </p>

              {/* Bottom Utility Links (no dashboard bypass before admin approval) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-bold text-primary">
                <button
                  type="button"
                  onClick={onBackHome}
                  className="cursor-pointer hover:text-flame hover:underline"
                >
                  Back to home
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetPaymentFlow();
                    onBackHome();
                  }}
                  className="cursor-pointer hover:text-flame hover:underline"
                >
                  Log out
                </button>
              </div>
            </div>
          ) : isSignup ? (
            /* Exact Sign Up Form */
            <div>
              <h2 className="font-display text-2xl font-black text-primary sm:text-[1.9rem]">
                Create your account
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => onSwitchMode('login')}
                  className="cursor-pointer font-bold text-gold hover:underline"
                >
                  Log in
                </button>
              </p>

              {!movantraConfigured && (
                <div className="mt-4 rounded-xl border-2 border-sun bg-background px-4 py-3 text-xs leading-relaxed text-primary">
                  <strong>Payment setup needed:</strong> Add your payment provider secret key in{' '}
                  <strong>Vercel Environment Variables</strong> to generate bank transfer virtual accounts.
                </div>
              )}

              {statusNote && memberSession && (
                <div
                  role="status"
                  className="mt-4 space-y-3 rounded-xl border-2 border-sun bg-[#fff3cf] px-4 py-3 text-xs leading-relaxed text-primary"
                >
                  <p className="font-bold text-primary">{statusNote}</p>
                  <p className="text-muted-foreground">
                    Please check back shortly while we finish setting up your account.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onSwitchMode('login')}
                      className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-primary bg-white px-4 text-xs font-bold text-primary hover:bg-[#fff3cf]"
                    >
                      Go to Log in
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border-2 border-flame bg-background px-4 py-3 text-xs font-bold text-flame"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSignup} className="mt-6 grid gap-4">
                <div>
                  <label htmlFor="su-fullname" className="mb-1.5 block text-sm font-bold text-primary">
                    Full name
                  </label>
                  <input
                    id="su-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="h-12 w-full rounded-xl border border-input bg-white px-4 text-sm text-primary placeholder:text-muted-foreground/70 outline-none transition-colors focus:border-primary"
                  />
                </div>

                <div>
                  <label htmlFor="su-username" className="mb-1.5 block text-sm font-bold text-primary">
                    Username
                  </label>
                  <input
                    id="su-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Choose a username"
                    className="h-12 w-full rounded-xl border border-input bg-white px-4 text-sm text-primary placeholder:text-muted-foreground/70 outline-none transition-colors focus:border-primary"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="su-email" className="mb-1.5 block text-sm font-bold text-primary">
                      Email address
                    </label>
                    <input
                      id="su-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@email.com"
                      className="h-12 w-full rounded-xl border border-input bg-white px-4 text-sm text-primary placeholder:text-muted-foreground/70 outline-none transition-colors focus:border-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="su-phone" className="mb-1.5 block text-sm font-bold text-primary">
                      Phone number
                    </label>
                    <input
                      id="su-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+234 800 000 0000"
                      className="h-12 w-full rounded-xl border border-input bg-white px-4 text-sm text-primary placeholder:text-muted-foreground/70 outline-none transition-colors focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="su-password" className="mb-1.5 block text-sm font-bold text-primary">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="su-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="4 digits or more"
                      className="h-12 w-full rounded-xl border border-input bg-white px-4 pr-11 text-sm text-primary placeholder:text-muted-foreground/70 outline-none transition-colors focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-3 flex cursor-pointer items-center text-muted-foreground hover:text-primary"
                    >
                      <EyeIcon visible={showPassword} />
                    </button>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-bold text-primary">Choose package</p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPlan('magnate')}
                      className={`relative cursor-pointer rounded-2xl p-4 text-left transition-all ${
                        plan === 'magnate'
                          ? 'border-2 border-gold bg-[#effaf1] shadow-[0_3px_0_0_#0b6a28]'
                          : 'border border-input bg-[#fff3cf] hover:border-primary'
                      }`}
                    >
                      <span
                        className={`absolute right-3 top-3 grid size-5 place-items-center rounded-full ${
                          plan === 'magnate'
                            ? 'bg-gold text-white'
                            : 'border border-input bg-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        {plan === 'magnate' && (
                          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                            <path d="M2.5 6.2 4.8 8.5 9.5 3.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </span>
                      <span className="block text-[11px] font-medium text-muted-foreground">
                        Verification Pass
                      </span>
                      <span
                        className={`mt-1 block font-display text-lg font-black tracking-tight ${
                          plan === 'magnate' ? 'text-flame' : 'text-primary'
                        }`}
                      >
                        MAGNATE
                      </span>
                      <span className="mt-0.5 block font-display text-base font-black text-primary tabular-nums">
                        ₦9,500
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPlan('tycoon')}
                      className={`relative cursor-pointer rounded-2xl p-4 text-left transition-all ${
                        plan === 'tycoon'
                          ? 'border-2 border-gold bg-[#effaf1] shadow-[0_3px_0_0_#0b6a28]'
                          : 'border border-input bg-[#fff3cf] hover:border-primary'
                      }`}
                    >
                      <span
                        className={`absolute right-3 top-3 grid size-5 place-items-center rounded-full ${
                          plan === 'tycoon'
                            ? 'bg-gold text-white'
                            : 'border border-input bg-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        {plan === 'tycoon' && (
                          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                            <path d="M2.5 6.2 4.8 8.5 9.5 3.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </span>
                      <span className="block text-[11px] font-medium text-muted-foreground">
                        Verification Pass
                      </span>
                      <span
                        className={`mt-1 block font-display text-lg font-black tracking-tight ${
                          plan === 'tycoon' ? 'text-flame' : 'text-primary'
                        }`}
                      >
                        TYCOON
                      </span>
                      <span className="mt-0.5 block font-display text-base font-black text-primary tabular-nums">
                        ₦16,500
                      </span>
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 inline-flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Generating account number...' : 'Continue to payment'}
                  {!submitting && <ArrowRightIcon />}
                </button>
              </form>
            </div>
          ) : (
            /* Exact Log In Form */
            <div>
              <h2 className="font-display text-2xl font-black text-primary sm:text-[1.9rem]">
                Log in to Impactra
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                New here?{' '}
                <button
                  type="button"
                  onClick={() => onSwitchMode('signup')}
                  className="cursor-pointer font-bold text-gold hover:underline"
                >
                  Create an account
                </button>
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border-2 border-flame bg-background px-4 py-3 text-xs font-bold text-flame"
                >
                  {error}
                </div>
              )}

              {needsFirstRunSetup && (
                <div className="mt-4 rounded-xl border-2 border-sun bg-[#fff3cf] px-4 py-3.5 text-xs leading-relaxed text-primary">
                  <p className="font-extrabold">First-time setup required</p>
                  <p className="mt-1">
                    No owner login has been saved yet. Create your username and password once — this notice disappears permanently right after setup.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenFirstRunSetup}
                    className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-bold text-white hover:brightness-110"
                  >
                    <span>Set up owner account</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              )}

              <form onSubmit={handleLogin} className="mt-6 grid gap-4">
                <div>
                  <label htmlFor="li-email" className="mb-1.5 block text-sm font-bold text-primary">
                    Username, Email, or Phone
                  </label>
                  <input
                    id="li-email"
                    type="text"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter username, email, or phone"
                    className="h-12 w-full rounded-xl border border-input bg-white px-4 text-sm text-primary placeholder:text-muted-foreground/70 outline-none transition-colors focus:border-primary"
                  />
                </div>

                <div>
                  <label htmlFor="li-password" className="mb-1.5 block text-sm font-bold text-primary">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="li-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Your passcode"
                      className="h-12 w-full rounded-xl border border-input bg-white px-4 pr-11 text-sm text-primary placeholder:text-muted-foreground/70 outline-none transition-colors focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-3 flex cursor-pointer items-center text-muted-foreground hover:text-primary"
                    >
                      <EyeIcon visible={showPassword} />
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 inline-flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Logging in...' : 'Log in'}
                  {!submitting && <ArrowRightIcon />}
                </button>
              </form>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
