import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Code2,
  Globe,
  Info,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { GlobalState, HabitabilityIndex, QuarterlyDispatch } from '../types';
import { SiteRoute } from '../components/SiteNav';
import { trackSiteEvent } from '../utils/telemetry';

interface HomeDispatchViewProps {
  globalState: GlobalState;
  habitability: HabitabilityIndex;
  dispatch: QuarterlyDispatch;
  onNavigate: (route: SiteRoute) => void;
  githubUrl: string;
}

type RegimeKey = 'high_friction_pessimistic' | 'central_structured_prior' | 'accelerated_cooperation';

const REGIME_LABELS: Record<RegimeKey, string> = {
  high_friction_pessimistic: 'High Friction',
  central_structured_prior: 'Central Prior',
  accelerated_cooperation: 'Accelerated',
};

const TrajectorySVG: React.FC<{ habitability: HabitabilityIndex }> = ({ habitability }) => {
  const cen = habitability.prior_regimes.central_structured_prior;
  const pes = habitability.prior_regimes.high_friction_pessimistic;
  const opt = habitability.prior_regimes.accelerated_cooperation;
  const yrs = cen.trajectory_years;
  const W = 640;
  const H = 228;
  const padL = 46;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const minY = 1.2;
  const maxY = 3.2;

  const toX = (i: number) => padL + (i / Math.max(1, yrs.length - 1)) * plotW;
  const toY = (v: number) => padT + (1 - (Math.max(minY, Math.min(maxY, v)) - minY) / (maxY - minY)) * plotH;

  const linePts = (arr: number[]) =>
    arr.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');

  const bandPolygon = [
    ...cen.trajectory_p90_dT.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`),
    ...cen.trajectory_p10_dT
      .slice()
      .reverse()
      .map((v, ri) => {
        const i = yrs.length - 1 - ri;
        return `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`;
      }),
  ].join(' ');

  const y210 = toY(2.1);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="2026 to 2100 Global Warming Trajectories Across Socio-Technical Regimes">
      {[1.5, 2.0, 2.5, 3.0].map((v) => {
        const y = toY(v);
        return (
          <g key={v}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2dcd1" strokeDasharray="3 4" />
            <text x={padL - 8} y={y + 4} fontSize="11" fill="#647684" fontFamily="JetBrains Mono, monospace" textAnchor="end">
              +{v.toFixed(1)}°C
            </text>
          </g>
        );
      })}
      {/* 2.10 C Habitability Ceiling */}
      <line x1={padL} y1={y210} x2={W - padR} y2={y210} stroke="#1a6b54" strokeWidth="1.3" strokeDasharray="5 4" />
      <rect x={padL + 4} y={y210 - 20} width={224} height={16} rx={4} fill="rgba(255,255,255,0.92)" />
      <text x={padL + 9} y={y210 - 8} fontSize="10.5" fontWeight="600" fill="#1a6b54" fontFamily="JetBrains Mono, monospace" textAnchor="start">
        2100 Habitability Limit (+2.10°C)
      </text>

      {/* Central 10-90% Uncertainty Fan */}
      <polygon points={bandPolygon} fill="rgba(30, 98, 136, 0.14)" />

      {/* Three Regime Median Trajectories */}
      <polyline fill="none" stroke="#b84a27" strokeWidth="2" strokeDasharray="6 4" points={linePts(pes.trajectory_median_dT)} />
      <polyline fill="none" stroke="#102330" strokeWidth="2.8" points={linePts(cen.trajectory_median_dT)} />
      <polyline fill="none" stroke="#1a6b54" strokeWidth="2.2" points={linePts(opt.trajectory_median_dT)} />

      {/* End Labels */}
      <text x={toX(yrs.length - 1) - 4} y={toY(pes.trajectory_median_dT[yrs.length - 1]) - 7} fontSize="10.5" fontWeight="600" fill="#b84a27" fontFamily="JetBrains Mono, monospace" textAnchor="end">
        High Friction (+{pes.median_2100_dT_C.toFixed(2)}°C)
      </text>
      <text x={toX(yrs.length - 1) - 4} y={toY(cen.trajectory_median_dT[yrs.length - 1]) - 7} fontSize="10.5" fontWeight="700" fill="#102330" fontFamily="JetBrains Mono, monospace" textAnchor="end">
        Central (+{cen.median_2100_dT_C.toFixed(2)}°C)
      </text>
      <text x={toX(yrs.length - 1) - 4} y={toY(opt.trajectory_median_dT[yrs.length - 1]) + 14} fontSize="10.5" fontWeight="600" fill="#1a6b54" fontFamily="JetBrains Mono, monospace" textAnchor="end">
        Accelerated (+{opt.median_2100_dT_C.toFixed(2)}°C)
      </text>

      {/* X-Axis Years */}
      {[0, 5, 10, yrs.length - 1].map((i) => (
        <text
          key={i}
          x={toX(i)}
          y={H - 10}
          fontSize="11"
          fill="#647684"
          fontFamily="JetBrains Mono, monospace"
          textAnchor={i === yrs.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}
        >
          {yrs[i]}
        </text>
      ))}
    </svg>
  );
};

export const HomeDispatchView: React.FC<HomeDispatchViewProps> = ({
  globalState,
  habitability,
  dispatch,
  onNavigate,
  githubUrl,
}) => {
  const [selectedRegime, setSelectedRegime] = useState<RegimeKey>('central_structured_prior');
  const activeRegime = habitability.prior_regimes[selectedRegime] || habitability.central;
  const att = habitability.attribution;
  const sig = habitability.live_signals_snapshot;
  const [lowPct, highPct] = habitability.structural_range_pct;

  return (
    <main className="editorial-page">
      {/* HERO: Centerpiece Habitability Index */}
      <section className="hero-section">
        <div className="ed-container">
          <div className="hero-grid">
            <div>
              <div className="eyebrow-row">
                <span className="eyebrow-tag">
                  <Sparkles size={12} />
                  <span>{habitability.quarter_label} Audited Estimate</span>
                </span>
                <span className="eyebrow-meta">
                  {habitability.n_monte_carlo_trials.toLocaleString()} CRN Monte Carlo Trials &bull; Updated Quarterly
                </span>
              </div>

              <div className="hero-number-wrap" aria-live="polite">
                <span className="hero-percentage">{activeRegime.p_habitability_pct.toFixed(1)}</span>
                <span className="hero-percentage-unit">%</span>
              </div>

              <h1 className="hero-question">
                Likelihood that biological and synthetic intelligence together keep Earth&rsquo;s biosphere habitable in the way humans are best suited to inhabiting through 2100.
              </h1>

              <p className="hero-lead">
                Under our <strong>{REGIME_LABELS[selectedRegime]}</strong> socio-technical prior—anchored to live NOAA greenhouse-gas measurements, NASA GISTEMP warming, IPCC AR6 climate sensitivity, and 11 coupled GAIA-HSMC v2.0 tipping systems—median 2100 warming reaches{' '}
                <strong>+{activeRegime.median_2100_dT_C.toFixed(2)}°C</strong> (90% peak CI: {activeRegime.ci90_peak_dT_C[0].toFixed(2)}–{activeRegime.ci90_peak_dT_C[1].toFixed(2)}°C), with a{' '}
                <strong>{activeRegime.p_paris_lt20_pct.toFixed(1)}%</strong> chance of holding strictly below 2.0°C and a{' '}
                <strong>{activeRegime.p_no_cascade_pct.toFixed(1)}%</strong> chance of avoiding a multi-biome cascade.
              </p>

              <div className="hero-actions">
                <button id="cta-open-globe" className="btn-primary-ed" onClick={() => onNavigate('globe')}>
                  <Globe size={16} />
                  <span>Explore 3D Earth Observatory</span>
                  <ArrowRight size={15} />
                </button>
                <button id="cta-read-papers" className="btn-secondary-ed" onClick={() => onNavigate('papers')}>
                  <BookOpen size={16} />
                  <span>Read Both Scientific Papers</span>
                </button>
                <button id="cta-open-mcp" className="btn-secondary-ed" onClick={() => onNavigate('mcp')}>
                  <Code2 size={16} />
                  <span>Connect AI via MCP</span>
                </button>
              </div>
            </div>

            {/* Interactive Prior-Regime & Counterfactual Attribution Card */}
            <div className="hero-card">
              <div className="card-kicker">
                <span>Prior-Regime Envelope &amp; Attribution</span>
                <span>GAIA-BSHP v1.1</span>
              </div>

              <div className="regime-pills" role="tablist" aria-label="Socio-Technical Prior Regimes">
                {(Object.keys(REGIME_LABELS) as RegimeKey[]).map((key) => (
                  <button
                    key={key}
                    role="tab"
                    aria-selected={selectedRegime === key}
                    className={`regime-pill-btn ${selectedRegime === key ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedRegime(key);
                      trackSiteEvent('regime_switch', key);
                    }}
                  >
                    {REGIME_LABELS[key]}
                  </button>
                ))}
              </div>

              <div className="envelope-bar-wrap">
                <div className="envelope-track">
                  <div
                    className="envelope-span"
                    style={{ left: `${lowPct}%`, width: `${Math.max(4, highPct - lowPct)}%` }}
                  />
                  <div
                    className="envelope-marker"
                    style={{ left: `${Math.min(98, Math.max(2, activeRegime.p_habitability_pct))}%` }}
                  />
                </div>
                <div className="envelope-labels">
                  <span>High Friction: {lowPct.toFixed(1)}%</span>
                  <span>Central: {habitability.headline_probability_pct.toFixed(1)}%</span>
                  <span>Accelerated: {highPct.toFixed(1)}%</span>
                </div>
              </div>

              <div className="card-kicker" style={{ marginTop: 14, marginBottom: 8 }}>
                <span>Paired CRN Counterfactuals (Central Prior)</span>
                <span title={att.note} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Info size={12} /> Non-Additive
                </span>
              </div>

              <div className="waterfall-list">
                <div className="wf-row">
                  <div className="wf-row-top">
                    <span>Human-Only Baseline (No AI, incl. Tipping)</span>
                    <span className="wf-val base">{att.human_biological_only_pct.toFixed(1)}%</span>
                  </div>
                  <div className="wf-bar-bg">
                    <div className="wf-bar-fill" style={{ width: `${att.human_biological_only_pct}%`, background: '#1e6288' }} />
                  </div>
                </div>

                <div className="wf-row">
                  <div className="wf-row-top">
                    <span>Synthetic Intelligence Net Lift (After Compute CO₂)</span>
                    <span className="wf-val pos">+{att.bio_plus_synthetic_net_lift_pp.toFixed(1)} pp</span>
                  </div>
                  <div className="wf-bar-bg">
                    <div className="wf-bar-fill" style={{ width: `${Math.min(100, att.bio_plus_synthetic_net_lift_pp * 4)}%`, background: '#1a6b54' }} />
                  </div>
                </div>

                <div className="wf-row">
                  <div className="wf-row-top">
                    <span>Natural Tipping-Cascade Drag (vs. {att.no_tipping_counterfactual_pct.toFixed(1)}% No-Tipping)</span>
                    <span className="wf-val neg">-{att.natural_tipping_cascade_drag_pp.toFixed(1)} pp</span>
                  </div>
                  <div className="wf-bar-bg">
                    <div className="wf-bar-fill" style={{ width: `${Math.min(100, att.natural_tipping_cascade_drag_pp * 2.5)}%`, background: '#b84a27' }} />
                  </div>
                </div>

                <div className="wf-row" style={{ background: '#faeae4', borderColor: '#eac4b6' }}>
                  <div className="wf-row-top">
                    <span>Stress Test: Optimistic AI + Stalled Governance</span>
                    <span className="wf-val neg">{att.optimistic_ai_stalled_gov_pct.toFixed(1)}%</span>
                  </div>
                  <div className="wf-sub">
                    Even breakthrough AI fails without human governance—dropping below the {att.human_biological_only_pct.toFixed(1)}% human-only baseline.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live Planetary Telemetry Ribbon */}
          <div className="telemetry-ribbon" aria-label="Live Planetary Telemetry">
            <div className="ribbon-cell">
              <div className="ribbon-label">Global CO₂ ({sig.co2_quarter})</div>
              <div className="ribbon-val">{sig.co2_ppm.toFixed(2)} ppm</div>
              <div className="ribbon-sub">Mauna Loa: {sig.co2_mlo_ppm.toFixed(2)} ppm</div>
            </div>
            <div className="ribbon-cell">
              <div className="ribbon-label">Global CH₄ ({sig.ch4_quarter})</div>
              <div className="ribbon-val">{sig.ch4_ppb.toFixed(1)} ppb</div>
              <div className="ribbon-sub">NOAA GML Marine Boundary</div>
            </div>
            <div className="ribbon-cell">
              <div className="ribbon-label">Global N₂O ({sig.n2o_quarter})</div>
              <div className="ribbon-val">{sig.n2o_ppb.toFixed(2)} ppb</div>
              <div className="ribbon-sub">SF₆: {sig.sf6_ppt.toFixed(3)} ppt</div>
            </div>
            <div className="ribbon-cell">
              <div className="ribbon-label">5-Yr Forced Warming</div>
              <div className="ribbon-val" style={{ color: '#b84a27' }}>+{sig.trailing_5yr_dT_C.toFixed(2)} °C</div>
              <div className="ribbon-sub">{sig.latest_quarter} quarter: +{sig.latest_quarter_dT_C.toFixed(2)} °C</div>
            </div>
            <div className="ribbon-cell">
              <div className="ribbon-label">Tipping Alerts (11 Systems)</div>
              <div className="ribbon-val" style={{ color: '#1a6b54' }}>
                {sig.alerts_critical} Crit &bull; {sig.alerts_advisory} Adv
              </div>
              <div className="ribbon-sub">0 CSD warnings; 5 proximity advisories</div>
            </div>
          </div>
        </div>
      </section>

      {/* SUITE OVERVIEW + FOUNDER'S NOTE */}
      <section className="suite-section">
        <div className="ed-container">
          <div className="section-header-ed">
            <h2>An Open Workbench for Biological &amp; Synthetic Climate Intelligence</h2>
            <p>
              Every prediction, equation, atmospheric dispersion trace, and quarterly assumption in the GAIA Tipping Observatory is designed for transparent human inspection and direct machine-to-machine AI access.
            </p>
          </div>

          <div className="suite-grid">
            <article className="suite-card">
              <div>
                <div className="suite-icon"><Globe size={20} /></div>
                <h3>Interactive 3D Earth Observatory</h3>
                <p>
                  Inspect all {globalState.elements.length} global GHG tipping regions across 45+ years of NASA &amp; NOAA telemetry, simulate 3D spherical gas dispersion plumes, and track Arctic-amplified warming on desktop and mobile.
                </p>
              </div>
              <button className="suite-link-btn" onClick={() => onNavigate('globe')}>
                <span>Launch 3D Earth</span>
                <ArrowRight size={14} />
              </button>
            </article>

            <article className="suite-card">
              <div>
                <div className="suite-icon"><Code2 size={20} /></div>
                <h3>Public MCP Interface for AIs</h3>
                <p>
                  Publishable Model Context Protocol (MCP) JSON-RPC 2.0 endpoint enabling external AI agents, climate researchers, and autonomous tools to query live tipping hazards, habitability odds, and on-demand dispersion simulations.
                </p>
              </div>
              <button className="suite-link-btn" onClick={() => onNavigate('mcp')}>
                <span>Open MCP &amp; API Portal</span>
                <ArrowRight size={14} />
              </button>
            </article>

            <article className="suite-card">
              <div>
                <div className="suite-icon"><BookOpen size={20} /></div>
                <h3>Two Audited Scientific Papers</h3>
                <p>
                  Complete mathematical derivations, blind-prior benchmarks, IPCC AR6 verification checks, and epistemic sensitivity tables for both GAIA-HSMC v2.0 and GAIA-BSHP v1.1—open for external peer critique via GitHub Issues.
                </p>
              </div>
              <button className="suite-link-btn" onClick={() => onNavigate('papers')}>
                <span>Read Papers &amp; Equations</span>
                <ArrowRight size={14} />
              </button>
            </article>

            <article className="suite-card">
              <div>
                <div className="suite-icon-row">
                  <div className="suite-icon"><Radio size={20} /></div>
                  <span className="alpha-eyebrow-pill" style={{ padding: '3px 9px', fontSize: 10 }}>ALPHA · PRE-BENCH</span>
                </div>
                <h3>Open Field Flux Sensors</h3>
                <p>
                  Adversarially audited Alpha parts lists, minimal through-hole soldering (~15–43 large pins, zero SMD), 2-box solar weatherproofing plans, and our open sensor network roadmap—published transparently before physical bench testing so makers and scientists can help refine v1.0.
                </p>
              </div>
              <button className="suite-link-btn" onClick={() => onNavigate('sensors')}>
                <span>Explore Alpha Sensor Plans</span>
                <ArrowRight size={14} />
              </button>
            </article>
          </div>

          {/* Founder's Note */}
          <aside className="founder-note" aria-label="Founder's Note">
            <div className="founder-kicker">{dispatch.founder_note.kicker}</div>
            <blockquote className="founder-quote">&ldquo;{dispatch.founder_note.quote}&rdquo;</blockquote>
            <p className="founder-sub">{dispatch.founder_note.context}</p>
          </aside>
        </div>
      </section>

      {/* NATURE-STYLE QUARTERLY FEATURE & RATIONALE */}
      <section className="dispatch-section" id="quarterly-dispatch">
        <div className="ed-container">
          <header className="article-header">
            <div className="article-kicker">{dispatch.kicker}</div>
            <h2 className="article-title">{dispatch.headline}</h2>
            <p className="article-dek">{dispatch.dek}</p>
            <div className="article-byline">
              <span>{dispatch.byline}</span>
              <span>&bull;</span>
              <span>Published {dispatch.published_date}</span>
              <span>&bull;</span>
              <span>{dispatch.reading_time_min} min read</span>
              <span>&bull;</span>
              <span style={{ color: '#1a6b54', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <ShieldCheck size={13} /> Audited against live {dispatch.quarter_label} data
              </span>
            </div>
          </header>

          <article className="article-body">
            <p className="dropcap">{dispatch.lead_paragraph}</p>

            {dispatch.sections.map((sec, idx) => (
              <React.Fragment key={sec.heading}>
                <h3>{sec.heading}</h3>
                {sec.paragraphs.map((para, pIdx) => (
                  <p key={pIdx}>{para}</p>
                ))}
                {sec.callout && (
                  <aside className="article-callout">
                    <strong>{sec.callout.title}:</strong> {sec.callout.body}
                  </aside>
                )}
                {idx === 0 && (
                  <figure className="article-figure">
                    <div className="card-kicker" style={{ marginBottom: 8 }}>
                      <span>Figure 1 · 2026–2100 Global Warming Trajectories (GAIA-BSHP v1.1)</span>
                      <span>20,000 CRN Trials / Regime</span>
                    </div>
                    <TrajectorySVG habitability={habitability} />
                    <figcaption>
                      Median global warming trajectories above 1850–1900 across three correlated socio-technical prior regimes with identical IPCC AR6 climate sensitivity (TCRE 1.65 &plusmn; 0.65 K/TtC). Shaded band shows the 10th–90th percentile spread of the Central Structured Prior.
                    </figcaption>
                  </figure>
                )}
              </React.Fragment>
            ))}

            <h3>Plain-Language Field Guide</h3>
            <div className="glossary-grid">
              {dispatch.glossary.map((item) => (
                <div key={item.term} className="glossary-card">
                  <div className="glossary-term">{item.term}</div>
                  <div className="glossary-def">{item.definition}</div>
                </div>
              ))}
            </div>
          </article>
        </div>
      </section>
    </main>
  );
};
