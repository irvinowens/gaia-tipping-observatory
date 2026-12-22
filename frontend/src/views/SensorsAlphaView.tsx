import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Download,
  ExternalLink,
  Github,
  Layers,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ASSEMBLY_PHASES,
  BOM_ITEMS,
  BomItem,
  getPowerTiers,
  HARD_SAFETY_RULES,
  MAINTENANCE_CADENCE,
  MeasurementMode,
  PowerTierId,
  VALIDATION_WEEKENDS,
  WEATHER_LIMITS,
} from '../data/sensorsAlphaData';

interface SensorsAlphaViewProps {
  githubUrl: string;
}

const STORAGE_KEY = 'gaia_flux_bom_checked_v1';

interface LightboxState {
  src: string;
  alt: string;
  title: string;
  caption: string;
}

function formatPriceRange(min: number, max: number): string {
  const lo = Math.round(min);
  const hi = Math.round(max);
  if (Math.abs(min - max) < 0.05) return `$${min.toFixed(2)}`;
  return `$${lo}–$${hi}`;
}

export const SensorsAlphaView: React.FC<SensorsAlphaViewProps> = ({ githubUrl }) => {
  const [mode, setMode] = useState<MeasurementMode>('co2_core');
  const [floatingKit, setFloatingKit] = useState<boolean>(false);
  const [powerTierId, setPowerTierId] = useState<PowerTierId>('solar_global_south');
  const [copiedMd, setCopiedMd] = useState<boolean>(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [zoomed2x, setZoomed2x] = useState<boolean>(false);

  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(checkedMap));
    } catch {
      // Ignore storage quota / private-browsing errors
    }
  }, [checkedMap]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightbox(null);
        setZoomed2x(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const powerTiers = useMemo(() => getPowerTiers(mode), [mode]);
  const selectedPower = useMemo(
    () => powerTiers.find((t) => t.id === powerTierId) || powerTiers[0],
    [powerTiers, powerTierId]
  );

  const activeItems = useMemo<BomItem[]>(() => {
    const allowedCategories = new Set<BomItem['category']>(['core']);
    if (mode === 'co2_ch4_wetland') allowedCategories.add('ch4');
    if (floatingKit) allowedCategories.add('floating');
    if (powerTierId === 'wall_bench') allowedCategories.add('power_wall');
    else if (powerTierId === 'solar_global_south') {
      allowedCategories.add(mode === 'co2_ch4_wetland' ? 'power_g2' : 'power_g1');
    } else if (powerTierId === 'solar_plug_play') allowedCategories.add('power_w1');
    else if (powerTierId === 'solar_cold_agm') allowedCategories.add('power_cold');
    return BOM_ITEMS.filter((item) => allowedCategories.has(item.category));
  }, [mode, floatingKit, powerTierId]);

  const totals = useMemo(() => {
    let minSum = 0;
    let maxSum = 0;
    let remainingMin = 0;
    let remainingMax = 0;
    let checkedCount = 0;
    for (const item of activeItems) {
      minSum += item.priceMin;
      maxSum += item.priceMax;
      if (checkedMap[item.id]) {
        checkedCount += 1;
      } else {
        remainingMin += item.priceMin;
        remainingMax += item.priceMax;
      }
    }
    return { minSum, maxSum, remainingMin, remainingMax, checkedCount };
  }, [activeItems, checkedMap]);

  const toggleItem = (id: string) => {
    setCheckedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const resetChecklist = () => {
    setCheckedMap({});
  };

  const buildLabel = `${mode === 'co2_core' ? 'Soil CO₂ Core (100% Solderless)' : 'Wetland CO₂ + CH₄'}${
    floatingKit ? ' + Floating Collar' : ''
  } · ${selectedPower.title}`;

  const copyMarkdownList = async () => {
    const lines = [
      `# GAIA Open Flux Chamber v1 (ALPHA · Pre-Bench) — Shopping Checklist`,
      `Configuration: ${buildLabel}`,
      `Estimated Total: ~$${Math.round(totals.minSum)}–$${Math.round(totals.maxSum)} USD`,
      ``,
      ...activeItems.map((it) => {
        const mark = checkedMap[it.id] ? 'x' : ' ';
        const price = formatPriceRange(it.priceMin, it.priceMax);
        return `- [${mark}] **${it.role}** — ${it.partName} (\`${it.sku}\`, ${price}) — ${it.vendorUrl}`;
      }),
      ``,
      `> ALPHA NOTICE: Pre-bench specification. Never use silicone near TGS2611-E00; keep batteries dry-shore ≥2.0 m downwind; never charge standard LiFePO₄ below 0 °C.`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 2200);
    } catch {
      // Clipboard blocked
    }
  };

  const downloadCsv = () => {
    const escCsv = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [
      ['Checked', 'Slot', 'Role', 'Part Name', 'SKU', 'Est. Price Min (USD)', 'Est. Price Max (USD)', 'Vendor URL', 'Notes'],
      ...activeItems.map((it) => [
        checkedMap[it.id] ? 'YES' : 'NO',
        it.slot,
        it.role,
        it.partName,
        it.sku,
        it.priceMin.toFixed(2),
        it.priceMax.toFixed(2),
        it.vendorUrl,
        it.note,
      ]),
    ];
    const csv = rows.map((r) => r.map(escCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gaia-flux-chamber-alpha-bom-${mode}-${powerTierId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const dynamicSafetyPills = useMemo(() => {
    const pills = [...selectedPower.safetyPills];
    if (mode === 'co2_ch4_wetland') {
      pills.push('ZERO silicone anywhere (poisons TGS2611-E00)');
    }
    if (floatingKit) {
      pills.push('Keep battery & panel on dry shore (never on EVA float)');
    }
    return pills;
  }, [selectedPower, mode, floatingKit]);

  const harvestBarMax = selectedPower.harvest1PshWhDay
    ? Math.max(selectedPower.loadWhDay, selectedPower.harvest1PshWhDay, 1) * 1.1
    : 1;

  return (
    <main className="sensors-page">
      {/* Print-only shop sheet header */}
      <div className="print-only-header">
        <strong>GAIA Open Flux Chamber v1 (ALPHA · PRE-BENCH SPECIFICATION)</strong>
        <div>Selected Build: {buildLabel}</div>
        <div>
          Estimated Total: ~${Math.round(totals.minSum)}–${Math.round(totals.maxSum)} USD · Source: gaiatippingobservatory.com/sensors
        </div>
      </div>

      {/* HERO + ALPHA PRE-BENCH BANNER */}
      <section className="sensors-hero">
        <div className="ed-container">
          <div className="sensors-eyebrow-row">
            <span className="alpha-eyebrow-pill">
              <AlertTriangle size={13} />
              <span>ALPHA · PRE-BENCH SPECIFICATION v1.0</span>
            </span>
            <span className="neutral-meta-pill">CERN-OHL-P-2.0 / MIT · ZERO-SOLDERING CO₂ CORE</span>
          </div>

          <h1 className="sensors-h1">
            Open Field Sensors: Measuring Earth&rsquo;s Breath Where Satellites Can&rsquo;t See
          </h1>
          <p className="sensors-lead">
            Parts lists, illustrated wiring guides, and weatherproofing plans for the{' '}
            <strong>GAIA Open Flux Chamber v1</strong>—published openly in <strong>Alpha</strong> before a
            single physical unit has been built, so makers, wetland scientists, and engineers can inspect the
            physics and co-improve the design before v1.0 locks.
          </p>

          {/* Prominent Uncollapsed Alpha Disclaimer + 3-Stage Graduation Bar */}
          <div className="alpha-banner-card" role="region" aria-label="Alpha Quality Disclaimer and Validation Progress">
            <div className="alpha-banner-top">
              <div>
                <div className="alpha-banner-kicker">ALPHA QUALITY — NOT BETA, NOT A RELEASE</div>
                <p className="alpha-banner-copy">
                  We are publishing these plans <strong>before</strong> physically assembling, bench-testing, or
                  field-validating the hardware. Early builders are co-experimenters: expect mechanical fit
                  refinements, wiring adjustments, and firmware updates once physical prototypes meet real soil,
                  rain, and marsh water.
                </p>
              </div>
            </div>

            <ul className="alpha-bullets">
              <li>
                <strong>No physical unit built yet:</strong> Mechanical seals, Mylar solar-heating limits, fan
                acoustics, and empirical <code>TGS2611-E00</code> methane floors are pre-bench specifications—never
                use this prototype as an indoor air-quality or life-safety gas alarm.
              </li>
              <li>
                <strong>Public network ingestion is gated:</strong> No signed <code>sensor-v1.0.0</code> release or
                live <code>VERIFIED_NETWORK</code> upload endpoint is active during Alpha. Community chambers never
                alter <code>GAIA-HSMC</code> global tipping alerts.
              </li>
              <li>
                <strong>Epistemic scope:</strong> Lean 4 machine-checks the exact real-valued equations (
                <code>89</code> theorems across <code>5</code> modules, including <code>15</code> flux-chamber
                theorems in <code>FluxChamber_Physics.lean</code>, zero <code>sorry</code>s, standard axioms
                only)—<em>not</em> unbuilt physical drift, firmware runtime execution, or field weather durability.
              </li>
            </ul>

            {/* 3-Stage Graduation Progress Bar */}
            <div className="stage-ladder" aria-label="Hardware Validation Graduation Stages">
              <div className="stage-step current">
                <div className="stage-dot-row">
                  <span className="stage-dot active" />
                  <span className="stage-tag">STAGE 1 · CURRENT</span>
                </div>
                <div className="stage-title">Alpha · Pre-Bench Spec</div>
                <div className="stage-desc">
                  CAD, BOM, firmware, Lean 4 math &amp; virtualized AOSP BLE complete. <strong>0 physical units built.</strong>
                </div>
              </div>
              <div className="stage-step">
                <div className="stage-dot-row">
                  <span className="stage-dot" />
                  <span className="stage-tag">STAGE 2 · NEXT</span>
                </div>
                <div className="stage-title">Field-Tested Replicate Prototype</div>
                <div className="stage-desc">
                  ≥2–3 physical units, ≥72 h stability, homogeneous CV ≤ 15%, 100% unfiltered logs, physical Android BLE sync &amp; signed SLSA v1.0.0 binary.
                </div>
              </div>
              <div className="stage-step">
                <div className="stage-dot-row">
                  <span className="stage-dot" />
                  <span className="stage-tag">STAGE 3 · RELEASE</span>
                </div>
                <div className="stage-title">Reference-Validated Release</div>
                <div className="stage-desc">
                  Co-located beside calibrated LI-COR / Picarro / certified GC with published Bland–Altman bias &amp; empirical CH₄ MDF.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* EDITORIAL ARGUMENT: WHY COMMUNITY FLUX CHAMBERS MATTER */}
      <section className="sensors-section">
        <div className="ed-container">
          <div className="sensors-editorial-wrap">
            <div className="section-kicker">THE SCIENTIFIC CASE FOR COMMUNITY PARTICIPATION</div>
            <h2 className="sensors-h2">Why Community Flux Chambers Actually Matter</h2>

            <div className="sensors-essay-grid">
              <article className="essay-card">
                <div className="essay-num">01</div>
                <h3>Why a Backyard Air Sensor Is Mostly Climate Theater</h3>
                <p>
                  Bolting a bare CO₂ sensor to a backyard fence feels empowering, yet it rarely tells scientists
                  anything about Earth&rsquo;s climate tipping points. Open air is a swirling soup: a passing delivery
                  truck, a calm night, or a grove of breathing trees can swing local readings by tens of parts per
                  million, burying the slow planetary signal beneath neighborhood noise. Worse, inexpensive gas
                  sensors quietly drift over time, ruining absolute concentration measurements.
                </p>
              </article>

              <article className="essay-card">
                <div className="essay-num">02</div>
                <h3>Turning Drift Into Signal by Measuring Earth&rsquo;s Breath</h3>
                <p>
                  An automated soil and floating-wetland flux chamber (~$154 for the solderless CO₂ core; ~$195 with
                  the methane module, plus power) flips the physics. Every half-hour, a reflective dome seals a
                  known 5.4–6.3 L pocket of air over soil, peat, thawing ground, or marsh water for 8–15 minutes,
                  balanced by a thin Xu pressure-equalizing vent. By tracking the <em>rate of change</em> per minute
                  (<code>dC/dt</code>), steady sensor drift cancels out mathematically, leaving{' '}
                  <em>net ecosystem flux</em>—at roughly a hundredth the cost of a $30,000 commercial laser analyzer.
                </p>
              </article>

              <article className="essay-card">
                <div className="essay-num">03</div>
                <h3>Spotting Real Regime Shifts, Not Local Noise</h3>
                <p>
                  When ground-truth flux chambers across under-monitored tropical wetlands, coastal marshes, and
                  permafrost margins are paired with satellites, NOAA baselines, and open Bayesian models, scientists
                  gain sharper eyes on real biogeochemical pivots—distinguishing post-rain soil carbon bursts (the{' '}
                  <em>Birch effect</em>) or marsh methane bubbling (<em>ebullition</em>) from saltwater{' '}
                  <em>sulfate inhibition</em>. Note that <code>TGS2611-E00</code> targets wetland/compost hotspots
                  (pre-bench floor ~15–30+ mg C m⁻² d⁻¹), not trace upland soil CH₄ uptake.
                </p>
              </article>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE BUILD CONFIGURATOR & LIVE ENERGY/COST SUMMARY */}
      <section className="sensors-section sensors-section-alt" id="configurator">
        <div className="ed-container">
          <div className="section-kicker">INTERACTIVE BUILD WORKBENCH</div>
          <h2 className="sensors-h2">Configure Your Alpha Sensor &amp; Solar Kit</h2>
          <p className="sensors-sub">
            Pick your measurement target and climate power tier. Costs, parts, daily Watt-hour energy margins
            (machine-checked in Lean 4 Theorem F7.2 at 48 closures/day), and safety callouts update automatically.
          </p>

          <div className="config-layout">
            <div className="config-controls">
              <div className="config-group">
                <div className="config-group-label">1. Measurement Mode</div>
                <div className="mode-grid">
                  <button
                    type="button"
                    className={`choice-card ${mode === 'co2_core' ? 'selected' : ''}`}
                    onClick={() => setMode('co2_core')}
                    aria-pressed={mode === 'co2_core'}
                  >
                    <div className="choice-top">
                      <span className="choice-title">Soil CO₂ Core</span>
                      <span className="choice-pill emerald">100% Solderless</span>
                    </div>
                    <div className="choice-price">~$154.35 core + $26–$34 power rails</div>
                    <p className="choice-desc">
                      SCD-41 CO₂ + SHT45 PTFE + BMP580 barometer + DS3231 RTC + MicroSD. Wago 221 &amp; screwdriver only.
                    </p>
                  </button>

                  <button
                    type="button"
                    className={`choice-card ${mode === 'co2_ch4_wetland' ? 'selected' : ''}`}
                    onClick={() => setMode('co2_ch4_wetland')}
                    aria-pressed={mode === 'co2_ch4_wetland'}
                  >
                    <div className="choice-top">
                      <span className="choice-title">Wetland CO₂ + CH₄</span>
                      <span className="choice-pill cerulean">+$37–$41</span>
                    </div>
                    <div className="choice-price">Adds ADS1115 + Figaro TGS2611-E00</div>
                    <p className="choice-desc">
                      Detects wetland, peatland &amp; compost CH₄ fluxes + ebullition. Optional JLCPCB Carrier PCB (~$6–$9) keeps assembly solderless.
                    </p>
                  </button>
                </div>

                <label className={`addon-toggle ${floatingKit ? 'selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={floatingKit}
                    onChange={(e) => setFloatingKit(e.target.checked)}
                  />
                  <div>
                    <div className="addon-title">
                      Add Floating Wetland Collar Kit <span className="mono">(+$6–$10)</span>
                    </div>
                    <div className="addon-desc">
                      Closed-cell EVA flotation donut + 120 mm PVC water-seal skirt + 300 g 316SS ballast ring + shore tether.
                    </div>
                  </div>
                </label>
              </div>

              <div className="config-group">
                <div className="config-group-label">2. Power &amp; Climate Tier</div>
                <div className="power-grid">
                  {powerTiers.map((tier) => (
                    <button
                      key={tier.id}
                      type="button"
                      className={`choice-card ${powerTierId === tier.id ? 'selected' : ''}`}
                      onClick={() => setPowerTierId(tier.id)}
                      aria-pressed={powerTierId === tier.id}
                    >
                      <div className="choice-top">
                        <span className="choice-code">{tier.code}</span>
                        <span className="choice-price-sm">
                          +${tier.priceMin}–${tier.priceMax}
                        </span>
                      </div>
                      <div className="choice-title">{tier.title}</div>
                      <p className="choice-desc">{tier.subtitle}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Sticky Live Build Summary Card */}
            <aside className="summary-card" aria-label="Selected Build Summary">
              <div className="summary-kicker">LIVE BUILD SUMMARY</div>
              <div className="summary-total">
                ~${Math.round(totals.minSum)}–${Math.round(totals.maxSum)}
                <span className="summary-currency"> USD</span>
              </div>
              <div className="summary-config-name">{buildLabel}</div>

              <div className="summary-divider" />

              <div className="energy-box">
                <div className="energy-head">
                  <span>Daily Energy Margin (1.0 PSH Overcast)</span>
                  <span className="mono energy-status">
                    {selectedPower.harvest1PshWhDay ? 'NET-POSITIVE ✓' : 'CONTINUOUS AC'}
                  </span>
                </div>
                {selectedPower.harvest1PshWhDay ? (
                  <div className="energy-bars">
                    <div className="ebar-row">
                      <span className="ebar-label">Load</span>
                      <div className="ebar-track">
                        <div
                          className="ebar-fill load"
                          style={{ width: `${Math.min(100, (selectedPower.loadWhDay / harvestBarMax) * 100)}%` }}
                        />
                      </div>
                      <span className="mono ebar-val">{selectedPower.loadWhDay.toFixed(2)} Wh/d</span>
                    </div>
                    <div className="ebar-row">
                      <span className="ebar-label">1.0 PSH</span>
                      <div className="ebar-track">
                        <div
                          className="ebar-fill harvest"
                          style={{
                            width: `${Math.min(100, (selectedPower.harvest1PshWhDay / harvestBarMax) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="mono ebar-val">{selectedPower.harvest1PshWhDay.toFixed(2)} Wh/d</span>
                    </div>
                  </div>
                ) : (
                  <div className="mono energy-ac-note">
                    Load: {selectedPower.loadWhDay.toFixed(2)} Wh/d · Powered via UL 12 V 3–5 A wall brick
                  </div>
                )}
                <div className="energy-meta">
                  <strong>Zero-Sun Buffer:</strong> {selectedPower.autonomyText}
                </div>
                <div className="energy-note">{selectedPower.climateNote}</div>
              </div>

              <div className="summary-divider" />

              <div className="summary-pills">
                <div className="summary-pills-label">Active Safety Reminders</div>
                {dynamicSafetyPills.map((p) => (
                  <div key={p} className="safety-micro-pill">
                    <ShieldAlert size={13} />
                    <span>{p}</span>
                  </div>
                ))}
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* INTERACTIVE SHOPPING CHECKLIST */}
      <section className="sensors-section" id="bom-checklist">
        <div className="ed-container">
          <div className="bom-header">
            <div>
              <div className="section-kicker">VERIFIED PARTS &amp; DIRECT VENDOR LINKS</div>
              <h2 className="sensors-h2" style={{ marginTop: 4, marginBottom: 6 }}>
                Your Custom Parts List ({activeItems.length} items)
              </h2>
              <div className="bom-progress-row">
                <div className="bom-progress-track">
                  <div
                    className="bom-progress-fill"
                    style={{
                      width: `${activeItems.length > 0 ? (totals.checkedCount / activeItems.length) * 100 : 0}%`,
                    }}
                  />
                </div>
                <span className="mono bom-progress-text">
                  {totals.checkedCount} of {activeItems.length} checked · ~${Math.round(totals.remainingMin)}–$
                  {Math.round(totals.remainingMax)} remaining
                </span>
              </div>
            </div>

            <div className="bom-toolbar">
              <button type="button" className="btn-ed-secondary" onClick={copyMarkdownList}>
                {copiedMd ? <Check size={15} /> : <ClipboardCopy size={15} />}
                <span>{copiedMd ? 'Copied ✓' : 'Copy Markdown'}</span>
              </button>
              <button type="button" className="btn-ed-secondary" onClick={downloadCsv}>
                <Download size={15} />
                <span>Export CSV</span>
              </button>
              <button type="button" className="btn-ed-primary" onClick={() => window.print()}>
                <Printer size={15} />
                <span>Print Bench Sheet</span>
              </button>
              <button
                type="button"
                className="btn-ed-ghost"
                onClick={resetChecklist}
                title="Clear all checked boxes"
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="bom-list" role="list">
            {activeItems.map((item) => {
              const isChecked = Boolean(checkedMap[item.id]);
              return (
                <div
                  key={item.id}
                  role="listitem"
                  className={`bom-row ${isChecked ? 'checked' : ''}`}
                >
                  <label className="bom-check-wrap" aria-label={`Mark ${item.role} as ordered`}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleItem(item.id)}
                    />
                    <span className="bom-check-box" aria-hidden="true">
                      {isChecked && <Check size={13} strokeWidth={3} />}
                    </span>
                  </label>

                  <div className="bom-main">
                    <div className="bom-title-line">
                      <span className="bom-slot mono">{item.slot}</span>
                      <span className="bom-role">{item.role}</span>
                      {item.warningBadge && <span className="bom-warn-tag">{item.warningBadge}</span>}
                    </div>
                    <div className="bom-part">{item.partName}</div>
                    <div className="bom-sku mono">{item.sku}</div>
                    <div className="bom-note">{item.note}</div>
                  </div>

                  <div className="bom-right">
                    <div className="bom-price mono">{formatPriceRange(item.priceMin, item.priceMax)}</div>
                    <a
                      href={item.vendorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bom-vendor-link"
                    >
                      <span>{item.vendorLabel}</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="banned-parts-strip">
            <strong>Hardware Traps to Avoid:</strong> Never use unmodified SparkFun Qwiic <code>2.2 kΩ</code> boards
            (pushes I²C sink current to <code>3.93 mA &gt; 3.00 mA</code>), <code>TGS2611-C00</code> (unfiltered),{' '}
            <code>CN3791</code> (1S 4.2 V Li-ion—burns on 12 V), $8 backlit-LCD blue PWM bricks (<code>7.2 Wh/d</code>{' '}
            idle waste), relay+LED <code>XH-M609</code> LVD modules, 5 V USB power banks (auto-shutoff), or{' '}
            <code>Hobbywing 3A UBEC</code> (<code>26 V</code> max) on solar.
          </div>
        </div>
      </section>

      {/* 6 NON-NEGOTIABLE SAFETY & ENVIRONMENTAL RULES (PERMANENTLY EXPANDED) */}
      <section className="sensors-section sensors-section-alt" id="safety-rules">
        <div className="ed-container">
          <div className="section-kicker">READ BEFORE BUILDING — NEVER SKIP</div>
          <h2 className="sensors-h2">Six Non-Negotiable Safety &amp; Environmental Rules</h2>
          <p className="sensors-sub">
            These rules protect your hardware, prevent methane sensor poisoning, and keep wetlands free of lead
            contamination.
          </p>

          <div className="safety-grid">
            {HARD_SAFETY_RULES.map((rule) => (
              <div key={rule.id} className={`safety-card tone-${rule.severity}`}>
                <div className="safety-card-title">{rule.title}</div>
                <p className="safety-card-body">{rule.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3 ILLUSTRATED STEP-BY-STEP ASSEMBLY PHASES */}
      <section className="sensors-section" id="assembly-guide">
        <div className="ed-container">
          <div className="section-kicker">ILLUSTRATED BUILD WALKTHROUGH</div>
          <h2 className="sensors-h2">Three-Phase Assembly &amp; Outdoor Setup</h2>
          <p className="sensors-sub">
            Designed for lightly technical builders with zero soldering on the CO₂ core. Tap any illustration to
            open the 1×/2× zoom viewer for fine wiring and drip-loop details.
          </p>

          <div className="phases-stack">
            {ASSEMBLY_PHASES.map((phase) => (
              <article key={phase.id} className="phase-card">
                <div className="phase-plate-wrap">
                  <button
                    type="button"
                    className="phase-plate-btn"
                    onClick={() => {
                      setZoomed2x(false);
                      setLightbox({
                        src: phase.imageSrc,
                        alt: phase.imageAlt,
                        title: phase.title,
                        caption: phase.caption,
                      });
                    }}
                    aria-label={`Zoom diagram: ${phase.title}`}
                  >
                    <img src={phase.imageSrc} alt={phase.imageAlt} className="phase-plate-img" loading="lazy" />
                    <span className="diagram-zoom-btn">
                      <ZoomIn size={14} />
                      <span>Zoom Diagram</span>
                    </span>
                  </button>
                  <div className="phase-caption">{phase.caption}</div>
                </div>

                <div className="phase-content">
                  <div className="phase-head">
                    <span className="phase-kicker mono">{phase.phaseLabel}</span>
                    <span className="choice-pill emerald">{phase.badge}</span>
                  </div>
                  <h3 className="phase-title">{phase.title}</h3>
                  <ol className="phase-steps">
                    {phase.steps.map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ol>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* WEATHER LIMITS, MAINTENANCE & 3-WEEKEND VALIDATION */}
      <section className="sensors-section sensors-section-alt" id="field-ops">
        <div className="ed-container">
          <div className="section-kicker">REAL-WORLD DURABILITY &amp; SHAKEDOWN</div>
          <h2 className="sensors-h2">Weather Envelope &amp; Field Maintenance Schedule</h2>

          <div className="weather-grid">
            {WEATHER_LIMITS.map((w) => (
              <div key={w.title} className="weather-card">
                <div className="weather-top">
                  <span className="weather-title">{w.title}</span>
                  <span className={`choice-pill ${w.tone}`}>{w.status}</span>
                </div>
                <p className="weather-text">{w.text}</p>
              </div>
            ))}
          </div>

          <div className="maintenance-grid">
            {MAINTENANCE_CADENCE.map((m) => (
              <div key={m.interval} className="maint-card">
                <div className="maint-top">
                  <div>
                    <div className="maint-interval">{m.interval}</div>
                    <div className="maint-sub">{m.subtitle}</div>
                  </div>
                  <span className="mono maint-dur">{m.duration}</span>
                </div>
                <ul className="maint-list">
                  {m.items.map((it, i) => (
                    <li key={i}>{it}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="validation-block">
            <div className="section-kicker" style={{ marginTop: 42 }}>
              THREE-WEEKEND PHYSICAL SHAKEDOWN PROTOCOL
            </div>
            <h3 className="sensors-h3">How We Plan to Validate the First Prototypes</h3>
            <div className="weekends-grid">
              {VALIDATION_WEEKENDS.map((wk) => (
                <div key={wk.weekend} className="weekend-card">
                  <div className="weekend-badge mono">{wk.weekend}</div>
                  <h4 className="weekend-title">{wk.title}</h4>
                  <p className="weekend-setup">{wk.setup}</p>
                  <div className="weekend-metrics">
                    <div>
                      <span className="wk-label">Expected CO₂:</span>{' '}
                      <span className="mono">{wk.co2Expected}</span>
                    </div>
                    <div>
                      <span className="wk-label">Expected CH₄:</span>{' '}
                      <span className="mono">{wk.ch4Expected}</span>
                    </div>
                    <div>
                      <span className="wk-label">Pass Gate:</span> {wk.passCriteria}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* OPEN SENSOR NETWORK, DATA INTEGRITY & ANDROID COMPANION APP */}
      <section className="sensors-section" id="open-network">
        <div className="ed-container">
          <div className="ecosystem-grid">
            {/* Open Sensor Network & Integrity Policy */}
            <article className="eco-card">
              <div className="eco-head">
                <span className="choice-pill emerald">
                  <Layers size={12} /> OPEN SENSOR NETWORK
                </span>
                <span className="mono eco-license">COSORE · BAWLD-CH4 · PDDL-1.0 / CC0</span>
              </div>
              <h3 className="eco-title">Our Commitment to Open Sensor Networks &amp; Data Integrity</h3>
              <p>
                Climate data loses half its power when locked inside a private dashboard. From day one, GAIA is
                designed to live inside the open environmental sensor ecosystem—not compete with it. Every chamber
                logs open-licensed datasets aligned with established research schemas (<strong>COSORE</strong> for
                soil respiration and <strong>BAWLD-CH4</strong> for wetland methane) so any university lab, local
                NGO, or student worldwide can inspect and reuse verified measurements.
              </p>
              <p>
                We plan to rely on existing open environmental sensor networks for as long as they can serve the
                community. Only if global participation outgrows what existing open networks can carry—specifically
                the full raw 5-second closure time series required for independent auditing—will we evaluate
                dedicated, openly governed community storage infrastructure.
              </p>

              <div className="integrity-box">
                <div className="integrity-title">
                  <ShieldCheck size={15} /> Zero-DRM Firmware &amp; Two-Tier Scientific Quarantine (Post-Alpha)
                </div>
                <p>
                  All firmware (<code>MIT</code>) and hardware (<code>CERN-OHL-P-2.0 / MIT</code>) have{' '}
                  <strong>zero DRM and zero flash lockouts</strong>. Once physical validation unlocks v1.0 ingestion:
                </p>
                <ul>
                  <li>
                    <strong><code>VERIFIED_NETWORK</code>:</strong> Requires official tagged CI builds verified by{' '}
                    <code>SHA256SUMS.txt</code> + SLSA Level 3 Sigstore attestation <em>plus</em> mandatory raw
                    5-second measurands independently recomputed server-side (preventing silent unit or
                    humidity-gate bugs).
                  </li>
                  <li>
                    <strong><code>COMMUNITY_CUSTOM_UNVERIFIED</code>:</strong> Tinkerers and researchers building
                    modified firmware from source are warmly welcomed in an open sandbox tier with automatic
                    math-parity diff reports and fork-SHA privacy redaction—and can graduate improvements via PR.
                  </li>
                  <li>
                    <strong>Hard Air-Gap:</strong> Neither tier ever alters <code>GAIA-HSMC</code> global tipping
                    alerts, which remain fed strictly by authoritative primary feeds (NOAA GML, NASA GISTEMP, MERRA-2).
                  </li>
                </ul>
              </div>
            </article>

            {/* Mobile Companion App — Pending Physical Testing, Starting with Android */}
            <article className="eco-card">
              <div className="eco-head">
                <span className="choice-pill amber">
                  <Smartphone size={12} /> PENDING PHYSICAL TESTING
                </span>
                <span className="mono eco-license">ANDROID FIRST · AOSP / ZERO PLAY SERVICES</span>
              </div>
              <h3 className="eco-title">Mobile Companion Apps — Starting with Android</h3>
              <p>
                Our companion mobile app is <strong>pending real physical hardware testing</strong>. Its Bluetooth
                Low Energy (BLE) sync stack, packet CRC-32 checks, and walk-by user flow have been verified
                end-to-end against a virtualized ESP32-S3 chamber in headless AOSP simulation—not yet over real
                2.4 GHz field radios, foliage attenuation, or OEM Android Bluetooth stacks.
              </p>
              <p>
                We are starting with <strong>Android first</strong> because Android is what the majority of people
                worldwide—especially citizen scientists and field teams across the Global South and Asia—carry. The
                app is built <strong>AOSP-ready with zero Google Play Services required</strong>, using ultra-low-power,
                strictly <strong>read-only walk-by BLE sync</strong>: no Wi-Fi setup, no cellular subscription, and
                no Bluetooth pairing popups. Walk past a remote marsh or forest chamber, collect the latest flux
                closures automatically, and upload when back in coverage.
              </p>

              <div className="ble-spec-strip">
                <div>
                  <span className="wk-label">BLE Active RF TX Energy (Lean 4 F7.3–F7.4):</span>{' '}
                  <span className="mono">0.01782 Wh/d</span> (&lt;1% of CO₂ core load at 4.0 s advertising; note
                  empirical ESP32-S3 light-sleep modem retention ~0.04–0.08 Wh/d is verified on physical bench).
                </div>
              </div>

              <div className="collab-cta-box">
                <div className="collab-cta-title">
                  <Wrench size={15} /> Help Us Stress-Test Alpha Before v1.0 Locks
                </div>
                <p>
                  Good open hardware gets built in public by critics as much as enthusiasts. Inspect the CAD,
                  Lean 4 proofs, firmware, and parts lists on GitHub—spot failure modes, challenge our calibration
                  math, or suggest locally available parts in your region.
                </p>
                <div className="collab-cta-actions">
                  <a
                    href={`${githubUrl}/tree/main/hardware/gaia-flux-chamber-v1`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-ed-primary"
                  >
                    <Github size={15} />
                    <span>Inspect Alpha Hardware Repo</span>
                    <ExternalLink size={13} />
                  </a>
                  <a
                    href={`${githubUrl}/issues/new`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-ed-secondary"
                  >
                    <span>Report a Flaw or Suggest Parts</span>
                  </a>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* ACCESSIBLE 1x / 2x TAP-TO-ZOOM LIGHTBOX MODAL */}
      {lightbox && (
        <div
          className="diagram-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Diagram zoom: ${lightbox.title}`}
          onClick={() => {
            setLightbox(null);
            setZoomed2x(false);
          }}
        >
          <div className="lightbox-topbar" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-title">{lightbox.title}</div>
            <div className="lightbox-actions">
              <button
                type="button"
                className="lightbox-btn"
                onClick={() => setZoomed2x((z) => !z)}
                aria-label={zoomed2x ? 'Zoom out to 1x' : 'Zoom in to 2x'}
              >
                {zoomed2x ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
                <span>{zoomed2x ? '1× Fit' : '2× Zoom'}</span>
              </button>
              <button
                type="button"
                className="lightbox-btn"
                onClick={() => {
                  setLightbox(null);
                  setZoomed2x(false);
                }}
                aria-label="Close diagram viewer"
              >
                <X size={17} />
                <span>Close</span>
              </button>
            </div>
          </div>

          <div className="lightbox-stage" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightbox.src}
              alt={lightbox.alt}
              className={`lightbox-img ${zoomed2x ? 'zoomed-2x' : ''}`}
              onClick={() => setZoomed2x((z) => !z)}
            />
          </div>

          <div className="lightbox-caption" onClick={(e) => e.stopPropagation()}>
            {lightbox.caption}
          </div>
        </div>
      )}
    </main>
  );
};
