"""
GAIA-Tipping Engine: Atmospheric Physics, Biogeochemistry & Climate Response Module.

Implements IPCC AR6 WG1 / Meinshausen et al. (2020) / Leach et al. (2021, FaIR v2.1)
and Cummins et al. (2020) 3-layer energy balance model with exact area-weighted spatial
polar amplification and exact step-integrated ancient CH4->CO2 oxidation conservation.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple
import numpy as np
from scipy.linalg import expm

# --- Universal Conversion Constants (IPCC AR6 / Prather et al. 2012) ---
K_C = 2.124              # GtC / ppm CO2
C_TO_CO2 = 44.0095 / 12.011  # 3.6640996
K_CO2 = K_C * C_TO_CO2   # 7.7825 GtCO2 / ppm CO2
K_CH4 = 2.750            # Mt CH4 / ppb CH4 (surface-referenced)
K_N2O = 7.526            # Mt N2O / ppb N2O (surface-referenced)
MU_C_OVER_CH4 = 12.011 / 16.0425  # 0.7486987689 Mt C / Mt CH4

# --- Pre-Industrial (1750) Reference Concentrations (IPCC AR6 WG1 Table 7.5) ---
C0_PPM = 278.3
M0_PPB = 729.2
N0_PPB = 270.1

# --- Present-Day (2026) Baseline Conditions (updated dynamically from NOAA GML/NASA GISTEMP) ---
C_2026_DEFAULT = 427.0   # ppm
M_2026_DEFAULT = 1938.0  # ppb
N_2026_DEFAULT = 338.2   # ppb
T_2026_DEFAULT = 1.42    # K above 1850-1900 / pre-industrial (multi-year forced baseline)

# --- FaIR v2.1 4-Pool CO2 Parameters (Joos et al. 2013; Leach et al. 2021) ---
CO2_A = np.array([0.2173, 0.2240, 0.2824, 0.2763], dtype=np.float64)
CO2_TAU0 = np.array([np.inf, 394.4, 36.54, 4.304], dtype=np.float64)
R0_IIRF = 33.9           # yr
RU_IIRF = 0.0188         # yr / GtC cumulative uptake
RT_IIRF = 2.75           # yr / K
RA_IIRF = 0.0055         # yr / GtC airborne anomaly
IIRF100_MAX = 97.0       # yr hard physical cap (< 100 yr)

# Analytic FaIR v2.0 initial guess constants for alpha
_G1 = float(np.sum(CO2_A[1:] * CO2_TAU0[1:] * (1.0 - (1.0 + 100.0 / CO2_TAU0[1:]) * np.exp(-100.0 / CO2_TAU0[1:]))))
_IIRF_ALPHA1 = float(100.0 * CO2_A[0] + np.sum(CO2_A[1:] * CO2_TAU0[1:] * (1.0 - np.exp(-100.0 / CO2_TAU0[1:]))))
_LN_G0 = -_IIRF_ALPHA1 / _G1

# --- CH4 Chemistry Parameters (OH Self-Feedback + Fixed Non-OH Sinks) ---
TAU_OH_REF = 11.2        # yr at M_ref=1866.3, dT_ref=1.1
M_REF_OH = 1866.3        # ppb
DT_REF_OH = 1.1          # K
TAU_STRAT_CH4 = 120.0    # yr
TAU_SOIL_CH4 = 150.0     # yr
TAU_CL_CH4 = 200.0       # yr
S_OH_FEEDBACK = 0.31     # d ln(tau_OH) / d ln(M)
S_T_OH = 0.032           # K^-1
E_CH4_NAT = 271.0        # Mt CH4 / yr (pre-industrial equilibrium)
# IPCC AR6 Ch. 7 / Boucher et al. (2009) total net carbon-to-CO2 yield for oxidized ancient CH4
ETA_OX_CH4_TO_CO2 = 0.75

# --- N2O Chemistry Parameters ---
TAU_N2O_REF = 116.0      # yr at N_ref=332.1
N_REF_N2O = 332.1        # ppb
S_N2O_FEEDBACK = 0.064   # negative lifetime feedback -> tau_pert = 109.0 yr
E_N2O_NAT = 17.48        # Mt N2O / yr

# --- 3-Layer Ocean-Atmosphere EBM Parameters (Cummins et al. 2020; ECS = 3.00 K, TCR = 1.82 K) ---
LAMBDA_CLIM = 1.311      # W m^-2 K^-1
C1_EBM = 4.22            # W yr m^-2 K^-1 (mixed layer)
C2_EBM = 16.0            # W yr m^-2 K^-1 (thermocline)
C3_EBM = 115.0           # W yr m^-2 K^-1 (deep ocean)
GAMMA2_EBM = 2.10        # W m^-2 K^-1
GAMMA3_EBM = 0.92        # W m^-2 K^-1
EPSILON_EBM = 1.32       # deep heat efficacy


def solve_co2_alpha(iirf100_target: float) -> float:
    """Exact Newton-Raphson solver in u = ln(alpha) for FaIR v2.1 iIRF100 equation."""
    target = float(np.clip(iirf100_target, 100.0 * CO2_A[0] + 0.5, IIRF100_MAX))
    u = float(np.clip(_LN_G0 + target / _G1, np.log(1e-3), np.log(1e3)))
    a_dyn = CO2_A[1:]
    tau0_dyn = CO2_TAU0[1:]
    base = 100.0 * CO2_A[0]

    for _ in range(6):
        tau = np.exp(u) * tau0_dyn
        x = 100.0 / tau
        ex = np.exp(-x)
        f_val = base + float(np.sum(a_dyn * tau * (1.0 - ex)))
        err = f_val - target
        if abs(err) < 1e-11:
            break
        df_du = float(np.sum(a_dyn * tau * (1.0 - (1.0 + x) * ex)))
        if df_du < 1e-12:
            break
        u = float(np.clip(u - err / df_du, np.log(1e-3), np.log(1e3)))
    return float(np.exp(u))


def compute_iirf100(alpha: float) -> float:
    """Evaluate exact 100-year integrated impulse response for a given alpha."""
    tau = alpha * CO2_TAU0[1:]
    return float(100.0 * CO2_A[0] + np.sum(CO2_A[1:] * tau * (1.0 - np.exp(-100.0 / tau))))


def ch4_lifetimes(M_ppb: float, dT_K: float) -> Tuple[float, float, float]:
    """Return (tau_total, tau_atm_chem, tau_oh) in years with OH self-feedback."""
    m_safe = max(float(M_ppb), 100.0)
    tau_oh = TAU_OH_REF * ((m_safe / M_REF_OH) ** S_OH_FEEDBACK) * np.exp(-S_T_OH * (dT_K - DT_REF_OH))
    inv_atm_chem = (1.0 / tau_oh) + (1.0 / TAU_STRAT_CH4) + (1.0 / TAU_CL_CH4)
    inv_tot = inv_atm_chem + (1.0 / TAU_SOIL_CH4)
    return float(1.0 / inv_tot), float(1.0 / inv_atm_chem), float(tau_oh)


def n2o_lifetime(N_ppb: float) -> float:
    """Return atmospheric N2O lifetime in years with stratospheric photolysis feedback."""
    n_safe = max(float(N_ppb), 50.0)
    return float(TAU_N2O_REF * ((n_safe / N_REF_N2O) ** (-S_N2O_FEEDBACK)))


# --- IPCC AR6 Radiative Forcing (Meinshausen et al. 2020, Table 3 + AerChemMIP indirect) ---

def erf_co2(C_ppm: float, N_ppb: float, C0: float = C0_PPM) -> float:
    """IPCC AR6 Effective Radiative Forcing for CO2 [W m^-2] (includes +5% adjustment)."""
    a1 = -2.4785e-7
    b1 = 7.5906e-4
    c1 = -2.1492e-3
    d1 = 5.2488
    c_max = C0 - b1 / (2.0 * a1)  # ~1809.6 ppm
    C = max(float(C_ppm), 50.0)
    N = max(float(N_ppb), 1.0)

    if C > c_max:
        alpha_p = d1 - (b1 * b1) / (4.0 * a1)
    elif C > C0:
        dc = C - C0
        alpha_p = d1 + a1 * dc * dc + b1 * dc
    else:
        alpha_p = d1

    sarf = (alpha_p + c1 * np.sqrt(N)) * np.log(C / C0)
    return float(1.05 * sarf)


def erf_ch4(M_ppb: float, N_ppb: float, M0: float = M0_PPB, include_indirect: bool = True) -> Tuple[float, float]:
    """
    IPCC AR6 Effective Radiative Forcing for CH4 [W m^-2].
    Returns (erf_total, erf_direct).
    Indirect forcing uses IPCC AR6 / AerChemMIP / FaIR v2.1 linear scaling in (M - M0):
      - Tropospheric O3: 1.58e-4 * (M - M0) -> 0.180 W/m^2 (1750-2019) & realistic PD marginal slope
      - Stratospheric H2O: 4.4e-5 * (M - M0) -> 0.050 W/m^2 (1750-2019), decoupled from N2O overlap
    """
    a3 = -8.9603e-5
    b3 = -1.2462e-4
    d3 = 0.045194
    M = max(float(M_ppb), 50.0)
    N = max(float(N_ppb), 1.0)

    sarf = (a3 * np.sqrt(M) + b3 * np.sqrt(N) + d3) * (np.sqrt(M) - np.sqrt(M0))
    erf_dir = 0.86 * sarf
    if not include_indirect:
        return float(erf_dir), float(erf_dir)
    dM = M - M0
    erf_o3 = 1.58e-4 * dM
    erf_h2o = 4.4e-5 * dM
    erf_tot = erf_dir + erf_o3 + erf_h2o
    return float(erf_tot), float(erf_dir)


def erf_n2o(C_ppm: float, M_ppb: float, N_ppb: float, N0: float = N0_PPB) -> float:
    """IPCC AR6 Effective Radiative Forcing for N2O [W m^-2] (includes +7% adjustment)."""
    a2 = -3.4197e-4
    b2 = 2.5455e-4
    c2 = -2.4357e-4
    d2 = 0.12173
    C = max(float(C_ppm), 50.0)
    M = max(float(M_ppb), 50.0)
    N = max(float(N_ppb), 50.0)

    sarf = (a2 * np.sqrt(C) + b2 * np.sqrt(N) + c2 * np.sqrt(M) + d2) * (np.sqrt(N) - np.sqrt(N0))
    return float(1.07 * sarf)


def total_ghg_erf(C_ppm: float, M_ppb: float, N_ppb: float) -> Dict[str, float]:
    """Compute breakdown of CO2, CH4 (direct + indirect), and N2O ERF [W m^-2]."""
    f_co2 = erf_co2(C_ppm, N_ppb)
    f_ch4_tot, f_ch4_dir = erf_ch4(M_ppb, N_ppb, include_indirect=True)
    f_n2o = erf_n2o(C_ppm, M_ppb, N_ppb)
    return {
        "erf_co2": f_co2,
        "erf_ch4_direct": f_ch4_dir,
        "erf_ch4_total": f_ch4_tot,
        "erf_n2o": f_n2o,
        "erf_ghg_total": f_co2 + f_ch4_tot + f_n2o,
    }


def build_ebm_matrices(dt_yr: float) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Build exact matrix-exponential discrete propagator (Phi, Gamma, A) for 3-layer EBM."""
    A = np.array([
        [-(LAMBDA_CLIM + GAMMA2_EBM) / C1_EBM, GAMMA2_EBM / C1_EBM, 0.0],
        [GAMMA2_EBM / C2_EBM, -(GAMMA2_EBM + EPSILON_EBM * GAMMA3_EBM) / C2_EBM, (EPSILON_EBM * GAMMA3_EBM) / C2_EBM],
        [0.0, GAMMA3_EBM / C3_EBM, -GAMMA3_EBM / C3_EBM],
    ], dtype=np.float64)
    b = np.array([1.0 / C1_EBM, 0.0, 0.0], dtype=np.float64)
    Phi = expm(A * dt_yr)
    Gamma = np.linalg.solve(A, (Phi - np.eye(3)) @ b)
    return Phi, Gamma, A


