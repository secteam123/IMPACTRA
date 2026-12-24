import { useCallback, useEffect, useState } from 'react';
import { AdminPage } from './components/AdminPage';
import { AuthPages } from './components/AuthPages';
import { DashboardView } from './components/DashboardView';
import { LandingPage } from './components/LandingPage';
import type { MemberProfile, PlanId } from './types/impactra';

type AppView = 'home' | 'signup' | 'login' | 'dashboard' | 'admin';

export default function App() {
  const [view, setView] = useState<AppView>(() =>
    window.location.hash === '#admin' ? 'admin' : 'home',
  );
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('tycoon');

  // Session bearer tokens held strictly in memory (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [paystackConfigured, setPaystackConfigured] = useState(true);
  const [busy, setBusy] = useState(false);
  const [verifyBanner, setVerifyBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#admin') {
        setView('admin');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    fetch('/api/config/status')
      .then((res) => res.json())
      .then((data: { paystackConfigured?: boolean }) => {
        if (typeof data.paystackConfigured === 'boolean') {
          setPaystackConfigured(data.paystackConfigured);
        }
      })
      .catch(() => {
        // Keep UI usable
      });
  }, []);

  // Verify Paystack return callback reference if present in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('paystack_ref') || params.get('reference');
    if (!ref) return;

    setBusy(true);
    fetch(`/api/paystack/verify/${encodeURIComponent(ref)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          verified?: boolean;
          token?: string;
          member?: MemberProfile;
          message?: string;
        };
        if (res.ok && data.verified && data.token && data.member) {
          setToken(data.token);
          setMember(data.member);
          setView('dashboard');
          setVerifyBanner({
            kind: 'ok',
            text: `Payment confirmed. Welcome to Impactra ${data.member.planName}.`,
          });
        } else {
          setVerifyBanner({
            kind: 'err',
            text: data.message || 'Payment could not be verified yet.',
          });
        }
      })
      .catch(() => {
        setVerifyBanner({
          kind: 'err',
          text: 'Unable to verify Paystack payment right now.',
        });
      })
      .finally(() => {
        setBusy(false);
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      });
  }, []);

  const handleOpenJoin = (plan: PlanId = 'tycoon') => {
    setSelectedPlan(plan);
    setView('signup');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenLogin = () => {
    setView('login');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleBackHome = () => {
    if (window.location.hash === '#admin') {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    setView('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleAuthenticated = (newToken: string, profile: MemberProfile) => {
    setAdminToken(null);
    setToken(newToken);
    setMember(profile);
    setView('dashboard');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleAdminAuthenticated = useCallback((newAdminToken: string) => {
    setToken(null);
    setMember(null);
    setAdminToken(newAdminToken);
    setView('admin');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleRedirectLogin = useCallback(() => {
    if (window.location.hash === '#admin') {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    setView('login');
  }, []);

  const handleLogout = async () => {
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setToken(null);
    setMember(null);
    setView('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <>
      {verifyBanner && (
        <div
          role="status"
          className={`fixed bottom-4 left-1/2 z-[150] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-xs font-bold shadow-brand ${
            verifyBanner.kind === 'ok'
              ? 'border-leaf bg-gold-soft text-primary'
              : 'border-flame bg-white text-flame'
          }`}
        >
          <span>{verifyBanner.text}</span>
          <button
            type="button"
            onClick={() => setVerifyBanner(null)}
            className="cursor-pointer rounded-lg px-2 py-1 text-primary hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            Close
          </button>
        </div>
      )}

      {view === 'admin' ? (
        <AdminPage
          adminToken={adminToken}
          onAdminTokenChange={setAdminToken}
          onBackHome={handleBackHome}
          onRedirectLogin={handleRedirectLogin}
          onSetBusy={setBusy}
        />
      ) : view === 'dashboard' && member && token ? (
        <DashboardView
          member={member}
          token={token}
          onMemberUpdated={setMember}
          onBackHome={handleBackHome}
          onLogout={handleLogout}
        />
      ) : view === 'signup' || view === 'login' ? (
        <AuthPages
          mode={view}
          initialPlan={selectedPlan}
          paystackConfigured={paystackConfigured}
          onSwitchMode={(next) => {
            setView(next);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          onBackHome={handleBackHome}
          onAuthenticated={handleAuthenticated}
          onAdminAuthenticated={handleAdminAuthenticated}
          onOpenFirstRunSetup={() => {
            setView('admin');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          onSetBusy={setBusy}
        />
      ) : (
        <LandingPage
          onOpenJoin={handleOpenJoin}
          onOpenLogin={handleOpenLogin}
          isAuthenticated={Boolean(member && token)}
          onOpenDashboard={() => {
            setView('dashboard');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      )}

      {/* Branded Action Loader matching original HTML */}
      <div className={`action-loader${busy ? ' is-on' : ''}`} aria-hidden={!busy}>
        <div className="action-loader-badge">
          <svg className="action-loader-ring" viewBox="0 0 64 64" aria-hidden="true">
            <circle className="action-loader-track" cx="32" cy="32" r="28" />
            <circle className="action-loader-arc" cx="32" cy="32" r="28" />
          </svg>
          <img alt="" width={28} height={28} className="action-loader-logo" src="/images/loader-mark.png" />
        </div>
      </div>
    </>
  );
}
