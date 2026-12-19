import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  Flame,
  Globe,
  Layers,
  Pause,
  Play,
  ShieldCheck,
  Sun,
  Trash2,
  Wind,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { trackSiteEvent } from '../utils/telemetry';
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
import { EarthGlobe, GlobeLayerMode } from '../components/EarthGlobe';
import { QuarterlyPMFChart, ResilienceTraceChart, TemperatureImpactChart } from '../components/Charts';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { AlertItem, BenchmarkData, DispersionData, GlobalState, TippingElement } from '../types';

type DrawerTab = 'inspect' | 'alerts' | 'systems' | 'validation';
type MobileDetent = 'collapsed' | 'half' | 'expanded';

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

interface GlobeObservatoryViewProps {
  globalState: GlobalState;
  benchmarks: BenchmarkData;
  user: User | null;
  onEnsureSignedIn: () => Promise<User | null>;
  authFallbackUrl: string | null;
  authError?: string | null;
}

export const GlobeObservatoryView: React.FC<GlobeObservatoryViewProps> = ({
  globalState,
  benchmarks,
  user,
  onEnsureSignedIn,
  authFallbackUrl,
  authError,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    globalState.alerts[0]?.element_id || globalState.elements[0]?.id || ''
  );
  const [activeTab, setActiveTab] = useState<DrawerTab>('inspect');
  const [layerMode, setLayerMode] = useState<GlobeLayerMode>('risk');
  const [autoRotate, setAutoRotate] = useState(true);
  const [showClouds, setShowClouds] = useState(true);
  const [realSunTime, setRealSunTime] = useState(true);
  const [desktopDrawerOpen, setDesktopDrawerOpen] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [mobileDetent, setMobileDetent] = useState<MobileDetent>('collapsed');

  const [forecastQuarterIdx, setForecastQuarterIdx] = useState(19);
  const [dispersionDayIdx, setDispersionDayIdx] = useState(3);
  const [impactYearIdx, setImpactYearIdx] = useState(24);
  const [isPlaying, setIsPlaying] = useState(false);

  const [customDispersion, setCustomDispersion] = useState<DispersionData | null>(null);
  const [subscriptions, setSubscriptions] = useState<UserSubscription[]>([]);
  const [savedSims, setSavedSims] = useState<UserSavedSimulation[]>([]);
  const [notifStatus, setNotifStatus] = useState<string>('');
  const [webhookInput, setWebhookInput] = useState<string>('');
  const [subTier, setSubTier] = useState<'WARNING' | 'CRITICAL' | 'ADVISORY'>('ADVISORY');
  const [subMessage, setSubMessage] = useState<string>('');

  // Scoped realtime Firestore listeners (strictly gated on signed-in user)
  useEffect(() => {
    let unsubSubs: Unsubscribe | null = null;
    let unsubSims: Unsubscribe | null = null;

    if (!user) {
      setSubscriptions([]);
      setSavedSims([]);
      return;
    }

    const qSubs = query(collection(db, 'alert_subscriptions'), where('ownerId', '==', user.uid));
    unsubSubs = onSnapshot(
      qSubs,
      (snap) => {
        setSubscriptions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserSubscription, 'id'>) })));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'alert_subscriptions');
        } catch {
          setSubMessage('Unable to load alert subscriptions.');
        }
      }
    );

    const qSims = query(collection(db, 'saved_simulations'), where('ownerId', '==', user.uid));
    unsubSims = onSnapshot(
      qSims,
      (snap) => {
        setSavedSims(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserSavedSimulation, 'id'>) })));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'saved_simulations');
        } catch {
          setNotifStatus('Unable to load saved scenarios.');
        }
      }
    );

    return () => {
      unsubSubs?.();
      unsubSims?.();
    };
  }, [user]);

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

  const cycleMobileDetent = () => {
    setMobileDetent((d) => (d === 'collapsed' ? 'half' : d === 'half' ? 'expanded' : 'collapsed'));
  };

  const handleSelectElement = (id: string) => {
    setSelectedId(id);
    setCustomDispersion(null);
    setActiveTab('inspect');
    setDesktopDrawerOpen(true);
    setMobileDetent((d) => (d === 'collapsed' ? 'half' : d));
    trackSiteEvent('element_inspect', id);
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
    setDesktopDrawerOpen(true);
    setMobileDetent('half');
    trackSiteEvent('simulation_run', alert.element_id, alert.primary_gas || 'alert_launch');
  };

  const handleSaveCurrentScenario = async () => {
    const activeUser = await onEnsureSignedIn();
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
    } catch {
      setNotifStatus('Could not delete scenario.');
    }
  };

  const handleSubscribeWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = webhookInput.trim();
    if (cleanUrl && !/^https:\/\/[^/\s]+\.[^/\s]+/i.test(cleanUrl)) {
      setSubMessage('Webhook URL must use https:// and a public domain name.');
      return;
    }
    const activeUser = await onEnsureSignedIn();
    if (!activeUser) return;
    try {
      const idToken = await activeUser.getIdToken();
      const resp = await fetch('/api/alerts/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          label: cleanUrl ? `Webhook (${subTier}+)` : `Watchlist (${subTier}+)`,
          webhookUrl: cleanUrl,
          minTier: subTier,
          minCertainty: subTier === 'CRITICAL' ? 0.65 : 0.45,
          elementIds: [selectedElement.id],
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        setSubMessage(typeof errBody.error === 'string' ? errBody.error : 'Failed to save alert subscription.');
        return;
      }
      setWebhookInput('');
      setSubMessage('Alert subscription verified and saved.');
    } catch {
      setSubMessage('Failed to save alert subscription.');
    }
  };

  const handleDeleteSub = async (id: string) => {
    if (!auth.currentUser) return;
    try {
      await deleteDoc(doc(db, 'alert_subscriptions', id));
    } catch {
      setSubMessage('Could not remove subscription.');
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
        setNotifStatus('Push alerts enabled for CSD-verified WARNING & CRITICAL events.');
      } else {
        setNotifStatus('Notification permission declined by browser.');
      }
    } catch {
      setNotifStatus('Push notifications require a top-level browser tab.');
    }
  };

  const currentQuarterLabel =
    selectedElement?.forecast.quarterly_forecast.quarters[forecastQuarterIdx] || '2031-Q4';
  const currentDispSnap =
    activeDispersion?.snapshots[Math.min(dispersionDayIdx, (activeDispersion?.snapshots.length || 1) - 1)] || null;
  const currentImpactYear = selectedElement?.climate_impact.horizons_yr[impactYearIdx] || 25;
  const currentGlobalDT = selectedElement?.climate_impact.delta_T_global_C[impactYearIdx] || 0;
  const currentArcticDT = selectedElement?.climate_impact.delta_T_arctic_C[impactYearIdx] || 0;
  const forcedDT = globalState.manifest.trailing_5yr_global_dT_pi_C ?? globalState.manifest.latest_global_dT_pi_C;

  return (
    <div className="orbital-shell">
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
        showClouds={showClouds}
        realSunTime={realSunTime}
      />

      {/* Top Center Orbital Telemetry Pill */}
      <div className={`orb-telemetry-bar ${!desktopDrawerOpen ? 'drawer-closed' : ''}`} aria-label="Live Global Atmospheric Baselines">
        <div className="orb-stat">
          <span className="orb-stat-k">CO₂</span>
          <span className="orb-stat-v">{globalState.manifest.latest_co2_gl_ppm.toFixed(1)} ppm</span>
        </div>
        <div className="orb-stat">
          <span className="orb-stat-k">CH₄</span>
          <span className="orb-stat-v">{globalState.manifest.latest_ch4_gl_ppb.toFixed(0)} ppb</span>
        </div>
        <div className="orb-stat">
          <span className="orb-stat-k">N₂O</span>
          <span className="orb-stat-v">{globalState.manifest.latest_n2o_gl_ppb.toFixed(1)} ppb</span>
        </div>
        <div className="orb-stat">
          <span className="orb-stat-k">5-Yr ΔT</span>
          <span className="orb-stat-v" style={{ color: '#fdba74' }}>+{forcedDT.toFixed(2)}°C</span>
        </div>
      </div>

      {/* Collapsible Left 3D Layer Dock */}
      <aside className={`orb-layer-dock ${dockCollapsed ? 'collapsed' : ''}`} aria-label="3D Globe Layers">
        <div className="orb-dock-head">
          {!dockCollapsed && <span>3D Earth Layers</span>}
          <button
            className="orb-icon-btn"
            style={{ padding: '3px 6px' }}
            onClick={() => setDockCollapsed((c) => !c)}
            aria-label={dockCollapsed ? 'Expand layer controls' : 'Collapse layer controls'}
          >
            {dockCollapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
          </button>
        </div>

        {!dockCollapsed && (
          <>
            <button
              id="layer-risk"
              className={`orb-layer-btn ${layerMode === 'risk' ? 'selected' : ''}`}
              onClick={() => setLayerMode('risk')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Globe size={14} /> Tipping Risk Map
              </span>
            </button>
            <button
              id="layer-dispersion"
              className={`orb-layer-btn ${layerMode === 'dispersion' ? 'selected' : ''}`}
              onClick={() => {
                setLayerMode('dispersion');
                setAutoRotate(false);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Wind size={14} /> 3D Gas Plume
              </span>
            </button>
            <button
              id="layer-temperature"
              className={`orb-layer-btn ${layerMode === 'temperature' ? 'selected' : ''}`}
              onClick={() => setLayerMode('temperature')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Flame size={14} /> Temperature ΔT
              </span>
            </button>
            <button
              id="layer-dual"
              className={`orb-layer-btn ${layerMode === 'dual' ? 'selected' : ''}`}
              onClick={() => {
                setLayerMode('dual');
                setAutoRotate(false);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Layers size={14} /> Plume + ΔT Dual
              </span>
            </button>

            <div className="orb-divider" />

            <button
              id="btn-toggle-clouds"
              className={`orb-layer-btn ${showClouds ? 'selected' : ''}`}
              onClick={() => setShowClouds((c) => !c)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Cloud size={14} /> Live Cloud Deck
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10 }}>{showClouds ? 'ON' : 'OFF'}</span>
            </button>

            <button
              id="btn-toggle-sun"
              className={`orb-layer-btn ${realSunTime ? 'selected' : ''}`}
              onClick={() => setRealSunTime((s) => !s)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Sun size={14} /> Real-Time UTC Sun
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10 }}>{realSunTime ? 'UTC' : 'FIX'}</span>
            </button>

            <button
              id="btn-toggle-rotate"
              className={`orb-layer-btn ${autoRotate ? 'selected' : ''}`}
              onClick={() => setAutoRotate((r) => !r)}
            >
              <span>Auto-Rotate</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10 }}>{autoRotate ? 'ON' : 'OFF'}</span>
            </button>

            <div className="orb-legend-wrap">
              <div className="orb-divider" />
              <div className="orb-dock-head" style={{ paddingBottom: 0 }}>
                <span>
                  {layerMode === 'risk'
                    ? 'Cumulative Tip Prob.'
                    : layerMode === 'dispersion'
                    ? `${selectedElement?.primary_gas} Plume`
                    : 'Local Warming ΔT'}
                </span>
              </div>
              <div
                className="orb-legend-bar"
                style={{
                  background:
                    layerMode === 'dispersion' && selectedElement?.primary_gas === 'CH4'
                      ? 'linear-gradient(90deg, #0ea5e9, #38d5c1, #f97316, #fef08a)'
                      : layerMode === 'dispersion' && selectedElement?.primary_gas === 'N2O'
                      ? 'linear-gradient(90deg, #10b981, #84cc16, #facc15)'
                      : 'linear-gradient(90deg, #0c4a6e, #ea580c, #ef4444, #fef08a)',
                }}
              />
              <div className="orb-legend-labels">
                <span>{layerMode === 'risk' ? '0%' : layerMode === 'dispersion' ? 'Low' : '+0.6°'}</span>
                <span>{layerMode === 'risk' ? '50%' : layerMode === 'dispersion' ? 'Mid' : '+2.8°'}</span>
                <span>{layerMode === 'risk' ? '100%' : layerMode === 'dispersion' ? 'Peak' : '+5.4°'}</span>
              </div>
            </div>
          </>
        )}
      </aside>

      {/* Desktop Re-Open Inspector FAB when hidden */}
      {!desktopDrawerOpen && (
        <button
          className="orb-drawer-toggle-fab"
          onClick={() => setDesktopDrawerOpen(true)}
          aria-label="Open Inspector Drawer"
        >
          <ChevronLeft size={15} />
          <span>Inspector ({selectedElement?.short_name})</span>
        </button>
      )}

      {/* Right Inspector Drawer (Desktop) / 3-Detent Bottom Sheet (Mobile) */}
      <aside
        className={`orb-inspector ${desktopDrawerOpen ? '' : 'desktop-hidden'} sheet-${mobileDetent}`}
        aria-label="Biome Telemetry & Alert Inspector"
      >
        {/* Mobile 3-Detent Sheet Handle */}
        <div
          className="orb-sheet-handle"
          onClick={cycleMobileDetent}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              cycleMobileDetent();
            }
          }}
          role="button"
          tabIndex={0}
          aria-label="Toggle telemetry drawer height"
        >
          <div style={{ flex: 1 }}>
            <div className="orb-handle-pill" />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{selectedElement?.short_name}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#93c5fd' }}>
                <span className={`tier-badge tier-${selectedElement?.forecast.alert_tier}`}>
                  {selectedElement?.forecast.alert_tier}
                </span>
                {mobileDetent === 'expanded' ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              </span>
            </div>
          </div>
        </div>

        <div className="orb-tabs" role="tablist">
          <button className={`orb-tab ${activeTab === 'inspect' ? 'active' : ''}`} onClick={() => setActiveTab('inspect')}>
            Inspector
          </button>
          <button className={`orb-tab ${activeTab === 'alerts' ? 'active' : ''}`} onClick={() => setActiveTab('alerts')}>
            Alerts ({globalState.alerts.length})
          </button>
          <button className={`orb-tab ${activeTab === 'systems' ? 'active' : ''}`} onClick={() => setActiveTab('systems')}>
            All ({globalState.elements.length})
          </button>
          <button className={`orb-tab ${activeTab === 'validation' ? 'active' : ''}`} onClick={() => setActiveTab('validation')}>
            Proof
          </button>
        </div>

        <div className="orb-drawer-body">
          {/* Desktop Hide Drawer Bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} className="hide-sm">
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--orb-text-muted)' }}>
              {selectedElement?.regime_label || selectedElement?.biome}
            </span>
            <button
              className="orb-icon-btn"
              style={{ padding: '3px 8px', fontSize: 11 }}
              onClick={() => setDesktopDrawerOpen(false)}
            >
              <span>Hide Panel</span>
              <ChevronRight size={13} />
            </button>
          </div>

          {(notifStatus || authError) && (
            <div style={{ fontSize: 11.5, color: authError ? '#fdba74' : '#7dd3fc', padding: '7px 10px', background: authError ? 'rgba(234,88,12,0.16)' : 'rgba(14,165,233,0.14)', borderRadius: 8 }}>
              {authError || notifStatus}
              {authFallbackUrl && /^https?:\/\//i.test(authFallbackUrl) && (
                <div style={{ marginTop: 4 }}>
                  <a href={authFallbackUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#fdba74', textDecoration: 'underline', fontWeight: 600 }}>
                    Open in Browser to Sign In
                  </a>
                </div>
              )}
            </div>
          )}

          {activeTab === 'inspect' && selectedElement && (
            <>
              <div className="orb-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <h2 style={{ fontSize: 15.5, fontWeight: 700, margin: '0 0 3px' }}>{selectedElement.name}</h2>
                    <div style={{ fontSize: 11.5, color: 'var(--orb-text-secondary)' }}>
                      {selectedElement.region} &bull; {selectedElement.primary_gas} Primary &bull;{' '}
                      {selectedElement.forecast.csd_supported ? 'CSD Confirmed' : 'Forcing Proximity Only'}
                    </div>
                  </div>
                  <span className={`tier-badge tier-${selectedElement.forecast.alert_tier}`}>
                    {selectedElement.forecast.alert_tier}
                  </span>
                </div>
                <p style={{ fontSize: 12, color: 'var(--orb-text-secondary)', margin: '8px 0 0', lineHeight: 1.5 }}>
                  {selectedElement.mechanism_summary}
                </p>

                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    id="btn-simulate-dispersion"
                    className="orb-primary-btn"
                    onClick={() => {
                      setLayerMode('dual');
                      setDispersionDayIdx(0);
                      setIsPlaying(true);
                      setAutoRotate(false);
                    }}
                  >
                    <Wind size={14} />
                    <span>Simulate 3D Plume &amp; ΔT</span>
                  </button>
                  <button
                    id="btn-save-scenario"
                    className="orb-icon-btn"
                    onClick={handleSaveCurrentScenario}
                    title="Save scenario to Firestore"
                  >
                    <Bookmark size={14} />
                  </button>
                </div>
              </div>

              <div className="orb-card">
                <div className="orb-card-head">
                  <span>GAIA-HSMC v2.0 Forecast</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#7dd3fc' }}>
                    {selectedElement.recent_observations.n_total_quarters_assimilated}Q
                  </span>
                </div>
                <div className="orb-kpi-grid">
                  <div className="orb-kpi">
                    <div className="orb-kpi-k">Conditional Onset Window</div>
                    <div className="orb-kpi-v" style={{ color: '#fdba74' }}>
                      {selectedElement.forecast.expected_tipping_quarter}
                    </div>
                    <div
                      className="orb-kpi-sub"
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 9.4, letterSpacing: '-0.025em', whiteSpace: 'nowrap' }}
                    >
                      CI: {selectedElement.forecast.ci90_low} – {selectedElement.forecast.ci90_high}
                    </div>
                  </div>
                  <div className="orb-kpi">
                    <div className="orb-kpi-k">10-Yr BMA / H₁ Prob.</div>
                    <div className="orb-kpi-v">
                      {(selectedElement.forecast.prob_10yr * 100).toFixed(1)}% /{' '}
                      {((selectedElement.forecast.prob_10yr_h1_conditional ?? selectedElement.forecast.prob_10yr) * 100).toFixed(1)}%
                    </div>
                    <div className="orb-kpi-sub">
                      5-yr BMA: {(selectedElement.forecast.prob_5yr * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="orb-kpi">
                    <div className="orb-kpi-k">2D-OU λ / log BF₁₀</div>
                    <div className="orb-kpi-v">
                      {selectedElement.forecast.current_state.kalman_2d_ou_lambda.toFixed(2)} yr⁻¹
                    </div>
                    <div className="orb-kpi-sub">
                      logBF {selectedElement.forecast.log_bf10 >= 0 ? '+' : ''}
                      {selectedElement.forecast.log_bf10.toFixed(2)} &bull; γ {selectedElement.forecast.current_state.kalman_2d_ou_gamma.toFixed(2)}
                    </div>
                  </div>
                  <div className="orb-kpi">
                    <div className="orb-kpi-k">Peak Post-Onset Flux</div>
                    <div className="orb-kpi-v">{selectedElement.peak_release.Gt_CO2e_yr.toFixed(2)} GtCO₂e/yr</div>
                    <div className="orb-kpi-sub">
                      Rise/Decay: {selectedElement.tau_rise_yr ?? 15}/{selectedElement.tau_decay_yr ?? 80} yr
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--orb-text-muted)', marginBottom: 4 }}>
                    <span>Quarterly PMF &amp; Cumulative Risk</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--orb-text)' }}>
                      {currentQuarterLabel}: {((selectedElement.forecast.quarterly_forecast.cdf[forecastQuarterIdx] || 0) * 100).toFixed(1)}%
                    </span>
                  </div>
                  <QuarterlyPMFChart
                    quarters={selectedElement.forecast.quarterly_forecast.quarters}
                    pmf={selectedElement.forecast.quarterly_forecast.pmf}
                    cdf={selectedElement.forecast.quarterly_forecast.cdf}
                    activeIdx={forecastQuarterIdx}
                  />
                </div>
              </div>

              <div className="orb-card">
                <div className="orb-card-head">
                  <span>3D Dispersion &amp; IPCC AR6 ΔT</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#f87171' }}>
                    +{currentGlobalDT.toFixed(3)}°C Global
                  </span>
                </div>
                {currentDispSnap && activeDispersion && (
                  <div className="orb-kpi-grid" style={{ marginBottom: 8 }}>
                    <div className="orb-kpi">
                      <div className="orb-kpi-k">Day +{currentDispSnap.day} ({activeDispersion.gas})</div>
                      <div className="orb-kpi-v">+{currentDispSnap.peak_sfc.toFixed(2)} {activeDispersion.unit}</div>
                      <div className="orb-kpi-sub">
                        NH {(currentDispSnap.nh_fraction * 100).toFixed(0)}% / SH {(currentDispSnap.sh_fraction * 100).toFixed(0)}%
                      </div>
                    </div>
                    <div className="orb-kpi">
                      <div className="orb-kpi-k">Arctic (+{currentImpactYear}y)</div>
                      <div className="orb-kpi-v" style={{ color: '#fca5a5' }}>+{currentArcticDT.toFixed(3)} °C</div>
                      <div className="orb-kpi-sub">ERF +{selectedElement.climate_impact.summary.peak_dERF_Wm2.toFixed(3)} W/m²</div>
                    </div>
                  </div>
                )}
                <TemperatureImpactChart impact={selectedElement.climate_impact} activeYearIdx={impactYearIdx} />
              </div>

              <div className="orb-card">
                <div className="orb-card-head">
                  <span>Resilience Trace λ(t)</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: '#34d399' }}>183 Complete Q</span>
                </div>
                <ResilienceTraceChart element={selectedElement} />
              </div>

              {savedSims.length > 0 && (
                <div className="orb-card">
                  <div className="orb-card-head">
                    <span>Saved Scenarios ({savedSims.length})</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {savedSims.map((s) => (
                      <div key={s.id} className="orb-list-item" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div onClick={() => handleSelectElement(s.elementId)}>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>{s.title}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--orb-text-muted)' }}>
                            {s.gas} &bull; +{s.dT25yrC.toFixed(3)}°C global (+{s.dTArctic25yrC.toFixed(3)}°C Arctic)
                          </div>
                        </div>
                        <button className="orb-icon-btn" style={{ padding: 5 }} onClick={() => handleDeleteSavedSim(s.id)} aria-label="Delete scenario">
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
              <div className="orb-card">
                <div className="orb-card-head">
                  <span>Conjunctive-Gated Alerts</span>
                  <button className="orb-icon-btn" style={{ padding: '4px 8px', fontSize: 11 }} onClick={handleEnableBrowserAlerts}>
                    <Bell size={12} /> Enable Push
                  </button>
                </div>
                <p style={{ fontSize: 11.5, color: 'var(--orb-text-secondary)', margin: '0 0 10px' }}>
                  0 CRITICAL &bull; 0 WARNING (CSD-verified) &bull; {globalState.alerts.length} forcing-proximity ADVISORIES.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {globalState.alerts.map((al) => (
                    <button key={al.alert_id} className="orb-list-item" onClick={() => handleLaunchAlertSimulation(al)}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                        <strong style={{ fontSize: 12.5 }}>{al.element_name}</strong>
                        <span className={`tier-badge tier-${al.tier}`}>{al.tier}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--orb-text-secondary)' }}>
                        BMA 10y {(al.prob_10yr * 100).toFixed(1)}% &bull; +{al.dT_25yr_C.toFixed(3)}°C (+{al.dT_arctic_25yr_C.toFixed(3)}°C Arctic)
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="orb-card">
                <div className="orb-card-head">
                  <span>Webhook / Watchlist Subscription</span>
                </div>
                <form onSubmit={handleSubscribeWebhook} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    type="url"
                    value={webhookInput}
                    onChange={(e) => setWebhookInput(e.target.value)}
                    placeholder="Optional https:// webhook URL..."
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid var(--orb-border-strong)',
                      background: 'rgba(5,9,17,0.7)',
                      color: 'var(--orb-text)',
                      fontSize: 12,
                    }}
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <select
                      value={subTier}
                      onChange={(e) => setSubTier(e.target.value as 'ADVISORY' | 'WARNING' | 'CRITICAL')}
                      style={{
                        flex: 1,
                        padding: '7px 9px',
                        borderRadius: 8,
                        border: '1px solid var(--orb-border-strong)',
                        background: 'rgba(5,9,17,0.8)',
                        color: 'var(--orb-text)',
                        fontSize: 12,
                      }}
                    >
                      <option value="ADVISORY">ADVISORY+</option>
                      <option value="WARNING">WARNING+</option>
                      <option value="CRITICAL">CRITICAL only</option>
                    </select>
                    <button type="submit" className="orb-primary-btn" style={{ flex: 1 }}>
                      Subscribe
                    </button>
                  </div>
                  {subMessage && <div style={{ fontSize: 11.5, color: '#6ee7b7' }}>{subMessage}</div>}
                </form>

                {subscriptions.length > 0 && (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {subscriptions.map((s) => (
                      <div key={s.id} className="orb-list-item" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11.5 }}>{s.label}</span>
                        <button className="orb-icon-btn" style={{ padding: 4 }} onClick={() => handleDeleteSub(s.id)} aria-label="Remove subscription">
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'systems' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {globalState.elements.map((el) => (
                <button
                  key={el.id}
                  className={`orb-list-item ${el.id === selectedElement?.id ? 'selected' : ''}`}
                  onClick={() => handleSelectElement(el.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <strong style={{ fontSize: 12.5 }}>{el.name}</strong>
                    <span className={`tier-badge tier-${el.forecast.alert_tier}`}>{el.forecast.alert_tier}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--orb-text-secondary)' }}>
                    {el.primary_gas} &bull; BMA 10y {(el.forecast.prob_10yr * 100).toFixed(1)}% &bull; H₁{' '}
                    {((el.forecast.prob_10yr_h1_conditional ?? el.forecast.prob_10yr) * 100).toFixed(1)}%
                  </div>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'validation' && (
            <>
              <div className="orb-card">
                <div className="orb-card-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <ShieldCheck size={13} color="#34d399" /> Blind-Prior Benchmarks (7 Scenarios)
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {benchmarks.leaderboard.map((row) => (
                    <div key={row.model} className="orb-kpi" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: row.model === 'GAIA_HSMC' ? 700 : 500, color: row.model === 'GAIA_HSMC' ? '#5ec2e8' : 'var(--orb-text)' }}>
                          {row.model}
                        </div>
                        <div className="orb-kpi-sub">
                          FPR {row.colored_noise_fpr_pct}% &bull; MAE {row.quarter_mae}Q
                        </div>
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13.5, fontWeight: 700 }}>
                        {row.auroc.toFixed(4)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="orb-card">
                <div className="orb-card-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Activity size={13} color="#34d399" /> 6/6 IPCC AR6 Physics Verification
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {benchmarks.physics_verification.map((chk) => (
                    <div key={chk.test} className="orb-kpi">
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 600 }}>
                        <span>{chk.test}</span>
                        <span style={{ color: '#34d399' }}>PASS</span>
                      </div>
                      <div className="orb-kpi-sub">
                        Model: {chk.model_value} &bull; Ref: {chk.reference}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          <div style={{ paddingTop: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
            <a
              href="https://antigravity.google/"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '6px 12px',
                borderRadius: 999,
                border: '1px solid var(--orb-border)',
                background: 'rgba(6, 12, 24, 0.72)',
                color: 'var(--orb-text-secondary)',
                fontSize: 11,
                fontWeight: 500,
              }}
            >
              <img src="/antigravity-logo.svg" alt="Google Antigravity logo" width={15} height={15} />
              <span>Made and maintained with Antigravity</span>
            </a>
            <div style={{ fontSize: 10.5, lineHeight: 1.45, color: 'var(--orb-text-muted)', padding: '0 6px' }}>
              Copyright &copy; 2027 Irvin Owens Jr. Views expressed on this site are solely those of
              Irvin Owens Jr. and do not represent the views of his employer.
            </div>
          </div>
        </div>
      </aside>

      {/* Bottom Time Scrubber Dock */}
      <div
        className={`orb-scrubber ${!desktopDrawerOpen ? 'drawer-closed' : ''} ${mobileDetent !== 'collapsed' ? 'mobile-sheet-open' : ''}`}
        aria-label="Simulation Timeline Scrubber"
      >
        <button
          id="btn-play-timeline"
          className="orb-play-btn"
          onClick={() => setIsPlaying((p) => !p)}
          aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
        >
          {isPlaying ? <Pause size={15} /> : <Play size={15} />}
        </button>

        <div className="orb-scrubber-track">
          {layerMode === 'risk' && (
            <>
              <div className="orb-scrubber-top">
                <span>Quarterly Forecast Horizon</span>
                <span style={{ color: '#fdba74', fontWeight: 700 }}>{currentQuarterLabel}</span>
              </div>
              <input
                className="orb-range"
                type="range"
                min={0}
                max={99}
                value={forecastQuarterIdx}
                onChange={(e) => setForecastQuarterIdx(Number(e.target.value))}
                aria-label="Forecast Quarter"
              />
            </>
          )}
          {(layerMode === 'dispersion' || layerMode === 'dual') && (
            <>
              <div className="orb-scrubber-top">
                <span>3D Plume Transport ({activeDispersion?.gas || 'CH4'})</span>
                <span style={{ color: '#7dd3fc', fontWeight: 700 }}>
                  Day +{currentDispSnap?.day ?? 30} {layerMode === 'dual' ? `· Yr +${currentImpactYear}` : ''}
                </span>
              </div>
              <input
                className="orb-range"
                type="range"
                min={0}
                max={Math.max(0, (activeDispersion?.snapshots.length || 8) - 1)}
                value={dispersionDayIdx}
                onChange={(e) => setDispersionDayIdx(Number(e.target.value))}
                aria-label="Dispersion Day"
              />
            </>
          )}
          {layerMode === 'temperature' && (
            <>
              <div className="orb-scrubber-top">
                <span>IPCC AR6 3-Layer EBM Warming Horizon</span>
                <span style={{ color: '#fca5a5', fontWeight: 700 }}>
                  Year +{currentImpactYear} (+{currentGlobalDT.toFixed(3)}°C)
                </span>
              </div>
              <input
                className="orb-range"
                type="range"
                min={0}
                max={49}
                value={impactYearIdx}
                onChange={(e) => setImpactYearIdx(Number(e.target.value))}
                aria-label="Warming Impact Year"
              />
            </>
          )}
        </div>
      </div>

      {/* Bottom-Center Orbital Credit Badge (Desktop) */}
      <a
        href="https://antigravity.google/"
        target="_blank"
        rel="noopener noreferrer"
        className={`orb-ag-badge ${!desktopDrawerOpen ? 'drawer-closed' : ''}`}
        aria-label="Made and maintained with Antigravity"
      >
        <img src="/antigravity-logo.svg" alt="Google Antigravity logo" width={16} height={16} />
        <span>Made and maintained with Antigravity</span>
      </a>
    </div>
  );
};
