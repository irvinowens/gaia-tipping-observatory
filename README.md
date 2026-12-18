# GAIA-Tipping Engine & 3D Global GHG Observatory

**GAIA-HSMC (Hybrid Stochastic-Mechanistic Criticality)** is a full-stack scientific earth-system monitoring, tipping-point forecasting, atmospheric chemistry, 3D dispersion, and cross-platform 3D visualization suite built to forecast major environmental greenhouse gas (GHG) tipping elements down to the exact calendar quarter (`YYYY-Q#`), alert users with calibrated posterior certainty, and show how released CO₂, CH₄, and N₂O disperse globally and warm the atmosphere.

---

## Architecture

### 1. Live Multi-Source Observational Data Pipeline (`backend/data/ingest.py`)
Ingests, caches, and quarterly-aggregates real observational time series (1981–2026, 184 quarters per region):
- **NOAA Global Monitoring Laboratory (GML)**: Global CO₂, Mauna Loa CO₂, global CH₄, global N₂O, global SF₆.
- **NASA GISTEMP v4**: Monthly global land-ocean surface temperature anomalies & zonal bands.
- **NASA POWER MERRA-2 Reanalysis**: Regional 2m air temperature, max temperature, Earth skin/soil temperature (`TS`), precipitation (`PRECTOTCORR`), root-zone soil wetness (`GWETROOT`), and 10m wind speed (`WS10M`) at every tipping system's exact coordinates.

### 2. Mathematical Tipping Engine — GAIA-HSMC (`backend/engine/hsmc.py`)
Unifies three tipping mechanisms in a single co-moving non-autonomous stochastic dynamical system:
- **2D Coupled Ornstein–Uhlenbeck (2D-OU) Colored-Noise Restoring-Rate Estimator**: Singularity-free discrete-time Kalman innovation likelihood initialized with Prony spectral roots, cleanly separating genuine critical slowing down ($\lambda \to 0$) from autocorrelated climate forcing ("red noise", $\gamma$).
- **Unified B-Tipping + R-Tipping + N-Tipping Uniform Hazard**:
  - **B-Tipping (Fold)**: Saddle-node scaling $\lambda_{\text{eff}}^2 = 4\alpha^2 m_{\text{eff}}$.
  - **R-Tipping (Ashwin et al. 2012)**: Rate-induced basin escape whenever forcing velocity $r_t$ drives $m_{\text{eff}} = \mu_{\text{crit}} - \mu_t - (c/\alpha) r_t \le 0$ *below* the static threshold (e.g., permafrost compost-bomb instability).
  - **N-Tipping (Kramers–Pontryagin)**: Uniform Colored-Noise Approximation (UCNA) Kramers rate seamlessly joined with exact Pontryagin near-fold escape rate $h_{\text{fold}} \approx 0.2392 (\alpha \sigma_{\text{eff}})^{2/3}$.
- **Online Bayesian Sequential Monte Carlo (Liu–West Particle Filter) + Parallel Null Filter ($\mathcal{H}_0$)**: Continuously assimilates each newly published quarter via Student-$t$ multi-channel likelihood, conjugate Inverse-Gamma observation-noise adaptation, and Robbins–Monro acceleration-variance matching—outputting 100-quarter tipping PMFs, 90% credible intervals, and exact online Bayes Factors ($\log \mathrm{BF}_{10}$) against colored noise.

### 3. Atmospheric Chemistry, IPCC AR6 ERF & 3-Layer Climate EBM (`backend/engine/atmosphere.py`)
- **CO₂**: FaIR v2.1 4-pool state-dependent carbon cycle (`iIRF100` feedback with temperature and cumulative sink saturation).
- **CH₄**: Non-linear tropospheric OH-radical depletion self-feedback ($\partial \ln \tau_{\text{OH}} / \partial \ln M = 0.31$) + stoichiometric $\text{CH}_4 \to \text{CO}_2$ oxidation for ancient/permafrost/clathrate carbon.
- **N₂O**: Stratospheric photolysis self-feedback ($\tau_{\text{pert}} = 109\text{ yr}$).
- **IPCC AR6 Radiative Forcing**: Exact Meinshausen et al. (2020) closed-form CO₂, CH₄ (direct + O₃ + stratospheric H₂O), and N₂O equations with spectral band overlap.
- **3-Layer Ocean-Atmosphere EBM + Spatial Polar Amplification**: Exact matrix-exponential propagator calibrated to $\text{ECS} = 3.00\text{ K}, \text{TCR} = 1.82\text{ K}$, plus area-normalized spatial warming pattern ($\sim 2.8\text{–}3.4\times$ Arctic amplification).

