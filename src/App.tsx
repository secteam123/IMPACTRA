import { useCallback, useEffect, useState } from 'react';
import { AdminPage } from './components/AdminPage';
import { AuthPages } from './components/AuthPages';
import { AwaitingApprovalView } from './components/AwaitingApprovalView';
import { DashboardView } from './components/DashboardView';
import { LandingPage } from './components/LandingPage';
import { API, ROUTES } from './config/routes';
import type { MemberProfile, PlanId } from './types/impactra';

type AppView = 'home' | 'signup' | 'login' | 'dashboard' | 'admin';

function resolveViewFromLocation(): AppView {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (hash === ROUTES.sections.adminHash || path === ROUTES.admin || path === ROUTES.adminLogin) {
    return 'admin';
  }
  if (path === ROUTES.signup) return 'signup';
  if (path === ROUTES.login) return 'login';
  if (path === ROUTES.dashboard) return 'dashboard';
  return 'home';
}

function viewToPath(view: AppView): string {
  if (view === 'admin') return ROUTES.admin;
  if (view === 'signup') return ROUTES.signup;
  if (view === 'login') return ROUTES.login;
  if (view === 'dashboard') return ROUTES.dashboard;
  return ROUTES.home;
}

export default function App() {
  const [view, setView] = useState<AppView>(() => resolveViewFromLocation());
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('tycoon');

  // Bearer tokens kept in memory alongside server-set HttpOnly cookies for refresh persistence on Vercel
  const [token, setToken] = useState<string | null>(null);
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminCookieAuthed, setAdminCookieAuthed] = useState(false);
  const [movantraConfigured, setMovantraConfigured] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showPendingLoading, setShowPendingLoading] = useState(false);
  const [verifyBanner, setVerifyBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const navigate = useCallback((next: AppView, replace = false) => {
    setShowPendingLoading(false);
    setView(next);
    const targetPath = viewToPath(next);
    if (window.location.pathname !== targetPath || (next !== 'admin' && window.location.hash === ROUTES.sections.adminHash)) {
      if (replace) {
        window.history.replaceState({}, document.title, targetPath);
      } else {
        window.history.pushState({}, document.title, targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      setShowPendingLoading(false);
      setView(resolveViewFromLocation());
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  // Load config readiness + restore existing HttpOnly cookie sessions across page refreshes
  useEffect(() => {
    fetch(API.configStatus, { credentials: 'include', cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { movantraConfigured?: boolean }) => {
        if (typeof data.movantraConfigured === 'boolean') {
          setMovantraConfigured(data.movantraConfigured);
        }
      })
      .catch(() => {
        // Keep UI usable
      });

    // Restore admin cookie session if present
    fetch(API.adminStatus, { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authenticated?: boolean } | null) => {
        if (data?.authenticated) {
          setAdminCookieAuthed(true);
          setAdminToken((prev) => prev || 'cookie');
        }
      })
      .catch(() => {});

    // Restore member cookie session if present
    fetch(API.me, { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { member?: MemberProfile } | null) => {
        if (data?.member) {
          setMember(data.member);
          setToken((prev) => prev || 'cookie');
        }
      })
      .catch(() => {});
  }, []);

  // Verify Movantra Pay return callback reference if present in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('movantra_ref') || params.get('reference') || params.get('tx_ref');
    if (!ref) return;

    setBusy(true);
    fetch(API.movantraVerify(ref), { credentials: 'include', cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json()) as {
          verified?: boolean;
          token?: string;
          member?: MemberProfile;
          message?: string;
        };
        if (res.ok && data.verified && data.member) {
          setToken(data.token || 'cookie');
          setMember(data.member);
          if (data.member.status === 'active') {
            navigate('dashboard', true);
            setVerifyBanner({
              kind: 'ok',
              text: `Payment confirmed. Welcome to Impactra ${data.member.planName}.`,
            });
          } else {
            navigate('login', true);
            setVerifyBanner({
              kind: 'ok',
              text: 'Loading your account, please wait...',
            });
          }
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
          text: 'Unable to verify payment right now.',
        });
      })
      .finally(() => {
        setBusy(false);
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      });
  }, [navigate]);

  const handleOpenJoin = (plan: PlanId = 'tycoon') => {
    setSelectedPlan(plan);
    navigate('signup');
  };

  const handleOpenLogin = () => {
    navigate('login');
  };

  const handleBackHome = () => {
    navigate('home');
  };

  const handleAuthenticated = useCallback(
    (newToken: string, profile: MemberProfile) => {
      setAdminToken(null);
      setAdminCookieAuthed(false);
      setToken(newToken || 'cookie');
      setMember(profile);
      if (profile.status === 'active') {
        setShowPendingLoading(false);
        navigate('dashboard');
      } else {
        setView('login');
        if (window.location.pathname !== ROUTES.login) {
          window.history.replaceState({}, document.title, ROUTES.login);
        }
        setShowPendingLoading(true);
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [navigate],
  );

  const handleAdminAuthenticated = useCallback(
    (newAdminToken: string) => {
      setToken(null);
      setMember(null);
      setAdminCookieAuthed(true);
      setAdminToken(newAdminToken || 'cookie');
      navigate('admin');
    },
    [navigate],
  );

  const handleRedirectLogin = useCallback(() => {
    navigate('login', true);
  }, [navigate]);

  const handleLogout = async () => {
    fetch(API.authLogout, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: token && token !== 'cookie' ? { Authorization: `Bearer ${token}` } : undefined,
    }).catch(() => {});
    setToken(null);
    setMember(null);
    setShowPendingLoading(false);
    setAdminToken(null);
    setAdminCookieAuthed(false);
    setVerifyBanner(null);
    navigate('home');
  };

  const isAdminSession = Boolean(adminToken || adminCookieAuthed);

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
          adminToken={isAdminSession ? adminToken || 'cookie' : null}
          onAdminTokenChange={(next) => {
            setAdminToken(next);
            setAdminCookieAuthed(Boolean(next));
          }}
          onBackHome={handleBackHome}
          onRedirectLogin={handleRedirectLogin}
          onSetBusy={setBusy}
        />
      ) : view === 'dashboard' && member && token && member.status === 'active' ? (
        <DashboardView
          member={member}
          token={token}
          onMemberUpdated={setMember}
          onBackHome={handleBackHome}
          onLogout={handleLogout}
        />
      ) : showPendingLoading && member && token && member.status !== 'active' ? (
        <AwaitingApprovalView
          member={member}
          token={token}
          onApproved={(approvedMember) => {
            setShowPendingLoading(false);
            setMember(approvedMember);
            navigate('dashboard', true);
          }}
          onBackHome={handleBackHome}
          onLogout={handleLogout}
        />
      ) : view === 'dashboard' ? (
        <AuthPages
          mode="login"
          initialPlan={selectedPlan}
          movantraConfigured={movantraConfigured}
          onSwitchMode={(next) => navigate(next)}
          onBackHome={handleBackHome}
          onAuthenticated={handleAuthenticated}
          onAdminAuthenticated={handleAdminAuthenticated}
          onOpenFirstRunSetup={() => navigate('admin')}
          onSetBusy={setBusy}
        />
      ) : view === 'signup' || view === 'login' ? (
        <AuthPages
          mode={view}
          initialPlan={selectedPlan}
          movantraConfigured={movantraConfigured}
          onSwitchMode={(next) => navigate(next)}
          onBackHome={handleBackHome}
          onAuthenticated={handleAuthenticated}
          onAdminAuthenticated={handleAdminAuthenticated}
          onOpenFirstRunSetup={() => navigate('admin')}
          onSetBusy={setBusy}
        />
      ) : (
        <LandingPage
          onOpenJoin={handleOpenJoin}
          onOpenLogin={handleOpenLogin}
          isAuthenticated={Boolean(member && token && member.status === 'active')}
          onOpenDashboard={() => navigate('dashboard')}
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
