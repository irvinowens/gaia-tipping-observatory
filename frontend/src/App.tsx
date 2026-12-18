import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Copy,
  Flame,
  Globe,
  Layers,
  LogIn,
  LogOut,
  Pause,
  Play,
  ShieldCheck,
  Terminal,
  Trash2,
  Wind,
} from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { EarthGlobe, GlobeLayerMode } from './components/EarthGlobe';
import { QuarterlyPMFChart, ResilienceTraceChart, TemperatureImpactChart } from './components/Charts';
import { EMBEDDED_BENCHMARKS, EMBEDDED_GLOBAL_STATE } from './data/embeddedData';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGooglePopup,
  signOutUser,
} from './firebase';
import { AlertItem, BenchmarkData, DispersionData, GlobalState, TippingElement } from './types';

type DrawerTab = 'inspect' | 'alerts' | 'systems' | 'validation';

interface UserSubscription {
  id: string;
  label: string;
  webhookUrl?: string;
  minTier: 'WATCH' | 'ADVISORY' | 'WARNING' | 'CRITICAL';
  minCertainty: number;
  createdAt: string;
}

interface UserSavedSimulation {
  id: string;
  title: string;
  elementId: string;
  gas: 'CO2' | 'CH4' | 'N2O';
  multiplier: number;
  dT25yrC: number;
  dTArctic25yrC: number;
  createdAt: string;
}

