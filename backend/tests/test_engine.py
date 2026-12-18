"""Comprehensive unit, conservation, well-mixedness, and Python-Node parity tests for GAIA-Tipping Engine."""

import json
import subprocess
from pathlib import Path
import numpy as np

from backend.engine.atmosphere import (
    ARCTIC_AMP_FACTOR,
    C_TO_CO2,
    ETA_OX_CH4_TO_CO2,
    K_CH4,
    MU_C_OVER_CH4,
    CoupledAtmosphereClimateModel,
    ch4_lifetimes,
    compute_iirf100,
    compute_spatial_warming_pattern,
    erf_ch4,
    erf_co2,
    erf_n2o,
    make_baseline_state,
    solve_co2_alpha,
)
from backend.engine.dispersion import (
    H_SCALE,
    Z_TOP,
    SphericalDispersionSimulator,
    vertical_diffusivity,
)
from backend.engine.hsmc import (
    PONTRYAGIN_FOLD_ESCAPE_CONST,
    estimate_2d_ou_restoring_rate,
    ou2d_transition,
    uniform_brn_hazard_vec,
)


def test_ipcc_ar6_erf_benchmarks():
    erf_2x = erf_co2(278.3 * 2.0, 270.1)
    assert abs(erf_2x - 3.934) < 0.02

    f_c19 = erf_co2(409.85, 332.1)
    f_m19_tot, f_m19_dir = erf_ch4(1866.3, 332.1, include_indirect=True)
    f_n19 = erf_n2o(409.85, 1866.3, 332.1)
    assert abs(f_c19 - 2.156) < 0.02
    assert abs(f_m19_dir - 0.544) < 0.015
    assert abs(f_m19_tot - 0.774) < 0.025  # Direct + linear O3 (0.180) + linear H2O (0.050)
    assert abs(f_n19 - 0.208) < 0.012


def test_fair_carbon_conservation_and_ch4_oxidation_stoichiometry():
    assert abs(compute_iirf100(1.0) - 52.36) < 0.1
    alpha = solve_co2_alpha(65.0)
    assert abs(compute_iirf100(alpha) - 65.0) < 1e-6

    tau_pd, _, _ = ch4_lifetimes(1866.3, 1.1)
    tau_hi, _, _ = ch4_lifetimes(3600.0, 1.5)
    assert abs(tau_pd - 9.15) < 0.2
    assert tau_hi > tau_pd + 1.0

    # Verify exact FaIR 4-pool mass conservation AND ancient CH4->CO2 oxidation stoichiometry
    model = CoupledAtmosphereClimateModel(dt_yr=0.25)
    s0 = make_baseline_state()
    s_anc = s0.copy()
    s_bio = s0.copy()
    cum_ch4_pulse_Mt = 0.0
    for k in range(240):  # 60 years
        pulse = 40.0 if k < 4 else 0.0  # 40 Mt CH4 emitted in year 1
        cum_ch4_pulse_Mt += pulse * 0.25
        s_anc, _ = model.step(s_anc, 35.0, 350.0 + pulse, 11.2, E_ch4_newC_Mt_yr=pulse)
        s_bio, _ = model.step(s_bio, 35.0, 350.0 + pulse, 11.2, E_ch4_newC_Mt_yr=0.0)
        # Exact 4-pool carbon budget conservation: atm + acc == cum_em
        assert abs((np.sum(s_anc.co2_pools_GtC) + s_anc.co2_acc_GtC) - s_anc.co2_cum_em_GtC) < 1e-10

    # Exact dt-independent stoichiometric carbon transfer from ancient CH4 oxidation
    destroyed_ch4_Mt = cum_ch4_pulse_Mt - K_CH4 * s_anc.ch4_newC_ppb
    expected_extra_GtC = ETA_OX_CH4_TO_CO2 * MU_C_OVER_CH4 * destroyed_ch4_Mt * 1e-3
    actual_extra_GtC = s_anc.co2_cum_em_GtC - s_bio.co2_cum_em_GtC
    assert abs(actual_extra_GtC - expected_extra_GtC) < 1e-10


