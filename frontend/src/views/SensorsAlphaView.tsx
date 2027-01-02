import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Download,
  ExternalLink,
  Github,
  Info,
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
  BOM_ITEMS,
  BomItem,
  getPowerTiers,
  HARD_SAFETY_RULES,
  MAINTENANCE_CADENCE,
  McuOption,
  MeasurementMode,
  PowerTierId,
  REQUIRED_TOOLS,
  TGS2611_ASCII_SCHEMATIC,
  VALIDATION_WEEKENDS,
  WEATHER_LIMITS,
} from '../data/sensorsAlphaData';
import {
  ASSEMBLY_VARIANTS,
  AssemblyVariantId,
  getStepsForVariant,
  PartSubsystem,
} from '../data/sensorsAssemblyManual';
import {
  buildDigiKeyCartCsv,
  buildShoppingCartItems,
  CartLineItem,
  MAINTAINER_AMAZON_REFERENCE_LIST_URL,
  STORE_CART_META,
  StoreId,
} from '../data/sensorsCartData';

interface SensorsAlphaViewProps {
  githubUrl: string;
}

const STORAGE_KEY = 'gaia_flux_bom_checked_v3';
const HEATHKIT_STORAGE_KEY = 'gaia_flux_heathkit_v1';

const SUBSYSTEM_DOT_COLOR: Record<PartSubsystem, string> = {
  mech: '#102330',
  power: '#b84a27',
  sensors: '#1a6b54',
  ch4: '#a8640b',
  wetland: '#1e6288',
};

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

const STORE_BUTTON_LABEL: Record<StoreId, string> = {
  digikey: 'Buy at DigiKey ↗',
  pololu: 'Buy at Pololu ↗',
  amazon: 'Find on Amazon ↗',
  specialty_ch4: 'Find Stock (Octopart) ↗',
};

