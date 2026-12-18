"""
GAIA-Tipping Engine: 3D Global Spherical Atmospheric Gas Dispersion Model.

Singularity-free 3D Lagrangian Puff model on the unit sphere S^2 with:
- Realistic seasonal zonal jet streams, trade winds, mid-latitude westerlies & polar easterlies
- Exact C^infinity anelastic mass-conserving Hadley / Ferrel / Polar overturning streamfunction
  vanishing smoothly at both poles (no cross-polar blasts, tangent to sloping tropopause)
- Strictly non-divergent Rossby planetary waves derived from horizontal streamfunction psi_R
- Stratonovich-corrected horizontal eddy diffusion with ITCZ interhemispheric barrier (tau_IH ~ 1.1 yr)
- Sub-stepped anelastic well-mixed vertical eddy diffusion (Thomson 1987, dt_z = 450 s << PBL scale)
- Solid-angle normalized von Mises-Fisher (VMF) spherical kernel gridding + normalized 2-hemisphere
  background enforcing global gridded mass conservation to < 1e-12 across all seasons and ITCZ shifts.
"""

from __future__ import annotations

from typing import Dict, List, Tuple
import numpy as np
from scipy.special import erf

R_EARTH = 6.371e6          # m
H_SCALE = 8000.0           # m atmospheric scale height
RHO_0 = 1.225              # kg m^-3
M_AIR_DRY = 5.1352e18      # kg
SIGMA_AIR = M_AIR_DRY / (4.0 * np.pi * R_EARTH * R_EARTH)  # 1.0067e4 kg m^-2
MU_AIR = 28.970            # g mol^-1
Z_TOP = 25000.0            # m model top
TAU_IH_YR = 1.10           # yr interhemispheric exchange time
SEC_PER_YEAR = 365.25 * 86400.0

GAS_SPECS = {
    "CO2": {"mu": 44.0095, "unit": "ppm", "mult": 1e6, "tau_yr": 150.0},
    "CH4": {"mu": 16.0425, "unit": "ppb", "mult": 1e9, "tau_yr": 9.15},
    "N2O": {"mu": 44.0128, "unit": "ppb", "mult": 1e9, "tau_yr": 116.0},
}


def latlon_to_unit(lat_deg: np.ndarray, lon_deg: np.ndarray) -> np.ndarray:
    """Convert lat/lon [deg] to unit Cartesian vectors (..., 3) on S^2."""
    phi = np.deg2rad(lat_deg)
    lam = np.deg2rad(lon_deg)
    cp = np.cos(phi)
    return np.stack([cp * np.cos(lam), cp * np.sin(lam), np.sin(phi)], axis=-1)


