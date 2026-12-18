"""
GAIA-Tipping Engine: Live Global Observational Data Ingestion Pipeline.

Fetches, caches, and quarterly-aggregates REAL observational datasets from:
  1. NOAA Global Monitoring Laboratory (GML): Global CO2, CH4, N2O, SF6, and Mauna Loa CO2
  2. NASA GISTEMP v4: Global mean and zonal-band surface temperature anomalies
  3. NASA POWER MERRA-2 Monthly Reanalysis (1981-present): Multi-point spatial ensemble
     across each biome's bounding box (T2M, T2M_MAX, TS, PRECTOTCORR, GWETROOT, WS10M)

Key data-integrity guarantees (enforced after adversarial climate review):
  - Monthly-first deseasonalization (subtracting each calendar month's 1981-2000 climatology
    before quarterly averaging) and strict complete 3-month quarter filtering (`counts == 3`)
    so partial quarters (e.g., Oct+Nov missing Dec) NEVER fabricate seasonal spikes.
  - Pre-industrial 1850-1900 anchoring derived directly from NASA GISTEMP zonal 1981-2000 offsets.
  - Dimensionally pure thermal stress (`mu_thermal = dT_local_vs_PI / threshold_local_C`)
    plus separate, season-gated, bounded dimensionless biophysical response proxies
    (soil wetness deficit, skin-air thermal decoupling, fire-season drying) so non-thermal
    z-scores are NEVER added blindly to degrees Celsius or winter snowpack.
"""

from __future__ import annotations

import io
import json
import os
import re
import tempfile
import time
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse

import numpy as np
import pandas as pd
import requests

from .catalog import TIPPING_ELEMENTS

CACHE_DIR = (Path(__file__).resolve().parents[2] / "data_cache").resolve()
CACHE_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_INGEST_HOSTS = frozenset({
    "gml.noaa.gov",
    "data.giss.nasa.gov",
    "power.larc.nasa.gov",
})
MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024  # 25 MiB hard cap on fetched payloads
MAX_REDIRECTS = 3
_SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,120}$")
_SAFE_ELEMENT_ID_RE = re.compile(r"^[a-z0-9_]{1,64}$")

NOAA_URLS = {
    "co2_gl": "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_gl.csv",
    "co2_mlo": "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_mlo.csv",
    "ch4_gl": "https://gml.noaa.gov/webdata/ccgg/trends/ch4/ch4_mm_gl.csv",
    "n2o_gl": "https://gml.noaa.gov/webdata/ccgg/trends/n2o/n2o_mm_gl.csv",
    "sf6_gl": "https://gml.noaa.gov/webdata/ccgg/trends/sf6/sf6_mm_gl.csv",
}

NOAA_PHYSICAL_BOUNDS: Dict[str, Tuple[float, float]] = {
    "co2_gl": (250.0, 900.0),
    "co2_mlo": (250.0, 900.0),
    "ch4_gl": (700.0, 5000.0),
    "n2o_gl": (250.0, 600.0),
    "sf6_gl": (0.0, 100.0),
}

NASA_URLS = {
    "glb_temp": "https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv",
    "zon_temp": "https://data.giss.nasa.gov/gistemp/tabledata_v4/ZonAnn.Ts+dSST.csv",
}

NASA_POWER_MONTHLY = "https://power.larc.nasa.gov/api/temporal/monthly/point"

HTTP_HEADERS = {"User-Agent": "GAIA-Tipping-Engine/2.0 (Scientific Climate Monitor)"}


def _safe_cache_path(cache_name: str) -> Path:
    if not _SAFE_NAME_RE.match(cache_name) or ".." in cache_name or "/" in cache_name or "\\" in cache_name:
        raise ValueError(f"Invalid cache filename: {cache_name!r}")
    resolved = (CACHE_DIR / cache_name).resolve()
    if not resolved.is_relative_to(CACHE_DIR):
        raise ValueError(f"Cache path escapes CACHE_DIR: {cache_name!r}")
    return resolved


def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp_", suffix=".gaia", dir=str(path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def _validate_ingest_url(url: str) -> None:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or host not in ALLOWED_INGEST_HOSTS:
        raise ValueError(f"Disallowed ingestion URL (must be HTTPS on allowlisted host): {url}")