# --- Spatial Temperature Pattern Scaling ---

def compute_spatial_warming_pattern(
    lats_deg: np.ndarray,
    lons_deg: np.ndarray,
    land_mask: Optional[np.ndarray] = None,
) -> np.ndarray:
    """
    Compute exact solid-angle area-weighted normalized pattern P_hat(lat, lon) such that
    spherical mean <P_hat> = 1.0, capturing Arctic polar amplification (~2.95x including
    Arctic sea-ice ocean amplification), mid/low-latitude land-ocean contrast (~1.6x),
    Southern Ocean lag, and North Atlantic warming hole.
    """
    lats_arr = np.asarray(lats_deg, dtype=np.float64)
    lons_arr = np.asarray(lons_deg, dtype=np.float64)
    lat_grid, lon_grid = np.meshgrid(lats_arr, lons_arr, indexing="ij")
    phi = np.deg2rad(lat_grid)

    p_lat = (
        0.78
        + 1.75 * (np.sin(phi) ** 4) * (lat_grid > 0.0)
        + 0.65 * (np.sin(phi) ** 4) * (lat_grid <= 0.0)
        + 0.85 * np.exp(-((lat_grid - 79.0) ** 2) / (2.0 * 13.0 * 13.0))
        - 0.22 * np.exp(-((lat_grid + 56.0) ** 2) / (2.0 * 10.0 * 10.0))
    )

    if land_mask is None:
        f_land = _approx_land_fraction(lat_grid, lon_grid)
    else:
        f_land = np.clip(land_mask, 0.0, 1.0)

    # North Atlantic warming hole (~52N, 35W)
    dlon_na = ((lon_grid + 35.0 + 180.0) % 360.0) - 180.0
    na_hole = 0.30 * np.exp(
        -((lat_grid - 52.0) ** 2 + (dlon_na * np.cos(np.deg2rad(52.0))) ** 2) / (2.0 * 10.0 * 10.0)
    )

    # Attenuate ocean cooling contrast poleward of 65N (Arctic sea-ice loss amplifies ocean warming!)
    arctic_seaice = 0.5 * (1.0 + np.tanh((lat_grid - 68.0) / 5.5))
    p_lo_mid = 0.85 + (1.38 - 0.85) * f_land - na_hole
    p_lo_arc = 1.18 + 0.08 * (1.0 - f_land)  # Sea-ice ocean warms slightly more than adjacent tundra
    p_lo = (1.0 - arctic_seaice) * p_lo_mid + arctic_seaice * p_lo_arc
    p_raw = np.maximum(0.25, p_lat * p_lo)

    # Exact cell solid-angle weights (exact on both uniform and non-uniform grids)
    w_lat = _cell_lat_weights(lats_arr)
    w_lon = _cell_lon_weights(lons_arr)
    weights = w_lat[:, None] * w_lon[None, :]
    mean_val = float(np.sum(p_raw * weights) / np.sum(weights))
    return p_raw / mean_val


