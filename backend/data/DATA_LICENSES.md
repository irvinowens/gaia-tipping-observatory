# GAIA Tipping Observatory — Open Data Sources, Licensing & Attribution Ledger

This registry tracks every observational data feed assimilated into **GAIA-HSMC v2.0** and **GAIA-BSHP v1.1**, along with its exact license, redistribution/attribution terms, scientific validation status, and candidate real-time open greenhouse-gas / biosphere sensor networks evaluated on a monthly review cadence by the Observatory's research and compliance team.

---

## 1. Currently Integrated Primary Observational Feeds

| Dataset / Network | Variables Used | Cadence | License & Legal Terms | Required Attribution / Citation |
| :--- | :--- | :---: | :--- | :--- |
| **NOAA Global Monitoring Laboratory (GML)** | Global Marine Boundary Layer $\text{CO}_2$, $\text{CH}_4$, $\text{N}_2\text{O}$, $\text{SF}_6$; Mauna Loa $\text{CO}_2$ | Monthly (complete 3-month quarters) | **U.S. Government Public Domain** (17 U.S.C. § 105; NOAA GML Fair Use / Attribution) | Lan, X., Tans, P., & Thoning, K. W. (NOAA Global Monitoring Laboratory, Boulder, CO, USA). |
| **NASA GISTEMP v4** | Global mean & zonal-band surface temperature anomalies (`GLB.Ts+dSST.csv`, `ZonAnn.Ts+dSST.csv`) | Monthly | **U.S. Government Public Domain** (NASA Open Data Policy) | GISTEMP Team, NASA Goddard Institute for Space Studies (GISS); Lenssen et al. (2019, *JGR Atmospheres*). |
| **NASA POWER MERRA-2 Reanalysis** | Multi-point biome ensembles (`T2M`, `T2M_MAX`, `TS`, `PRECTOTCORR`, `GWETROOT`, `WS10M`) | Monthly (1981–present) | **U.S. Government Public Domain** (NASA Earth Science Open Data) | NASA Langley Research Center (LaRC) POWER Project funded through the NASA Earth Science/Applied Science Program. |

---

## 2. Candidate Real-Time & Near-Real-Time Open GHG / Biosphere Networks (Monthly Discovery Queue)

Evaluated on a monthly review cadence by our open-data research, scientific modeling, and license-compliance reviewers (all proposed integrations are submitted as Draft Pull Requests requiring human approval before touching `main` or production infrastructure). **Last audited: January 1, 2027.**