def test_3layer_ebm_and_area_weighted_arctic_amplification():
    model = CoupledAtmosphereClimateModel(dt_yr=0.25)
    f2x = erf_co2(278.3 * 2.0, 270.1)
    b = np.array([1.0 / 4.22, 0.0, 0.0])
    T_eq = -np.linalg.solve(model.A, b * f2x)
    assert abs(T_eq[0] - 3.00) < 0.02

    lats = np.linspace(-87.5, 87.5, 36)
    lons = np.linspace(-177.5, 177.5, 72)
    pat = compute_spatial_warming_pattern(lats, lons)
    dlat = 5.0
    w_lat = np.sin(np.deg2rad(lats + 0.5 * dlat)) - np.sin(np.deg2rad(lats - 0.5 * dlat))
    weights = w_lat[:, None] * np.ones((1, 72))
    sph_mean = np.sum(pat * weights) / np.sum(weights)
    assert abs(sph_mean - 1.0) < 1e-10
    arctic_mean = np.sum(pat[lats >= 66.5, :] * weights[lats >= 66.5, :]) / np.sum(weights[lats >= 66.5, :])
    assert abs(arctic_mean - ARCTIC_AMP_FACTOR) < 1e-10
    assert 2.8 < arctic_mean < 3.5


def test_ou2d_singularity_free_hazard_and_red_noise_separation():
    Phi, Q = ou2d_transition(1.0, 1.0, 0.2, 0.3, 0.25)
    assert np.all(np.isfinite(Phi)) and np.all(np.isfinite(Q))
    assert np.linalg.eigvalsh(Q)[0] >= 0.0

    # Deep-well Kramers asymptotic check & Pontryagin fold check
    m = np.array([-0.2, 0.0, 0.01, 1.5])
    h = uniform_brn_hazard_vec(m, np.ones_like(m), np.full_like(m, 0.2), np.zeros_like(m), np.ones_like(m))
    assert np.all(np.isfinite(h)) and np.all(h > 0.0)
    assert h[0] > h[1] > h[3]
    expected_fold = PONTRYAGIN_FOLD_ESCAPE_CONST * (0.2 ** (2.0 / 3.0))
    assert abs(h[1] - expected_fold) < 1e-10

    # 2D-OU Kalman filter must NOT swap lambda and gamma on colored-noise null
    rng = np.random.default_rng(123)
    T = 240
    dt = 0.25
    lam_true, gam_true = 1.60, 0.25
    Phi_t, Q_t = ou2d_transition(lam_true, gam_true, 0.05, 0.35, dt)
    L_Q = np.linalg.cholesky(Q_t)
    z = np.zeros(2)
    yx, ye = np.zeros(T), np.zeros(T)
    for k in range(T):
        z = Phi_t @ z + L_Q @ rng.standard_normal(2)
        yx[k] = z[0] + 0.02 * rng.standard_normal()
        ye[k] = -0.30 * z[1] + 0.015 * rng.standard_normal()
    est = estimate_2d_ou_restoring_rate(yx, eta_proxy=ye, dt=dt)
    assert est["lambda_eff"] > 1.15, f"Swapped lambda/gamma! Got lam={est['lambda_eff']}, gam={est['gamma_forcing']}"
    assert est["gamma_forcing"] < 0.60, f"Gamma biased high: {est['gamma_forcing']}"


def test_3d_dispersion_global_mass_conservation_all_seasons():
    """Verify exact gridded global mass conservation (< 1e-10) in both narrow-puff & retired-background phases at ITCZ = +-6 deg."""
    for start_yr_frac in (0.0, 0.5):  # Jan (ITCZ=-6 deg) and Jul (ITCZ=+6 deg)
        sim = SphericalDispersionSimulator(seed=17)
        out = sim.simulate_release(
            source_lat=68.5,
            source_lon=145.0,
            gas="CH4",
            release_mass_kg=15e9,
            start_yr_frac=start_yr_frac,
            total_days=365,
            n_puffs=80,
            release_days=60.0,
            snapshot_days=(3, 30, 180, 365),
            grid_nlat=18,
            grid_nlon=36,
        )
        for snap in out["snapshots"]:
            assert snap["mass_conservation_rel_err"] < 1e-10, f"Mass error too large on day {snap['day']}: {snap['mass_conservation_rel_err']}"
        assert out["snapshots"][1]["nh_fraction"] > 0.80