export const App: React.FC = () => {
  const [globalState, setGlobalState] = useState<GlobalState>(EMBEDDED_GLOBAL_STATE);
  const [benchmarks, setBenchmarks] = useState<BenchmarkData>(EMBEDDED_BENCHMARKS);

  const [user, setUser] = useState<User | null>(null);
  const [authFallbackUrl, setAuthFallbackUrl] = useState<string | null>(null);
  const [subscriptions, setSubscriptions] = useState<UserSubscription[]>([]);
  const [savedSims, setSavedSims] = useState<UserSavedSimulation[]>([]);

  const [selectedId, setSelectedId] = useState<string>(
    EMBEDDED_GLOBAL_STATE.alerts[0]?.element_id || EMBEDDED_GLOBAL_STATE.elements[0]?.id || ''
  );
  const [activeTab, setActiveTab] = useState<DrawerTab>('inspect');
  const [layerMode, setLayerMode] = useState<GlobeLayerMode>('risk');
  const [autoRotate, setAutoRotate] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [forecastQuarterIdx, setForecastQuarterIdx] = useState(19);
  const [dispersionDayIdx, setDispersionDayIdx] = useState(3);
  const [impactYearIdx, setImpactYearIdx] = useState(24);
  const [isPlaying, setIsPlaying] = useState(false);

  const [customDispersion, setCustomDispersion] = useState<DispersionData | null>(null);
  const [notifStatus, setNotifStatus] = useState<string>('');
  const [webhookInput, setWebhookInput] = useState<string>('');
  const [subTier, setSubTier] = useState<'WARNING' | 'CRITICAL' | 'ADVISORY'>('WARNING');
  const [subMessage, setSubMessage] = useState<string>('');
  const [copiedMcp, setCopiedMcp] = useState(false);

  // Load live state & benchmarks from backend API
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [stRes, bmRes] = await Promise.all([
          fetch('/api/global-state'),
          fetch('/api/benchmarks'),
        ]);
        if (stRes.ok && active) setGlobalState(await stRes.json());
        if (bmRes.ok && active) setBenchmarks(await bmRes.json());
      } catch {
        // Standalone / offline fallback
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Auth state & scoped realtime Firestore listeners (strictly gated on signed-in user)
  useEffect(() => {
    let unsubSubs: Unsubscribe | null = null;
    let unsubSims: Unsubscribe | null = null;

    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setUser(u);
      unsubSubs?.();
      unsubSims?.();
      unsubSubs = null;
      unsubSims = null;

      if (!u) {
        setSubscriptions([]);
        setSavedSims([]);
        return;
      }

      const qSubs = query(collection(db, 'alert_subscriptions'), where('ownerId', '==', u.uid));
      unsubSubs = onSnapshot(
        qSubs,
        (snap) => {
          setSubscriptions(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserSubscription, 'id'>) }))
          );
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'alert_subscriptions');
          } catch {
            setSubMessage('Unable to load alert subscriptions.');
          }
        }
      );

      const qSims = query(collection(db, 'saved_simulations'), where('ownerId', '==', u.uid));
      unsubSims = onSnapshot(
        qSims,
        (snap) => {
          setSavedSims(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserSavedSimulation, 'id'>) }))
          );
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'saved_simulations');
          } catch {
            setNotifStatus('Unable to load saved scenarios.');
          }
        }
      );
    });

    return () => {
      unsubAuth();
      unsubSubs?.();
      unsubSims?.();
    };
  }, []);

  const selectedElement: TippingElement = useMemo(() => {
    return globalState.elements.find((e) => e.id === selectedId) || globalState.elements[0];
  }, [globalState, selectedId]);

  const activeDispersion = customDispersion || selectedElement?.dispersion || null;

  useEffect(() => {
    if (!isPlaying) return;
    const ms = layerMode === 'dispersion' || layerMode === 'dual' ? 900 : 180;
    const timer = window.setInterval(() => {
      if (layerMode === 'risk') {
        setForecastQuarterIdx((i) => (i + 1) % 100);
      } else if (layerMode === 'dispersion' || layerMode === 'dual') {
        const maxSnap = activeDispersion?.snapshots.length || 8;
        setDispersionDayIdx((i) => (i + 1) % maxSnap);
        if (layerMode === 'dual') setImpactYearIdx((y) => (y + 3) % 50);
      } else {
        setImpactYearIdx((y) => (y + 1) % 50);
      }
    }, ms);
    return () => window.clearInterval(timer);
  }, [isPlaying, layerMode, activeDispersion]);

  const ensureSignedIn = async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGooglePopup();
    if (res.fallbackUrl) setAuthFallbackUrl(res.fallbackUrl);
    if (res.error) setNotifStatus(res.error);
    return res.user;
  };

  const handleSignInClick = async () => {
    setAuthFallbackUrl(null);
    const u = await ensureSignedIn();
    if (u) setNotifStatus(`Signed in as ${u.displayName || u.email}`);
  };

  const handleSignOutClick = async () => {
    await signOutUser();
    setNotifStatus('Signed out.');
  };

  const handleSelectElement = (id: string) => {
    setSelectedId(id);
    setCustomDispersion(null);
    setActiveTab('inspect');
    setMobileDrawerOpen(true);
  };

  const handleLaunchAlertSimulation = (alert: AlertItem) => {
    setSelectedId(alert.element_id);
    setCustomDispersion(null);
    setLayerMode('dual');
    setDispersionDayIdx(0);
    setImpactYearIdx(9);
    setIsPlaying(true);
    setAutoRotate(false);
    setActiveTab('inspect');
    setMobileDrawerOpen(true);
  };

  const handleSaveCurrentScenario = async () => {
    const activeUser = await ensureSignedIn();
    if (!activeUser || !selectedElement) return;
    try {
      await addDoc(collection(db, 'saved_simulations'), {
        ownerId: activeUser.uid,
        title: `${selectedElement.short_name} (${selectedElement.forecast.expected_tipping_quarter})`,
        elementId: selectedElement.id,
        gas: selectedElement.primary_gas,
        multiplier: 1.0,
        dT25yrC: selectedElement.climate_impact.summary.dT_25yr_C,
        dTArctic25yrC: selectedElement.climate_impact.summary.dT_arctic_25yr_C,
        createdAt: new Date().toISOString(),
      });
      setNotifStatus(`Saved scenario for ${selectedElement.short_name}.`);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'saved_simulations');
      } catch {
        setNotifStatus('Could not save scenario.');
      }
    }
  };

  const handleDeleteSavedSim = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'saved_simulations', id));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `saved_simulations/${id}`);
      } catch {
        setNotifStatus('Could not delete scenario.');
      }
    }
  };

  const handleSubscribeWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = webhookInput.trim();
    if (cleanUrl && !/^https?:\/\/.+/.test(cleanUrl)) {
      setSubMessage('Webhook URL must start with http:// or https://');
      return;
    }
    const activeUser = await ensureSignedIn();
    if (!activeUser) return;
    try {
      await addDoc(collection(db, 'alert_subscriptions'), {
        ownerId: activeUser.uid,
        label: cleanUrl ? `Webhook (${subTier}+)` : `Watchlist (${subTier}+)`,
        webhookUrl: cleanUrl,
        minTier: subTier,
        minCertainty: subTier === 'CRITICAL' ? 0.65 : 0.45,
        elementIds: [selectedElement.id],
        createdAt: new Date().toISOString(),
      });
      setWebhookInput('');
      setSubMessage('Alert subscription saved.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'alert_subscriptions');
      } catch {
        setSubMessage('Failed to save alert subscription.');
      }
    }
  };

  const handleDeleteSub = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'alert_subscriptions', id));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `alert_subscriptions/${id}`);
      } catch {
        setSubMessage('Could not remove subscription.');
      }
    }
  };

  const handleEnableBrowserAlerts = async () => {
    if (!('Notification' in window)) {
      setNotifStatus('Browser notifications not supported on this device.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        const top = globalState.alerts[0];
        if (top) {
          new Notification(`GAIA ${top.tier} Alert: ${top.element_name}`, {
            body: `Expected tipping: ${top.expected_tipping_quarter} | +${top.dT_25yr_C.toFixed(3)}°C global (+${top.dT_arctic_25yr_C.toFixed(3)}°C Arctic)`,
          });
        }
        setNotifStatus('Push notifications enabled for CRITICAL & WARNING tipping alerts.');
      } else {
        setNotifStatus('Notification permission declined by browser.');
      }
    } catch {
      setNotifStatus('Push notifications require a top-level browser tab.');
    }
  };

  const mcpOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const mcpUrl = `${mcpOrigin}/mcp`;
  const mcpConfigJson = JSON.stringify(
    { mcpServers: { 'gaia-tipping-observatory': { url: mcpUrl } } },
    null,
    2
  );

  const handleCopyMcp = async () => {
    try {
      await navigator.clipboard.writeText(mcpConfigJson);
      setCopiedMcp(true);
      setTimeout(() => setCopiedMcp(false), 2000);
    } catch {
      setSubMessage('Copy the MCP URL manually from the box below.');
    }
  };

  const currentQuarterLabel =
    selectedElement?.forecast.quarterly_forecast.quarters[forecastQuarterIdx] || '2031-Q4';
  const currentDispSnap =
    activeDispersion?.snapshots[Math.min(dispersionDayIdx, (activeDispersion?.snapshots.length || 1) - 1)] || null;
  const currentImpactYear = selectedElement?.climate_impact.horizons_yr[impactYearIdx] || 25;
  const currentGlobalDT = selectedElement?.climate_impact.delta_T_global_C[impactYearIdx] || 0;
  const currentArcticDT = selectedElement?.climate_impact.delta_T_arctic_C[impactYearIdx] || 0;

  return (
    <div className="gaia-shell">
      <EarthGlobe
        globalState={globalState}
        selectedId={selectedElement?.id || null}
        onSelectElement={handleSelectElement}
        layerMode={layerMode}
        forecastQuarterIdx={forecastQuarterIdx}
        dispersionDayIdx={dispersionDayIdx}
        impactYearIdx={impactYearIdx}
        activeDispersion={activeDispersion}
        autoRotate={autoRotate}
      />

      <header className="top-bar">
        <div className="brand-strip">
          <div className="brand-mark" aria-hidden="true" />
          <div>
            <div className="brand-title">GAIA Tipping Observatory</div>
            <div className="brand-sub">
              GAIA-HSMC Multi-GHG &bull; NOAA GML &bull; NASA POWER &bull; IPCC AR6
            </div>
          </div>
        </div>

        <div className="global-metrics-strip" aria-label="Live Global Atmospheric Baselines">
          <div className="metric-chip">
            <span className="metric-label">Global CO₂ ({globalState.manifest.latest_co2_gl_quarter})</span>
            <span className="metric-val">{globalState.manifest.latest_co2_gl_ppm.toFixed(1)} ppm</span>
          </div>
          <div className="metric-chip">
            <span className="metric-label">Global CH₄</span>
            <span className="metric-val">{globalState.manifest.latest_ch4_gl_ppb.toFixed(0)} ppb</span>
          </div>
          <div className="metric-chip">
            <span className="metric-label">Global N₂O</span>
            <span className="metric-val">{globalState.manifest.latest_n2o_gl_ppb.toFixed(1)} ppb</span>
          </div>
          <div className="metric-chip">
            <span className="metric-label">Warming ({globalState.manifest.latest_global_dT_quarter})</span>
            <span className="metric-val" style={{ color: '#fdba74' }}>
              +{globalState.manifest.latest_global_dT_pi_C.toFixed(2)} °C
            </span>
          </div>
        </div>

        <div className="top-actions">
          <button
            id="btn-alerts-tab"
            className={`icon-btn ${activeTab === 'alerts' && mobileDrawerOpen ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('alerts');
              setMobileDrawerOpen(true);
            }}
          >
            <Bell size={14} />
            <span>Alerts</span>
            <span className="alert-count-badge">{globalState.alerts.length}</span>
          </button>

          {user ? (
            <button
              id="btn-sign-out"
              className="icon-btn"
              onClick={handleSignOutClick}
              title={`Signed in as ${user.email || user.displayName}`}
            >
              <LogOut size={14} />
              <span className="hide-mobile">Sign out</span>
            </button>
          ) : (
            <button id="btn-sign-in" className="icon-btn" onClick={handleSignInClick}>
              <LogIn size={14} />
              <span className="hide-mobile">Sign in with Google</span>
            </button>
          )}

          <button
            id="btn-mobile-sheet"
            className="icon-btn mobile-sheet-toggle"
            onClick={() => setMobileDrawerOpen((o) => !o)}
          >
            {mobileDrawerOpen ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
            <span>{mobileDrawerOpen ? 'Globe' : 'Details'}</span>
          </button>
        </div>
      </header>

      <aside className="layer-dock" aria-label="3D Globe Layers">
        <div className="dock-heading">3D Atmospheric Layers</div>
        <button
          id="layer-risk"
          className={`layer-btn ${layerMode === 'risk' ? 'selected' : ''}`}
          onClick={() => setLayerMode('risk')}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Globe size={14} /> Tipping Risk Map
          </span>
        </button>
        <button
          id="layer-dispersion"
          className={`layer-btn ${layerMode === 'dispersion' ? 'selected' : ''}`}
          onClick={() => {
            setLayerMode('dispersion');
            setAutoRotate(false);
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Wind size={14} /> 3D Gas Dispersion
          </span>
        </button>
        <button
          id="layer-temperature"
          className={`layer-btn ${layerMode === 'temperature' ? 'selected' : ''}`}
          onClick={() => setLayerMode('temperature')}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Flame size={14} /> Temperature ΔT
          </span>
        </button>
        <button
          id="layer-dual"
          className={`layer-btn ${layerMode === 'dual' ? 'selected' : ''}`}
          onClick={() => {
            setLayerMode('dual');
            setAutoRotate(false);
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Layers size={14} /> Plume + ΔT Overlay
          </span>
        </button>

        <div className="divider-line" />
        <button
          id="btn-toggle-rotate"
          className={`layer-btn ${autoRotate ? 'selected' : ''}`}
          onClick={() => setAutoRotate((r) => !r)}
        >
          <span>Auto-Rotate Globe</span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>{autoRotate ? 'ON' : 'OFF'}</span>
        </button>

        <div className="legend-wrap">
          <div className="divider-line" />
          <div className="dock-heading">
            {layerMode === 'risk'
              ? 'Cumulative Tip Prob.'
              : layerMode === 'dispersion'
              ? `${selectedElement?.primary_gas} Plume Density`
              : 'Local Warming ΔT (°C)'}
          </div>
          <div
            className="legend-bar"
            style={{
              background:
                layerMode === 'dispersion' && selectedElement?.primary_gas === 'CH4'
                  ? 'linear-gradient(90deg, #0ea5e9, #38d5c1, #f97316, #fef08a)'
                  : layerMode === 'dispersion' && selectedElement?.primary_gas === 'N2O'
                  ? 'linear-gradient(90deg, #10b981, #84cc16, #facc15)'
                  : 'linear-gradient(90deg, #0c4a6e, #ea580c, #ef4444, #fef08a)',
            }}
          />
          <div className="legend-labels">
            <span>{layerMode === 'risk' ? '0%' : layerMode === 'dispersion' ? 'Low' : '+0.6°'}</span>
            <span>{layerMode === 'risk' ? '50%' : layerMode === 'dispersion' ? 'Mid' : '+2.8°'}</span>
            <span>{layerMode === 'risk' ? '100%' : layerMode === 'dispersion' ? 'Peak' : '+5.4°'}</span>
          </div>
        </div>
      </aside>

      <aside className={`inspector-drawer ${mobileDrawerOpen ? '' : 'mobile-collapsed'}`}>
        <div className="drawer-tabs" role="tablist">
          <button
            className={`drawer-tab ${activeTab === 'inspect' ? 'active' : ''}`}
            onClick={() => setActiveTab('inspect')}
          >
            Inspector
          </button>
          <button
            className={`drawer-tab ${activeTab === 'alerts' ? 'active' : ''}`}
            onClick={() => setActiveTab('alerts')}
          >
            Alerts &amp; MCP
          </button>
          <button
            className={`drawer-tab ${activeTab === 'systems' ? 'active' : ''}`}
            onClick={() => setActiveTab('systems')}
          >
            All ({globalState.elements.length})
          </button>
          <button
            className={`drawer-tab ${activeTab === 'validation' ? 'active' : ''}`}
            onClick={() => setActiveTab('validation')}
          >
            Proof
          </button>
        </div>

        <div className="drawer-body">
          {notifStatus && (
            <div style={{ fontSize: 11.5, color: '#7dd3fc', padding: '6px 9px', background: 'rgba(14,165,233,0.12)', borderRadius: 6 }}>
              {notifStatus}
              {authFallbackUrl && (
                <div style={{ marginTop: 4 }}>
                  <a
                    href={authFallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#fdba74', textDecoration: 'underline', fontWeight: 600 }}
                  >
                    Open in Browser to Sign In
                  </a>
                </div>
              )}
            </div>
          )}

          {activeTab === 'inspect' && selectedElement && (
            <>
              <div className="section-block">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <h1 style={{ fontSize: 15.5, fontWeight: 600, letterSpacing: '-0.015em', marginBottom: 2 }}>
                      {selectedElement.name}
                    </h1>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      {selectedElement.region} &bull; {selectedElement.primary_gas} Primary &bull;{' '}
                      {selectedElement.primary_class}/{selectedElement.secondary_class}
                    </div>
                  </div>
                  <span className={`tier-tag tier-${selectedElement.forecast.alert_tier}`}>
                    {selectedElement.forecast.alert_tier}
                  </span>
                </div>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8 }}>
                  {selectedElement.mechanism_summary}
                </p>

                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    id="btn-simulate-dispersion"
                    className="primary-cta"
                    onClick={() => {
                      setLayerMode('dual');
                      setDispersionDayIdx(0);
                      setIsPlaying(true);
                      setAutoRotate(false);
                    }}
                  >
                    <Wind size={15} />
                    <span>Simulate 3D Plume &amp; ΔT</span>
                  </button>
                  <button
                    id="btn-save-scenario"
                    className="icon-btn"
                    style={{ padding: '8px 11px', flexShrink: 0 }}
                    onClick={handleSaveCurrentScenario}
                    title="Save this scenario to your account"
                  >
                    <Bookmark size={14} />
                  </button>
                </div>
              </div>

              <div className="section-block">
                <div className="section-title">
                  <span>Quarterly Bifurcation Forecast</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#7dd3fc' }}>
                    {selectedElement.recent_observations.n_total_quarters_assimilated}Q Assimilated
                  </span>
                </div>
                <div className="kpi-grid">
                  <div className="kpi-cell">
                    <div className="kpi-cell-label">Expected Tipping Quarter</div>
                    <div className="kpi-cell-value" style={{ color: '#fdba74' }}>
                      {selectedElement.forecast.expected_tipping_quarter}
                    </div>
                    <div className="kpi-cell-sub">
                      90% CI: {selectedElement.forecast.ci90_low} – {selectedElement.forecast.ci90_high}
                    </div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-cell-label">5-Yr / 10-Yr Probability</div>
                    <div className="kpi-cell-value">
                      {(selectedElement.forecast.prob_5yr * 100).toFixed(1)}% /{' '}
                      {(selectedElement.forecast.prob_10yr * 100).toFixed(1)}%
                    </div>
                    <div className="kpi-cell-sub">
                      Peak season: {selectedElement.peak_quarters.join(', ')}
                    </div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-cell-label">Restoring Rate λ / Margin</div>
                    <div className="kpi-cell-value">
                      {selectedElement.forecast.current_state.restoring_rate_lambda.toFixed(2)} yr⁻¹
                    </div>
                    <div className="kpi-cell-sub">
                      m_eff = {selectedElement.forecast.current_state.effective_margin_m.toFixed(2)} &bull; logBF{' '}
                      {selectedElement.forecast.log_bf10 >= 0 ? '+' : ''}
                      {selectedElement.forecast.log_bf10.toFixed(1)}
                    </div>
                  </div>
                  <div className="kpi-cell">
                    <div className="kpi-cell-label">Peak Post-Tip Release</div>
                    <div className="kpi-cell-value">
                      {selectedElement.peak_release.Gt_CO2e_yr.toFixed(2)} GtCO₂e/yr
                    </div>
                    <div className="kpi-cell-sub">
                      {selectedElement.peak_release.Gt_CO2_yr}Gt CO₂ &bull; {selectedElement.peak_release.Mt_CH4_yr}Mt CH₄ &bull;{' '}
                      {selectedElement.peak_release.Mt_N2O_yr}Mt N₂O
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 4 }}>
                    <span>Quarterly PMF (bars) &amp; Cumulative Risk (line)</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                      {currentQuarterLabel}:{' '}
                      {((selectedElement.forecast.quarterly_forecast.cdf[forecastQuarterIdx] || 0) * 100).toFixed(1)}%
                    </span>
                  </div>
                  <QuarterlyPMFChart
                    quarters={selectedElement.forecast.quarterly_forecast.quarters}
                    pmf={selectedElement.forecast.quarterly_forecast.pmf}
                    cdf={selectedElement.forecast.quarterly_forecast.cdf}
                    activeIdx={forecastQuarterIdx}
                  />
                </div>

                <div style={{ display: 'flex', gap: 10, marginTop: 8, fontSize: 11, color: 'var(--text-secondary)' }}>
                  <span>B-Fold: <b>{selectedElement.forecast.mechanism_attribution.B_fold_pct}%</b></span>
                  <span>R-Rate: <b>{selectedElement.forecast.mechanism_attribution.R_rate_pct}%</b></span>
                  <span>N-Noise: <b>{selectedElement.forecast.mechanism_attribution.N_noise_pct}%</b></span>
                </div>
              </div>

              <div className="section-block">
                <div className="section-title">
                  <span>Atmospheric Dispersion &amp; ΔT Impact</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#ef4444' }}>
                    +{currentGlobalDT.toFixed(3)}°C Global
                  </span>
                </div>

                {currentDispSnap && activeDispersion && (
                  <div className="kpi-grid" style={{ marginBottom: 8 }}>
                    <div className="kpi-cell">
                      <div className="kpi-cell-label">
                        Day +{currentDispSnap.day} Plume ({activeDispersion.gas})
                      </div>
                      <div className="kpi-cell-value">
                        +{currentDispSnap.peak_sfc.toFixed(2)} {activeDispersion.unit}
                      </div>
                      <div className="kpi-cell-sub">
                        NH {(currentDispSnap.nh_fraction * 100).toFixed(0)}% / SH{' '}
                        {(currentDispSnap.sh_fraction * 100).toFixed(0)}%
                      </div>
                    </div>
                    <div className="kpi-cell">
                      <div className="kpi-cell-label">Arctic Amplified (+{currentImpactYear}y)</div>
                      <div className="kpi-cell-value" style={{ color: '#fca5a5' }}>
                        +{currentArcticDT.toFixed(3)} °C
                      </div>
                      <div className="kpi-cell-sub">
                        Peak ERF +{selectedElement.climate_impact.summary.peak_dERF_Wm2.toFixed(3)} W/m²
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 4 }}>
                  <span>IPCC AR6 3-Layer EBM: Arctic (red) vs Global (blue)</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>
                    OH τ_CH₄ shift +{selectedElement.climate_impact.summary.ch4_lifetime_shift_pct}%
                  </span>
                </div>
                <TemperatureImpactChart impact={selectedElement.climate_impact} activeYearIdx={impactYearIdx} />
              </div>

              <div className="section-block">
                <div className="section-title">
                  <span>Observed Critical Slowing λ(t)</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#10b981' }}>
                    2D-OU γ={selectedElement.forecast.current_state.kalman_2d_ou_gamma.toFixed(2)}
                  </span>
                </div>
                <ResilienceTraceChart element={selectedElement} />
              </div>

              {savedSims.length > 0 && (
                <div className="section-block">
                  <div className="section-title">
                    <span>Your Saved Scenarios ({savedSims.length})</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {savedSims.map((s) => (
                      <div key={s.id} className="list-item" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div onClick={() => handleSelectElement(s.elementId)}>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>{s.title}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                            {s.gas} &bull; +{s.dT25yrC.toFixed(3)}°C global (+{s.dTArctic25yrC.toFixed(3)}°C Arctic)
                          </div>
                        </div>
                        <button
                          className="icon-btn"
                          style={{ padding: 5 }}
                          onClick={() => handleDeleteSavedSim(s.id)}
                          aria-label="Delete saved scenario"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'alerts' && (
            <>
              <div className="section-block">
                <div className="section-title">
                  <span>Active High-Certainty Alerts</span>
                  <button
                    className="icon-btn"
                    style={{ padding: '4px 8px', fontSize: 11 }}
                    onClick={handleEnableBrowserAlerts}
                  >
                    <Bell size={12} /> Enable Push
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {globalState.alerts.map((al) => (
                    <div
                      key={al.alert_id}
                      className={`list-item ${selectedId === al.element_id ? 'selected' : ''}`}
                      onClick={() => handleLaunchAlertSimulation(al)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontWeight: 600, fontSize: 12.5 }}>{al.element_name}</span>
                        <span className={`tier-tag tier-${al.tier}`}>{al.tier}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        Tip Window: <b style={{ color: 'var(--text-primary)' }}>{al.expected_tipping_quarter}</b>{' '}
                        ({al.ci90[0]} – {al.ci90[1]}) &bull; 5y: <b>{(al.prob_5yr * 100).toFixed(0)}%</b>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Release {al.peak_release_GtCO2e_yr.toFixed(2)} GtCO₂e/yr &rarr;{' '}
                        <span style={{ color: '#fca5a5' }}>
                          +{al.dT_25yr_C.toFixed(3)}°C global (+{al.dT_arctic_25yr_C.toFixed(3)}°C Arctic)
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: '#38bdf8', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Wind size={12} /> Click to inspect 3D gas dispersion &amp; temperature shift
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="section-block">
                <div className="section-title">
                  <span>Alert Subscriptions &amp; RSS</span>
                  <a
                    href="/api/alerts/rss"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#38bdf8', fontSize: 11, textDecoration: 'none' }}
                  >
                    RSS Feed ↗
                  </a>
                </div>
                <form onSubmit={handleSubscribeWebhook} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="url"
                      placeholder="Optional webhook URL (https://...)"
                      value={webhookInput}
                      onChange={(e) => setWebhookInput(e.target.value)}
                      style={{
                        flex: 1,
                        padding: '7px 9px',
                        borderRadius: 6,
                        border: '1px solid var(--border-strong)',
                        background: 'rgba(0,0,0,0.35)',
                        color: 'var(--text-primary)',
                        fontSize: 12,
                      }}
                    />
                    <select
                      value={subTier}
                      onChange={(e) => setSubTier(e.target.value as 'WARNING' | 'CRITICAL' | 'ADVISORY')}
                      style={{
                        padding: '7px 8px',
                        borderRadius: 6,
                        border: '1px solid var(--border-strong)',
                        background: 'rgba(0,0,0,0.55)',
                        color: 'var(--text-primary)',
                        fontSize: 11.5,
                      }}
                    >
                      <option value="CRITICAL">CRITICAL</option>
                      <option value="WARNING">WARNING+</option>
                      <option value="ADVISORY">ADVISORY+</option>
                    </select>
                  </div>
                  <button type="submit" className="primary-cta" style={{ padding: '8px 12px', fontSize: 12 }}>
                    {user ? 'Save Alert Subscription' : 'Sign in with Google to Subscribe'}
                  </button>
                </form>
                {subMessage && (
                  <div style={{ fontSize: 11, color: '#10b981', marginTop: 6 }}>{subMessage}</div>
                )}

                {subscriptions.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    {subscriptions.map((s) => (
                      <div key={s.id} className="list-item" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 11.5 }}>{s.label}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {s.webhookUrl || 'In-app watchlist'} &bull; {s.minTier}+
                          </div>
                        </div>
                        <button
                          className="icon-btn"
                          style={{ padding: 5 }}
                          onClick={() => handleDeleteSub(s.id)}
                          aria-label="Remove subscription"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Public AI / MCP Endpoint Section */}
              <div className="section-block">
                <div className="section-title">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Terminal size={13} color="#38bdf8" /> AI Model Interface (MCP)
                  </span>
                  <a
                    href="/.well-known/mcp.json"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#38bdf8', fontSize: 11, textDecoration: 'none' }}
                  >
                    Manifest ↗
                  </a>
                </div>
                <p style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  Connect any MCP-compatible AI assistant to query live tipping quarters, high-certainty alerts, and 3D dispersion simulations:
                </p>
                <div style={{ position: 'relative' }}>
                  <pre
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10.5,
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: 'rgba(0,0,0,0.45)',
                      border: '1px solid var(--border-hairline)',
                      overflowX: 'auto',
                      color: '#e2e8f0',
                    }}
                  >
                    {mcpConfigJson}
                  </pre>
                  <button
                    className="icon-btn"
                    style={{ position: 'absolute', top: 6, right: 6, padding: '4px 7px', fontSize: 10.5 }}
                    onClick={handleCopyMcp}
                  >
                    <Copy size={11} /> {copiedMcp ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTab === 'systems' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {globalState.elements.map((el) => (
                <div
                  key={el.id}
                  className={`list-item ${selectedId === el.id ? 'selected' : ''}`}
                  onClick={() => handleSelectElement(el.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, fontSize: 12.5 }}>{el.short_name}</span>
                    <span className={`tier-tag tier-${el.forecast.alert_tier}`}>
                      {el.forecast.expected_tipping_quarter}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-secondary)' }}>
                    <span>
                      {el.primary_gas} &bull; {el.vulnerable_pool_GtC.central} GtC pool
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>
                      5y: {(el.forecast.prob_5yr * 100).toFixed(0)}% | 10y:{' '}
                      {(el.forecast.prob_10yr * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'validation' && (
            <>
              <div className="section-block">
                <div className="section-title">
                  <span>Head-to-Head Model Benchmark</span>
                  <ShieldCheck size={14} color="#10b981" />
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>AUROC</th>
                      <th>Red FPR</th>
                      <th>R-Tip</th>
                      <th>Q-MAE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarks.leaderboard.map((row) => (
                      <tr key={row.model} className={row.model === 'GAIA_HSMC' ? 'highlight' : ''}>
                        <td>{row.model.replace('_', ' ')}</td>
                        <td>{row.auroc.toFixed(3)}</td>
                        <td>{row.colored_noise_fpr_pct.toFixed(0)}%</td>
                        <td>{row.r_tipping_recall_pct.toFixed(0)}%</td>
                        <td>{row.quarter_mae.toFixed(1)}Q</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="section-block">
                <div className="section-title">
                  <span>Online Self-Improvement Curve</span>
                  <Activity size={14} color="#38bdf8" />
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Quarters Assimilated</th>
                      <th>Tipping Quarter MAE</th>
                      <th>10y Brier</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarks.online_learning_curve.map((pt) => (
                      <tr key={pt.quarters_observed}>
                        <td>{pt.quarters_observed} quarters</td>
                        <td>{pt.quarter_mae !== null ? `${pt.quarter_mae.toFixed(1)} Q` : '—'}</td>
                        <td>{pt.brier_10yr !== null ? pt.brier_10yr.toFixed(4) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="section-block">
                <div className="section-title">
                  <span>IPCC AR6 Physics &amp; Chemistry Checks</span>
                  <span style={{ color: '#10b981', fontFamily: 'var(--font-mono)' }}>
                    {benchmarks.physics_verification.filter((c) => c.passed).length}/
                    {benchmarks.physics_verification.length} PASS
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {benchmarks.physics_verification.map((chk) => (
                    <div
                      key={chk.test}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 11,
                        padding: '6px 8px',
                        borderRadius: 6,
                        background: 'var(--surface-subtle)',
                      }}
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>{chk.test}</span>
                      <span style={{ fontFamily: 'var(--font-mono)', color: chk.passed ? '#10b981' : '#ef4444', textAlign: 'right' }}>
                        {String(chk.model_value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>

      <footer className="timeline-bar">
        <button
          id="btn-play-timeline"
          className="play-btn"
          onClick={() => setIsPlaying((p) => !p)}
          aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
        >
          {isPlaying ? <Pause size={15} /> : <Play size={15} />}
        </button>

        {layerMode === 'risk' && (
          <div className="scrubber-wrap">
            <div className="scrubber-meta">
              <span style={{ color: 'var(--text-secondary)' }}>
                Quarterly Tipping Horizon &bull; <b style={{ color: 'var(--text-primary)' }}>{currentQuarterLabel}</b>
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', color: '#7dd3fc' }}>
                {selectedElement?.short_name}:{' '}
                {((selectedElement?.forecast.quarterly_forecast.cdf[forecastQuarterIdx] || 0) * 100).toFixed(1)}% cum.
              </span>
            </div>
            <input
              id="slider-quarter"
              className="scrubber-range"
              type="range"
              min={0}
              max={99}
              value={forecastQuarterIdx}
              onChange={(e) => setForecastQuarterIdx(Number(e.target.value))}
            />
          </div>
        )}

        {(layerMode === 'dispersion' || layerMode === 'dual') && activeDispersion && (
          <div className="scrubber-wrap">
            <div className="scrubber-meta">
              <span style={{ color: 'var(--text-secondary)' }}>
                3D {activeDispersion.gas} Plume Dispersion &bull;{' '}
                <b style={{ color: 'var(--text-primary)' }}>Day +{currentDispSnap?.day || 3}</b>
                {layerMode === 'dual' && (
                  <>
                    {' '}
                    &bull; ΔT Horizon <b style={{ color: '#fca5a5' }}>+{currentImpactYear} yr</b>
                  </>
                )}
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', color: '#fdba74' }}>
                Peak +{currentDispSnap?.peak_sfc.toFixed(2)} {activeDispersion.unit} &bull; Global +
                {currentGlobalDT.toFixed(3)}°C
              </span>
            </div>
            <input
              id="slider-dispersion-day"
              className="scrubber-range"
              type="range"
              min={0}
              max={Math.max(0, activeDispersion.snapshots.length - 1)}
              value={dispersionDayIdx}
              onChange={(e) => setDispersionDayIdx(Number(e.target.value))}
            />
          </div>
        )}

        {layerMode === 'temperature' && (
          <div className="scrubber-wrap">
            <div className="scrubber-meta">
              <span style={{ color: 'var(--text-secondary)' }}>
                Post-Tipping Thermal Impact ({selectedElement?.short_name}) &bull;{' '}
                <b style={{ color: 'var(--text-primary)' }}>Year +{currentImpactYear}</b>
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', color: '#fca5a5' }}>
                Global +{currentGlobalDT.toFixed(3)}°C &bull; Arctic +{currentArcticDT.toFixed(3)}°C
              </span>
            </div>
            <input
              id="slider-impact-year"
              className="scrubber-range"
              type="range"
              min={0}
              max={49}
              value={impactYearIdx}
              onChange={(e) => setImpactYearIdx(Number(e.target.value))}
            />
          </div>
        )}

        <div style={{ display: 'none' }} aria-hidden="true">
          <AlertTriangle size={12} />
        </div>
      </footer>
    </div>
  );
};
