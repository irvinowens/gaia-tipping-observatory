# Open Real-Time GHG Sensor Networks & Self-Hosted GCP Cost Analysis

**License:** `CC-BY-4.0` | **Companion Verification:** [`formal_verification/GaiaFormal/Sensor_Physics_And_Cost.lean`](../../formal_verification/GaiaFormal/Sensor_Physics_And_Cost.lean)

Irvin's architectural question:
> *"If there is an existing network that is open like PurpleAir that provides access to the real time data, we should use that so that all researchers have access. If not we can discuss how expensive it would be to maintain an open network to store the real time ground greenhouse data."*

---

## 1. Executive Recommendation (Staged Open-Commons Strategy)

1. **Yes—an existing, truly open real-time network already exists for Phase 1 (`1` to `~2,500` nodes): [`openSenseMap.org`](https://opensensemap.org/) (University of Münster / senseBox).**
   - **Data License:** **PDDL-1.0 (Open Data Commons Public Domain Dedication and License)**—100% open to every climate scientist, university, NGO, and AI model worldwide with zero commercial/attribution lock-in and zero paywall (unlike PurpleAir's paid API point system and PM2.5-only scope).
   - **GHG Schema Support:** Supports arbitrary custom phenomena (`xCO2_dry`, `CO2_raw`, `Temperature`, `Humidity`, `Pressure`, `QA_Flags`, and optional `CH4_Plume_Proxy`) with RFC 3339 UTC timestamps (`createdAt`) for offline backfill, per-box token auth (`useAuth: true`), and global discovery via **`grouptag=gaia-ghg-v1`** (`GET https://api.opensensemap.org/boxes?grouptag=gaia-ghg-v1`).
   - **Hosting Cost & Security Benefit for v1:** **`$0/month`**, **zero credit-card DDoS exposure**, and instant open-map visibility from Day 1.
2. **When scale crosses `~2,500–10,000+` nodes (Phase 2), transition to a GAIA-Hosted Serverless Batch Ingest on GCP** (so we are good open-ecosystem citizens and never overload University of Münster's volunteer infrastructure) while continuing to publish daily open Parquet snapshots under **`PDDL-1.0` / `CC0-1.0`** and mirroring summaries to open portals.
   - **Critical Architecture Catch (Red Team + Cost Engineering):** **NEVER** write 5-minute sensor telemetry per-row into **Firestore** (at 100,000 nodes, 864M writes/month costs **`$1,555.20/month` in Firestore writes alone**!). Instead, stream stateless **Cloud Run → Pub/Sub → Pub/Sub Cloud Storage Subscription (compressed Parquet micro-batches) → BigQuery External Tables**, backed by Cloud Armor + per-device Ed25519 signatures + an automated GCP Billing Budget Kill-Switch.

---

## 2. Empirical Open Sensor Network Comparison (`100` → `100,000` Nodes)

*Modeled telemetry baseline:* `~256 B` JSON payload (`1 KiB` Pub/Sub billing floor) · `5 min` cadence (`288 readings/node/day` = **`8,640 readings/node/month`**) · `15 min` batched option (`2,880 POSTs/node/month`, 3 readings/POST) · `12-month` hot Parquet retention (`60 B/reading` compressed = `6.2208 MB/node/yr`).

| Network / Architecture | Data License & Open Access | `100` Nodes / mo | `1,000` Nodes / mo | `10,000` Nodes / mo | `100,000` Nodes / mo | $\text{CO}_2$ + $\text{CH}_4$ + QA Schema Fit | Key Trade-Off / Operational Cliff |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`openSenseMap.org`** *(v1 Primary Default)* | **`PDDL-1.0`** (Public Domain; MIT API) | **`$0`** *(free)* | **`$0`** *(fair-use)* | **`$0`** `▲ Fair-use / donation needed` | `■ Volunteer cliff` *(self-host req.)* | **High** *(custom phenomena, UTC backfill, `grouptag`, `useAuth`)* | Best Day-1 open commons; do not offload 100k nodes onto volunteer academic servers |
| **`Sensor.Community`** *(ex-Luftdaten)* | **`ODbL-1.0`** (Share-Alike DB) | **`$0`** *(free)* | **`$0`** *(free)* | **`$0`** `▲ Strict pin schema` | **`$0`** `▲ Governance cap` | **Low** *(PM2.5/T/RH/P-first; poor $\text{CO}_2$/$\text{CH}_4$/QA support)* | Huge volunteer PM2.5 mesh, but rigid schema & ODbL share-alike friction |
| **`AirGradient` / `OpenAQ v3`** | Hardware SaaS + mixed `CC-BY` / source-specific OpenAQ | `$0` *(OpenAQ read)* | `▲ Partner feed` | `▲ Custom org agreement` | `■ Enterprise / custom` | **Partial** *(OpenAQ focuses on criteria AQ: PM, $\text{O}_3$, $\text{NO}_2$, $\text{SO}_2$, CO; limited GHG)* | Strong AQ credibility, but not built for open citizen $\text{CO}_2$/$\text{CH}_4$ QA streams |
| **`PurpleAir`** *(Benchmark Reference)* | Proprietary / paid API points | Paid API | Paid API | Paid API | Paid API | **None** *(PM2.5 laser counters only — zero GHG)* | Great UX benchmark, but neither free real-time API nor GHG-capable |
| **GAIA-Hosted GCP** *(Stateless Batched: Cloud Run + Pub/Sub + GCS Parquet + BQ)* | **100% GAIA** *(publish `PDDL-1.0` / `CC0-1.0`)* | **`$0–$1`** *(within Free Tier; `$0.70` list)* | **`~$7–$10`** direct *(or **`~$42`** w/ ALB + Armor)* | **`~$193`** *(5-min)* / **`~$82`** *(15-min batch)* | **`~$1,621`** *(5-min)* / **`~$695`** *(15-min batch)* | **Native** *($x_{\text{CO}_2}$, $\text{CH}_4$, full QA bitmask, Ed25519 provenance)* | Full control & zero third-party rate limits; requires Cloud Armor + Billing Kill-Switch |
| **Anti-Pattern: Naive GCP Firestore** *(DO NOT USE)* | — | `$1.56` *(free tier)* | `$15.55` | `$155.52` *(writes only)* | **`$1,555.20+`** *(writes ONLY, before compute/Armor!)* | Native | Unbounded write-cost cliff; rejected by Engineering & Red Team |

---

## 3. Exact Closed-Form GCP Cost Model (Verified in Lean 4)

All rates below reflect **modeled `us-central1` public GCP list prices** (zero free-tier credit assumed in the upper-bound equations so budgets stay conservative):

### 3.1 Request & Data Volume Definitions (30-Day Month)
- Unbatched `5 min` cadence: $R_5(N) = 8{,}640 \cdot N$ requests/month (`0.00864 · N` million requests/month).
- Batched `15 min` cadence (`3` readings per HTTPS POST): $R_{15}(N) = 2{,}880 \cdot N$ requests/month (`0.00288 · N` million requests/month — exact $3\times$ reduction in HTTP & Pub/Sub ops!).
- Compressed Parquet archival (`60 B/reading`, 12-month rolling hot retention):
  $$S_{12}(N) = 12 \times 8{,}640 \times 60 \times 10^{-9} \cdot N = 0.0062208 \cdot N \quad [\mathrm{GB}]$$

### 3.2 Component Unit Costs (List Prices)
1. **Cloud Run Ingest (Requests + CPU/Mem @ concurrency 80, 25 ms/req):** `$0.75` per `1,000,000` requests (`$0.40` request fee + `$0.35` conservative compute/overhead margin).
2. **Cloud Armor WAF/DDoS Request Fee (Production Tier, `N ≥ 1,000`):** `$0.75` per `1,000,000` requests.
3. **Cloud Pub/Sub (Ingest → GCS Parquet Subscription, 1 KB min billing/msg):** `$0.04` per `GB` (`$0.04` per `1,000,000` 1-KB messages).
4. **Combined Marginal Ingest Rate:**
   - **Direct Serverless (no ALB/Armor, `N ≤ 1,000`):** `c_direct = $0.75 + $0.04 = $0.79` per `1M` POSTs.
   - **Hardened Production Fleet (with ALB + Cloud Armor):** `c_prod = $0.75 + $0.75 + $0.04 = $1.54` per `1M` POSTs.
5. **Fixed ALB + Cloud Armor Policy Base (Production Tier):** `F_armor = $18.25` (ALB forwarding rule) + `$5.00` (policy) + `$5.00` (5 WAF/rate rules) = **`$28.25/month`**.
6. **GCS Standard 12-Month Parquet Storage (`$0.020 / GB-month`):** `0.0062208 × $0.020 = $0.000124416 / node / month` (`$12.44/month` at `100,000` nodes!).
7. **Anti-Pattern Firestore Comparison (`$0.18 / 100,000` document writes = `$1.80 / 1M` writes):**
   $$C_{\text{FS,writes}}(N) = 1.80 \times 0.00864 \cdot N = 0.015552 \cdot N \quad [\mathrm{USD/month}]$$

### 3.3 Exact Core Infrastructure Cost Table (Before Public Download Egress / Ad-Hoc BigQuery Scans)

| Fleet Size $N$ | Direct Serverless (5-min, No ALB) | Hardened Prod Core (5-min, ALB+Armor) | Hardened Prod Core (15-min Batched, ALB+Armor) | + Est. Public Egress & BQ Margin | **Total Hardened Budget (5-min / 15-min Batched)** | Naive Firestore Writes Alone |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`100`** | **`$0.70`** *(`$0` w/ Free Tier)* | `$29.59` | `$28.71` | `~$0–$2` | **`$0–$2`** *(direct)* / `$31` *(ALB)* | `$1.56` |
| **`1,000`** | **`$6.95`** | `$41.68` | `$32.81` | `~$3` | **`~$10`** *(direct)* / **`$45`** *(ALB)* | `$15.55` |
| **`10,000`** | `$69.50` *(DDoS risk)* | **`$162.55`** | **`$73.85`** | `~$30` *(5-min)* / `~$8` *(15-min)* | **`~$193/mo`** / **`~$82/mo`** | `$155.52` |
| **`100,000`** | `$695.00` *(DDoS risk)* | **`$1,371.25`** | **`$484.21`** | `~$250` *(5-min)* / `~$211` *(15-min)* | **`~$1,621/mo`** / **`~$695/mo`** | **`$1,555.20`** *(writes only!)* |

**Key Takeaway (Machine-Checked in Lean 4):** Switching from 5-minute unbatched POSTs to **15-minute 3-reading batched POSTs** (now the default in GAIA Node v1 firmware!) preserves identical 5-minute scientific time resolution while cutting hardened 100,000-node core ingest cost by **`$887.04/month` (`64.7%` savings on core ingest!)**—and beats naive Firestore writes alone by **`>$1,070/month`**!

---

## 4. Security, Privacy & Anti-Poisoning Architecture

### 4.1 Hard 3-Tier Quarantine Firewall (Zero Citizen Access to GAIA-HSMC Alerts)

Public sensor networks (including openSenseMap and any future GAIA ingest endpoint) are trivially targetable by Sybil actors submitting fake `5,000 ppm` $\text{CO}_2$ readings. Therefore:

- **Tier 0 (`raw_citizen_quarantine`):** All raw `openSenseMap.org` / citizen-node payloads land in an isolated quarantine pipeline. Ground nodes carry **zero GCP IAM keys, zero Firestore credentials, and zero write endpoints on `gaiatippingobservatory.com`**.
- **Tier 1 (`validated_citizen_overlay`):** Promotion requires:
  1. Valid `useAuth: true` authenticated box + Sensirion CRC-8 & authentic `SCD41` metadata + `abc_disabled = true`.
  2. Physical envelope & slew-rate filter (`350–1,200 ppm` baseline range; `>1,200 ppm` flagged plume/indoor; `>5,000 ppm` or `NaN` dropped).
  3. **Multi-signal indoor-placement classifier** (blocks nodes exhibiting indoor occupancy signatures: `CO₂ > 650 ppm` sustained `>30 min`, sharp human-entry slope `> +40 ppm / 10 min`, or 24-hour HVAC thermal flatline `< 3.5 °C` inside `17–26 °C`).
  4. **Anti-Sybil spatial corroboration:** Huber / trimmed-median aggregation across **`N ≥ 3` independent operators/ASNs** separated by `≥ 2 km` with `≥ 72 h` persistence before surfacing any regional enhancement badge (`"Community Sensor — Non-Authoritative"`).
- **Tier 2 (`authoritative_hsmc_inputs`):** Exclusively NOAA GML, NASA GISTEMP v4, and NASA POWER MERRA-2 (the only feeds currently integrated per `backend/data/DATA_LICENSES.md` §1); WMO/ICOS/satellite datasets only after passing the 5-gate review. **Citizen ground nodes NEVER directly alter GAIA-HSMC tipping probabilities, Bayes Factors (`log BF10`), Biosphere Habitability Index, or `CRITICAL`/`WARNING`/`ADVISORY` alerts.**

### 4.2 Home Privacy Protection (Latitude-Normalized Privacy Grid)

Publishing exact residential GPS coordinates under `PDDL-1.0` permanently exposes home addresses (and indoor occupancy patterns if misplaced). GAIA Node v1 enforces:
1. **Default Latitude-Normalized Privacy Grid:** Snaps latitude to `Δφ = 0.02°` (~`2.22 km`) and longitude to $\Delta\lambda(\phi) = 0.02^\circ / \max(\cos\phi, 0.25)$ (preventing high-latitude boreal/Arctic cell shrinkage!), plus a **one-time hardware-TRNG offset** stored persistently in NVS (never fresh per-upload random jitter, which averages back to the exact house!).
2. **Elevation Omitted (`0`):** Public metadata omits raw GPS elevation to prevent barometric hillside triangulation.
3. **Zero MAC-Derived Identifiers:** Anonymous node names (`GAIA-Node-<TRNG-hex>`) are generated from ESP32 hardware TRNG—never from Wi-Fi/BLE MAC addresses (which are WiGLE-geolocatable to ~5 m).
4. **Fail-Closed `LOCAL-ONLY` Default:** Public upload stays disabled until the user explicitly acknowledges outdoor mounting, privacy-grid rounding, and PDDL-1.0 irrevocability.

### 4.3 Hard Credit-Card Protection for Optional Phase-2 GCP Ingest

If GAIA ever enables its own GCP ingest endpoint in Phase 2, all five controls are **mandatory before launch**:
1. **Separate Cloud Run Service** from `gaiatippingobservatory.com` so an ingest DDoS can never take down the Observatory site or MCP server.
2. **Per-Device Ed25519 Signature + ±120 s Replay Window** (`X-GAIA-Device-Id`, `X-GAIA-Ts`, `X-GAIA-Sig`), dropping invalid traffic in memory before Pub/Sub.
3. **External ALB + Cloud Armor:** `≤ 1 KB` max body, `POST /v1/ingest` only, per-IP rate limit (`10 req/min`, 15-min ban) + per-device token bucket.
4. **Hard `--max-instances` Caps** (`2` at 1k nodes, `8` at 10k, `10–25` at 100k) + least-privilege ingest SA (`roles/pubsub.publisher` only).
5. **Automated GCP Billing Budget Kill-Switch:** Budget alerts (`50%`, `80%`, `100%`) trigger a Cloud Function at `100%` that flips Cloud Armor to `503 Ingest Budget Cap Reached`, making runaway credit-card charges structurally impossible.

---

## 5. Epistemic Scope Note

- **Machine-Checked in Lean 4 + Mathlib ([`Sensor_Physics_And_Cost.lean`](../../formal_verification/GaiaFormal/Sensor_Physics_And_Cost.lean)):** All closed-form request counts, Parquet storage volumes, exact GCP Direct vs. Hardened vs. 15-min Batched vs. Firestore cost equations, `64.7%` batching savings identity, and latitude-normalized privacy-grid snapping error bounds (`|lat_pub - lat_true| ≤ Δφ / 2`, `Δλ(φ) ∈ [0.02°, 0.08°]`).
- **Not Machine-Checked:** Future GCP pricing schedule changes, third-party openSenseMap fair-use policy evolution, empirical Sybil attack sophistication, and real-world public egress bandwidth variance.
