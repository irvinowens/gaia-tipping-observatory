# GAIA Tipping Observatory — Open Data Sources, Licensing & Attribution Ledger

This registry tracks every observational data feed assimilated into **GAIA-HSMC v2.0** and **GAIA-BSHP v1.1**, along with its exact license, redistribution/attribution terms, scientific validation status, and candidate real-time open greenhouse-gas / biosphere sensor networks evaluated monthly by the **GAIA Open Data Discovery & Compliance Swarm**.

---

## 1. Currently Integrated Primary Observational Feeds

| Dataset / Network | Variables Used | Cadence | License & Legal Terms | Required Attribution / Citation |
| :--- | :--- | :---: | :--- | :--- |
| **NOAA Global Monitoring Laboratory (GML)** | Global Marine Boundary Layer $\text{CO}_2$, $\text{CH}_4$, $\text{N}_2\text{O}$, $\text{SF}_6$; Mauna Loa $\text{CO}_2$ | Monthly (complete 3-month quarters) | **U.S. Government Public Domain** (17 U.S.C. § 105; NOAA GML Fair Use / Attribution) | Lan, X., Tans, P., & Thoning, K. W. (NOAA Global Monitoring Laboratory, Boulder, CO, USA). |
| **NASA GISTEMP v4** | Global mean & zonal-band surface temperature anomalies (`GLB.Ts+dSST.csv`, `ZonAnn.Ts+dSST.csv`) | Monthly | **U.S. Government Public Domain** (NASA Open Data Policy) | GISTEMP Team, NASA Goddard Institute for Space Studies (GISS); Lenssen et al. (2019, *JGR Atmospheres*). |
| **NASA POWER MERRA-2 Reanalysis** | Multi-point biome ensembles (`T2M`, `T2M_MAX`, `TS`, `PRECTOTCORR`, `GWETROOT`, `WS10M`) | Monthly (1981–present) | **U.S. Government Public Domain** (NASA Earth Science Open Data) | NASA Langley Research Center (LaRC) POWER Project funded through the NASA Earth Science/Applied Science Program. |

---

## 2. Candidate Real-Time & Near-Real-Time Open GHG / Biosphere Networks (Monthly Discovery Queue)

Evaluated monthly on the **1st of every month at 09:00 PT** by `open_data_scout` + `data_license_compliance_auditor` alongside the multidisciplinary scientist swarm (`environmental_scientist`, `physicist_chemist`, `pure_mathematician`) and `ethics_scientific_auditor`:

| Candidate Network | Target Physical Signal | Direct GHG or Co-Stressor? | License / API Terms to Verify | Integration Priority |
| :--- | :--- | :---: | :--- | :---: |
| **ICOS Carbon Portal** (Europe) | High-precision real-time & NRT atmospheric $\text{CO}_2$/$\text{CH}_4$/$\text{N}_2\text{O}$ & eddy-covariance ecosystem fluxes | Direct GHG + Flux | **CC-BY-4.0** (requires explicit DOI & station PI attribution) | High (Boreal/Peatland/Siberian analog validation) |
| **AmeriFlux / FLUXNET** | Eddy-covariance $\text{CO}_2$/$\text{CH}_4$ ecosystem flux towers across Americas (incl. Alaska permafrost & Amazon) | Direct GHG + Flux | **CC-BY-4.0** (Tier 1 open sites; verify site-level license per tower) | High (Alaska-Yukon & Amazon CSD calibration) |
| **NOAA GML Tall Towers / ObsPack NRT** | Near-real-time flask & continuous tower $\text{CO}_2$/$\text{CH}_4$ anomalies | Direct GHG | **U.S. Public Domain** (citation required) | High (North American & Arctic sub-continental plumes) |
| **Carbon Mapper & TROPOMI (Sentinel-5P)** | Satellite point-source & regional $\text{CH}_4$ / $\text{CO}_2$ column enhancements | Direct GHG (Remote Sensing) | **CC-BY-4.0 / Copernicus Open & Free** | High (Permafrost/wetland & industrial plume attribution) |
| **OCO-2 / OCO-3 & MethaneSAT** | Global column-averaged $\text{XCO}_2$ and high-resolution $\text{CH}_4$ fluxes | Direct GHG (Remote Sensing) | **NASA Open Data / CC-BY-4.0** (verify MethaneSAT public portal terms) | High (Tropical forest carbon sink & methane trends) |
| **SMOS / SMAP L-Band VOD & GRACE-FO TWS** | Direct vegetation optical depth (canopy biomass/water) & terrestrial water storage | Direct Biome State | **ESA Copernicus / NASA Open Data** | High (Direct Amazon/Congo/Boreal resilience state channel) |
| **PurpleAir & OpenAQ** | Real-time crowd-sourced PM2.5 / wildfire smoke plumes (note: *not* direct $\text{CO}_2$/$\text{CH}_4$ gas sensors) | Wildfire / Biomass-Burning Co-Stressor | **Verify API Terms of Service & CC-BY / commercial-use rules** (PurpleAir API requires key + attribution; OpenAQ varies per source) | Medium (Boreal & SE Asia megafire co-stressor proxy) |
| **BEACO₂N / OpenSenseMap / QuantAQ** | Dense urban/regional low-cost $\text{CO}_2$ and trace-gas sensor networks | Direct Local $\text{CO}_2$ | **Verify per-network license (ODbL / CC-BY / MIT)** & drift calibration | Medium (Industrial/urban baseline delta calibration) |
| **Climate TRACE & EDGAR** | Facility-level and gridded anthropogenic GHG emissions inventories | Anthropogenic Baseline | **CC-BY-4.0** (explicit attribution required) | Medium (Separating anthropogenic vs. natural anomalies) |

---

## 3. Compliance Gate Rules (Zero Shortcuts)

No newly discovered data source may be integrated into GAIA-HSMC, GAIA-BSHP, or production Cloud Run endpoints until ALL four gates pass:
1. **License & ToS Clearance (`data_license_compliance_auditor`):** Confirmed compatible open license (`Public Domain`, `CC0`, `CC-BY-4.0`, `ODbL`, or explicitly permitted API terms), zero scraped/unauthorized data, and exact attribution text added to this ledger.
2. **Physical & Statistical Rigor (`environmental_scientist` + `physicist_chemist` + `pure_mathematician`):** Sensor calibration drift, missing-data bias, and physical unit purity verified (never conflating aerosol proxies like PM2.5 with direct GHG concentrations).
3. **Zero Regression (`pytest` + `validate.py`):** All 7 unit/conservation/parity tests pass, 6/6 IPCC AR6 physics checks pass, and blind-prior AUROC / hard red-noise FPR does not regress.
4. **Paper & UI Attribution Sync (`paper_adversarial_ethics_reviewer` + `ethics_scientific_auditor`):** Paper I (`papers/paper1_gaia_hsmc.md`) and/or Paper II (`papers/paper2_biosphere_habitability.md`) updated with exact methodology, citations, and license-compliant acknowledgments before deploying and pushing to GitHub.