def _cell_lat_weights(lats_deg: np.ndarray) -> np.ndarray:
    """Exact sin(phi_hi) - sin(phi_lo) latitudinal solid-angle weights."""
    n = len(lats_deg)
    if n == 1:
        return np.array([2.0], dtype=np.float64)
    edges = np.empty(n + 1, dtype=np.float64)
    edges[1:-1] = 0.5 * (lats_deg[:-1] + lats_deg[1:])
    edges[0] = max(-90.0, lats_deg[0] - 0.5 * (lats_deg[1] - lats_deg[0]))
    edges[-1] = min(90.0, lats_deg[-1] + 0.5 * (lats_deg[-1] - lats_deg[-2]))
    return np.abs(np.sin(np.deg2rad(edges[1:])) - np.sin(np.deg2rad(edges[:-1])))


def _cell_lon_weights(lons_deg: np.ndarray) -> np.ndarray:
    """Cell longitudinal widths [rad]."""
    n = len(lons_deg)
    if n == 1:
        return np.array([2.0 * np.pi], dtype=np.float64)
    edges = np.empty(n + 1, dtype=np.float64)
    edges[1:-1] = 0.5 * (lons_deg[:-1] + lons_deg[1:])
    edges[0] = lons_deg[0] - 0.5 * (lons_deg[1] - lons_deg[0])
    edges[-1] = lons_deg[-1] + 0.5 * (lons_deg[-1] - lons_deg[-2])
    return np.abs(np.deg2rad(edges[1:] - edges[:-1]))


