import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { SiteNav, SiteRoute } from './components/SiteNav';
import { SiteFooter } from './components/SiteFooter';
import { HomeDispatchView } from './views/HomeDispatchView';
import { GlobeObservatoryView } from './views/GlobeObservatoryView';
import { ScientificPapersView } from './views/ScientificPapersView';
import { McpPortalView } from './views/McpPortalView';
import { SensorsAlphaView } from './views/SensorsAlphaView';
import {
  EMBEDDED_BENCHMARKS,
  EMBEDDED_DISPATCH,
  EMBEDDED_GLOBAL_STATE,
  EMBEDDED_HABITABILITY,
  EMBEDDED_PAPERS,
} from './data/embeddedData';
import { auth, signInWithGooglePopup, signOutUser } from './firebase';
import { trackSiteEvent } from './utils/telemetry';
import {
  BenchmarkData,
  GlobalState,
  HabitabilityIndex,
  PaperDocument,
  QuarterlyDispatch,
} from './types';

const GITHUB_REPO_URL = 'https://github.com/irvinowens/gaia-tipping-observatory';

function pathToRoute(pathname: string): SiteRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/globe' || clean === '/earth' || clean === '/3d') return 'globe';
  if (clean === '/papers' || clean === '/research') return 'papers';
  if (clean === '/mcp' || clean === '/api-portal' || clean === '/developers') return 'mcp';
  if (clean === '/sensors' || clean === '/hardware' || clean === '/field-sensors') return 'sensors';
  return 'dispatch';
}

function routeToPath(route: SiteRoute): string {
  switch (route) {
    case 'globe':
      return '/globe';
    case 'papers':
      return '/papers';
    case 'mcp':
      return '/mcp';
    case 'sensors':
      return '/sensors';
    default:
      return '/';
  }
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<SiteRoute>(() =>
    typeof window !== 'undefined' ? pathToRoute(window.location.pathname) : 'dispatch'
  );

  const [globalState, setGlobalState] = useState<GlobalState>(EMBEDDED_GLOBAL_STATE);
  const [benchmarks, setBenchmarks] = useState<BenchmarkData>(EMBEDDED_BENCHMARKS);
  const [habitability, setHabitability] = useState<HabitabilityIndex>(EMBEDDED_HABITABILITY);
  const [dispatch, setDispatch] = useState<QuarterlyDispatch>(EMBEDDED_DISPATCH);
  const [papers, setPapers] = useState<PaperDocument[]>(EMBEDDED_PAPERS);

  const [user, setUser] = useState<User | null>(null);
  const [authFallbackUrl, setAuthFallbackUrl] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Toggle Editorial Daylight vs Orbital Night body lock cleanly & record anonymous route view
  useEffect(() => {
    if (route === 'globe') {
      document.body.classList.add('mode-orbital');
    } else {
      document.body.classList.remove('mode-orbital');
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    trackSiteEvent('page_view', route, undefined, typeof document !== 'undefined' ? document.referrer : '');
  }, [route]);

  // Browser back/forward navigation support
  useEffect(() => {
    const onPop = () => setRoute(pathToRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (next: SiteRoute) => {
    setRoute(next);
    if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
      const target = routeToPath(next);
      if (window.location.pathname !== target) {
        window.history.pushState({}, '', target);
      }
    }
  };

  // Fetch live data from Cloud Run API when available (falling back seamlessly to embedded snapshot)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [stRes, bmRes, habRes, dispRes, papRes] = await Promise.all([
          fetch('/api/global-state'),
          fetch('/api/benchmarks'),
          fetch('/api/habitability'),
          fetch('/api/dispatch'),
          fetch('/api/papers'),
        ]);
        if (!active) return;
        if (stRes.ok) setGlobalState(await stRes.json());
        if (bmRes.ok) setBenchmarks(await bmRes.json());
        if (habRes.ok) setHabitability(await habRes.json());
        if (dispRes.ok) setDispatch(await dispRes.json());
        if (papRes.ok) {
          const pj = await papRes.json();
          if (Array.isArray(pj?.papers) && pj.papers.length > 0) setPapers(pj.papers);
        }
      } catch {
        // Offline / standalone fallback already initialized
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        setAuthError(null);
        setAuthFallbackUrl(null);
      }
    });
  }, []);

  const ensureSignedIn = async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    setAuthError(null);
    const res = await signInWithGooglePopup();
    if (res.fallbackUrl) setAuthFallbackUrl(res.fallbackUrl);
    if (res.error) setAuthError(res.error);
    return res.user;
  };

  const handleSignIn = async () => {
    setAuthFallbackUrl(null);
    setAuthError(null);
    await ensureSignedIn();
  };

  const handleSignOut = async () => {
    setAuthError(null);
    await signOutUser();
  };

  return (
    <>
      <SiteNav
        route={route}
        onNavigate={navigate}
        habitabilityPct={habitability.headline_probability_pct}
        quarterLabel={habitability.quarter_label}
        user={user}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        githubUrl={GITHUB_REPO_URL}
      />

      {route === 'dispatch' && (
        <HomeDispatchView
          globalState={globalState}
          habitability={habitability}
          dispatch={dispatch}
          onNavigate={navigate}
          githubUrl={GITHUB_REPO_URL}
        />
      )}

      {route === 'globe' && (
        <GlobeObservatoryView
          globalState={globalState}
          benchmarks={benchmarks}
          user={user}
          onEnsureSignedIn={ensureSignedIn}
          authFallbackUrl={authFallbackUrl}
          authError={authError}
        />
      )}

      {route === 'papers' && (
        <ScientificPapersView papers={papers} githubUrl={GITHUB_REPO_URL} />
      )}

      {route === 'mcp' && (
        <McpPortalView
          globalState={globalState}
          benchmarks={benchmarks}
          habitability={habitability}
          githubUrl={GITHUB_REPO_URL}
        />
      )}

      {route === 'sensors' && <SensorsAlphaView githubUrl={GITHUB_REPO_URL} />}

      {route !== 'globe' && (
        <SiteFooter
          globalState={globalState}
          habitability={habitability}
          githubUrl={GITHUB_REPO_URL}
        />
      )}
    </>
  );
};