| Candidate Network | Target Physical Signal | Direct GHG or Co-Stressor? | License / API Terms Verdict (Jan 2027) | Integration Priority & Gate Status |
| :--- | :--- | :---: | :--- | :--- |
| **ICOS Carbon Portal** (`zarr.icos-cp.eu`, `data.icos-cp.eu`) | Direct HTTP Zarr v2 stores: `socat-gridded.zarr` (SOCAT v2026 monthly 1°×1° surface-ocean $f\text{CO}_2$), `icos-eco-nrt.zarr` (NRT fluxes), `icos-obspack.zarr` (atmospheric GHG) | Direct GHG + Ocean/Eco Flux | **`CLEARED`** — **CC-BY-4.0** (preserve RO-Crate provenance, per-dataset DOIs & station PI citations) | **Top Q1 2027 Offline Validation** (`socat-gridded.zarr` as separate Southern Ocean carbon-sink channel; never pool continental ICOS with global MBL) |
| **TROPOMI (Sentinel-5P — ESA/Copernicus)** (`dataspace.copernicus.eu`) | Global total-column $\text{XCH}_4$ + $\text{CO}$ / $\text{NO}_2$ combustion co-tracers | Direct GHG (Remote Sensing) | **`CLEARED`** — **Copernicus Open, Full & Free** (EU Reg. 2021/696; attribution required; runtime API token via secret manager only) | High (Regional permafrost/wetland & biomass-burning methane attribution) |
| **OCO-2 / OCO-3 (NASA GES DISC)** (`disc.gsfc.nasa.gov`) | Global column-averaged $\text{XCO}_2$ + Solar-Induced Fluorescence (SIF) | Direct GHG (Remote Sensing) | **`CLEARED`** — **U.S. Public Domain / NASA Open Data (SPD-41a)** (free Earthdata token via runtime env var; audit OAuth redirect host) | High (Tropical forest carbon sink & $\text{XCO}_2$ trend cross-check) |
| **AmeriFlux / FLUXNET** (`ameriflux.lbl.gov`) | Eddy-covariance $\text{CO}_2$/$\text{CH}_4$ ecosystem flux towers across Americas (incl. Alaska permafrost & Amazon) | Direct GHG + Flux | **`CONDITIONAL`** — **Tier-1 Open Sites (CC-BY-4.0) ONLY**; Legacy/Tier-2 Fair-Use sites blocked (requires hard programmatic license filter + per-tower DOIs) | High (Alaska-Yukon & Amazon CSD calibration once Tier-1 filter is implemented) |
| **NOAA GML Tall Towers / ObsPack NRT** (`gml.noaa.gov`) | Near-real-time flask & continuous tower $\text{CO}_2$/$\text{CH}_4$ anomalies | Direct GHG | **`CONDITIONAL`** — **NOAA-contributed subset ONLY** (U.S. Public Domain; third-party ObsPack labs with Fair-Use/co-authorship clauses excluded unless individually cleared) | Medium-High (Host already allowlisted; regional North American/Arctic plume attribution only — never pool with MBL) |
| **SMOS / SMAP L-Band VOD & GRACE-FO TWS** (`nsidc.org`, `podaac.jpl.nasa.gov`) | Direct vegetation optical depth (canopy biomass/water) & terrestrial water storage | Direct Biome / Hydrology State *(not direct GHG)* | **`CLEARED`** — **NASA Open Data / ESA Free & Open Data** | High (Independent Amazon/Congo/Boreal resilience state channel) |
| **openSenseMap.org** *(GAIA Open GHG Node v1 Default)* | Community ground-station $\text{CO}_2$, $x_{\text{CO}_2}$, T/RH/P & experimental $\text{CH}_4$ plume proxies (`grouptag=gaia-ghg-v1`) | Direct Local $\text{CO}_2$ *(Tier-3 Quarantined Overlay Only)* | **`CLEARED`** — **PDDL-1.0** (Open Data Commons Public Domain Dedication; MIT API code at `api.opensensemap.org`; zero alert triggers into GAIA-HSMC) | Active (Tier-3 Community Ground Layer; see `hardware/gaia-node-v1/`) |
| **BEACO₂N / QuantAQ** (`beacon.berkeley.edu`) | Dense urban/regional low-cost $\text{CO}_2$ and trace-gas sensor networks | Direct Local $\text{CO}_2$ | **`CONDITIONAL`** — Verify per-network redistribution/commercial terms & NDIR drift calibration | Medium (Industrial/urban baseline delta calibration) |
| **Climate TRACE & EDGAR** (`climatetrace.org`, `edgar.jrc.ec.europa.eu`) | Facility-level and gridded anthropogenic GHG emissions inventories | Anthropogenic Baseline | **`CLEARED`** — **CC-BY-4.0** (explicit attribution required) | Medium (Separating anthropogenic vs. natural anomalies) |
| **GOSAT-GW (TANSO-3), MicroCarb & Copernicus CO2M** | Next-gen global/regional $\text{XCO}_2$, $\text{XCH}_4$, SIF & $\text{NO}_2$ co-tracers | Direct GHG (Remote Sensing) | **`HOLD` (2027 Watchlist)** — GOSAT-GW (launched June 2025, public L2 Spring 2027); MicroCarb (launched July 2025, commissioning); CO2M (planned 2027) | Watchlist (Re-audit upon operational public L2 release & finalized data policy) |
| **Carbon Mapper (Tanager-1)** (`api.carbonmapper.org`) | Satellite & airborne point-source $\text{CH}_4$ / $\text{CO}_2$ plume detections | Direct GHG (Remote Sensing) | **`REJECTED / HOLD`** — **Modified CC-BY-SA-4.0 Non-Commercial (NC-SA)**; NC & SA clauses conflict with MIT codebase / open public-observatory downstream redistribution | Blocked under Gate 1 (Do not add to `ALLOWED_INGEST_HOSTS`) |
| **MethaneSAT** (`portal.methanesat.org`) | Historical (2024–mid-2025) regional $\text{XCH}_4$ & area-source $\text{CH}_4$ fluxes | Direct GHG (Archive Only) | **`REJECTED / HOLD`** — **Spacecraft offline since June 2025** (archive-only; L3/L4 GEE/GCS access requires gated request without verified unrestricted redistribution) | Offline / Archived (Replaced by TROPOMI & upcoming GOSAT-GW) |
| **PurpleAir** (`api.purpleair.com`) | Real-time crowd-sourced $\text{PM}_{2.5}$ wildfire smoke aerosol mass | Wildfire Co-Stressor Proxy *(NOT direct GHG)* | **`REJECTED / HOLD`** — Proprietary API ToS + point-based billing (fails Gate 1) and aerosol proxy only (fails Gate 2 for GHG channels) | Blocked (Do not add to `ALLOWED_INGEST_HOSTS`) |
| **OpenAQ (v3)** (`api.openaq.org`) | Real-time $\text{PM}_{2.5}$ / criteria air-quality stations | Wildfire Co-Stressor Proxy *(NOT direct GHG)* | **`REJECTED / HOLD` (GHG)** / **`CONDITIONAL` (AQ Proxy)** — Mixed upstream licenses require strict per-source CC0/CC-BY-4.0/PD filtering; strictly quarantined from GHG likelihoods | Hold (Quarantined wildfire co-stressor only if license-filtered Draft PR is approved) |

---

## 3. Compliance Gate Rules (Zero Shortcuts)

No newly discovered data source may be integrated into GAIA-HSMC, GAIA-BSHP, or production Cloud Run endpoints until ALL five gates pass:
1. **License & ToS Clearance:** Confirmed compatible open license (`Public Domain`, `CC0`, `CC-BY-4.0`, `ODbL`, or explicitly permitted API terms) verified directly against the provider's canonical HTTPS domain, zero scraped/unauthorized data, and exact attribution text added to this ledger.
2. **Physical & Statistical Rigor:** Sensor calibration drift, missing-data bias, and physical unit purity verified (never conflating aerosol proxies like PM2.5 with direct GHG concentrations).
3. **Ingestion Allowlist & Bounds Security:** Canonical HTTPS endpoint added to `ALLOWED_INGEST_HOSTS` in `backend/data/ingest.py` with byte caps and physical plausibility bounds.
4. **Zero Regression (`pytest` + `validate.py`):** All unit/conservation/parity/security tests pass, 6/6 IPCC AR6 physics checks pass, and blind-prior AUROC / hard red-noise FPR does not regress.
5. **Paper Attribution Sync & Human PR Approval:** Paper I (`papers/paper1_gaia_hsmc.md`) and/or Paper II (`papers/paper2_biosphere_habitability.md`) updated in a **Draft Pull Request** and approved by the human maintainer before merging to `main` or deploying.