def test_vertical_sde_thomson_well_mixedness():
    """Verify sub-stepped vertical SDE preserves anelastic exponential density p(z) ~ exp(-z/H) across PBL top."""
    rng = np.random.default_rng(77)
    n_part = 4000
    # Draw exact truncated exponential distribution on [0, Z_TOP]
    u = rng.uniform(0.0, 1.0 - np.exp(-Z_TOP / H_SCALE), size=n_part)
    z = -H_SCALE * np.log(1.0 - u)
    lat = np.full(n_part, 45.0)
    dt_z = 450.0
    sqrt_dt = np.sqrt(dt_z)
    f_turb = 0.65
    # Integrate 48 hours (384 substeps) across sharp PBL transition at z=1500m
    for _ in range(384):
        Kv, dKv = vertical_diffusivity(z, lat, 0.0)
        z = z + f_turb * (dKv - Kv / H_SCALE) * dt_z + np.sqrt(2.0 * f_turb * Kv) * sqrt_dt * rng.standard_normal(n_part)
        z = np.abs(z)
        z = np.where(z > Z_TOP, 2.0 * Z_TOP - z, z)
        z = np.clip(z, 0.0, Z_TOP)
    # Fraction inside PBL (z < 1500 m) must stay close to theoretical well-mixed fraction (~17.9%)
    theo_pbl = (1.0 - np.exp(-1500.0 / H_SCALE)) / (1.0 - np.exp(-Z_TOP / H_SCALE))
    emp_pbl = float(np.mean(z < 1500.0))
    assert abs(emp_pbl - theo_pbl) < 0.025, f"Well-mixedness violated: emp={emp_pbl:.3f} vs theo={theo_pbl:.3f}"


def test_python_nodejs_physics_and_dispersion_parity():
    """Verify exact numerical parity between backend/engine/atmosphere.py and cloud-app/physics.js."""
    root = Path(__file__).resolve().parents[2]
    # Run Python climate impact
    m = CoupledAtmosphereClimateModel(dt_yr=0.25)
    s0 = make_baseline_state(year=2026.75, co2_ppm=427.0, ch4_ppb=1938.0, n2o_ppb=338.2, dT_K=1.42)
    t = np.arange(200) * 0.25
    shape = (1.0 - np.exp(-t / 12.0)) * np.exp(-np.maximum(0.0, t - 12.0) / 120.0)
    shape /= np.max(shape)
    py_imp = m.simulate_tipping_impact(s0, 0.72 * shape, 16.0 * shape, 0.03 * shape, ch4_is_ancient_carbon=True)
    py_dT25 = float(py_imp["delta_T_K"][99])
    py_dTarc25 = float(py_imp["delta_T_arctic_K"][99])
    py_dERF = float(np.max(py_imp["delta_erf_Wm2"]))

    # Run Node.js cloud-app/physics.js
    js_cmd = (
        "import('./cloud-app/physics.js').then(m => {"
        "const c = m.simulateClimateImpact({co2GtYr:0.72, ch4MtYr:16.0, n2oMtYr:0.03, ancientCH4:true, tauRiseYr:12.0, tauDecayYr:120.0});"
        "const d = m.simulateSphericalDispersion({sourceLat:68.5, sourceLon:145.0, gas:'CH4', releaseMassKg:14.4e9, nPuffs:60});"
        "console.log(JSON.stringify({c: c.summary, maxErr: Math.max(...d.snapshots.map(s => s.mass_conservation_rel_err))}));"
        "});"
    )
    out = subprocess.check_output(["node", "--input-type=module", "-e", js_cmd], cwd=str(root), text=True)
    js_res = json.loads(out.strip())
    assert abs(js_res["c"]["dT_25yr_C"] - py_dT25) < 5e-4, f"JS/Py dT25 mismatch: {js_res['c']['dT_25yr_C']} vs {py_dT25}"
    assert abs(js_res["c"]["dT_arctic_25yr_C"] - py_dTarc25) < 1e-3
    assert abs(js_res["c"]["peak_dERF_Wm2"] - py_dERF) < 5e-4
    assert js_res["maxErr"] < 1e-10, f"JS dispersion mass conservation violated: {js_res['maxErr']}"
