import { useCallback, useEffect, useState } from 'react';
import { API } from '../config/routes';
import type { MemberProfile } from '../types/impactra';

interface AwaitingApprovalViewProps {
  member: MemberProfile;
  token: string;
  onApproved: (member: MemberProfile) => void;
  onBackHome: () => void;
  onLogout: () => void;
}

export function AwaitingApprovalView({
  member,
  token,
  onApproved,
  onBackHome,
  onLogout,
}: AwaitingApprovalViewProps) {
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    'Loading your account, please wait...',
  );

  const checkApproval = useCallback(
    async (manual = false) => {
      if (manual) setChecking(true);
      try {
        const headers: HeadersInit = {};
        if (token && token !== 'cookie') {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(API.me, {
          credentials: 'include',
          cache: 'no-store',
          headers,
        });
        if (res.status === 401) {
          onLogout();
          return;
        }
        if (!res.ok) {
          if (manual) {
            setStatusMessage('Still loading. Please wait a moment...');
          }
          return;
        }
        const data = (await res.json()) as { member?: MemberProfile };
        if (data.member?.status === 'active') {
          onApproved(data.member);
          return;
        }
        if (manual) {
          setStatusMessage('Still loading. Please wait on this page...');
        }
      } catch {
        if (manual) {
          setStatusMessage('Loading... Please wait a moment.');
        }
      } finally {
        if (manual) setChecking(false);
      }
    },
    [token, onApproved, onLogout],
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      checkApproval(false);
    }, 4000);
    return () => window.clearInterval(id);
  }, [checkApproval]);

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-36 -left-32 size-[28rem] rounded-full bg-[#f6ae1b]/30"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-28 top-[36%] size-[20rem] rounded-full bg-[#1ea83f]/22"
      />

      <header className="relative z-10 mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
        <button
          type="button"
          onClick={onBackHome}
          aria-label="Impactra home"
          className="shrink-0 cursor-pointer"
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

      <main className="relative z-10 mx-auto flex max-w-xl flex-col items-center px-5 pb-16 pt-8 sm:px-8 lg:pt-14">
        <section className="w-full rounded-[1.85rem] border-2 border-primary bg-white p-7 text-center shadow-[6px_6px_0_0_var(--primary)] sm:p-9">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full border-2 border-leaf/30 bg-[#effaf1]">
            <span
              aria-hidden="true"
              className="inline-block size-9 animate-spin rounded-full border-4 border-leaf/25 border-t-leaf"
            />
          </div>

          <p className="mt-5 text-[11px] font-extrabold uppercase tracking-wider text-leaf">
            Loading
          </p>
          <h1 className="mt-2 font-display text-2xl font-black text-primary sm:text-[1.9rem]">
            Please wait...
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Hello <strong className="text-primary">{member.fullName}</strong>. We are loading your account. Please stay on this page.
          </p>

          <div
            role="status"
            className="mt-6 flex items-center justify-center gap-2 rounded-xl border border-leaf/40 bg-[#effaf1] px-4 py-3 text-xs font-bold text-primary"
          >
            <span
              aria-hidden="true"
              className="inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-leaf/30 border-t-leaf"
            />
            <span>{statusMessage}</span>
          </div>

          <button
            type="button"
            disabled={checking}
            onClick={() => checkApproval(true)}
            className="mt-5 inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold gold-sheen text-gold-foreground shadow-gold transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {checking ? 'Loading...' : 'Refresh'}
          </button>

          <div className="mt-5 flex items-center justify-between gap-3 text-xs font-bold text-primary">
            <button
              type="button"
              onClick={onBackHome}
              className="cursor-pointer hover:text-flame hover:underline"
            >
              Back to home
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="cursor-pointer hover:text-flame hover:underline"
            >
              Log out
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