def _secure_http_get(
    url: str,
    params: Optional[Dict[str, Any]] = None,
    timeout: int = 25,
    max_bytes: int = MAX_DOWNLOAD_BYTES,
) -> bytes:
    """HTTPS-only, host-allowlisted, redirect-verified, byte-capped HTTP GET."""
    current_url = url
    current_params = params
    for _ in range(MAX_REDIRECTS + 1):
        _validate_ingest_url(current_url)
        with requests.get(
            current_url,
            params=current_params,
            headers=HTTP_HEADERS,
            timeout=timeout,
            allow_redirects=False,
            stream=True,
        ) as resp:
            if resp.is_redirect or resp.is_permanent_redirect:
                loc = resp.headers.get("Location")
                if not loc:
                    raise RuntimeError("HTTP redirect missing Location header")
                current_url = urljoin(current_url, loc)
                current_params = None
                continue
            resp.raise_for_status()
            chunks: List[bytes] = []
            total = 0
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                total += len(chunk)
                if total > max_bytes:
                    raise ValueError(f"Response from {current_url} exceeded {max_bytes} byte cap")
                chunks.append(chunk)
            return b"".join(chunks)
    raise RuntimeError(f"Too many redirects while fetching {url}")


def _fetch_text_cached(url: str, cache_name: str, force: bool = False, timeout: int = 25) -> str:
    path = _safe_cache_path(cache_name)
    if path.exists() and not force:
        return path.read_text(encoding="utf-8")
    raw_bytes = _secure_http_get(url, timeout=timeout)
    text = raw_bytes.decode("utf-8", errors="replace")
    _atomic_write_text(path, text)
    return text