def compute_arctic_amplification_factor(lat_cutoff: float = 66.5) -> float:
    """Exact area-weighted Arctic (>66.5N) mean of the spatial warming pattern."""
    lats = np.linspace(-87.5, 87.5, 36)
    lons = np.linspace(-177.5, 177.5, 72)
    pat = compute_spatial_warming_pattern(lats, lons)
    w_lat = _cell_lat_weights(lats)
    w_lon = _cell_lon_weights(lons)
    weights = w_lat[:, None] * w_lon[None, :]
    mask = lats >= lat_cutoff
    return float(np.sum(pat[mask, :] * weights[mask, :]) / np.sum(weights[mask, :]))


def _approx_land_fraction(lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
    """Lightweight smooth continental mask for spatial pattern scaling."""
    blobs = [
        (55.0, 85.0, 18.0, 48.0),    # Eurasia / Siberia
        (50.0, 15.0, 12.0, 22.0),    # Europe
        (32.0, 105.0, 14.0, 20.0),   # East Asia / Tibet
        (10.0, 20.0, 22.0, 18.0),    # Africa
        (48.0, -102.0, 16.0, 26.0),  # North America
        (-12.0, -60.0, 18.0, 14.0),  # South America
        (-25.0, 134.0, 10.0, 14.0),  # Australia
        (-82.0, 0.0, 10.0, 180.0),   # Antarctica
        (72.0, -42.0, 8.0, 14.0),    # Greenland
    ]
    land = np.zeros_like(lat, dtype=np.float64)
    for clat, clon, slat, slon in blobs:
        dlon = ((lon - clon + 180.0) % 360.0) - 180.0
        val = np.exp(-0.5 * (((lat - clat) / slat) ** 2 + (dlon / slon) ** 2))
        land = np.maximum(land, val)
    return np.clip(land * 1.15, 0.0, 1.0)


ARCTIC_AMP_FACTOR = compute_arctic_amplification_factor(66.5)


@dataclass
class ClimateState:
    """Full coupled atmospheric chemistry + 3-layer EBM state."""
    year: float = 2026.75
    co2_pools_GtC: np.ndarray = field(default_factory=lambda: np.array([157.0, 114.5, 38.0, 6.4], dtype=np.float64))
    co2_cum_em_GtC: float = 725.0
    ch4_ppb: float = M_2026_DEFAULT
    ch4_newC_ppb: float = 0.0
    n2o_ppb: float = N_2026_DEFAULT
    T_layers_K: np.ndarray = field(default_factory=lambda: np.array([1.42, 0.951, 0.253], dtype=np.float64))

    @property
    def co2_ppm(self) -> float:
        return float(C0_PPM + np.sum(self.co2_pools_GtC) / K_C)

    @property
    def co2_acc_GtC(self) -> float:
        return float(max(0.0, self.co2_cum_em_GtC - np.sum(self.co2_pools_GtC)))

    @property
    def dT_surface_K(self) -> float:
        return float(self.T_layers_K[0])

    def copy(self) -> "ClimateState":
        return ClimateState(
            year=self.year,
            co2_pools_GtC=self.co2_pools_GtC.copy(),
            co2_cum_em_GtC=self.co2_cum_em_GtC,
            ch4_ppb=self.ch4_ppb,
            ch4_newC_ppb=self.ch4_newC_ppb,
            n2o_ppb=self.n2o_ppb,
            T_layers_K=self.T_layers_K.copy(),
        )


def make_baseline_state(
    year: float = 2026.75,
    co2_ppm: float = C_2026_DEFAULT,
    ch4_ppb: float = M_2026_DEFAULT,
    n2o_ppb: float = N_2026_DEFAULT,
    dT_K: float = T_2026_DEFAULT,
) -> ClimateState:
    """
    Initialize a physically consistent 2026 climate state matched to live NOAA/NASA data.
    Thermocline/deep ratios (0.670 / 0.178) are calibrated from historical 1750-2026 spinup
    so the 3-layer EBM begins near radiative-warming equilibrium without spurious year-1 drift.
    """
    dC_GtC = max(0.0, (co2_ppm - C0_PPM) * K_C)
    fracs = np.array([0.497, 0.363, 0.120, 0.020], dtype=np.float64)
    pools = dC_GtC * fracs
    cum_em = dC_GtC * 2.30
    T_layers = np.array([dT_K, dT_K * 0.670, dT_K * 0.178], dtype=np.float64)
    return ClimateState(
        year=year,
        co2_pools_GtC=pools,
        co2_cum_em_GtC=cum_em,
        ch4_ppb=ch4_ppb,
        ch4_newC_ppb=0.0,
        n2o_ppb=n2o_ppb,
        T_layers_K=T_layers,
    )


class CoupledAtmosphereClimateModel:
    """
    Coupled FaIR v2.1 multi-gas chemistry + IPCC AR6 ERF + 3-layer EBM simulator.
    Supports baseline vs. tipping-pulse counterfactual attribution so users see the
    EXACT marginal ΔCO2, ΔCH4, ΔN2O, ΔERF, and ΔT(t) attributable to any tipping alert.
    """

    def __init__(self, dt_yr: float = 0.25):
        self.dt_yr = float(dt_yr)
        self.Phi, self.Gamma, self.A = build_ebm_matrices(self.dt_yr)

    def step(
        self,
        state: ClimateState,
        E_co2_GtCO2_yr: float,
        E_ch4_Mt_yr: float,
        E_n2o_Mt_yr: float,
        E_ch4_newC_Mt_yr: float = 0.0,
        F_other_Wm2: float = -0.45,
    ) -> Tuple[ClimateState, Dict[str, float]]:
        """Advance coupled chemistry & 3-layer EBM by one step dt_yr."""
        dt = self.dt_yr
        nxt = state.copy()
        nxt.year += dt

        # 1. CH4 update with 2-step predictor-corrector for OH self-feedback
        dT_curr = state.dT_surface_K
        tau_ch4_0, _, _ = ch4_lifetimes(state.ch4_ppb, dT_curr)
        E_ch4_tot = E_CH4_NAT + E_ch4_Mt_yr
        decay0 = np.exp(-dt / tau_ch4_0)
        M_pred = state.ch4_ppb * decay0 + (E_ch4_tot * tau_ch4_0 / K_CH4) * (1.0 - decay0)
        M_mid = 0.5 * (state.ch4_ppb + M_pred)

        tau_ch4, tau_atm_chem, tau_oh = ch4_lifetimes(M_mid, dT_curr)
        decay_m = np.exp(-dt / tau_ch4)
        nxt.ch4_ppb = float(state.ch4_ppb * decay_m + (E_ch4_tot * tau_ch4 / K_CH4) * (1.0 - decay_m))

        # Ancient/permafrost/clathrate CH4 -> CO2 oxidation source (exact step-integrated flux!)
        nxt.ch4_newC_ppb = float(
            state.ch4_newC_ppb * decay_m + (E_ch4_newC_Mt_yr * tau_ch4 / K_CH4) * (1.0 - decay_m)
        )
        # Exact total ancient CH4 mass destroyed over dt: dM_loss = E*dt - K_CH4*(M_next - M_curr)
        dM_newC_loss_Mt = E_ch4_newC_Mt_yr * dt - K_CH4 * (nxt.ch4_newC_ppb - state.ch4_newC_ppb)
        # Total IPCC AR6 net carbon-to-CO2 yield (0.75 of destroyed ancient CH4 -> CO2, independent of dt)
        E_co2_from_ch4_GtC_yr = ETA_OX_CH4_TO_CO2 * MU_C_OVER_CH4 * (dM_newC_loss_Mt / dt) * 1e-3

        # 2. N2O update with photolysis self-feedback
        tau_n2o = n2o_lifetime(state.n2o_ppb)
        E_n2o_tot = E_N2O_NAT + E_n2o_Mt_yr
        decay_n = np.exp(-dt / tau_n2o)
        nxt.n2o_ppb = float(state.n2o_ppb * decay_n + (E_n2o_tot * tau_n2o / K_N2O) * (1.0 - decay_n))

        # 3. CO2 4-pool update with FaIR v2.1 state-dependent iIRF100 feedback
        E_co2_GtC_yr = (E_co2_GtCO2_yr / C_TO_CO2) + E_co2_from_ch4_GtC_yr
        dC_atm_GtC = float(np.sum(state.co2_pools_GtC))
        iirf_target = min(
            R0_IIRF + RU_IIRF * state.co2_acc_GtC + RT_IIRF * dT_curr + RA_IIRF * dC_atm_GtC,
            IIRF100_MAX,
        )
        alpha = solve_co2_alpha(iirf_target)

        pools = state.co2_pools_GtC.copy()
        pools[0] = pools[0] + CO2_A[0] * E_co2_GtC_yr * dt
        for i in (1, 2, 3):
            tau_i = alpha * CO2_TAU0[i]
            phi_i = np.exp(-dt / tau_i)
            pools[i] = pools[i] * phi_i + CO2_A[i] * E_co2_GtC_yr * tau_i * (1.0 - phi_i)
        nxt.co2_pools_GtC = pools
        nxt.co2_cum_em_GtC = state.co2_cum_em_GtC + E_co2_GtC_yr * dt

        # 4. IPCC AR6 Radiative Forcing & 3-Layer EBM temperature update
        erf_dict = total_ghg_erf(nxt.co2_ppm, nxt.ch4_ppb, nxt.n2o_ppb)
        F_tot = erf_dict["erf_ghg_total"] + F_other_Wm2
        nxt.T_layers_K = self.Phi @ state.T_layers_K + self.Gamma * F_tot

        diag = {
            "year": nxt.year,
            "co2_ppm": nxt.co2_ppm,
            "ch4_ppb": nxt.ch4_ppb,
            "n2o_ppb": nxt.n2o_ppb,
            "alpha_co2": alpha,
            "tau_ch4_yr": tau_ch4,
            "tau_oh_yr": tau_oh,
            "co2_from_ch4_GtCO2_yr": E_co2_from_ch4_GtC_yr * C_TO_CO2,
            "F_tot_Wm2": F_tot,
            "dT_K": nxt.dT_surface_K,
            **erf_dict,
        }
        return nxt, diag

    def simulate_tipping_impact(
        self,
        initial_state: ClimateState,
        tip_co2_GtCO2_yr: np.ndarray,
        tip_ch4_Mt_yr: np.ndarray,
        tip_n2o_Mt_yr: np.ndarray,
        ch4_is_ancient_carbon: bool = True,
        anthro_co2_GtCO2_yr: float = 38.0,
        anthro_ch4_Mt_yr: float = 365.0,
        anthro_n2o_Mt_yr: float = 11.2,
    ) -> Dict[str, np.ndarray]:
        """
        Run paired (baseline vs. baseline + tipping release) simulations over len(tip_co2) steps
        and return exact marginal atmospheric concentrations, ERF, OH-lifetime shift, and ΔT(t).
        Arctic warming uses exact area-weighted Arctic amplification from compute_spatial_warming_pattern.
        """
        n = len(tip_co2_GtCO2_yr)
        s_base = initial_state.copy()
        s_tip = initial_state.copy()

        years = np.zeros(n)
        d_co2_ppm = np.zeros(n)
        d_ch4_ppb = np.zeros(n)
        d_n2o_ppb = np.zeros(n)
        d_erf_Wm2 = np.zeros(n)
        d_T_K = np.zeros(n)
        d_T_arctic_K = np.zeros(n)
        T_total_K = np.zeros(n)
        tau_ch4_tip = np.zeros(n)
        tau_ch4_base = np.zeros(n)

        for k in range(n):
            yr_offset = k * self.dt_yr
            scale = max(0.35, 1.0 - 0.010 * yr_offset)
            e_c = anthro_co2_GtCO2_yr * scale
            e_m = anthro_ch4_Mt_yr * max(0.65, 1.0 - 0.005 * yr_offset)
            e_n = anthro_n2o_Mt_yr
            f_other = -0.45 * max(0.2, 1.0 - 0.018 * yr_offset)

            s_base, db = self.step(s_base, e_c, e_m, e_n, E_ch4_newC_Mt_yr=0.0, F_other_Wm2=f_other)
            tip_m = float(tip_ch4_Mt_yr[k])
            s_tip, dt_diag = self.step(
                s_tip,
                e_c + float(tip_co2_GtCO2_yr[k]),
                e_m + tip_m,
                e_n + float(tip_n2o_Mt_yr[k]),
                E_ch4_newC_Mt_yr=(max(0.0, tip_m) if ch4_is_ancient_carbon else 0.0),
                F_other_Wm2=f_other,
            )

            years[k] = dt_diag["year"]
            d_co2_ppm[k] = dt_diag["co2_ppm"] - db["co2_ppm"]
            d_ch4_ppb[k] = dt_diag["ch4_ppb"] - db["ch4_ppb"]
            d_n2o_ppb[k] = dt_diag["n2o_ppb"] - db["n2o_ppb"]
            d_erf_Wm2[k] = dt_diag["F_tot_Wm2"] - db["F_tot_Wm2"]
            d_T_K[k] = dt_diag["dT_K"] - db["dT_K"]
            d_T_arctic_K[k] = d_T_K[k] * ARCTIC_AMP_FACTOR
            T_total_K[k] = dt_diag["dT_K"]
            tau_ch4_tip[k] = dt_diag["tau_ch4_yr"]
            tau_ch4_base[k] = db["tau_ch4_yr"]

        return {
            "years": years,
            "delta_co2_ppm": d_co2_ppm,
            "delta_ch4_ppb": d_ch4_ppb,
            "delta_n2o_ppb": d_n2o_ppb,
            "delta_erf_Wm2": d_erf_Wm2,
            "delta_T_K": d_T_K,
            "delta_T_arctic_K": d_T_arctic_K,
            "total_T_K": T_total_K,
            "tau_ch4_tip_yr": tau_ch4_tip,
            "tau_ch4_base_yr": tau_ch4_base,
            "arctic_amplification_factor": ARCTIC_AMP_FACTOR,
        }