### 4. 3D Spherical Lagrangian Puff Dispersion Simulator (`backend/engine/dispersion.py`)
Singularity-free 3D advection-diffusion on $S^2$ featuring seasonal jet streams, trade winds, mass-conserving Hadley/Ferrel/Polar overturning cells, Rossby waves ($k=4,5$), Stratonovich-corrected ITCZ interhemispheric barrier ($\tau_{\text{IH}} \approx 1.1\text{ yr}$), anelastic vertical diffusion, and exact von Mises–Fisher (VMF) spherical kernel gridding.

### 5. Cross-Platform 3D Visualization, PWA & Native Mobile (`frontend/`)
- **Three.js WebGL 3D Earth**: Photorealistic NASA Blue Marble + Black Marble night-side city lights + topographic relief GLSL shader + Rayleigh atmospheric limb scattering + 11 interactive tipping hotspots + live 3D volumetric gas dispersion plumes + polar-amplified $\Delta T$ thermal overlays.
- **All Major Platforms & Mobile Phones**: Responsive Desktop + Mobile Bottom-Sheet UI, installable **PWA** (`manifest.webmanifest` + `sw.js`), touch 1-finger rotate & 2-finger pinch-zoom, Web Push browser alerts, RSS 2.0 feed (`/api/alerts/rss`), Webhook subscriptions (`/api/alerts/subscribe`), and **Capacitor** (`capacitor.config.ts`) for packaging native iOS & Android apps.

---

## Quick Start

```bash
# 1. Run physics/math unit tests
.venv/bin/python -m pytest -v backend/tests/test_engine.py

# 2. Ingest latest live NOAA GML / NASA GISTEMP / NASA POWER data & run full global forecast
.venv/bin/python -m backend.engine.pipeline

# 3. Run 5-scenario head-to-head comparative benchmarks
.venv/bin/python -m backend.benchmarks.validate

# 4. Build cross-platform PWA frontend
cd frontend && npm run build

# 5. Launch FastAPI backend + PWA server
cd .. && .venv/bin/uvicorn backend.api.server:app --host 0.0.0.0 --port 8000
```

### Packaging for Native iOS & Android (Capacitor)
```bash
cd frontend
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npm run build
npx cap add ios && npx cap add android && npx cap sync
```

---

## Hardware & Scaling Recommendations

The current system runs cleanly on **4 CPU cores / 15 GB RAM** for 11 global tipping regions with 800 SMC particles per region (~25 seconds per global refresh). If you want to scale further:
1. **High-Resolution Gridded Satellite Assimilation (0.1° global OCO-2/3, TROPOMI, Tanager-1/2, MODIS VOD)**: 16–32 CPU cores, 64–128 GB RAM, and 1–2 TB NVMe storage (or cloud object storage).
2. **GPU-Accelerated Neural-SDE / 4D-Var Ensemble Assimilation (50,000+ SMC particles & real-time 100k-puff dispersion)**: 1× NVIDIA L4 / A100 (24–80 GB VRAM) via JAX/PyTorch reduces global gridded ensemble runs by 50–100×.
3. **24/7 Live Multi-User Alerting & Scheduled Quarterly/Daily Cron Ingestion**: Lightweight cloud hosting (e.g., Google Cloud Run + Cloud Scheduler + Firestore/PubSub) for uninterrupted mobile Web Push, RSS, and Webhook delivery.
