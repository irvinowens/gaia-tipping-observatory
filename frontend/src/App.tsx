import React, { Suspense, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { SiteNav, SiteRoute } from './components/SiteNav';
import { SiteFooter } from './components/SiteFooter';
import { RouteLoadingFallback } from './components/RouteLoadingFallback';
import { HomeDispatchView } from './views/HomeDispatchView';
import {
  EMBEDDED_BENCHMARKS_LIGHT,
  EMBEDDED_DISPATCH_LIGHT,
  EMBEDDED_GLOBAL_STATE_LIGHT,
  EMBEDDED_HABITABILITY_LIGHT,
} from './data/embeddedLightData';
import { auth, signInWithGooglePopup, signOutUser } from './firebase';
import { trackSiteEvent } from './utils/telemetry';
import {
  BenchmarkData,
  GlobalState,
  HabitabilityIndex,
  PaperDocument,
  QuarterlyDispatch,
} from './types';

const GlobeObservatoryView = React.lazy(() =>
  import('./views/GlobeObservatoryView').then((m) => ({ default: m.GlobeObservatoryView }))
);
const ScientificPapersView = React.lazy(() =>
  import('./views/ScientificPapersView').then((m) => ({ default: m.ScientificPapersView }))
);
const McpPortalView = React.lazy(() =>
  import('./views/McpPortalView').then((m) => ({ default: m.McpPortalView }))
);
const SensorsAlphaView = React.lazy(() =>
  import('./views/SensorsAlphaView').then((m) => ({ default: m.SensorsAlphaView }))
);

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

  const [globalState, setGlobalState] = useState<GlobalState>(EMBEDDED_GLOBAL_STATE_LIGHT);
  const [benchmarks, setBenchmarks] = useState<BenchmarkData>(EMBEDDED_BENCHMARKS_LIGHT);
  const [habitability, setHabitability] = useState<HabitabilityIndex>(EMBEDDED_HABITABILITY_LIGHT);
  const [dispatch, setDispatch] = useState<QuarterlyDispatch>(EMBEDDED_DISPATCH_LIGHT);
  const [papers, setPapers] = useState<PaperDocument[]>([]);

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

  // Fetch small live editorial endpoints immediately without blocking on full 3D dispersion grids
  useEffect(() => {
    let active = true;
    const loadLight = async () => {
      try {
        const [bmRes, habRes, dispRes] = await Promise.all([
          fetch('/api/benchmarks'),
          fetch('/api/habitability'),
          fetch('/api/dispatch'),
        ]);
        if (!active) return;
        if (bmRes.ok) setBenchmarks(await bmRes.json());
        if (habRes.ok) setHabitability(await habRes.json());
        if (dispRes.ok) setDispatch(await dispRes.json());
      } catch {
        // Lightweight embedded snapshot already initialized
      }
    };
    loadLight();
    return () => {
      active = false;
    };
  }, []);

  // Fetch full global state (including 3D dispersion grids) when entering /globe or /mcp, falling back lazily offline
  useEffect(() => {
    if (route !== 'globe' && route !== 'mcp') return;
    const hasDispersion = globalState.elements.some((el) => Boolean(el.dispersion));
    if (hasDispersion) return;
    let active = true;
    (async () => {
      try {
        const stRes = await fetch('/api/global-state');
        if (active && stRes.ok) {
          setGlobalState(await stRes.json());
          return;
        }
      } catch {
        // Fall through to lazy offline snapshot
      }
      try {
        const mod = await import('./data/embeddedData');
        if (active) setGlobalState(mod.EMBEDDED_GLOBAL_STATE);
      } catch {
        // Ignore if unavailable
      }
    })();
    return () => {
      active = false;
    };
  }, [route, globalState.elements]);

  // Fetch papers only when visiting /papers, falling back lazily to embedded papers offline
  useEffect(() => {
    if (route !== 'papers' || papers.length > 0) return;
    let active = true;
    (async () => {
      try {
        const papRes = await fetch('/api/papers');
        if (active && papRes.ok) {
          const pj = await papRes.json();
          if (Array.isArray(pj?.papers) && pj.papers.length > 0) {
            setPapers(pj.papers);
            return;
          }
        }
      } catch {
        // Fall through to lazy offline snapshot
      }
      try {
        const mod = await import('./data/embeddedData');
        if (active && mod.EMBEDDED_PAPERS.length > 0) setPapers(mod.EMBEDDED_PAPERS);
      } catch {
        // Ignore if unavailable
      }
    })();
    return () => {
      active = false;
    };
  }, [route, papers.length]);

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

      <Suspense fallback={<RouteLoadingFallback route={route} />}>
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
      </Suspense>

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