export const SensorsAlphaView: React.FC<SensorsAlphaViewProps> = ({ githubUrl }) => {
  const [mode, setMode] = useState<MeasurementMode>('co2_core');
  const [mcu, setMcu] = useState<McuOption>('feather_s3');
  const [floatingKit, setFloatingKit] = useState<boolean>(false);
  const [powerTierId, setPowerTierId] = useState<PowerTierId>('solar_global_south');
  const [has3dPrinter, setHas3dPrinter] = useState<boolean>(true);
  const [bomViewMode, setBomViewMode] = useState<'by_store' | 'by_slot'>('by_store');
  const [copiedMd, setCopiedMd] = useState<boolean>(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [zoomed2x, setZoomed2x] = useState<boolean>(false);

  const activeVariant: AssemblyVariantId = useMemo(() => {
    if (floatingKit) return 'wetland_float_ch4';
    if (mode === 'co2_ch4_wetland') return 'soil_co2_ch4';
    return 'soil_co2';
  }, [mode, floatingKit]);

  const selectManualVariant = (variant: AssemblyVariantId) => {
    if (variant === 'soil_co2') {
      setMode('co2_core');
      setFloatingKit(false);
    } else if (variant === 'soil_co2_ch4') {
      setMode('co2_ch4_wetland');
      setFloatingKit(false);
    } else {
      setMode('co2_ch4_wetland');
      setFloatingKit(true);
    }
  };

  const manualSteps = useMemo(() => getStepsForVariant(activeVariant), [activeVariant]);

  const [heathkitMap, setHeathkitMap] = useState<Record<string, Record<string, boolean>>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(HEATHKIT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(HEATHKIT_STORAGE_KEY, JSON.stringify(heathkitMap));
    } catch {
      // Ignore storage errors
    }
  }, [heathkitMap]);

  const variantChecks = heathkitMap[activeVariant] || {};
  const toggleHeathkitCheck = (checkId: string) => {
    setHeathkitMap((prev) => ({
      ...prev,
      [activeVariant]: {
        ...(prev[activeVariant] || {}),
        [checkId]: !(prev[activeVariant] || {})[checkId],
      },
    }));
  };
  const resetVariantChecks = () => {
    setHeathkitMap((prev) => ({ ...prev, [activeVariant]: {} }));
  };

  const totalHeathkitChecks = useMemo(
    () => manualSteps.reduce((acc, st) => acc + st.heathkitChecks.length, 0),
    [manualSteps]
  );
  const completedHeathkitChecks = useMemo(
    () =>
      manualSteps.reduce(
        (acc, st) => acc + st.heathkitChecks.filter((c) => Boolean(variantChecks[c.id])).length,
        0
      ),
    [manualSteps, variantChecks]
  );
  const verifiedStepCount = useMemo(
    () =>
      manualSteps.filter((st) => st.heathkitChecks.every((c) => Boolean(variantChecks[c.id]))).length,
    [manualSteps, variantChecks]
  );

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
      // Ignore storage errors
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

  const powerTiers = useMemo(() => getPowerTiers(mode, mcu), [mode, mcu]);
  const selectedPower = useMemo(
    () => powerTiers.find((t) => t.id === powerTierId) || powerTiers[0],
    [powerTiers, powerTierId]
  );

  const activeItems = useMemo<BomItem[]>(() => {
    const allowedCategories = new Set<BomItem['category']>([
      'core',
      mcu === 'feather_s3' ? 'mcu_feather' : 'mcu_devkitc',
    ]);
    if (mode === 'co2_ch4_wetland') allowedCategories.add('ch4');
    if (floatingKit) allowedCategories.add('floating');
    if (powerTierId === 'wall_bench') allowedCategories.add('power_wall');
    else if (powerTierId === 'solar_global_south') {
      if (mode === 'co2_ch4_wetland') {
        allowedCategories.add('power_g2');
        allowedCategories.add(mcu === 'devkitc_s3' ? 'power_g2_60w' : 'power_g2_50w');
      } else {
        allowedCategories.add('power_g1');
      }
    } else if (powerTierId === 'solar_plug_play') allowedCategories.add('power_w1');
    else if (powerTierId === 'solar_cold_agm') allowedCategories.add('power_cold');
    return BOM_ITEMS.filter((item) => allowedCategories.has(item.category));
  }, [mode, mcu, floatingKit, powerTierId]);

  const cartItems = useMemo<CartLineItem[]>(
    () => buildShoppingCartItems({ mode, mcu, powerTierId, floatingKit, has3dPrinter }),
    [mode, mcu, powerTierId, floatingKit, has3dPrinter]
  );

  const cartGroups = useMemo(() => {
    const order: StoreId[] = ['digikey', 'pololu', 'amazon', 'specialty_ch4'];
    return order
      .map((storeId) => {
        const items = cartItems.filter((it) => it.store === storeId);
        let minSum = 0;
        let maxSum = 0;
        let checked = 0;
        for (const it of items) {
          minSum += it.priceMin;
          maxSum += it.priceMax;
          if (checkedMap[it.id]) checked += 1;
        }
        return {
          meta: STORE_CART_META[storeId],
          items,
          minSum,
          maxSum,
          checked,
        };
      })
      .filter((g) => g.items.length > 0);
  }, [cartItems, checkedMap]);

  const totals = useMemo(() => {
    let minSum = 0;
    let maxSum = 0;
    let remainingMin = 0;
    let remainingMax = 0;
    let checkedCount = 0;
    const list = bomViewMode === 'by_store' ? cartItems : activeItems;
    for (const item of list) {
      minSum += item.priceMin;
      maxSum += item.priceMax;
      if (checkedMap[item.id]) {
        checkedCount += 1;
      } else {
        remainingMin += item.priceMin;
        remainingMax += item.priceMax;
      }
    }
    return { minSum, maxSum, remainingMin, remainingMax, checkedCount, totalCount: list.length };
  }, [activeItems, cartItems, bomViewMode, checkedMap]);

  const toggleItem = (id: string) => {
    setCheckedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const resetChecklist = () => {
    setCheckedMap({});
  };

  const downloadDigiKeyCsv = () => {
    const csv = buildDigiKeyCartCsv(cartItems);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gaia-digikey-cart-${mode}-${mcu}-${powerTierId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mcuLabel = mcu === 'feather_s3' ? 'Feather ESP32-S3' : 'ESP32-S3-DevKitC-1';
  const buildLabel = `${mode === 'co2_core' ? 'CO₂ Only — Soil Core' : 'CO₂ + CH₄ — Hotspot Module'} · ${mcuLabel}${
    floatingKit ? ' + OD 520 mm Floating Collar' : ' (Ground Soil Collar)'
  } · ${selectedPower.title}`;

  const copyMarkdownList = async () => {
    const lines = [
      `# GAIA Open Flux Chamber v1 (Rev 2 Alpha · Pre-Bench) — Shopping Checklist`,
      `Configuration: ${buildLabel}`,
      `Estimated Single-Unit Street Total: ~$${Math.round(totals.minSum)}–$${Math.round(totals.maxSum)} USD`,
      ``,
      ...(bomViewMode === 'by_store'
        ? cartGroups.flatMap((g) => [
            `## ${g.meta.title} (${g.items.length} items)`,
            ...g.items.map((it) => {
              const mark = checkedMap[it.id] ? 'x' : ' ';
              const qtyText = it.unitLabel ? `${it.unitLabel}` : `Qty ×${it.qty}`;
              return `- [${mark}] **${qtyText}** — ${it.name}${it.mpn ? ` (\`${it.mpn}\`)` : ''} — [Link](${it.url})${it.pickSpec ? ` · _${it.pickSpec}_` : ''}`;
            }),
            ``,
          ])
        : activeItems.map((it) => {
            const mark = checkedMap[it.id] ? 'x' : ' ';
            const price = formatPriceRange(it.priceMin, it.priceMax);
            const links = it.vendorLinks.map((v) => `[${v.label}](${v.url})`).join(' · ');
            return `- [${mark}] **${it.role}** — ${it.partName} (\`${it.sku}\`, ${price}) — ${links}`;
          })),
      ``,
      `> ALPHA NOTICE: Pre-bench specification requiring minimal through-hole soldering (~15–43 large pins, zero SMD). Never use silicone near TGS2611-E00; keep Box 1 dry-shore ≥2.0 m downwind; never charge standard LiFePO₄ < 0 °C.`,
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
      ['Checked', 'Slot', 'Role', 'Part Name', 'SKU', 'Est. Price Min (USD)', 'Est. Price Max (USD)', 'Vendor URLs', 'Notes'],
      ...activeItems.map((it) => [
        checkedMap[it.id] ? 'YES' : 'NO',
        it.slot,
        it.role,
        it.partName,
        it.sku,
        it.priceMin.toFixed(2),
        it.priceMax.toFixed(2),
        it.vendorLinks.map((v) => `${v.label}: ${v.url}`).join(' | '),
        it.note,
      ]),
    ];
    const csv = rows.map((r) => r.map(escCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gaia-flux-chamber-alpha-bom-${mode}-${mcu}-${powerTierId}${floatingKit ? '-floating' : ''}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const dynamicSafetyPills = useMemo(() => {
    const pills = [...selectedPower.safetyPills];
    if (mcu === 'devkitc_s3') {
      pills.push('DevKitC-1: PID 4209 Red -> 3V3 ONLY; plug USB-C into UART port');
    }
    if (mode === 'co2_ch4_wetland') {
      pills.push('ZERO silicone anywhere (poisons TGS2611-E00); ~22 perfboard solder joints');
    }
    if (floatingKit) {
      pills.push('Keep Box 1 & solar panel on dry shore above flood line; mount Box 2 at 180° counterweight');
      pills.push('NEVER moor by the 16 AWG power cord — use sliding guide poles or a Y-bridle rope on M6 float lugs with 20–30% cable slack');
    }
    return pills;
  }, [selectedPower, mode, mcu, floatingKit]);

  const harvestBarMax = selectedPower.harvest1PshWhDay
    ? Math.max(selectedPower.loadWhDay, selectedPower.harvest1PshWhDay, 1) * 1.12
    : 1;

  return (
    <main className="sensors-page">
      {/* Print-only shop sheet header */}
      <div className="print-only-header">
        <strong>GAIA Open Flux Chamber v1 (REV 2 ALPHA · PRE-BENCH SPECIFICATION)</strong>
        <div>Selected Build: {buildLabel}</div>
        <div>
          Estimated Single-Unit Street Total: ~${Math.round(totals.minSum)}–${Math.round(totals.maxSum)} USD (+ shipping) · gaiatippingobservatory.com/sensors
        </div>
      </div>

      {/* HERO + ALPHA PRE-BENCH BANNER */}
      <section className="sensors-hero">
        <div className="ed-container">
          <div className="sensors-eyebrow-row">
            <span className="alpha-eyebrow-pill">
              <AlertTriangle size={13} />
              <span>ALPHA · REV 2 PRE-BENCH SPECIFICATION</span>
            </span>
            <span className="neutral-meta-pill">CERN-OHL-P-2.0 / MIT · MINIMAL THROUGH-HOLE SOLDERING (ZERO SMD)</span>
          </div>

          <h1 className="sensors-h1">
            Open Field Sensors: Ground-Level Flux Chambers That Complement Satellites (Alpha Design)
          </h1>
          <p className="sensors-lead">
            Adversarially audited parts lists, wiring schematics, CAD, and weatherproofing guides for the{' '}
            <strong>GAIA Open Flux Chamber v1 (Rev 2 Alpha)</strong>—published openly in <strong>Alpha</strong>{' '}
            before a single physical unit has been assembled, so makers, wetland scientists, and engineers can
            inspect the physics and co-improve the design before v1.0 locks.
          </p>

          {/* Prominent Uncollapsed Alpha Disclaimer + 3-Stage Graduation Bar */}
          <div className="alpha-banner-card" role="region" aria-label="Alpha Quality Disclaimer and Validation Progress">
            <div className="alpha-banner-top">
              <div>
                <div className="alpha-banner-kicker">ALPHA QUALITY — NOT BETA, NOT A RELEASE</div>
                <p className="alpha-banner-copy">
                  We are publishing these plans <strong>before</strong> physically assembling, bench-testing, or
                  field-validating a single prototype. Early builders are co-experimenters: expect mechanical fit
                  refinements, wiring adjustments, and firmware updates once physical units meet real soil, rain,
                  and marsh water.
                </p>
              </div>
            </div>

            <ul className="alpha-bullets">
              <li>
                <strong>Honest soldering scope:</strong> All 4–5 gas/environmental sensors are plug-and-play{' '}
                <strong>STEMMA QT</strong> (zero tiny SMD parts), while verified low-quiescent regulators (
                <code>Pololu #2850/#4092/#2809</code>) require <strong>~15–43 large, beginner-friendly through-hole solder joints</strong>{' '}
                (optional CH₄ perfboard adds ~22 joints; a pre-assembled v1.1 Carrier PCB is planned, not yet published).
              </li>
              <li>
                <strong>No physical unit built yet &amp; public ingestion gated:</strong> Mechanical seals, foil
                thermal limits, and empirical <code>TGS2611-E00</code> methane floors are pre-bench specs. No signed{' '}
                <code>sensor-v1.0.0</code> release or live upload endpoint is active during Alpha, and community
                chambers never alter <code>GAIA-HSMC</code> global tipping alerts. Never use as a life-safety alarm.
              </li>
              <li>
                <strong>Epistemic scope:</strong> Lean 4 machine-checks the exact real-valued equations (
                <code>91</code> theorems across <code>5</code> modules, including <code>17</code> flux-chamber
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
                  Adversarially audited Rev 2 CAD/BOM/firmware, Lean 4 (91/91) &amp; virtualized AOSP BLE. <strong>0 physical units built.</strong>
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
                  An automated soil and floating-wetland flux chamber (~$282–$298 single-unit CO₂ core including
                  dual-rail power, 2nd IP65 dry electronics pod, cables &amp; conformal coat; +$49 for CH₄, plus
                  wall or solar kit) flips the physics. Every half-hour, a reflective dome seals a known 4.8–5.5 L
                  pocket of air over soil, peat, or marsh water for 8–15 minutes with a pressure-equalizing Xu
                  baffle. Tracking the <em>rate of change</em> (<code>dC/dt</code>) cancels steady sensor drift
                  mathematically, delivering real surface flux under a dark dome (mainly soil and sediment respiration) at ~1/50th to 1/100th the cost of a
                  $15,000–$30,000 commercial laser analyzer.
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

      {/* EXPLAINER: GROUND CHAMBERS VS SATELLITES & WHEN THE MODEL USES CHAMBER DATA */}
      <section className="sensors-section" id="satellites-and-chambers">
        <div className="ed-container">
          <div className="sensors-editorial-wrap">
            <div className="section-kicker">BOTTOM-UP MEETS TOP-DOWN</div>
            <h2 className="sensors-h2">How Ground Chambers Complement Satellites (and What They Don&rsquo;t Measure)</h2>
            <p className="sensors-sub">
              Satellites and flux chambers answer different questions. Neither replaces the other, and a handful of
              Alpha chambers cannot validate a satellite on their own.
            </p>

            <div className="integrity-box">
              <div className="integrity-title">
                <Info size={15} /> What this chamber measures, and what it doesn&rsquo;t
              </div>
              <ul>
                <li>
                  <strong>CO₂ (core, <code>SCD-41</code>):</strong> <em>dark</em> surface–atmosphere CO₂ flux
                  under a ~0.02–0.04 m² dome (depending on collar). Because the Rev 2 dome is opaque and reflective, plants inside cannot
                  photosynthesize, so readings measure soil/ecosystem respiration (R<sub>s</sub> / R<sub>eco</sub>: soil, root, sediment,
                  and enclosed-plant respiration) and, over water, CO₂ outgassing from supersaturated water, not
                  daytime net ecosystem exchange (NEE). Net uptake can still appear over CO₂-undersaturated water
                  or alkaline soils, and negative CO₂ fluxes are kept signed rather than clipped.
                </li>
                <li>
                  <strong>CH₄ (optional, <code>TGS2611-E00</code>):</strong> strong wetland, marsh, and compost
                  emission hotspots only (pre-bench floor ~15–30+ mg C m⁻² d⁻¹). It cannot resolve the tiny methane{' '}
                  <em>uptake</em> of ordinary upland soils. This is a sensor-sensitivity limit: upland uptake of roughly −1 to
                  −2 mg C m⁻² d⁻¹ is far below the TGS2611 floor, so negative CH₄ values should be treated as noise,
                  not uptake.
                </li>
                <li>
                  <strong>N₂O (nitrous oxide): not measured.</strong> We are not aware of any low-cost sensor adequate
                  for soil N₂O fluxes, which typically need laser spectrometers or gas chromatography. The design does not
                  include or claim an N₂O channel.
                </li>
              </ul>
            </div>

            <div className="sat-compare-wrap">
              <table className="sat-compare-table">
                <caption className="sr-only">Comparison of satellite and ground flux chamber measurements</caption>
                <thead>
                  <tr>
                    <th scope="col"></th>
                    <th scope="col">Satellites (top-down)</th>
                    <th scope="col">GAIA flux chamber (bottom-up)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">What is sensed</th>
                    <td>
                      Column-averaged dry-air mole fraction (XCO₂, XCH₄) through the whole atmosphere, e.g., OCO-2/3
                      (XCO₂), Sentinel-5P TROPOMI (XCH₄), GOSAT-2 (both), plus targeted sub-km CH₄ imagers (EMIT,
                      Carbon Mapper / Tanager-1)
                    </td>
                    <td>Rate of change of dry-air mole fraction inside a closed, pressure-vented dome, giving local surface flux directly</td>
                  </tr>
                  <tr>
                    <th scope="row">Footprint</th>
                    <td>~25–60 m pixels for point-source imagers (e.g., GHGSat, Carbon Mapper / Tanager-1, EMIT) up to ~1.3–10.5 km for OCO-2/3, TROPOMI, GOSAT; regional to global coverage</td>
                    <td>~0.02–0.04 m² (depending on collar), a single spot</td>
                  </tr>
                  <tr>
                    <th scope="row">How flux is obtained</th>
                    <td>Inferred via atmospheric transport &ldquo;inversion&rdquo; (or plume mass-balance) models using wind fields and flux priors</td>
                    <td>Measured directly from <code>dC_dry/dt</code> (with WPL dry-air correction)</td>
                  </tr>
                  <tr>
                    <th scope="row">Timing</th>
                    <td>Daytime, clear-sky overpasses only: near-daily swath for TROPOMI; 3–16+ day repeat or irregular targeting for GOSAT, OCO-2, OCO-3 (ISS, ≤ ±52°), and plume imagers</td>
                    <td>Every ~30 min by design, day and night and under cloud (parked in storms/freezing; pre-bench)</td>
                  </tr>
                  <tr>
                    <th scope="row">Blind spots</th>
                    <td>Diffuse or small sources below detection limits, persistent cloud/aerosols, nighttime &amp; polar winter, sub-pixel patchiness</td>
                    <td>Cannot scale up alone; site-selection bias; low-cost sensor limits; chamber artefacts (pressure/temperature disturbance, collar insertion)</td>
                  </tr>
                  <tr>
                    <th scope="row">Best at</th>
                    <td>Where, and how much, in aggregate</td>
                    <td>Why: moisture pulses (Birch effect), ebullition, salinity and temperature responses</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="sensors-essay-grid">
              <article className="essay-card">
                <div className="essay-num">A</div>
                <h3>Why they are complementary</h3>
                <p>
                  Satellite inversions start from &ldquo;prior&rdquo; estimates of soil and wetland fluxes, usually
                  produced by process models and upscaling products that are built and checked against ground
                  observations, including chamber syntheses such as COSORE and BAWLD-CH4 (boreal–Arctic) and
                  eddy-covariance networks such as FLUXNET-CH4. Those ground datasets are sparse in many tropical,
                  coastal, and permafrost regions, so well-calibrated chambers could help fill gaps and explain the
                  processes behind what satellites and towers see.
                </p>
              </article>
              <article className="essay-card">
                <div className="essay-num">B</div>
                <h3>Honest limits</h3>
                <p>
                  A few chambers do not validate a satellite pixel. Usefulness at that scale requires many sites,
                  replication, and reference co-location (LI-COR / Picarro / GC) with published bias. Until then,
                  chamber data are exploratory and for learning.
                </p>
              </article>
              <article className="essay-card">
                <div className="essay-num">C</div>
                <h3>When does the GAIA model use chamber data?</h3>
                <p>
                  <strong>Today: never.</strong> <code>GAIA-HSMC</code> tipping probabilities and alerts use only
                  authoritative primary feeds (NOAA GML, NASA GISTEMP, MERRA-2). Community chambers have no direct data path
                  into <code>GAIA-HSMC</code> at any tier; see the pathway below.
                </p>
              </article>
            </div>

            <div className="integrity-box" style={{ marginTop: 18 }}>
              <div className="integrity-title">
                <ShieldCheck size={15} /> The data pathway, step by step
              </div>
              <ol className="model-path-list">
                <li>
                  <strong>Alpha (now):</strong> no physical units built and no upload endpoint active. Nothing reaches
                  any GAIA model.
                </li>
                <li>
                  <strong>Flux-chamber Tier 0 (Sandbox) &amp; Tier 1 (Community Raw-Verified):</strong> visible to builders and,
                  for Tier 1, as an exploratory community layer. <em>Zero</em> input to <code>GAIA-HSMC</code>.
                </li>
                <li>
                  <strong>Flux-chamber Tier 2 (Reference-Calibrated):</strong> eligible for submission to open, peer-reviewed
                  syntheses (COSORE, BAWLD-CH4) and regional ecosystem-model validation, still <em>not</em> a direct{' '}
                  <code>GAIA-HSMC</code> input.
                </li>
                <li>
                  <strong>Indirect route only:</strong> if published syntheses improve the priors used by
                  authoritative atmospheric-inversion flux products (including satellite-constrained inversions), and those products ever pass GAIA&rsquo;s 5-gate data
                  review (<code>backend/data/DATA_LICENSES.md</code>), chamber science could influence the model at
                  arm&rsquo;s length, through independent peer review rather than raw community uploads.
                </li>
                <li>
                  <strong>Any direct use would be a separate, public decision:</strong> it would require, at minimum, the
                  5-gate review in <code>DATA_LICENSES.md</code> (including a human-approved Draft PR and paper update)
                  plus Lean 4 verification of any new equations. No such change is planned.
                </li>
              </ol>
              <p style={{ marginTop: 10, fontSize: 12.6 }}>
                Note: the open-air GAIA Node v1 uses a separate tier numbering in which &ldquo;Tier 2&rdquo; denotes
                authoritative feeds (NOAA/NASA); flux chambers never enter that tier.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE BUILD CONFIGURATOR & LIVE ENERGY/COST SUMMARY */}
      <section className="sensors-section sensors-section-alt" id="configurator">
        <div className="ed-container">
          <div className="section-kicker">INTERACTIVE BUILD WORKBENCH</div>
          <h2 className="sensors-h2">Configure Your Alpha Sensor, MCU &amp; Solar Kit</h2>
          <p className="sensors-sub">
            Choose your measurement target, ESP32-S3 board, and climate power tier. Single-unit street totals,
            exact Lean 4 Theorem F7.5 daily Watt-hour margins (48 closures/day including realistic MCU idle), and
            safety callouts update live.
          </p>

          <div className="config-layout">
            <div className="config-controls">
              <div className="config-group">
                <div className="config-group-label">
                  1. Measurement Mode <span className="mono" style={{ fontWeight: 400, opacity: 0.78 }}>· Ground soil collar included by default</span>
                </div>
                <div className="mode-grid">
                  <button
                    type="button"
                    className={`choice-card ${mode === 'co2_core' ? 'selected' : ''}`}
                    onClick={() => setMode('co2_core')}
                    aria-pressed={mode === 'co2_core'}
                  >
                    <div className="choice-top">
                      <span className="choice-title">CO₂ Only — Soil Core</span>
                      <span className="choice-pill emerald">NO CH₄ · ~15–43 PINS</span>
                    </div>
                    <div className="choice-price">~$282–$298 complete hardware core</div>
                    <p className="choice-desc">
                      Measures <strong>CO₂ flux only</strong> (no methane sensor). Built for dry upland soils, forests,
                      gardens, and croplands—includes the SCD-41, SHT45 PTFE, BMP580, DS3231, MicroSD, Pololu
                      #2809/#2850/#4092 power/switch boards, IP65 pod, ground collar, and silicone-free MG 419D coat.
                    </p>
                  </button>

                  <button
                    type="button"
                    className={`choice-card ${mode === 'co2_ch4_wetland' ? 'selected' : ''}`}
                    onClick={() => setMode('co2_ch4_wetland')}
                    aria-pressed={mode === 'co2_ch4_wetland'}
                  >
                    <div className="choice-top">
                      <span className="choice-title">CO₂ + CH₄ — Hotspot Module</span>
                      <span className="choice-pill amber">REQUIRES SOLDERING</span>
                    </div>
                    <div className="choice-price">+$48.50 (ADS1115 + TGS2611-E00)</div>
                    <p className="choice-desc">
                      Adds methane sensing to the full CO₂ core—works with the <strong>standard ground collar</strong>{' '}
                      on wet peat, marsh banks, rice paddies, permafrost margins, and compost (no float kit needed
                      unless on open water). Adds ~22 perfboard through-hole solder joints (v1.1 Carrier PCB planned)
                      and +12.0 Wh/d for the 24/7 heater.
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
                      Optional: Add Floating Open-Water Collar Kit (OD 520 mm) <span className="mono">(+$35–$45)</span>
                    </div>
                    <div className="addon-desc">
                      Leave unchecked for ground deployments—even wet peat, marsh banks, rice paddies, or compost use
                      the standard ground collar. Check this <strong>only</strong> to float the chamber (CO₂-only or
                      CO₂ + CH₄) on open standing water (ponds, lakes, flooded marshes, or tidal edges): adds an OD
                      520×90 mm EVA float (&gt;2.8× righting stiffness), rigid ASA/HDPE clamp rings, 150 mm water-seal
                      skirt, 600–800 g 316SS ballast, and shore tether.
                    </div>
                  </div>
                </label>

                <div className="integrity-box" style={{ marginTop: 14 }}>
                  <div className="integrity-title">
                    <Info size={15} /> Which Mode Should I Build? Soil vs. Wetland &amp; Why Dry Soil Skips CH₄
                  </div>
                  <p style={{ margin: '0 0 8px', fontSize: 13.2, lineHeight: 1.55 }}>
                    Your gas sensors and your chamber base are two independent choices:{' '}
                    <strong>every build starts with a ground soil collar</strong>, and you only add the optional
                    floating collar if your chamber will sit directly on open water. Because methane behaves very
                    differently in airy upland earth versus waterlogged ground, matching the sensor to your site saves
                    money, soldering time, and solar power—without collecting empty noise.
                  </p>
                  <ul>
                    <li>
                      <strong>Ordinary dry upland soil? Choose <code>CO₂ Only</code> (no CH₄ sensor):</strong> The Soil
                      Core measures CO₂ only—and on purpose. Well-aerated lawns, gardens, forests, and dry croplands
                      typically <em>absorb</em> tiny traces of methane (~−1 to −2 mg C m⁻² d⁻¹), far below the{' '}
                      <code>TGS2611-E00</code> sensor&rsquo;s pre-bench detection floor (~15–30+ mg C m⁻² d⁻¹). Adding
                      CH₄ on dry soil buys mostly baseline noise while adding <strong>+$48.50</strong>,{' '}
                      <strong>~22 perfboard solder joints</strong>, and <strong>+12.0 Wh/d</strong> from its always-on
                      24/7 heater—more than doubling daily power draw (8.21→20.21 Wh/d on Feather S3; 10.89→22.89 Wh/d
                      on DevKitC-1) and forcing a larger solar kit.
                    </li>
                    <li>
                      <strong>Saturated ground, peat, or compost? Choose <code>CO₂ + CH₄</code> (no float kit needed):</strong>{' '}
                      Waterlogged, oxygen-poor ground—peatlands, marsh banks, rice paddies, thawing permafrost margins,
                      and warm compost piles—releases strong methane fluxes well into the <code>TGS2611-E00</code>
                      &rsquo;s hotspot range. You can run <code>CO₂ + CH₄</code> right on the{' '}
                      <strong>standard ground collar</strong> with the floating-collar box left unchecked.
                    </li>
                    <li>
                      <strong>Open standing water? Add the Floating Collar to either mode:</strong> Check the optional{' '}
                      <strong>OD 520 mm Floating Collar Kit</strong> only for ponds, lakes, flooded marshes, or tidal
                      edges where you cannot press a collar into soil.{' '}
                      <em>
                        (Pre-bench alpha note: the <code>TGS2611-E00</code> ~15–30+ mg C m⁻² d⁻¹ detection floor is a
                        pre-bench estimate pending physical bench and field co-location validation, and daily Wh figures
                        come from our Lean 4 Theorem F7.5 energy algebra—not yet measured on field silicon. Never use
                        this instrument as a life-safety gas alarm.)
                      </em>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="config-group">
                <div className="config-group-label">2. Microcontroller Board</div>
                <div className="mode-grid">
                  <button
                    type="button"
                    className={`choice-card ${mcu === 'feather_s3' ? 'selected' : ''}`}
                    onClick={() => setMcu('feather_s3')}
                    aria-pressed={mcu === 'feather_s3'}
                  >
                    <div className="choice-top">
                      <span className="choice-title">Adafruit Feather ESP32-S3</span>
                      <span className="choice-pill emerald">PRIMARY SOLAR</span>
                    </div>
                    <div className="choice-price">$32.45 (PID 5323 + Terminal Wing 2926)</div>
                    <p className="choice-desc">
                      Native USB, &lt;2 mA sleep floor, built-in STEMMA QT port. Smallest solar panels &amp; longest battery autonomy.
                    </p>
                  </button>

                  <button
                    type="button"
                    className={`choice-card ${mcu === 'devkitc_s3' ? 'selected' : ''}`}
                    onClick={() => setMcu('devkitc_s3')}
                    aria-pressed={mcu === 'devkitc_s3'}
                  >
                    <div className="choice-top">
                      <span className="choice-title">ESP32-S3-DevKitC-1 + Shield</span>
                      <span className="choice-pill cerulean">GLOBAL BUDGET</span>
                    </div>
                    <div className="choice-price">$17.00 (~15 joints only · +2.68 Wh/d)</div>
                    <p className="choice-desc">
                      Pre-soldered MCU headers sold globally; adds +2.68 Wh/d AMS1117+CP2102N idle (explicitly budgeted in solar tiers!).
                    </p>
                  </button>
                </div>
              </div>

              <div className="config-group">
                <div className="config-group-label">3. Power &amp; Climate Tier (Includes Shore Box 1 IP65)</div>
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
              <div className="summary-kicker">LIVE SINGLE-UNIT STREET ESTIMATE</div>
              <div className="summary-total">
                ~${Math.round(totals.minSum)}–${Math.round(totals.maxSum)}
                <span className="summary-currency"> USD</span>
              </div>
              <div className="summary-config-name">{buildLabel}</div>
              <div className="energy-note" style={{ marginTop: 6 }}>
                Plus ~$20–$40 multi-vendor shipping (consolidate on DigiKey/Mouser) &amp; ~$45–$100 if outsourcing 3D prints. Batch of 5 saves ~$35/unit on shared consumables.
              </div>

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
              <div className="section-kicker">
                CONSOLIDATED SHOPPING LIST · {cartGroups.length} CLEAN CARTS MAX
              </div>
              <h2 className="sensors-h2" style={{ marginTop: 4, marginBottom: 6 }}>
                Your Custom Parts List ({totals.totalCount} checkable items)
              </h2>
              <div className="bom-progress-row">
                <div className="bom-progress-track">
                  <div
                    className="bom-progress-fill"
                    style={{
                      width: `${totals.totalCount > 0 ? (totals.checkedCount / totals.totalCount) * 100 : 0}%`,
                    }}
                  />
                </div>
                <span className="mono bom-progress-text">
                  {totals.checkedCount} of {totals.totalCount} in cart · ~${Math.round(totals.remainingMin)}–$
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

          {/* VIEW SWITCHER + 3D PRINTER TOGGLE */}
          <div className="bom-controls-strip">
            <div className="bom-view-tabs" role="tablist" aria-label="Shopping list view mode">
              <button
                type="button"
                role="tab"
                aria-selected={bomViewMode === 'by_store'}
                className={`bom-view-tab ${bomViewMode === 'by_store' ? 'active' : ''}`}
                onClick={() => setBomViewMode('by_store')}
              >
                Shop by Store ({cartGroups.length} Carts · Recommended)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={bomViewMode === 'by_slot'}
                className={`bom-view-tab ${bomViewMode === 'by_slot' ? 'active' : ''}`}
                onClick={() => setBomViewMode('by_slot')}
              >
                Engineering View (By Slot 01–12)
              </button>
            </div>

            <div className="bom-printer-toggle" role="group" aria-label="3D printer ownership">
              <span className="bom-printer-label">3D Prints:</span>
              <button
                type="button"
                className={`bom-mini-pill ${has3dPrinter ? 'active' : ''}`}
                onClick={() => setHas3dPrinter(true)}
              >
                I have a 3D printer (buy ASA)
              </button>
              <button
                type="button"
                className={`bom-mini-pill ${!has3dPrinter ? 'active' : ''}`}
                onClick={() => setHas3dPrinter(false)}
              >
                No printer (outsource prints)
              </button>
            </div>
          </div>

          {/* UPFRONT TOOLS NOTICE (COLLAPSIBLE SO BEGINNERS SEE IT BEFORE BUYING) */}
          <details className="bom-tools-callout">
            <summary className="bom-tools-summary">
              <Wrench size={15} />
              <span>
                <strong>Before you buy parts:</strong> You&apos;ll also need a soldering iron (~15–43 large
                through-hole pins), multimeter, wire stripper/ferrule crimper, and 3D-printed parts —{' '}
                <em>click to see full tools list</em>
              </span>
            </summary>
            <ul className="bom-tools-list">
              {REQUIRED_TOOLS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </details>

          {bomViewMode === 'by_store' ? (
            <div className="store-carts-stack">
              {cartGroups.map((group) => (
                <div key={group.meta.id} className="store-cart-card">
                  <div className="store-cart-header">
                    <div>
                      <div className="store-cart-kicker mono">
                        {group.meta.badge} · {group.checked}/{group.items.length} checked · est.{' '}
                        {formatPriceRange(group.minSum, group.maxSum)}
                      </div>
                      <h3 className="store-cart-title">{group.meta.title}</h3>
                      <p className="store-cart-sub">{group.meta.subtitle}</p>
                    </div>
                    {group.meta.id === 'digikey' && (
                      <button
                        type="button"
                        className="btn-ed-primary"
                        onClick={downloadDigiKeyCsv}
                        style={{ whiteSpace: 'nowrap' }}
                      >
                        <Download size={14} />
                        <span>Download DigiKey Cart CSV</span>
                      </button>
                    )}
                    {group.meta.id === 'amazon' && (
                      <a
                        href={MAINTAINER_AMAZON_REFERENCE_LIST_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-ed-secondary"
                        style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                      >
                        <span>Maintainer&apos;s Public Amazon List (W1 Ref)</span>
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                  <div className="store-cart-tip">
                    {group.meta.id === 'digikey' ? (
                      <>
                        Tip: Click <strong>Download DigiKey Cart CSV</strong> above, upload it at{' '}
                        <a
                          href="https://www.digikey.com/en/mylists"
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 600 }}
                        >
                          digikey.com/en/mylists ↗
                        </a>{' '}
                        (Upload a File), and click <strong>Add to Cart</strong>. Every row uses an exact single-unit
                        DigiKey part number (<code>-ND</code>) so auto-matching works cleanly.
                      </>
                    ) : group.meta.id === 'amazon' ? (
                      <>
                        <strong>Browse-only US reference list above</strong> (from our Jan 2027 W1 Solar build — pick
                        only items matching your toggles; do NOT blind-add Solar items on a Wall build).{' '}
                        <strong>Before paying on Amazon, verify 5 things:</strong> (1) zero silicone on EPDM/wire/epoxy,
                        (2) servo = 180° (not 270°/360°), (3) magnets = 4×2 mm, (4) IP65 box = solid white lid, (5)
                        8&quot; PVC clamp tightens down to ≤215 mm.{' '}
                        <em>
                          First-build note: minimum pack sizes (screws, magnets, foil tape, silica, glands) add ~$120–$200
                          upfront (spares for 3–10 future builds), plus ~15–25% for S&amp;H, tax &amp; tariffs.
                        </em>
                      </>
                    ) : (
                      group.meta.tip
                    )}
                  </div>

                  <div className="bom-list" role="list">
                    {group.items.map((item) => {
                      const isChecked = Boolean(checkedMap[item.id]);
                      const qtyBadgeText = item.unitLabel ? item.unitLabel : `QTY ×${item.qty}`;
                      return (
                        <div
                          key={item.id}
                          role="listitem"
                          className={`bom-row ${isChecked ? 'checked' : ''}`}
                        >
                          <label className="bom-check-wrap" aria-label={`Mark ${item.name} as added to cart`}>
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
                              <span className={`bom-qty-pill mono ${item.qty > 1 ? 'multi' : ''}`}>
                                {qtyBadgeText}
                              </span>
                              <span className="bom-slot mono">Slot {item.slot}</span>
                              <span className="bom-role">{item.name}</span>
                              {item.warningBadge && <span className="bom-warn-tag">{item.warningBadge}</span>}
                            </div>
                            {(item.dkpn || item.mpn) && (
                              <div className="bom-sku mono">
                                {item.dkpn ? `DigiKey #: ${item.dkpn}` : ''}
                                {item.dkpn && item.mpn ? ' · ' : ''}
                                {item.mpn ? `MPN: ${item.mpn}` : ''}
                              </div>
                            )}
                            {item.pickSpec && (
                              <div className="bom-pick-chip">
                                <strong>What to pick:</strong> {item.pickSpec.replace(/^Pick:\s*/i, '')}
                              </div>
                            )}
                            {item.note && <div className="bom-note">{item.note}</div>}
                          </div>

                          <div className="bom-right">
                            <div className="bom-price mono">{formatPriceRange(item.priceMin, item.priceMax)}</div>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bom-vendor-link bom-vendor-primary"
                            >
                              <span>
                                {item.id === 'outsource_3d_prints'
                                  ? 'Download STLs (GitHub) ↗'
                                  : STORE_BUTTON_LABEL[item.store]}
                              </span>
                            </a>
                            {item.backupLinks && item.backupLinks.length > 0 && (
                              <details className="bom-alt-details">
                                <summary className="bom-alt-summary">Out of stock? Alt store ▾</summary>
                                <div className="bom-alt-links">
                                  {item.backupLinks.map((bl) => (
                                    <a
                                      key={bl.url + bl.label}
                                      href={bl.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="bom-alt-link"
                                    >
                                      {bl.label}
                                    </a>
                                  ))}
                                </div>
                              </details>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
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
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
                        {item.vendorLinks.map((vl) => (
                          <a
                            key={vl.url + vl.label}
                            href={vl.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bom-vendor-link"
                          >
                            <span>{vl.label}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="banned-parts-strip">
            <strong>Hardware Traps to Avoid:</strong> Never use generic <code>$3</code> 5 V opto-relays (fail on
            3.3 V GPIO &amp; weld contacts), unmodified SparkFun Qwiic <code>2.2 kΩ</code> boards (
            <code>3.93 mA &gt; 3.00 mA</code> I²C fail), <code>TGS2611-C00</code>, <code>CN3791</code> (1S 4.2 V
            Li-ion—burns on 12 V), $8 backlit-LCD blue PWM bricks (<code>7.2 Wh/d</code> idle waste), cheap potted
            12→5 V Amazon bucks (<code>10–25 mA</code> idle bleed), 5 V USB power banks, <code>$4</code> USB-C
            blockers, 5 V LDO Catalex SD boards on 3.3 V, <code>Pololu #2808</code> (20 V max — use <code>#2809</code>{' '}
            40 V SV!), or <code>Hobbywing 3A UBEC</code> on solar.
          </div>

          {/* Required Tools Checklist */}
          <div className="integrity-box" style={{ marginTop: 18 }}>
            <div className="integrity-title">
              <Wrench size={15} /> Required Bench Tools &amp; Shop/Field Materials (Disclosed Upfront)
            </div>
            <ul>
              {REQUIRED_TOOLS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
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

      {/* INTERACTIVE IKEA + LEGO + HEATHKIT VISUAL ASSEMBLY MANUAL */}
      <section className="sensors-section" id="assembly-guide">
        <div className="ed-container">
          <div className="section-kicker">IKEA · LEGO · HEATHKIT VISUAL ASSEMBLY MANUAL (REV 2.1)</div>
          <h2 className="sensors-h2">Step-by-Step Illustrated Assembly &amp; Go/No-Go Bench Manual</h2>
          <p className="sensors-sub">
            Switch between all three hardware variants below (synced live with your parts list above). Every step opens
            with a LEGO-style parts tray, an exploded IKEA-style illustration (tap for 1×/2× zoom), visual{' '}
            <strong>✕ DON&rsquo;T / ✓ DO</strong> error-prevention cues, and interactive Heathkit multimeter checkboxes
            saved in your browser.
          </p>

          {/* Sticky Manual Control Bar: 3-Variant Switcher + Progress + Quick-Jump Strip */}
          <div className={`manual-control-bar ${completedHeathkitChecks === totalHeathkitChecks && totalHeathkitChecks > 0 ? 'all-verified' : ''}`}>
            <div className="manual-variant-tabs" role="tablist" aria-label="Select chamber assembly variant">
              {ASSEMBLY_VARIANTS.map((v) => {
                const isSelected = activeVariant === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`manual-variant-tab ${isSelected ? 'active' : ''}`}
                    onClick={() => selectManualVariant(v.id)}
                  >
                    <span className="manual-variant-dot" style={{ background: v.dotColor }} />
                    <span className="manual-variant-label">{v.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="manual-variant-summary">
              {ASSEMBLY_VARIANTS.find((v) => v.id === activeVariant)?.summary}
            </div>

            <div className="manual-progress-row">
              <div className="manual-progress-meta">
                <span className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {completedHeathkitChecks === totalHeathkitChecks && totalHeathkitChecks > 0 ? (
                    <span style={{ color: 'var(--ed-emerald)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={15} /> BUILD VERIFIED — READY FOR BENCH SHAKEDOWN ✓
                    </span>
                  ) : (
                    <>
                      {completedHeathkitChecks} / {totalHeathkitChecks} Heathkit checks · {verifiedStepCount} /{' '}
                      {manualSteps.length} steps verified
                    </>
                  )}
                </span>
                <button
                  type="button"
                  className="manual-reset-btn"
                  onClick={resetVariantChecks}
                  disabled={completedHeathkitChecks === 0}
                >
                  <RotateCcw size={13} /> Reset Checks
                </button>
              </div>
              <div className="manual-progress-track" aria-hidden="true">
                <div
                  className="manual-progress-fill"
                  style={{
                    width: `${totalHeathkitChecks > 0 ? (completedHeathkitChecks / totalHeathkitChecks) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>

            {/* IKEA Quick-Jump Step Pills */}
            <div className="manual-jump-strip" aria-label="Jump to assembly step">
              {manualSteps.map((step, idx) => {
                const isStepDone = step.heathkitChecks.every((c) => Boolean(variantChecks[c.id]));
                const numLabel = String(idx).padStart(2, '0');
                return (
                  <a
                    key={step.id}
                    href={`#manual-${step.id}`}
                    className={`manual-jump-pill mono ${isStepDone ? 'done' : ''}`}
                    title={`Step ${numLabel}: ${step.title}`}
                  >
                    {numLabel}
                    {isStepDone ? ' ✓' : ''}
                  </a>
                );
              })}
            </div>
          </div>

          {/* Sequential IKEA / LEGO / Heathkit Step Cards */}
          <div className="manual-steps-stack">
            {manualSteps.map((step, idx) => {
              const numLabel = String(idx).padStart(2, '0');
              const stepCheckedCount = step.heathkitChecks.filter((c) => Boolean(variantChecks[c.id])).length;
              const isStepVerified = stepCheckedCount === step.heathkitChecks.length;

              return (
                <article
                  key={step.id}
                  id={`manual-${step.id}`}
                  className={`manual-step-card ${isStepVerified ? 'step-verified' : ''}`}
                >
                  {/* Zone A — IKEA Step Header Band */}
                  <div className="manual-step-head">
                    <div className={`manual-step-num mono ${isStepVerified ? 'verified' : ''}`}>
                      {isStepVerified ? <Check size={20} strokeWidth={2.8} /> : numLabel}
                    </div>
                    <div className="manual-step-head-text">
                      <div className="manual-step-badges">
                        <span className={`choice-pill ${step.variantTone}`}>{step.variantTag}</span>
                        <span className="manual-step-time mono">{step.timeSkill}</span>
                      </div>
                      <h3 className="manual-step-title">{step.title}</h3>
                    </div>
                  </div>

                  {/* Zone B — LEGO Color-Coded Parts Tray */}
                  <div className="manual-parts-tray">
                    <div className="manual-parts-kicker mono">PARTS FOR THIS STEP</div>
                    <div className="manual-parts-chips">
                      {step.partsTray.map((part, pIdx) => (
                        <span key={pIdx} className="manual-part-chip">
                          <span
                            className="manual-part-dot"
                            style={{ background: SUBSYSTEM_DOT_COLOR[part.subsystem] }}
                          />
                          <strong className="mono">{part.qty}</strong>
                          <span>{part.label}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Zone C — Full-Width 16:9 IKEA/LEGO Illustration Plate (Click to 1x/2x Zoom) */}
                  <div className="manual-plate-wrap">
                    <button
                      type="button"
                      className="manual-plate-btn"
                      onClick={() => {
                        setZoomed2x(false);
                        setLightbox({
                          src: step.imageSrc,
                          alt: step.imageAlt,
                          title: `Step ${numLabel} — ${step.title}`,
                          caption: step.caption,
                        });
                      }}
                      aria-label={`Zoom illustration: Step ${numLabel} ${step.title}`}
                    >
                      <img src={step.imageSrc} alt={step.imageAlt} className="manual-plate-img" loading="lazy" />
                      <span className="diagram-zoom-btn">
                        <ZoomIn size={14} />
                        <span>Zoom 1× / 2×</span>
                      </span>
                    </button>
                    <div className="manual-plate-caption">{step.caption}</div>
                  </div>

                  {/* Zone D — Side-by-Side DON'T / DO Error-Prevention Strip */}
                  <div className="manual-cue-grid">
                    <div className="manual-cue-box cue-dont">
                      <div className="manual-cue-head mono">✕ DON&rsquo;T — COMMON MISTAKE</div>
                      <p>{step.dontCue}</p>
                    </div>
                    <div className="manual-cue-box cue-do">
                      <div className="manual-cue-head mono">✓ DO — VERIFIED REV 2.1 METHOD</div>
                      <p>{step.doCue}</p>
                    </div>
                  </div>

                  {/* Zone E — Bite-Sized Micro-Actions + Heathkit Go/No-Go Checkboxes */}
                  <div className="manual-body-grid">
                    <div className="manual-actions-col">
                      <div className="manual-sub-kicker mono">STEP-BY-STEP ACTIONS</div>
                      <ol className="manual-actions-list">
                        {step.actions.map((act, aIdx) => (
                          <li key={aIdx}>{act}</li>
                        ))}
                      </ol>
                    </div>

                    <div className={`heathkit-box ${isStepVerified ? 'passed' : ''}`}>
                      <div className="heathkit-head">
                        <span className="mono heathkit-kicker">HEATHKIT GO / NO-GO GATE</span>
                        <span className={`mono heathkit-counter ${isStepVerified ? 'passed' : ''}`}>
                          {isStepVerified ? 'STEP PASSED ✓' : `${stepCheckedCount} / ${step.heathkitChecks.length}`}
                        </span>
                      </div>
                      <div className="heathkit-list">
                        {step.heathkitChecks.map((chk) => {
                          const isChecked = Boolean(variantChecks[chk.id]);
                          return (
                            <label key={chk.id} className={`heathkit-row ${isChecked ? 'checked' : ''}`}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleHeathkitCheck(chk.id)}
                                className="heathkit-native-cb"
                              />
                              <span className="heathkit-box-icon" aria-hidden="true">
                                {isChecked && <Check size={14} strokeWidth={3} />}
                              </span>
                              <span className="heathkit-text">{chk.text}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Docked Exact TGS2611-E00 2:1 Tapped Divider Schematic (CH4 variants only) */}
                  {step.includeTgsSchematic && (
                    <div className="integrity-box" style={{ marginTop: 18 }}>
                      <div className="integrity-title">
                        <ShieldCheck size={15} /> Exact TGS2611-E00 2:1 Tapped Divider Schematic (Caps AIN0 ≤ 2.625 V &lt; 3.30 V VDD)
                      </div>
                      <pre
                        className="mono"
                        style={{
                          margin: '8px 0 0',
                          padding: '14px 16px',
                          borderRadius: 8,
                          background: '#102330',
                          color: '#eef4fa',
                          fontSize: 11.5,
                          lineHeight: 1.5,
                          overflowX: 'auto',
                        }}
                      >
                        {TGS2611_ASCII_SCHEMATIC}
                      </pre>
                    </div>
                  )}
                </article>
              );
            })}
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

      {/* OPEN SENSOR NETWORK, 3-TIER QUARANTINE & ANDROID COMPANION APP */}
      <section className="sensors-section" id="open-network">
        <div className="ed-container">
          <div className="ecosystem-grid">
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
                  <ShieldCheck size={15} /> Zero-DRM Firmware &amp; 3-Tier Scientific Quarantine (Post-Alpha)
                </div>
                <p>
                  All firmware (<code>MIT</code>) and hardware (<code>CERN-OHL-P-2.0 / MIT</code>) have{' '}
                  <strong>zero DRM and zero flash lockouts</strong>. Matching <code>FLUX_PHYSICS_AND_CALIBRATION.md §7</code>,
                  once physical validation unlocks v1.0 ingestion:
                </p>
                <ul>
                  <li>
                    <strong><code>Tier 0 — COMMUNITY_CUSTOM_UNVERIFIED</code> (Sandbox):</strong> Tinkerers building
                    modified firmware from source are welcomed with automatic math-parity diff reports and fork-SHA
                    privacy redaction—and can graduate improvements via open PR.
                  </li>
                  <li>
                    <strong><code>Tier 1 — COMMUNITY_RAW_VERIFIED</code>:</strong> Official signed reproducible CI
                    builds (<code>SHA256SUMS.txt</code> + SLSA Level 3 attestation) plus mandatory raw 5-second
                    Level-0 measurands independently recomputed server-side.
                  </li>
                  <li>
                    <strong><code>Tier 2 — REFERENCE_CALIBRATED</code>:</strong> Tier 1 units with published
                    co-location inter-comparison against LI-COR, Picarro, or certified GC.
                  </li>
                  <li>
                    <strong>Hard Air-Gap:</strong> None of Tiers 0–2 alter <code>GAIA-HSMC</code> global tipping
                    alerts, which remain fed strictly by authoritative primary feeds (NOAA GML, NASA GISTEMP, MERRA-2).
                  </li>
                </ul>
              </div>
            </article>

            <article className="eco-card">
              <div className="eco-head">
                <span className="choice-pill amber">
                  <Smartphone size={12} /> PENDING PHYSICAL TESTING
                </span>
                <span className="mono eco-license">ANDROID (AOSP) + iOS 16+ (SWIFTUI)</span>
              </div>
              <h3 className="eco-title">Mobile Companion Apps — Android &amp; iOS (Alpha)</h3>
              <p>
                Both companion mobile apps (<code>android/</code> and <code>ios/</code>) are{' '}
                <strong>pending real physical hardware testing</strong>. Their Bluetooth Low Energy (BLE) wire
                codecs, CRC-32 checks, offline SQLite resume queues, and read-only L2CAP/ATT/GATT sync stacks have
                been verified end-to-end against a virtualized ESP32-S3 chamber—not yet over real 2.4 GHz field
                radios, foliage attenuation, or physical phones.
              </p>
              <p>
                We prioritized <strong>Android first</strong> (<strong>AOSP-ready with zero Google Play Services</strong>)
                because Android is what most field teams worldwide carry, and added a matching native{' '}
                <strong>iOS 16+ SwiftUI + CoreBluetooth</strong> app with zero Location/GPS permissions and native
                AirDrop/Files COSORE CSV sharing. Both use ultra-low-power, strictly{' '}
                <strong>read-only walk-by BLE sync</strong>: no Wi-Fi setup, no cellular subscription, and no
                Bluetooth pairing popups. Walk past a remote marsh or forest chamber, save readings offline
                automatically, and upload when back in coverage.
              </p>

              <div className="ble-spec-strip">
                <div>
                  <span className="wk-label">BLE Active RF TX Energy (Lean 4 F7.3–F7.4):</span>{' '}
                  <span className="mono">0.01782 Wh/d</span> (at 4.0 s advertising; note full Feather ESP32-S3
                  light-sleep board idle floor of <code>~2 mA @ 5 V</code> and DevKitC-1's <code>~19 mA</code> board
                  floor are explicitly included in the Rev 2 Theorem F7.5 solar budgets above).
                </div>
              </div>

              <div className="collab-cta-box">
                <div className="collab-cta-title">
                  <Wrench size={15} /> Help Us Stress-Test Rev 2 Alpha Before v1.0 Locks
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