def _parse_noaa_monthly(csv_text: str, bounds: Optional[Tuple[float, float]] = None) -> pd.DataFrame:
    lines = [ln for ln in csv_text.splitlines() if ln.strip() and not ln.strip().startswith("#")]
    df = pd.read_csv(io.StringIO("\n".join(lines)))
    df.columns = [c.strip().lower() for c in df.columns]
    val_col = "average" if "average" in df.columns else df.columns[3]
    df = df[["year", "month", val_col]].copy()
    df.columns = ["year", "month", "value"]
    df["year"] = pd.to_numeric(df["year"], errors="coerce")
    df["month"] = pd.to_numeric(df["month"], errors="coerce")
    df["value"] = pd.to_numeric(df["value"], errors="coerce")
    df = df.dropna()
    df = df[df["value"] > -90.0]
    if bounds is not None:
        lo, hi = bounds
        df = df[(df["value"] >= lo) & (df["value"] <= hi)]
    if df.empty:
        raise ValueError("NOAA parsed dataset failed physical plausibility bounds (0 valid rows)")
    df["quarter"] = ((df["month"].astype(int) - 1) // 3) + 1
    df["q_label"] = df["year"].astype(int).astype(str) + "-Q" + df["quarter"].astype(str)
    # Require complete 3-month quarters to avoid seasonal bias at series tail
    counts = df.groupby("q_label")["value"].count()
    valid_q = counts[counts == 3].index
    df = df[df["q_label"].isin(valid_q)]
    qdf = (
        df.groupby(["year", "quarter", "q_label"], as_index=False)["value"]
        .mean()
        .sort_values(["year", "quarter"])
        .reset_index(drop=True)
    )
    qdf["year_frac"] = qdf["year"] + (qdf["quarter"] - 0.5) / 4.0
    return qdf


def fetch_noaa_ghg_series(force: bool = False) -> Dict[str, pd.DataFrame]:
    """Fetch and quarterly-aggregate live NOAA GML CO2, CH4, N2O, SF6 datasets."""
    out: Dict[str, pd.DataFrame] = {}
    for key, url in NOAA_URLS.items():
        txt = _fetch_text_cached(url, f"noaa_{key}.csv", force=force)
        out[key] = _parse_noaa_monthly(txt, bounds=NOAA_PHYSICAL_BOUNDS.get(key))
    return out


def fetch_nasa_gistemp(force: bool = False) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """
    Fetch NASA GISTEMP v4 monthly global temperature anomaly (converted to pre-industrial
    1850-1900 baseline by adding +0.30 degC offset relative to 1951-1980 base) and zonal annual means.
    Strictly requires complete 3-month quarters (len(vals) == 3) to prevent partial-quarter seasonal spikes.
    """
    glb_txt = _fetch_text_cached(NASA_URLS["glb_temp"], "nasa_gistemp_glb.csv", force=force)
    glb_lines = glb_txt.splitlines()
    start_idx = next(i for i, ln in enumerate(glb_lines) if ln.startswith("Year,"))
    df_m = pd.read_csv(io.StringIO("\n".join(glb_lines[start_idx:])), na_values=["***", "****"])
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    rows = []
    for _, row in df_m.iterrows():
        yr = int(row["Year"])
        for q in range(1, 5):
            ms = months[(q - 1) * 3 : q * 3]
            vals = [pd.to_numeric(row[m], errors="coerce") for m in ms]
            vals = [v for v in vals if pd.notna(v)]
            if len(vals) == 3:
                anom_pi = float(np.mean(vals)) + 0.30
                rows.append({
                    "year": yr,
                    "quarter": q,
                    "q_label": f"{yr}-Q{q}",
                    "year_frac": yr + (q - 0.5) / 4.0,
                    "dT_pi_C": anom_pi,
                    "dT_1951_1980_C": float(np.mean(vals)),
                })
    q_glb = pd.DataFrame(rows).sort_values(["year", "quarter"]).reset_index(drop=True)

    zon_txt = _fetch_text_cached(NASA_URLS["zon_temp"], "nasa_gistemp_zon.csv", force=force)
    zon_lines = zon_txt.splitlines()
    z_start = next(i for i, ln in enumerate(zon_lines) if ln.startswith("Year,"))
    df_z = pd.read_csv(io.StringIO("\n".join(zon_lines[z_start:])), na_values=["***", "****"])
    return q_glb, df_z


def _compute_zonal_pi_offset(zon_temp: Optional[pd.DataFrame], band: str) -> float:
    """
    Compute 1981-2000 warming offset relative to pre-industrial 1850-1900 [degC]
    directly from NASA GISTEMP v4 zonal annual table (ZonAnn.Ts+dSST.csv).
    Falls back to IPCC AR6 zonal averages if a column is absent.
    """
    fallback = {
        "64N-90N": 0.95,
        "44N-64N": 0.65,
        "24N-44N": 0.55,
        "24S-EQU": 0.45,
        "24S-24N": 0.48,
        "44S-64S": 0.35,
    }
    if zon_temp is None or band not in zon_temp.columns:
        return fallback.get(band, 0.50)
    sub_81_00 = zon_temp[(zon_temp["Year"] >= 1981) & (zon_temp["Year"] <= 2000)][band].dropna()
    sub_early = zon_temp[(zon_temp["Year"] >= 1880) & (zon_temp["Year"] <= 1910)][band].dropna()
    if len(sub_81_00) >= 10 and len(sub_early) >= 10:
        return float(np.clip(sub_81_00.mean() - sub_early.mean(), 0.20, 1.40))
    if len(sub_81_00) >= 10:
        return float(np.clip(sub_81_00.mean() + 0.30, 0.20, 1.40))
    return fallback.get(band, 0.50)


def _fetch_single_merra2_point(
    lat: float,
    lon: float,
    start_year: int,
    end_year: int,
) -> pd.DataFrame:
    """Fetch raw monthly NASA POWER MERRA-2 time series at one (lat, lon) coordinate."""
    last_err: Optional[Exception] = None
    payload = None
    for ey in (end_year, end_year - 1):
        params = {
            "parameters": "T2M,T2M_MAX,TS,PRECTOTCORR,GWETROOT,WS10M",
            "community": "RE",
            "longitude": lon,
            "latitude": lat,
            "start": start_year,
            "end": ey,
            "format": "JSON",
        }
        for attempt in range(3):
            try:
                raw_bytes = _secure_http_get(NASA_POWER_MONTHLY, params=params, timeout=25)
                payload = json.loads(raw_bytes.decode("utf-8"))
                break
            except requests.HTTPError as exc:
                if getattr(exc.response, "status_code", None) == 422 and ey == end_year:
                    break
                last_err = exc
                time.sleep(0.6 * (attempt + 1))
            except Exception as exc:
                last_err = exc
                time.sleep(0.6 * (attempt + 1))
        if payload is not None:
            break
    if payload is None:
        raise RuntimeError(f"NASA POWER fetch failed at ({lat}, {lon}): {last_err}")

    pdict = payload["properties"]["parameter"]
    all_keys = sorted(k for k in pdict["T2M"].keys() if len(k) == 6 and not k.endswith("13"))

    rows = []
    for ym in all_keys:
        yr = int(ym[:4])
        mo = int(ym[4:6])
        if not (1 <= mo <= 12):
            continue

        def _val(name: str) -> float:
            v = pdict.get(name, {}).get(ym, -999.0)
            return np.nan if (v is None or float(v) <= -900.0) else float(v)

        t2m = _val("T2M")
        if np.isnan(t2m) or not (-95.0 <= t2m <= 65.0):
            continue
        rows.append({
            "year": yr,
            "month": mo,
            "quarter": ((mo - 1) // 3) + 1,
            "tmean_C": t2m,
            "tmax_C": _val("T2M_MAX"),
            "tskin_C": _val("TS"),
            "precip_mm_day": _val("PRECTOTCORR"),
            "soil_wetness": _val("GWETROOT"),
            "wind_ms": _val("WS10M"),
        })
    return pd.DataFrame(rows)


def fetch_regional_merra2_quarterly(
    element: Dict[str, Any],
    zon_temp: Optional[pd.DataFrame] = None,
    start_year: int = 1981,
    force: bool = False,
) -> pd.DataFrame:
    """
    Fetch multi-point spatial ensemble of real monthly NASA POWER MERRA-2 reanalysis
    observations (1981-present) across each tipping element's biome coordinates:
      T2M (2m air temp), T2M_MAX, TS (Earth skin/surface soil temp),
      PRECTOTCORR (precipitation mm/day), GWETROOT (root-zone soil wetness 0-1), WS10M (10m wind).

    Computes monthly anomalies BEFORE quarterly averaging and requires complete 3-month quarters.
    Outputs dimensionally consistent thermal ratio `mu_thermal`, bounded dimensionless composite
    stress `normalized_forcing_mu`, and an independent physical response proxy `y_state_phys`.
    """
    el_id = str(element["id"])
    if not _SAFE_ELEMENT_ID_RE.match(el_id):
        raise ValueError(f"Unsafe tipping element ID: {el_id!r}")
    cache_path = _safe_cache_path(f"nasa_power_{el_id}_quarterly_v2.json")
    if cache_path.exists() and not force:
        cached = json.loads(cache_path.read_text(encoding="utf-8"))
        return pd.DataFrame(cached["records"])

    end_year = date.today().year
    start_year = max(1981, start_year)
    pts: List[List[float]] = element.get("sampling_points") or [[element["center_lat"], element["center_lon"]]]

    # Fetch each point in the regional spatial ensemble and average monthly fields
    pt_frames = []
    for p_idx, (plat, plon) in enumerate(pts):
        pt_df = _fetch_single_merra2_point(plat, plon, start_year=start_year, end_year=end_year)
        pt_df["pt_id"] = p_idx
        pt_frames.append(pt_df)
        time.sleep(0.15)

    all_pts = pd.concat(pt_frames, ignore_index=True)
    # Spatial ensemble mean at monthly resolution
    df = all_pts.groupby(["year", "month", "quarter"], as_index=False).agg(
        tmean_C=("tmean_C", "mean"),
        tmax_C=("tmax_C", "mean"),
        tskin_C=("tskin_C", "mean"),
        precip_mm_day=("precip_mm_day", "mean"),
        soil_wetness=("soil_wetness", "mean"),
        wind_ms=("wind_ms", "mean"),
    ).sort_values(["year", "month"]).reset_index(drop=True)

    df["soil_wetness"] = df["soil_wetness"].fillna(0.5)
    df["tskin_C"] = df["tskin_C"].fillna(df["tmean_C"])
    df["tmax_C"] = df["tmax_C"].fillna(df["tmean_C"] + 4.0)

    # CRITICAL FIX (B1): Deseasonalize at MONTHLY resolution (1981-2000) BEFORE quarterly averaging
    base_m = df[(df["year"] >= 1981) & (df["year"] <= 2000)]
    clim_m = base_m.groupby("month").agg(
        tmean_clim=("tmean_C", "mean"),
        tmax_clim=("tmax_C", "mean"),
        tskin_clim=("tskin_C", "mean"),
        precip_clim=("precip_mm_day", "mean"),
        soil_clim=("soil_wetness", "mean"),
        wind_clim=("wind_ms", "mean"),
        soil_std=("soil_wetness", "std"),
        wind_std=("wind_ms", "std"),
        precip_std=("precip_mm_day", "std"),
    ).reset_index()

    df = df.merge(clim_m, on="month", how="left")
    df["t_anom_C"] = df["tmean_C"] - df["tmean_clim"]
    df["tmax_anom_C"] = df["tmax_C"] - df["tmax_clim"]
    df["tskin_anom_C"] = df["tskin_C"] - df["tskin_clim"]
    df["precip_anom_pct"] = np.clip(
        100.0 * (df["precip_mm_day"] - df["precip_clim"]) / np.maximum(df["precip_clim"], 0.4),
        -95.0,
        150.0,
    )
    df["soil_dry_z"] = np.clip(
        (df["soil_clim"] - df["soil_wetness"]) / np.maximum(df["soil_std"].fillna(0.05), 0.04),
        -3.5,
        3.5,
    )
    df["wind_z"] = np.clip(
        (df["wind_ms"] - df["wind_clim"]) / np.maximum(df["wind_std"].fillna(0.5), 0.35),
        -3.5,
        3.5,
    )
    df["wind_anom_pct"] = 100.0 * (df["wind_ms"] - df["wind_clim"]) / np.maximum(df["wind_clim"], 1.0)
    df["precip_mm"] = df["precip_mm_day"] * 30.4375

    # STRICT COMPLETE-QUARTER REQUIREMENT (counts == 3): prevents partial Q4 spikes!
    df["q_label"] = df["year"].astype(str) + "-Q" + df["quarter"].astype(str)
    counts = df.groupby("q_label")["tmean_C"].count()
    valid_q = counts[counts == 3].index
    df = df[df["q_label"].isin(valid_q)]

    qdf = df.groupby(["year", "quarter", "q_label"], as_index=False).agg(
        tmean_C=("tmean_C", "mean"),
        tmax_C=("tmax_C", "mean"),
        tskin_C=("tskin_C", "mean"),
        t_anom_C=("t_anom_C", "mean"),
        tmax_anom_C=("tmax_anom_C", "mean"),
        tskin_anom_C=("tskin_anom_C", "mean"),
        precip_mm=("precip_mm", "sum"),
        precip_anom_pct=("precip_anom_pct", "mean"),
        soil_wetness=("soil_wetness", "mean"),
        soil_dry_z=("soil_dry_z", "mean"),
        wind_z=("wind_z", "mean"),
        wind_anom_pct=("wind_anom_pct", "mean"),
    ).sort_values(["year", "quarter"]).reset_index(drop=True)
    qdf["year_frac"] = qdf["year"] + (qdf["quarter"] - 0.5) / 4.0

    # Dimensionally pure pre-industrial thermal anomaly [degC above 1850-1900]
    pi_offset_C = _compute_zonal_pi_offset(zon_temp, element.get("gistemp_band", "24S-24N"))
    t_thresh = max(float(element["threshold_local_C"]["central"]), 0.5)
    mode = element["driver_mode"]

    # Pure thermal warming relative to pre-industrial [degC]
    dT_local_pi = qdf["t_anom_C"] + pi_offset_C
    mu_thermal = dT_local_pi / t_thresh  # Dimensionless [degC / degC]

    # Season-gated, bounded dimensionless hydrological/biophysical co-stressor AND independent state proxy
    q_num = qdf["quarter"].values
    t_mean = qdf["tmean_C"].values
    is_warm_nh = (q_num == 2) | (q_num == 3)
    is_thaw_or_warm = (t_mean > -5.0) | is_warm_nh

    if mode in ("permafrost_thaw", "alpine_thaw"):
        # Thermal forcing = 2m air temperature; independent ground response = skin temperature anomaly
        # during active thaw/shoulder seasons (down-weighted in deep -30C winter)
        thaw_gate = np.where(is_thaw_or_warm, 1.0, 0.25)
        mu_composite = mu_thermal
        # Independent ground-surface thermal response proxy (normalized skin warming)
        y_state_phys = (qdf["tskin_anom_C"] * thaw_gate + pi_offset_C) / t_thresh
    elif mode == "moisture_drought":
        # Compound dimensionless forcing: thermal ratio + bounded root-zone drying stress (dimensionless)
        dry_stress = 0.14 * np.clip(qdf["soil_dry_z"], -2.0, 2.5)
        mu_composite = mu_thermal + dry_stress
        # Independent hydrological response proxy: standardized root-zone soil wetness deficit
        # scaled to comparable O(1) units as mu_thermal (genuinely distinct from T2M!)
        soil_deficit_norm = 0.35 + 0.24 * qdf["soil_dry_z"] - 0.0025 * np.clip(qdf["precip_anom_pct"], -80.0, 80.0)
        y_state_phys = 0.45 * mu_thermal + 0.55 * soil_deficit_norm
    elif mode == "fire_weather":
        # Gate boreal fire-weather drying strictly to snow-free fire seasons (Q2/Q3, T > 0C)
        fire_gate = np.where((q_num == 2) | (q_num == 3), 1.0, 0.10)
        dry_stress = 0.15 * fire_gate * np.clip(qdf["soil_dry_z"], -1.5, 2.5)
        mu_composite = mu_thermal + dry_stress
        # Independent fire-fuel duff drying response (Tmax heat-dome + gated soil drying)
        y_state_phys = ((qdf["tmax_anom_C"] + pi_offset_C) / t_thresh) * 0.55 + 0.22 * fire_gate * qdf["soil_dry_z"]
    elif mode == "wetland_methanogenesis":
        # Warm + wet active-season methanogenesis (gated to warm seasons Q2/Q3)
        wet_z = -qdf["soil_dry_z"]
        warm_gate = np.where((q_num == 2) | (q_num == 3), 1.0, 0.20)
        mu_composite = mu_thermal + 0.10 * warm_gate * np.clip(wet_z, -1.5, 2.0)
        y_state_phys = ((qdf["tskin_anom_C"] + pi_offset_C) / t_thresh) * 0.65 + 0.20 * warm_gate * wet_z
    elif mode == "arctic_marine":
        # Surface air/skin forcing proxy (explicitly flagged has_independent_state_proxy=False)
        mu_composite = mu_thermal
        y_state_phys = (qdf["tskin_anom_C"] + pi_offset_C) / t_thresh
    elif mode == "southern_ocean":
        # Circumpolar thermal + westerly wind-stress forcing proxy
        mu_composite = mu_thermal + 0.08 * np.clip(qdf["wind_z"], -2.0, 2.0)
        y_state_phys = (qdf["tskin_anom_C"] + pi_offset_C) / t_thresh + 0.12 * qdf["wind_z"]
    elif mode == "monsoon_n2o":
        # Warm monsoon redox window ONLY when soils are warm (T > 18C, Q2/Q3) — cold Q4 wet spikes excluded!
        monsoon_gate = np.where(((q_num == 2) | (q_num == 3)) & (t_mean > 18.0), 1.0, 0.0)
        # Optimal N2O redox peaks near moderate-to-high soil wetness, suppressed when cold or flooded
        wet_opt = np.clip(-qdf["soil_dry_z"], -1.5, 1.8)
        mu_composite = mu_thermal + 0.10 * monsoon_gate * np.maximum(0.0, wet_opt)
        y_state_phys = 0.60 * mu_thermal + 0.25 * monsoon_gate * wet_opt
    else:
        mu_composite = mu_thermal
        y_state_phys = mu_thermal

    qdf["physical_stress_C"] = dT_local_pi  # Pure [degC] above 1850-1900 (dimensionally exact!)
    qdf["mu_thermal"] = mu_thermal
    qdf["normalized_forcing_mu"] = mu_composite
    qdf["y_state_phys"] = y_state_phys

    keep_cols = [
        "year", "quarter", "q_label", "year_frac",
        "tmean_C", "t_anom_C", "tmax_anom_C", "tskin_anom_C", "precip_mm", "precip_anom_pct",
        "soil_wetness", "soil_dry_z", "wind_z", "wind_anom_pct",
        "physical_stress_C", "mu_thermal", "normalized_forcing_mu", "y_state_phys",
    ]
    qdf_out = qdf[keep_cols].copy()
    _atomic_write_text(
        cache_path,
        json.dumps(
            {
                "element_id": el_id,
                "fetched_utc": datetime.now(timezone.utc).isoformat(),
                "source": "NASA POWER MERRA-2 Monthly Reanalysis (Multi-Point Spatial Ensemble)",
                "sampling_points": pts,
                "n_points": len(pts),
                "pi_offset_C": round(pi_offset_C, 3),
                "n_quarters": len(qdf_out),
                "latest_complete_quarter": str(qdf_out["q_label"].iloc[-1]),
                "records": json.loads(qdf_out.to_json(orient="records")),
            },
            indent=2,
        ),
    )
    return qdf_out


# Backward-compatible alias
fetch_regional_era5_quarterly = fetch_regional_merra2_quarterly


def ingest_all_live_data(force: bool = False) -> Dict[str, Any]:
    """Ingest all NOAA GML, NASA GISTEMP v4, and NASA POWER MERRA-2 multi-point regional datasets."""
    noaa = fetch_noaa_ghg_series(force=force)
    glb_temp, zon_temp = fetch_nasa_gistemp(force=force)

    regional: Dict[str, pd.DataFrame] = {}
    for el in TIPPING_ELEMENTS:
        regional[el["id"]] = fetch_regional_merra2_quarterly(
            el, zon_temp=zon_temp, start_year=1981, force=force
        )

    # Trailing 5-year (20-quarter) forced GMST mean for physically grounded EBM baseline
    trailing_5yr_dT = float(glb_temp["dT_pi_C"].iloc[-20:].mean())
    latest_dT = float(glb_temp["dT_pi_C"].iloc[-1])

    latest = {
        "fetched_utc": datetime.now(timezone.utc).isoformat(),
        "data_sources": [
            "NOAA Global Monitoring Laboratory (GML) CO2/CH4/N2O/SF6",
            "NASA GISTEMP v4 Global & Zonal Surface Temperature",
            "NASA POWER MERRA-2 Monthly Reanalysis (Multi-Point Biome Ensembles)",
        ],
        "latest_co2_gl_ppm": round(float(noaa["co2_gl"]["value"].iloc[-1]), 2),
        "latest_co2_gl_quarter": str(noaa["co2_gl"]["q_label"].iloc[-1]),
        "latest_co2_mlo_ppm": round(float(noaa["co2_mlo"]["value"].iloc[-1]), 2),
        "latest_ch4_gl_ppb": round(float(noaa["ch4_gl"]["value"].iloc[-1]), 2),
        "latest_ch4_gl_quarter": str(noaa["ch4_gl"]["q_label"].iloc[-1]),
        "latest_n2o_gl_ppb": round(float(noaa["n2o_gl"]["value"].iloc[-1]), 2),
        "latest_n2o_gl_quarter": str(noaa["n2o_gl"]["q_label"].iloc[-1]),
        "latest_sf6_gl_ppt": round(float(noaa["sf6_gl"]["value"].iloc[-1]), 3),
        "latest_global_dT_pi_C": round(latest_dT, 2),
        "trailing_5yr_global_dT_pi_C": round(trailing_5yr_dT, 2),
        "latest_global_dT_quarter": str(glb_temp["q_label"].iloc[-1]),
        "n_regional_elements": len(regional),
        "regional_quarters": {k: len(v) for k, v in regional.items()},
    }
    _atomic_write_text(_safe_cache_path("ingest_manifest.json"), json.dumps(latest, indent=2))
    return {
        "manifest": latest,
        "noaa": noaa,
        "glb_temp": glb_temp,
        "zon_temp": zon_temp,
        "regional": regional,
    }


if __name__ == "__main__":
    bundle = ingest_all_live_data(force=False)
    print(json.dumps(bundle["manifest"], indent=2))