def unit_to_latlon(r: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    """Convert unit vectors (..., 3) to (lat_deg, lon_deg)."""
    lat = np.rad2deg(np.arcsin(np.clip(r[..., 2], -1.0, 1.0)))
    lon = np.rad2deg(np.arctan2(r[..., 1], r[..., 0]))
    return lat, lon


def itcz_lat_deg(t_yr_frac: float) -> float:
    """Seasonal ITCZ latitude [deg]."""
    return float(6.0 * np.sin(2.0 * np.pi * (t_yr_frac - 0.25)))


def tropopause_height_m(lat_deg: np.ndarray) -> np.ndarray:
    """Latitudinal tropopause height [m]: ~16.5 km at equator, ~8.5 km at poles."""
    phi = np.deg2rad(lat_deg)
    return 8500.0 + 8000.0 * (np.cos(phi) ** 2)


def vertical_diffusivity(
    z_m: np.ndarray,
    lat_deg: np.ndarray,
    phi_itcz: float,
) -> Tuple[np.ndarray, np.ndarray]:
    """Smooth vertical eddy diffusivity Kv(z, phi) [m^2 s^-1] and exact dKv/dz [m s^-1]."""
    z_trop = tropopause_height_m(lat_deg)
    dlat_itcz = lat_deg - phi_itcz
    th_pbl = np.tanh((z_m - 1500.0) / 300.0)
    s_pbl = 0.5 * (1.0 + th_pbl)
    ds_pbl = 0.5 * (1.0 - th_pbl * th_pbl) / 300.0

    th_trop = np.tanh((z_m - z_trop) / 1000.0)
    s_trop = 0.5 * (1.0 + th_trop)
    ds_trop = 0.5 * (1.0 - th_trop * th_trop) / 1000.0

    k_ft = 5.0 + 10.0 * np.exp(-(dlat_itcz ** 2) / (2.0 * 8.0 ** 2))
    k_pbl = 25.0
    k_strat = 0.25

    Kv = k_pbl * (1.0 - s_pbl) + k_ft * s_pbl * (1.0 - s_trop) + k_strat * s_trop
    dKv_dz = (
        -k_pbl * ds_pbl
        + k_ft * (ds_pbl * (1.0 - s_trop) - s_pbl * ds_trop)
        + k_strat * ds_trop
    )
    return Kv, dKv_dz


def wind_and_diffusivity(
    lat_deg: np.ndarray,
    lon_deg: np.ndarray,
    z_m: np.ndarray,
    t_sec: float,
    t_yr_frac: float,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Evaluate 3D anelastic mass-conserving wind (u, v, w) [m/s] and diffusivities (Kh, dKh_dphi, Kv, dKv_dz).
    Both the meridional overturning cells (Psi) and Rossby waves (psi_R) satisfy exact anelastic
    continuity div(rho * u) == 0 everywhere on S^2 without polar singularities or velocity clipping.
    """
    phi_itcz = itcz_lat_deg(t_yr_frac)
    phi_i_rad = np.deg2rad(phi_itcz)
    phi = np.deg2rad(lat_deg)
    lam = np.deg2rad(lon_deg)
    cos_phi = np.cos(phi)
    sin_phi = np.sin(phi)
    z_trop = tropopause_height_m(lat_deg)
    dz_trop_dphi = -16000.0 * cos_phi * sin_phi
    rho = RHO_0 * np.exp(-z_m / H_SCALE)

    # 1. Axisymmetric zonal wind u_zonal(phi, z, t) [m/s] (automatically divergence-free!)
    in_tropics = np.abs(lat_deg) < 30.0
    u_trade = np.where(
        in_tropics,
        -9.5 * (np.cos(np.pi * lat_deg / 60.0) ** 2) * np.exp(-z_m / 4500.0),
        0.0,
    )
    cos_season = np.cos(2.0 * np.pi * t_yr_frac)
    phi_jet_nh = 38.0 - 7.0 * cos_season
    phi_jet_sh = 38.0 + 7.0 * cos_season
    u_jet_nh = (30.0 + 9.0 * cos_season) * np.exp(
        -((lat_deg - phi_jet_nh) ** 2) / (2.0 * 11.0 ** 2) - ((z_m - 10500.0) ** 2) / (2.0 * 3500.0 ** 2)
    )
    u_jet_sh = (34.0 - 7.0 * cos_season) * np.exp(
        -((lat_deg + phi_jet_sh) ** 2) / (2.0 * 11.0 ** 2) - ((z_m - 10500.0) ** 2) / (2.0 * 3500.0 ** 2)
    )
    u_mid = 8.5 * (
        np.exp(-((lat_deg - 48.0) ** 2) / (2.0 * 10.0 ** 2))
        + np.exp(-((lat_deg + 50.0) ** 2) / (2.0 * 10.0 ** 2))
    ) * np.exp(-z_m / 7000.0)
    u_pol = -4.5 * (
        np.exp(-((lat_deg - 76.0) ** 2) / (2.0 * 8.0 ** 2))
        + np.exp(-((lat_deg + 76.0) ** 2) / (2.0 * 8.0 ** 2))
    ) * np.exp(-z_m / 5000.0)
    u_zonal = u_trade + u_jet_nh + u_jet_sh + u_mid + u_pol

    # 2. C^infinity Anelastic Overturning Streamfunction Psi(phi, z) = cos(phi) * g(phi) * Z(phi, z)
    #    Diffeomorphism xi(phi) = phi - phi_itcz * cos(phi) fixes poles xi(+-pi/2) = +-pi/2
    #    and shifts the tropical convergence line smoothly to phi_itcz.
    xi = phi - phi_i_rad * cos_phi
    dxi_dphi = 1.0 + phi_i_rad * sin_phi
    A_cell = 5.5e3
    env_xi = 0.28 + 0.72 * (np.cos(xi) ** 2)
    denv_dxi = -1.44 * np.cos(xi) * np.sin(xi)
    g_phi = A_cell * np.sin(6.0 * xi) * env_xi
    dg_dphi = A_cell * (6.0 * np.cos(6.0 * xi) * env_xi + np.sin(6.0 * xi) * denv_dxi) * dxi_dphi
    # psi_lat(phi) = cos(phi) * g(phi) -> vanishes quadratically at poles (both cos(phi)=0 and sin(6*xi)=0)
    dpsi_lat_over_cos = dg_dphi - np.tan(np.clip(phi, -1.55, 1.55)) * g_phi

    in_trop = (z_m >= 0.0) & (z_m <= z_trop)
    arg_z = np.pi * z_m / z_trop
    e_zh = np.exp(-z_m / (2.0 * H_SCALE))
    sin_z = np.where(in_trop, np.sin(arg_z), 0.0)
    cos_z = np.where(in_trop, np.cos(arg_z), 0.0)
    Z_vert = sin_z * e_zh
    dZ_dz = np.where(in_trop, ((np.pi / z_trop) * cos_z - (0.5 / H_SCALE) * sin_z) * e_zh, 0.0)
    dZ_dphi = np.where(in_trop, -cos_z * e_zh * (np.pi * z_m / (z_trop * z_trop)) * dz_trop_dphi, 0.0)

    # Exact anelastic continuity: v_cell = -(1/(rho*cos(phi))) dPsi/dz, w_cell = (1/(rho*R*cos(phi))) dPsi/dphi
    # Note: cos(phi) cancels analytically in v_cell and in the dZ_dphi term of w_cell!
    v_cell = -(g_phi * dZ_dz) / rho
    w_cell = (dpsi_lat_over_cos * Z_vert + g_phi * dZ_dphi) / (rho * R_EARTH)

    # 3. Strictly Divergence-Free Rossby Planetary Waves (k = 4, 5) from Horizontal Streamfunction psi_R
    #    psi_R(phi, lam, z, t) = R_E * A_R * cos^3(phi) * sin^2(phi) * F(z) * W(lam, t)
    #    => u_R = -(1/R_E) dpsi_R/dphi,  v_R = (1/(R_E*cos(phi))) dpsi_R/dlam  => div_h(u_R) == 0!
    c_R = 6.0
    omega_base = c_R / (R_EARTH * np.cos(np.deg2rad(45.0)))
    A_R = 14.0
    Fz = np.exp(-((z_m - 9000.0) ** 2) / (2.0 * 4500.0 ** 2))
    ph4 = 4.0 * lam - 4.0 * omega_base * t_sec + 0.4
    ph5 = 5.0 * lam - 5.0 * omega_base * t_sec + 1.9

    W_wave = 0.25 * np.sin(ph4) + (0.7 / 5.0) * np.sin(ph5)
    dW_dlam = np.cos(ph4) + 0.7 * np.cos(ph5)

    M_phi = (cos_phi ** 3) * (sin_phi ** 2)
    dM_dphi = (cos_phi ** 2) * sin_phi * (2.0 * (cos_phi ** 2) - 3.0 * (sin_phi ** 2))

    u_rossby = -A_R * Fz * dM_dphi * W_wave
    v_rossby = A_R * Fz * ((cos_phi ** 2) * (sin_phi ** 2)) * dW_dlam

    u = u_zonal + u_rossby
    v = v_cell + v_rossby
    w = w_cell

    # 4. Horizontal eddy diffusivity Kh and exact dKh/dphi (for Stratonovich drift)
    dlat_itcz = lat_deg - phi_itcz
    sig_itcz_deg = 7.0
    g_itcz = np.exp(-(dlat_itcz ** 2) / (2.0 * sig_itcz_deg ** 2))
    Kh = 1.5e6 * (np.sin(2.0 * phi) ** 2) + 4.0e5 * (1.0 - 0.72 * g_itcz)
    dKh_dphi = (
        1.5e6 * 2.0 * np.sin(4.0 * phi)
        + 4.0e5 * 0.72 * g_itcz * (dlat_itcz / (sig_itcz_deg ** 2)) * (180.0 / np.pi)
    )

    # 5. Smooth vertical diffusivity Kv(z, phi) and exact dKv/dz
    Kv, dKv_dz = vertical_diffusivity(z_m, lat_deg, phi_itcz)

    return u, v, w, Kh, dKh_dphi, Kv, dKv_dz


def grid_cell_areas_m2(lats_deg: np.ndarray, lons_deg: np.ndarray) -> np.ndarray:
    """Exact spherical cell surface areas [m^2] summing to 4*pi*R_EARTH^2."""
    nlat, nlon = len(lats_deg), len(lons_deg)
    dlat = (lats_deg[1] - lats_deg[0]) if nlat > 1 else 180.0
    dlon = (lons_deg[1] - lons_deg[0]) if nlon > 1 else 360.0
    lat_lo = np.clip(lats_deg - 0.5 * dlat, -90.0, 90.0)
    lat_hi = np.clip(lats_deg + 0.5 * dlat, -90.0, 90.0)
    d_sin = np.sin(np.deg2rad(lat_hi)) - np.sin(np.deg2rad(lat_lo))
    d_lam = np.deg2rad(dlon)
    areas = (R_EARTH * R_EARTH) * np.outer(d_sin, np.full(nlon, d_lam))
    return areas.ravel()


def vmf_kernel_surface_density(
    grid_r: np.ndarray,
    puff_r: np.ndarray,
    sigma_h_m: np.ndarray,
    cell_areas_m2: np.ndarray | None = None,
    min_sigma_m: float = 0.0,
) -> np.ndarray:
    """
    Evaluate von Mises-Fisher spherical density G_VMF(r_grid, r_puff; kappa) [m^-2].
    When cell_areas_m2 is provided, enforces grid-resolvable kernel width (>= min_sigma_m)
    and normalizes each puff column so sum_g G_VMF(g, p) * dA_g == 1.0 to < 1e-13.
    """
    sh_eff = np.maximum(sigma_h_m, max(min_sigma_m, 1e3))
    kappa = (R_EARTH * R_EARTH) / np.maximum(sh_eff * sh_eff, 1e6)  # (P,)
    dots = np.clip(grid_r @ puff_r.T, -1.0, 1.0)  # (G, P)

    out = np.empty_like(dots)
    large = kappa > 50.0
    if np.any(large):
        kl = kappa[large][None, :]
        out[:, large] = (kl / (2.0 * np.pi * R_EARTH * R_EARTH)) * np.exp(-kl * (1.0 - dots[:, large]))
    if np.any(~large):
        ks = kappa[~large][None, :]
        denom = 2.0 * np.pi * R_EARTH * R_EARTH * np.maximum(1.0 - np.exp(-2.0 * ks), 1e-15)
        out[:, ~large] = (ks / denom) * np.exp(-ks * (1.0 - dots[:, ~large]))

    if cell_areas_m2 is not None:
        col_integrals = cell_areas_m2 @ out  # (P,)
        out = out / np.maximum(col_integrals[None, :], 1e-30)
    return out


class SphericalDispersionSimulator:
    """
    Fast 3D Global Dispersion Simulator for tipping-point GHG release events.
    Produces:
      1. 3D puff trajectory snapshots (lat, lon, alt_km, radius_km) for WebGL 3D plumes
      2. Mass-conserving gridded global surface & column concentration anomalies (Δppm / Δppb)
    """

    def __init__(self, seed: int = 42):
        self.rng = np.random.default_rng(seed)

    def simulate_release(
        self,
        source_lat: float,
        source_lon: float,
        gas: str,
        release_mass_kg: float,
        start_yr_frac: float = 0.55,
        total_days: int = 365,
        n_puffs: int = 320,
        release_days: float = 91.31,
        snapshot_days: Tuple[int, ...] = (3, 7, 14, 30, 60, 120, 180, 365),
        grid_nlat: int = 36,
        grid_nlon: int = 72,
    ) -> Dict[str, object]:
        """Run full 3D spherical advection-diffusion dispersion simulation."""
        spec = GAS_SPECS[gas]
        mu_gas = spec["mu"]
        mult = spec["mult"]
        tau_sec = spec["tau_yr"] * SEC_PER_YEAR

        dt_sec = 6.0 * 3600.0  # 6-hour horizontal RK2 timestep
        n_z_sub = 48           # 450 s vertical sub-steps (satisfies Thomson 1987 well-mixed across PBL top)
        dt_z = dt_sec / n_z_sub
        sqrt_dt_z = np.sqrt(dt_z)
        n_steps = int(round((total_days * 86400.0) / dt_sec))
        f_turb = 0.65

        # Release schedule: spawn puffs uniformly over release_days
        spawn_step = np.floor((np.arange(n_puffs) / max(n_puffs, 1)) * (release_days * 86400.0 / dt_sec)).astype(int)
        active = np.zeros(n_puffs, dtype=bool)
        retired = np.zeros(n_puffs, dtype=bool)

        r0 = latlon_to_unit(np.array([source_lat]), np.array([source_lon]))[0]
        r_puffs = np.tile(r0, (n_puffs, 1))
        z_puffs = np.full(n_puffs, 600.0, dtype=np.float64)
        sigma_h = np.full(n_puffs, 110e3, dtype=np.float64)
        sigma_z = np.full(n_puffs, 500.0, dtype=np.float64)
        mass_puffs = np.full(n_puffs, release_mass_kg / n_puffs, dtype=np.float64)

        # Two-hemisphere asymptotic background masses [kg]
        B_nh = 0.0
        B_sh = 0.0
        tau_ih_sec = TAU_IH_YR * SEC_PER_YEAR

        # Evaluation lat-lon grid & exact spherical cell areas (exact for any grid_nlat x grid_nlon)
        dlat_deg = 180.0 / grid_nlat
        dlon_deg = 360.0 / grid_nlon
        lats = -90.0 + (np.arange(grid_nlat, dtype=np.float64) + 0.5) * dlat_deg
        lons = -180.0 + (np.arange(grid_nlon, dtype=np.float64) + 0.5) * dlon_deg
        lat_g, lon_g = np.meshgrid(lats, lons, indexing="ij")
        lat_flat = lat_g.ravel()
        grid_r = latlon_to_unit(lat_flat, lon_g.ravel())  # (G, 3)
        cell_areas = grid_cell_areas_m2(lats, lons)       # (G,)
        total_area = float(np.sum(cell_areas))
        grid_spacing_m = R_EARTH * np.deg2rad(180.0 / grid_nlat)
        min_sigma_grid = 0.75 * grid_spacing_m

        snap_step_map = {int(round(d * 86400.0 / dt_sec)): d for d in snapshot_days}
        snapshots: List[Dict[str, object]] = []

        for step_idx in range(1, n_steps + 1):
            t_sec = step_idx * dt_sec
            t_yr_frac = (start_yr_frac + t_sec / SEC_PER_YEAR) % 1.0
            t_yr_mid = (start_yr_frac + (t_sec - 0.5 * dt_sec) / SEC_PER_YEAR) % 1.0
            phi_itcz_curr = itcz_lat_deg(t_yr_frac)

            # Activate newly emitted puffs
            new_mask = (~active) & (~retired) & (spawn_step <= step_idx)
            if np.any(new_mask):
                active[new_mask] = True
                z_puffs[new_mask] = self.rng.uniform(250.0, 1400.0, size=int(np.sum(new_mask)))

            idx = np.where(active)[0]
            if len(idx) > 0:
                r_a = r_puffs[idx]
                z_a = z_puffs[idx]
                lat_a, lon_a = unit_to_latlon(r_a)

                # Stage 1 RK2 velocity + horizontal diffusivities
                u1, v1, w1, Kh, dKh_dphi, Kv_init, _ = wind_and_diffusivity(
                    lat_a, lon_a, z_a, t_sec - dt_sec, (start_yr_frac + (t_sec - dt_sec) / SEC_PER_YEAR) % 1.0
                )

                # Local orthonormal tangent basis at r_a
                phi_a = np.deg2rad(lat_a)
                lam_a = np.deg2rad(lon_a)
                e_lam = np.stack([-np.sin(lam_a), np.cos(lam_a), np.zeros_like(lam_a)], axis=-1)
                e_phi = np.stack([-np.sin(phi_a) * np.cos(lam_a), -np.sin(phi_a) * np.sin(lam_a), np.cos(phi_a)], axis=-1)

                # Midpoint advective position (RK2) with updated midpoint time & midpoint tangent basis
                ds_mid = (0.5 * dt_sec) * (u1[:, None] * e_lam + v1[:, None] * e_phi)
                r_mid = r_a + ds_mid / R_EARTH
                r_mid /= np.linalg.norm(r_mid, axis=-1, keepdims=True)
                z_mid = np.clip(z_a + 0.5 * dt_sec * w1, 0.0, Z_TOP)
                lat_m, lon_m = unit_to_latlon(r_mid)
                u2, v2, w2, Kh_m, dKh_m, Kv_m, _ = wind_and_diffusivity(
                    lat_m, lon_m, z_mid, t_sec - 0.5 * dt_sec, t_yr_mid
                )

                phi_m = np.deg2rad(lat_m)
                lam_m = np.deg2rad(lon_m)
                e_lam_m = np.stack([-np.sin(lam_m), np.cos(lam_m), np.zeros_like(lam_m)], axis=-1)
                e_phi_m = np.stack([-np.sin(phi_m) * np.cos(lam_m), -np.sin(phi_m) * np.sin(lam_m), np.cos(phi_m)], axis=-1)

                # Full horizontal step with Stratonovich drift correction on S^2
                xi_l = self.rng.standard_normal(len(idx))
                xi_p = self.rng.standard_normal(len(idx))
                disp_u = u2 * dt_sec + np.sqrt(2.0 * f_turb * Kh_m * dt_sec) * xi_l
                disp_v = (v2 + (f_turb / R_EARTH) * dKh_m) * dt_sec + np.sqrt(2.0 * f_turb * Kh_m * dt_sec) * xi_p

                r_new = r_a + (disp_u[:, None] * e_lam_m + disp_v[:, None] * e_phi_m) / R_EARTH
                r_new /= np.linalg.norm(r_new, axis=-1, keepdims=True)

                # Sub-stepped Thomson (1987) well-mixed vertical SDE (48 x 450 s substeps)
                z_cur = z_a.copy()
                for _ in range(n_z_sub):
                    Kv_s, dKv_s = vertical_diffusivity(z_cur, lat_m, phi_itcz_curr)
                    drift_z = w2 + f_turb * (dKv_s - Kv_s / H_SCALE)
                    z_cur = z_cur + drift_z * dt_z + np.sqrt(2.0 * f_turb * Kv_s) * sqrt_dt_z * self.rng.standard_normal(len(idx))
                    z_cur = np.abs(z_cur)
                    z_cur = np.where(z_cur > Z_TOP, 2.0 * Z_TOP - z_cur, z_cur)
                    z_cur = np.clip(z_cur, 0.0, Z_TOP)
                z_new = z_cur

                # Puff broadening & chemical decay
                sh_new = np.sqrt(sigma_h[idx] ** 2 + 2.0 * (1.0 - f_turb) * Kh_m * dt_sec)
                sz_new = np.minimum(np.sqrt(sigma_z[idx] ** 2 + 2.0 * (1.0 - f_turb) * Kv_m * dt_sec), H_SCALE)
                m_new = mass_puffs[idx] * np.exp(-dt_sec / tau_sec)

                r_puffs[idx] = r_new
                z_puffs[idx] = z_new
                sigma_h[idx] = sh_new
                sigma_z[idx] = sz_new
                mass_puffs[idx] = m_new

                # Smooth hemispheric handoff of well-mixed puffs (sigma_h > 4500 km) to 2-hemisphere background
                retire_local = sh_new > 4.5e6
                if np.any(retire_local):
                    ret_idx = idx[retire_local]
                    lat_ret, _ = unit_to_latlon(r_puffs[ret_idx])
                    # Smooth area-weighted hemispheric fraction of each retiring broad puff
                    ang_std_deg = np.rad2deg(sigma_h[ret_idx] / R_EARTH)
                    f_nh_ret = 0.5 * (1.0 + erf((lat_ret - phi_itcz_curr) / (np.sqrt(2.0) * np.maximum(ang_std_deg, 1.0))))
                    m_ret = mass_puffs[ret_idx]
                    B_nh += float(np.sum(m_ret * f_nh_ret))
                    B_sh += float(np.sum(m_ret * (1.0 - f_nh_ret)))
                    active[ret_idx] = False
                    retired[ret_idx] = True

            # Evolve 2-hemisphere background exchange + chemical decay
            if B_nh > 0.0 or B_sh > 0.0:
                mean_b = 0.5 * (B_nh + B_sh)
                diff_b = 0.5 * (B_nh - B_sh) * np.exp(-dt_sec / tau_ih_sec)
                decay_b = np.exp(-dt_sec / tau_sec)
                B_nh = (mean_b + diff_b) * decay_b
                B_sh = (mean_b - diff_b) * decay_b

            # Capture snapshot if scheduled
            if step_idx in snap_step_map:
                day_num = snap_step_map[step_idx]
                col_grid = np.zeros(grid_r.shape[0], dtype=np.float64)
                sfc_grid = np.zeros(grid_r.shape[0], dtype=np.float64)

                act_idx = np.where(active)[0]
                scale_factor = (mult / SIGMA_AIR) * (MU_AIR / mu_gas)

                if len(act_idx) > 0:
                    G_vmf = vmf_kernel_surface_density(
                        grid_r,
                        r_puffs[act_idx],
                        sigma_h[act_idx],
                        cell_areas_m2=cell_areas,
                        min_sigma_m=min_sigma_grid,
                    )
                    m_act = mass_puffs[act_idx]
                    col_grid += scale_factor * (G_vmf @ m_act)

                    # Surface-density enhancement factor vanishing cleanly for stratospheric puffs
                    sz_a = np.maximum(sigma_z[act_idx], 50.0)
                    za = z_puffs[act_idx]
                    gauss_sfc = np.sqrt(2.0 / np.pi) * (H_SCALE / sz_a) * np.exp(-0.5 * (za / sz_a) ** 2)
                    mix_wt = 1.0 - np.exp(-((sz_a / H_SCALE) ** 2))
                    trop_gate = np.exp(-np.maximum(0.0, za - 12000.0) / 2500.0)
                    v_sfc = (1.0 - mix_wt) * gauss_sfc + mix_wt * trop_gate
                    sfc_grid += scale_factor * (G_vmf @ (m_act * v_sfc))

                # Add exact mass-conserving 2-hemisphere background smoothly across ITCZ
                if B_nh > 0.0 or B_sh > 0.0:
                    w_nh = 0.5 * (1.0 + np.tanh((lat_flat - phi_itcz_curr) / 8.0))
                    w_sh = 1.0 - w_nh
                    mean_w_nh = float(np.sum(w_nh * cell_areas) / total_area)
                    mean_w_sh = float(np.sum(w_sh * cell_areas) / total_area)
                    bg_scale = (mult * (MU_AIR / mu_gas)) / M_AIR_DRY
                    q_bg = bg_scale * ((B_nh / max(mean_w_nh, 1e-9)) * w_nh + (B_sh / max(mean_w_sh, 1e-9)) * w_sh)
                    col_grid += q_bg
                    sfc_grid += q_bg

                # Subsample up to 160 active puffs for smooth 3D WebGL volumetric visualization
                lat_all, _ = unit_to_latlon(r_puffs[act_idx]) if len(act_idx) > 0 else (np.array([]), np.array([]))
                stride = max(1, len(act_idx) // 160)
                sub = act_idx[::stride]
                puffs_out = []
                if len(sub) > 0:
                    lat_s, lon_s = unit_to_latlon(r_puffs[sub])
                    for k_i, p_i in enumerate(sub):
                        puffs_out.append([
                            round(float(lat_s[k_i]), 2),
                            round(float(lon_s[k_i]), 2),
                            round(float(z_puffs[p_i] / 1000.0), 2),
                            round(float(sigma_h[p_i] / 1000.0), 1),
                        ])

                # Exact global mass remaining & area-weighted gridded mean column
                m_rem_puffs = float(np.sum(mass_puffs[act_idx])) if len(act_idx) > 0 else 0.0
                m_nh_puffs = float(np.sum(mass_puffs[act_idx][lat_all >= 0.0])) if len(act_idx) > 0 else 0.0
                m_sh_puffs = float(np.sum(mass_puffs[act_idx][lat_all < 0.0])) if len(act_idx) > 0 else 0.0
                m_tot = m_rem_puffs + B_nh + B_sh
                nh_frac = (m_nh_puffs + B_nh) / max(m_tot, 1e-12)
                sh_frac = (m_sh_puffs + B_sh) / max(m_tot, 1e-12)
                mean_col_exact = float(np.sum(col_grid * cell_areas) / total_area)
                expected_mean_col = float(mult * (m_tot / M_AIR_DRY) * (MU_AIR / mu_gas))

                snapshots.append({
                    "day": day_num,
                    "peak_sfc": round(float(np.max(sfc_grid)), 4),
                    "mean_col": round(mean_col_exact, 6),
                    "expected_mean_col": round(expected_mean_col, 6),
                    "mass_conservation_rel_err": abs(mean_col_exact - expected_mean_col) / max(expected_mean_col, 1e-15),
                    "nh_fraction": round(float(nh_frac), 4),
                    "sh_fraction": round(float(sh_frac), 4),
                    "puffs": puffs_out,
                    "sfc_grid": np.round(sfc_grid.reshape(grid_nlat, grid_nlon), 4).tolist(),
                    "col_grid": np.round(col_grid.reshape(grid_nlat, grid_nlon), 4).tolist(),
                })

        return {
            "gas": gas,
            "unit": spec["unit"],
            "source_lat": source_lat,
            "source_lon": source_lon,
            "release_mass_kg": release_mass_kg,
            "lats": lats.tolist(),
            "lons": lons.tolist(),
            "snapshots": snapshots,
        }
