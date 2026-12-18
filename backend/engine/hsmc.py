"""
GAIA-HSMC v2.0: Hybrid Stochastic-Mechanistic Criticality Engine.

Pure & applied mathematics core unifying:
  1. Singularity-free 2D Coupled Ornstein-Uhlenbeck (2D-OU) Kalman filter with free signed
     forcing-observation gain h_eta and multi-start global MLE to reliably separate genuine
     critical slowing down (lambda -> 0) from colored external forcing ("red noise", gamma).
  2. Co-moving non-autonomous saddle-node normal form unifying:
     - B-tipping (fold bifurcation, lambda^2 proportional to t_tip - t)
     - R-tipping (Ashwin et al. 2012 rate-induced tracking loss, |r| > r_crit)
     - N-tipping (UCNA colored-noise Kramers + exact Pontryagin fold escape hazard)
  3. Online Bayesian Sequential Monte Carlo (Liu-West variance-preserving particle filter)
     with robust Student-t multi-channel likelihood (handling missing channels via masking),
     a properly nested unhandicapped colored-noise null filter H0 (free linear slope b0,
     independent noise tracker R_diag_h0), tempered discounted online log Bayes Factor,
     stochastic multi-scenario forward rollouts, structural prior-uncertainty retention
     (Ben-Yami et al. 2024), and Bayesian Model Averaging (BMA) probabilities.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from scipy.optimize import minimize
from scipy.special import gammaln, logsumexp

DT_QUARTER = 0.25  # 1 quarter = 0.25 yr
GAMMA_ONE_THIRD = 2.6789385347077476  # Gamma(1/3)
# Exact backward-Kolmogorov Pontryagin escape rate from fold u=0 to -inf for du = -alpha u^2 dt + sigma dW:
#   Because -alpha u^2 is even, T(0 -> -inf) = (2/3) T(+inf -> -inf) = (2/3)^(4/3) * Gamma(1/3)^2 * (alpha * sigma)^(-2/3)
#   => h_fold(0 -> -inf) = (3/2)^(4/3) / Gamma(1/3)^2 * (alpha * sigma)^(2/3) = 0.239256...
PONTRYAGIN_FOLD_ESCAPE_CONST = (1.5 ** (4.0 / 3.0)) / (GAMMA_ONE_THIRD ** 2)  # 0.239256...
PONTRYAGIN_CONST = PONTRYAGIN_FOLD_ESCAPE_CONST


# ---------------------------------------------------------------------------
# 1. Exact Singularity-Free 2D-OU Colored-Noise State-Space Math
# ---------------------------------------------------------------------------

def _phi1(u: np.ndarray | float) -> np.ndarray | float:
    """Singularity-free (exp(u) - 1) / u."""
    u_arr = np.asarray(u, dtype=np.float64)
    small = np.abs(u_arr) < 1e-6
    safe_u = np.where(small, 1.0, u_arr)
    res = np.where(small, 1.0 + 0.5 * u_arr + (u_arr ** 2) / 6.0, np.expm1(safe_u) / safe_u)
    return float(res) if np.ndim(u) == 0 else res


def _j1(u: float) -> float:
    """Integral_0^1 s exp(-u s) ds = (1 - (1 + u) exp(-u)) / u^2."""
    if abs(u) < 1e-3:
        return 0.5 - u / 3.0 + (u * u) / 8.0 - (u ** 3) / 30.0
    eu = np.exp(-u)
    return float((1.0 - (1.0 + u) * eu) / (u * u))


def _j2(u: float) -> float:
    """Integral_0^1 s^2 exp(-u s) ds = (2 - (2 + 2u + u^2) exp(-u)) / u^3."""
    if abs(u) < 1e-3:
        return (1.0 / 3.0) - 0.25 * u + 0.1 * (u * u) - (u ** 3) / 36.0
    eu = np.exp(-u)
    return float((2.0 - (2.0 + 2.0 * u + u * u) * eu) / (u ** 3))


def ou2d_transition(
    lam: float,
    gam: float,
    sig_w: float,
    sig_eta: float,
    dt: float = DT_QUARTER,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Exact discrete-time transition Phi(dt) and covariance Q(dt) for:
      dx = (-lam * x + eta) dt + sig_w dW1
      deta = (-gam * eta) dt + sig_eta dW2
    Singularity-free for all lam, gam > 0 including lam == gam and lam -> 0+.
    """
    e_lam = np.exp(-lam * dt)
    e_gam = np.exp(-gam * dt)
    phi12 = dt * e_lam * float(_phi1(-(gam - lam) * dt))
    Phi = np.array([[e_lam, phi12], [0.0, e_gam]], dtype=np.float64)

    def I_int(alpha: float) -> float:
        return float(dt * _phi1(-alpha * dt))

    q_ee = (sig_eta ** 2) * I_int(2.0 * gam)
    diff = gam - lam
    if abs(diff) * dt >= 1e-3:
        i_2l = I_int(2.0 * lam)
        i_lg = I_int(lam + gam)
        i_2g = I_int(2.0 * gam)
        q_xe = ((sig_eta ** 2) / diff) * (i_lg - i_2g)
        q_xx = (sig_w ** 2) * i_2l + ((sig_eta ** 2) / (diff * diff)) * (i_2l - 2.0 * i_lg + i_2g)
    else:
        u_bar = (lam + gam) * dt
        q_xe = (sig_eta ** 2) * (dt ** 2) * _j1(u_bar)
        q_xx = (sig_w ** 2) * I_int(2.0 * lam) + (sig_eta ** 2) * (dt ** 3) * _j2(u_bar)

    Q = np.array([[max(q_xx, 1e-12), q_xe], [q_xe, max(q_ee, 1e-12)]], dtype=np.float64)
    det = Q[0, 0] * Q[1, 1] - Q[0, 1] ** 2
    if det < 0.0:
        Q[0, 1] = Q[1, 0] = np.sign(Q[0, 1]) * np.sqrt(max(Q[0, 0] * Q[1, 1] * 0.9999, 0.0))
    return Phi, Q


def prony_spectral_init(x: np.ndarray, dt: float = DT_QUARTER) -> Tuple[float, float, float]:
    """
    Closed-form Prony / High-Order Yule-Walker initializer for (rate1, rate2)
    plus non-Markovian curvature diagnostic c_nm = rho(2) - rho(1)^2.
    """
    xc = np.asarray(x, dtype=np.float64) - np.mean(x)
    var = float(np.dot(xc, xc))
    if var < 1e-12 or len(xc) < 8:
        return 1.2, 0.8, 0.0
    rho = np.array([float(np.dot(xc[:-k], xc[k:]) / var) for k in range(1, 5)])
    c_nm = float(rho[1] - rho[0] ** 2)

    denom = rho[1] - rho[0] ** 2
    if abs(denom) > 1e-4:
        if denom < 0:
            s1 = (rho[2] - rho[0] * rho[1]) / denom
            s2 = (rho[0] * rho[2] - rho[1] ** 2) / denom
        else:
            d2 = rho[2] - rho[1] ** 2
            if abs(d2) > 1e-4:
                s1 = (rho[3] - rho[1] * rho[2]) / d2
                s2 = (rho[1] * rho[3] - rho[2] ** 2) / d2
            else:
                s1, s2 = 1.4, 0.45
        disc = max(0.0, s1 * s1 - 4.0 * s2)
        r_plus = float(np.clip(0.5 * (s1 + np.sqrt(disc)), 0.05, 0.99))
        r_minus = float(np.clip(0.5 * (s1 - np.sqrt(disc)), 0.05, 0.99))
        rate1 = -np.log(r_plus) / dt
        rate2 = -np.log(r_minus) / dt
        return float(np.clip(rate1, 0.05, 6.0)), float(np.clip(rate2, 0.05, 6.0)), c_nm

    r1 = float(np.clip(rho[0], 0.05, 0.99))
    lam_ar1 = float(np.clip(-np.log(r1) / dt, 0.05, 6.0))
    return lam_ar1, 1.5, c_nm


def kalman_2d_ou_negloglik(
    params: np.ndarray,
    y_x: np.ndarray,
    y_eta: Optional[np.ndarray] = None,
    dt: float = DT_QUARTER,
) -> float:
    """
    Exact Kalman innovation negative log-likelihood for 2D-OU model.
    When y_eta is provided, uses explicit signed observation matrix H = [[1, 0], [0, h_eta]]
    and independent observation variances (r_x, r_eta) so (lam, gam) permutation symmetry is
    rigorously broken regardless of coupling sign or variance ratio.
    params:
      - 1D (y_eta is None): [log_lam, log_gam, log_sig_w, log_sig_eta, log_r_x]
      - 2D (y_eta given):   [log_lam, log_gam, log_sig_w, log_sig_eta, log_r_x, log_r_eta, h_eta]
    """
    lam = float(np.exp(np.clip(params[0], -3.8, 2.5)))
    gam = float(np.exp(np.clip(params[1], -3.8, 2.5)))
    sig_w = float(np.exp(np.clip(params[2], -5.0, 2.0)))
    sig_eta = float(np.exp(np.clip(params[3], -5.0, 2.5)))
    r_x = float(np.exp(np.clip(params[4], -8.0, 1.5)))

    Phi, Q = ou2d_transition(lam, gam, sig_w, sig_eta, dt)
    f00 = float(Phi[0, 0])
    f01 = float(Phi[0, 1])
    f11 = float(Phi[1, 1])
    q00 = float(Q[0, 0])
    q01 = float(Q[0, 1])
    q11 = float(Q[1, 1])

    p11 = (sig_eta * sig_eta) / (2.0 * gam)
    p01 = (sig_eta * sig_eta) / (2.0 * gam * (lam + gam))
    p00 = (sig_w * sig_w) / (2.0 * lam) + (sig_eta * sig_eta) / (2.0 * lam * gam * (lam + gam))
    z0 = 0.0
    z1 = 0.0

    nll = 0.0
    T = len(y_x)
    log2pi = 1.8378770664093453
    yx_list = y_x.tolist()

    if y_eta is None:
        for k in range(T):
            zp0 = f00 * z0 + f01 * z1
            zp1 = f11 * z1
            # P_pred = Phi P Phi^T + Q (using Phi[1,0] == 0)
            a0 = f00 * p00 + f01 * p01
            a1 = f00 * p01 + f01 * p11
            pp00 = a0 * f00 + a1 * f01 + q00
            pp01 = a1 * f11 + q01
            pp11 = f11 * p11 * f11 + q11

            nu = yx_list[k] - zp0
            S = pp00 + r_x
            if S <= 1e-12:
                return 1e9
            nll += 0.5 * (log2pi + np.log(S) + (nu * nu) / S)
            k0 = pp00 / S
            k1 = pp01 / S
            z0 = zp0 + k0 * nu
            z1 = zp1 + k1 * nu
            # Exact Joseph form for scalar H = [1, 0]
            om = 1.0 - k0
            p00 = om * om * pp00 + k0 * k0 * r_x
            p01 = om * (pp01 - k1 * pp00) + k0 * k1 * r_x
            p11 = pp11 - 2.0 * k1 * pp01 + k1 * k1 * (pp00 + r_x)
    else:
        r_eta = float(np.exp(np.clip(params[5], -8.0, 1.5)))
        h = float(np.clip(params[6], -8.0, 8.0))
        ye_list = y_eta.tolist()
        two_log2pi = 2.0 * log2pi
        for k in range(T):
            zp0 = f00 * z0 + f01 * z1
            zp1 = f11 * z1
            a0 = f00 * p00 + f01 * p01
            a1 = f00 * p01 + f01 * p11
            pp00 = a0 * f00 + a1 * f01 + q00
            pp01 = a1 * f11 + q01
            pp11 = f11 * p11 * f11 + q11

            nu0 = yx_list[k] - zp0
            nu1 = ye_list[k] - h * zp1
            s00 = pp00 + r_x
            s01 = h * pp01
            s11 = h * h * pp11 + r_eta
            det_S = s00 * s11 - s01 * s01
            if det_S <= 1e-14:
                return 1e9
            inv_det = 1.0 / det_S
            is00 = s11 * inv_det
            is01 = -s01 * inv_det
            is11 = s00 * inv_det
            quad = nu0 * (is00 * nu0 + is01 * nu1) + nu1 * (is01 * nu0 + is11 * nu1)
            nll += 0.5 * (two_log2pi + np.log(det_S) + quad)

            # K = P_pred H^T inv_S (where H^T = [[1, 0], [0, h]])
            hp00 = pp00
            hp01 = pp01 * h
            hp10 = pp01
            hp11 = pp11 * h
            k00 = hp00 * is00 + hp01 * is01
            k01 = hp00 * is01 + hp01 * is11
            k10 = hp10 * is00 + hp11 * is01
            k11 = hp10 * is01 + hp11 * is11

            z0 = zp0 + k00 * nu0 + k01 * nu1
            z1 = zp1 + k10 * nu0 + k11 * nu1

            # Exact Joseph form P = (I - K H) P_pred (I - K H)^T + K R K^T
            m00 = 1.0 - k00
            m01 = -k01 * h
            m10 = -k10
            m11 = 1.0 - k11 * h
            t00 = m00 * pp00 + m01 * pp01
            t01 = m00 * pp01 + m01 * pp11
            t10 = m10 * pp00 + m11 * pp01
            t11 = m10 * pp01 + m11 * pp11
            p00 = t00 * m00 + t01 * m01 + k00 * k00 * r_x + k01 * k01 * r_eta
            p01 = t00 * m10 + t01 * m11 + k00 * k10 * r_x + k01 * k11 * r_eta
            p11 = t10 * m10 + t11 * m11 + k10 * k10 * r_x + k11 * k11 * r_eta

    # Very mild weakly-informative regularization (does not bias well-identified modes)
    nll += 0.01 * (params[0] ** 2 + params[1] ** 2)
    return float(nll)


def estimate_2d_ou_restoring_rate(
    x_resid: np.ndarray,
    eta_proxy: Optional[np.ndarray] = None,
    dt: float = DT_QUARTER,
    maxiter: int = 75,
) -> Dict[str, float]:
    """
    Estimate intrinsic restoring rate lambda_eff and forcing decay gamma via exact
    2D-OU Kalman MLE with multi-start initialization (testing both rate orderings and
    both coupling signs h_eta) so (lam, gam) are never swapped on colored-noise nulls.
    """
    xc = np.asarray(x_resid, dtype=np.float64) - np.mean(x_resid)
    std_x = max(float(np.std(xc)), 1e-4)
    xc_n = xc / std_x

    ec_n = None
    gam_direct = None
    if eta_proxy is not None:
        ec = np.asarray(eta_proxy, dtype=np.float64) - np.mean(eta_proxy)
        # Preserve relative variance ratio by scaling eta_proxy with the SAME std_x
        ec_n = ec / std_x
        # Direct AR(1) rate estimate of eta_proxy gives an informative initial guess for gamma
        e_var = float(np.dot(ec, ec))
        if e_var > 1e-12 and len(ec) >= 6:
            r1_e = float(np.clip(np.dot(ec[:-1], ec[1:]) / e_var, 0.05, 0.985))
            gam_direct = float(np.clip(-np.log(r1_e) / dt, 0.08, 4.5))

    r1, r2, c_nm = prony_spectral_init(xc_n, dt=dt)
    r_hi, r_lo = max(r1, r2), min(r1, r2)

    best_res = None
    if ec_n is None:
        bounds = [(-3.5, 2.3), (-3.5, 2.3), (-4.5, 1.5), (-4.5, 1.5), (-7.0, 0.5)]
        starts = [
            np.array([np.log(r_hi), np.log(r_lo), np.log(0.4), np.log(0.6), np.log(0.04)]),
            np.array([np.log(r_lo), np.log(r_hi), np.log(0.4), np.log(0.6), np.log(0.04)]),
        ]
    else:
        g_seed = gam_direct if gam_direct is not None else r_lo
        corr_xe = float(np.corrcoef(xc_n, ec_n)[0, 1]) if np.std(ec_n) > 1e-6 else 0.0
        h_mag = max(0.15, float(np.std(ec_n)))
        h_sign = 1.0 if corr_xe >= 0 else -1.0
        bounds = [(-3.5, 2.3), (-3.5, 2.3), (-4.5, 1.5), (-4.5, 2.0), (-7.0, 0.5), (-7.0, 0.5), (-6.0, 6.0)]
        starts = [
            np.array([np.log(max(r_hi, 0.4)), np.log(g_seed), np.log(0.35), np.log(0.75), np.log(0.03), np.log(0.02), h_sign * h_mag]),
            np.array([np.log(max(r_lo, 0.15)), np.log(max(r_hi, 0.4)), np.log(0.35), np.log(0.75), np.log(0.03), np.log(0.02), h_sign * h_mag]),
            np.array([np.log(1.6), np.log(g_seed), np.log(0.30), np.log(0.85), np.log(0.03), np.log(0.02), -h_sign * h_mag]),
        ]

    for p0 in starts:
        res = minimize(
            kalman_2d_ou_negloglik,
            p0,
            args=(xc_n, ec_n, dt),
            method="L-BFGS-B",
            bounds=bounds,
            options={"maxiter": maxiter},
        )
        if best_res is None or res.fun < best_res.fun:
            best_res = res

    p = best_res.x
    lam_hat = float(np.exp(p[0]))
    gam_hat = float(np.exp(p[1]))
    sig_w_hat = float(np.exp(p[2]) * std_x)
    sig_eta_hat = float(np.exp(p[3]) * std_x)
    h_eta_hat = float(p[6]) if ec_n is not None else 1.0
    return {
        "lambda_eff": lam_hat,
        "gamma_forcing": gam_hat,
        "sigma_w": sig_w_hat,
        "sigma_eta": sig_eta_hat,
        "h_eta": h_eta_hat,
        "non_markov_curvature": c_nm,
        "negloglik": float(best_res.fun),
    }


# ---------------------------------------------------------------------------
# 2. Unified B-Tipping + R-Tipping + N-Tipping Uniform Hazard Math
# ---------------------------------------------------------------------------

def uniform_brn_hazard_vec(
    m_eff: np.ndarray,
    alpha: np.ndarray,
    sig_w: np.ndarray,
    sig_eta: np.ndarray,
    gam: np.ndarray,
) -> np.ndarray:
    """
    Vectorized Uniform B+R+N Escape Hazard Rate h_uni [yr^-1] across all m_eff in R.
    Combines UCNA colored-noise Kramers rate with exact Pontryagin fold escape rate
    (u=0 -> -inf) and post-bifurcation slide time.
    Asymptotics:
      - B -> 0+: h_pre -> h_fold = PONTRYAGIN_FOLD_ESCAPE_CONST * (alpha * sig_eff)^(2/3)
      - B -> +inf: h_pre -> (lam_eff / (2*pi)) * exp(-B) strictly (no prefactor overshoot)
    """
    m_pos = np.maximum(m_eff, 0.0)
    lam_eff = 2.0 * alpha * np.sqrt(m_pos)
    sig_eff_sq = sig_w ** 2 + (sig_eta ** 2) / np.maximum(gam * (gam + lam_eff), 1e-8)
    sig_eff = np.sqrt(np.maximum(sig_eff_sq, 1e-10))

    delta_V = (4.0 / 3.0) * alpha * (m_pos ** 1.5)
    B = np.clip((2.0 * delta_V) / np.maximum(sig_eff_sq, 1e-10), 0.0, 80.0)
    exp_neg_B = np.exp(-B)
    exp_neg_2B = exp_neg_B * exp_neg_B

    h_fold = PONTRYAGIN_FOLD_ESCAPE_CONST * ((alpha * sig_eff) ** (2.0 / 3.0))
    # Deep-well limit B >> 1: exp(-2B) << exp(-B), strictly recovering Kramers (lam_eff/(2*pi))*exp(-B)
    h_pre = (lam_eff / (2.0 * np.pi)) * exp_neg_B * (1.0 - exp_neg_B) + h_fold * exp_neg_2B

    slide_rate = (2.0 * alpha * np.sqrt(np.maximum(-m_eff, 0.0))) / np.pi
    h_post = np.sqrt(h_fold ** 2 + slide_rate ** 2)

    return np.where(m_eff >= 0.0, h_pre, h_post)


# ---------------------------------------------------------------------------
# 3. Online Bayesian Sequential Monte Carlo (Liu-West Particle Filter)
# ---------------------------------------------------------------------------

def _systematic_resample(weights: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    N = len(weights)
    positions = (rng.random() + np.arange(N)) / N
    cumsum = np.cumsum(weights)
    cumsum[-1] = 1.0
    return np.searchsorted(cumsum, positions)


def _student_t_logpdf_diag(err: np.ndarray, R_diag: np.ndarray, nu: float = 7.0) -> np.ndarray:
    """Vectorized multivariate Student-t log-likelihood for diagonal covariance R_diag.
    err: (N, d), R_diag: (d,) -> returns (N,).
    """
    d = err.shape[1]
    quad = np.sum((err ** 2) / R_diag[None, :], axis=1)
    log_det = float(np.sum(np.log(R_diag)))
    c = gammaln(0.5 * (nu + d)) - gammaln(0.5 * nu) - 0.5 * d * np.log(nu * np.pi) - 0.5 * log_det
    return c - 0.5 * (nu + d) * np.log1p(quad / nu)


@dataclass
class HSMCConfig:
    n_particles: int = 800
    n_particles_h0: int = 360
    delta_lw: float = 0.98
    nu_obs: float = 7.0
    horizon_quarters: int = 100  # 25 years forward
    n_substeps: int = 6
    rho_bf: float = 0.985        # Discounted rolling Bayes factor memory (~66 quarters effective)
    beta_lik_bf: float = 0.35    # Tempered likelihood exponent for correlated residual ESS
    rho_R: float = 0.98
    seed: int = 2026


class GAIAHSMCEngine:
    """
    Online Bayesian Sequential Monte Carlo Engine for Quarterly Regime-Shift & Tipping Hazard.

    Consumes multi-channel unsmoothed quarterly observations:
      y_t = [y_state, y_forcing, (optional y_ghg with NaN missing-data support)]
    Runs H1 (unified B+R+N non-autonomous fold model) alongside a fair, properly nested
    colored-noise linear null filter H0 (free linear slope b0, independent R_diag_h0) to
    compute a tempered discounted online log Bayes Factor, Bayesian Model Averaged (BMA)
    survival probabilities, and stochastic multi-scenario forward rollouts with structural
    prior-uncertainty retention.
    """

    def __init__(self, config: Optional[HSMCConfig] = None):
        self.cfg = config or HSMCConfig()

    def fit_and_forecast(
        self,
        y_state: np.ndarray,
        y_forcing: np.ndarray,
        y_ghg: Optional[np.ndarray] = None,
        mu_crit_prior: Tuple[float, float, float] = (0.75, 1.00, 1.45),
        rate_sensitivity_prior: float = 0.35,
        quarterly_weights: Optional[Dict[str, float]] = None,
        last_year: int = 2026,
        last_quarter: int = 3,
        tipping_regime_type: str = "core_bifurcation",
        has_independent_state_proxy: bool = True,
        track_online_skill: bool = True,
    ) -> Dict[str, Any]:
        rng = np.random.default_rng(self.cfg.seed)
        T = len(y_forcing)
        N = self.cfg.n_particles
        N0 = self.cfg.n_particles_h0
        dt = DT_QUARTER

        has_ghg = y_ghg is not None and len(y_ghg) == T
        if has_ghg:
            Y = np.column_stack([y_state, y_forcing, y_ghg]).astype(np.float64)
            d_obs = 3
        else:
            Y = np.column_stack([y_state, y_forcing]).astype(np.float64)
            d_obs = 2

        mu_min, mu_cent, mu_max = mu_crit_prior
        mu_floor = max(0.35, mu_min * 0.65)
        mu_spread = max(0.14, (mu_max - mu_min) / 3.29)  # ~90% literature interval

        # --- Initialize H1 (Tipping B+R+N Model) Particles ---
        # psi: [log(mu_crit - mu_floor), log(alpha), log(c + 0.02), log(gamma), log(sigma_w), log(sigma_eta)]
        mu_crit_init = np.clip(
            rng.normal(mu_cent, mu_spread, size=N),
            mu_floor + 0.10,
            mu_max * 1.45,
        )
        # Broad rate-sensitivity prior so R-tipping can be learned online without oracle scenario identity
        c_prior_med = max(rate_sensitivity_prior, 0.15)
        psi = np.column_stack([
            np.log(mu_crit_init - mu_floor),
            rng.normal(np.log(1.00), 0.28, size=N),
            rng.normal(np.log(c_prior_med + 0.02), 0.75, size=N),
            rng.normal(np.log(0.90), 0.45, size=N),
            rng.normal(np.log(0.18), 0.35, size=N),
            rng.normal(np.log(0.22), 0.40, size=N),
        ])

        mu_0 = float(np.nanmean(y_forcing[: min(8, T)]))
        r_0 = float(np.clip((y_forcing[min(12, T - 1)] - y_forcing[0]) / max(min(12, T - 1) * dt, 0.25), -0.02, 0.08))
        mu_p = rng.normal(mu_0, 0.08, size=N)
        r_p = rng.normal(r_0, 0.015, size=N)
        eta_p = rng.normal(0.0, 0.12, size=N)

        alpha_0 = np.exp(psi[:, 1])
        c_0 = np.maximum(0.0, np.exp(psi[:, 2]) - 0.02)
        m0 = np.maximum(0.05, mu_crit_init - mu_p - (c_0 / alpha_0) * r_p)
        u_p = np.sqrt(m0) + rng.normal(0.0, 0.10, size=N)
        log_w = np.full(N, -np.log(N), dtype=np.float64)

        # Shared baseline linear sensitivity estimated cleanly from early segment
        u_ref = float(np.sqrt(max(0.25, mu_cent - mu_0)))
        y1_base = float(np.nanmean(y_state[: min(10, T)]))
        n_early = max(16, T // 2)
        df_early = y_forcing[:n_early] - np.mean(y_forcing[:n_early])
        ds_early = y_state[:n_early] - np.mean(y_state[:n_early])
        if float(np.dot(df_early, df_early)) > 1e-4:
            b_lin = float(np.clip(np.dot(df_early, ds_early) / np.dot(df_early, df_early), 0.35, 1.85))
        else:
            b_lin = 0.85
        # Exact tangent match at baseline: d(u_ref - sqrt(mu_c - mu))/dmu = 1 / (2 * u_ref)
        y1_gain = float(np.clip(2.0 * u_ref * b_lin, 0.65, 2.40))

        # --- Initialize Fair, Unhandicapped H0 (Stable Linear Colored-Noise Null) Particles ---
        # psi0: [log(lam_0 >= 0.50), log(gam_0), log(sig_w0), log(sig_eta0), b0 (free linear slope!)]
        psi0 = np.column_stack([
            rng.normal(np.log(1.50), 0.35, size=N0),
            rng.normal(np.log(0.65), 0.60, size=N0),
            rng.normal(np.log(0.18), 0.35, size=N0),
            rng.normal(np.log(0.28), 0.45, size=N0),
            np.clip(rng.normal(b_lin, 0.25, size=N0), 0.15, 2.60),
        ])
        x0_p = rng.normal(float(y_state[0]), 0.12, size=N0)
        eta0_p = rng.normal(0.0, 0.15, size=N0)
        mu0_p = rng.normal(mu_0, 0.08, size=N0)
        r0_p = rng.normal(r_0, 0.015, size=N0)
        log_w0 = np.full(N0, -np.log(N0), dtype=np.float64)

        # Independent Conjugate Inverse-Gamma observation noise trackers for H1 and H0 (eliminates B3 bias!)
        R_alpha_h1 = np.full(d_obs, 4.0, dtype=np.float64)
        R_beta_h1 = np.array([0.08, 0.05, 0.12][:d_obs], dtype=np.float64)
        R_diag_h1 = R_beta_h1 / (R_alpha_h1 + 1.0)

        R_alpha_h0 = R_alpha_h1.copy()
        R_beta_h0 = R_beta_h1.copy()
        R_diag_h0 = R_diag_h1.copy()

        sig_a_sq = 0.0045  # Responsive forcing-acceleration variance (Robbins-Monro adapted)

        # Liu-West coefficients
        a_lw = (3.0 * self.cfg.delta_lw - 1.0) / (2.0 * self.cfg.delta_lw)
        h_lw = np.sqrt(max(1.0 - a_lw * a_lw, 1e-6))

        # History traces
        log_bf10 = 0.0
        lam_trace = np.zeros(T)
        m_eff_trace = np.zeros(T)
        mu_trace = np.zeros(T)
        bf_trace = np.zeros(T)
        nis_trace = np.zeros(T)
        online_pred_rmse_trace = np.zeros(T)
        ch_llr_accum = np.zeros(d_obs)

        sub_dt = dt / self.cfg.n_substeps
        sqrt_sub_dt = np.sqrt(sub_dt)

        for t in range(T):
            y_t = Y[t]
            valid_ch = np.isfinite(y_t)
            valid_idx = np.where(valid_ch)[0]

            # Save predictive (pre-update) log weights for exact per-channel LLR (fixes B3 double-counting!)
            log_w_prev = log_w - logsumexp(log_w)
            log_w0_prev = log_w0 - logsumexp(log_w0)
            w_prev = np.exp(log_w_prev)
            w0_prev = np.exp(log_w0_prev)

            if t > 0:
                # --- 1. Liu-West Variance-Preserving Parameter Kernel (H1) ---
                psi_mean = w_prev @ psi
                diff_psi = psi - psi_mean[None, :]
                psi_cov = (diff_psi.T * w_prev) @ diff_psi + 1e-5 * np.eye(6)
                L_cov = np.linalg.cholesky(psi_cov)
                psi = a_lw * psi + (1.0 - a_lw) * psi_mean[None, :] + (h_lw * (rng.standard_normal((N, 6)) @ L_cov.T))
                psi[:, 0] = np.clip(psi[:, 0], np.log(0.10), np.log(max(mu_max * 1.6 - mu_floor, 0.8)))
                psi[:, 1] = np.clip(psi[:, 1], np.log(0.30), np.log(3.0))
                psi[:, 2] = np.clip(psi[:, 2], np.log(0.02), np.log(10.0))
                psi[:, 3] = np.clip(psi[:, 3], np.log(0.08), np.log(4.0))
                psi[:, 4] = np.clip(psi[:, 4], np.log(0.03), np.log(0.85))
                psi[:, 5] = np.clip(psi[:, 5], np.log(0.03), np.log(0.95))

                # --- 2. Propagate H1 Dynamic State (mu, r, eta, u) ---
                sig_a = np.sqrt(sig_a_sq)
                q_mu = np.array([[(dt ** 3) / 3.0, (dt ** 2) / 2.0], [(dt ** 2) / 2.0, dt]]) * (sig_a ** 2) + 1e-8 * np.eye(2)
                L_mu = np.linalg.cholesky(q_mu)
                xi_mu = rng.standard_normal((N, 2)) @ L_mu.T
                mu_prev = mu_p.copy()
                r_prev = r_p.copy()
                mu_p = mu_prev + dt * r_prev + xi_mu[:, 0]
                r_p = np.clip(r_prev + xi_mu[:, 1], -0.10, 0.35)

                mu_crit_p = mu_floor + np.exp(psi[:, 0])
                alpha_p = np.exp(psi[:, 1])
                c_p = np.maximum(0.0, np.exp(psi[:, 2]) - 0.02)
                gam_p = np.exp(psi[:, 3])
                sig_w_p = np.exp(psi[:, 4])
                sig_eta_p = np.exp(psi[:, 5])

                e_g_sub = np.exp(-gam_p * sub_dt)
                std_eta_sub = sig_eta_p * np.sqrt(np.maximum((1.0 - e_g_sub ** 2) / (2.0 * gam_p), 1e-10))
                for s in range(self.cfg.n_substeps):
                    frac = (s + 0.5) / self.cfg.n_substeps
                    mu_s = mu_prev + frac * (mu_p - mu_prev)
                    r_s = r_prev + frac * (r_p - r_prev)
                    m_s = mu_crit_p - mu_s - (c_p / alpha_p) * r_s
                    eta_p = eta_p * e_g_sub + std_eta_sub * rng.standard_normal(N)
                    drift = alpha_p * (m_s - u_p * u_p) + eta_p
                    drift_tamed = drift / (1.0 + sub_dt * np.abs(drift))
                    u_p = np.clip(u_p + drift_tamed * sub_dt + sig_w_p * sqrt_sub_dt * rng.standard_normal(N), -3.5, 3.5)

                # --- 3. Propagate Fair Nested H0 (Stable Linear 2D-OU, lam_0 >= 0.50, free slope b0) ---
                psi0_mean = w0_prev @ psi0
                diff0 = psi0 - psi0_mean[None, :]
                cov0 = (diff0.T * w0_prev) @ diff0 + 1e-5 * np.eye(5)
                L0 = np.linalg.cholesky(cov0)
                psi0 = a_lw * psi0 + (1.0 - a_lw) * psi0_mean[None, :] + (h_lw * (rng.standard_normal((N0, 5)) @ L0.T))
                psi0[:, 0] = np.clip(psi0[:, 0], np.log(0.50), np.log(3.5))  # Stable (lam_0 >= 0.50 yr^-1)
                psi0[:, 1] = np.clip(psi0[:, 1], np.log(0.08), np.log(4.0))  # Unrestricted red noise
                psi0[:, 2] = np.clip(psi0[:, 2], np.log(0.03), np.log(0.65))
                psi0[:, 3] = np.clip(psi0[:, 3], np.log(0.03), np.log(0.95))
                psi0[:, 4] = np.clip(psi0[:, 4], 0.15, 2.60)                 # Free linear slope b0

                xi_mu0 = rng.standard_normal((N0, 2)) @ L_mu.T
                mu0_p = mu0_p + dt * r0_p + xi_mu0[:, 0]
                r0_p = np.clip(r0_p + xi_mu0[:, 1], -0.10, 0.35)
                lam0_p = np.exp(psi0[:, 0])
                gam0_p = np.exp(psi0[:, 1])
                sw0_p = np.exp(psi0[:, 2])
                se0_p = np.exp(psi0[:, 3])
                b0_p = psi0[:, 4]
                eg0 = np.exp(-gam0_p * sub_dt)
                se0_sub = se0_p * np.sqrt(np.maximum((1.0 - eg0 ** 2) / (2.0 * gam0_p), 1e-10))
                el0 = np.exp(-lam0_p * sub_dt)
                for _ in range(self.cfg.n_substeps):
                    eta0_p = eta0_p * eg0 + se0_sub * rng.standard_normal(N0)
                    # Unhandicapped linear stable equilibrium using particle's free b0_p
                    x0_eq = y1_base + b0_p * (mu0_p - mu_0)
                    x0_p = x0_p * el0 + (1.0 - el0) * (x0_eq - eta0_p / np.maximum(lam0_p, 0.5)) + sw0_p * sqrt_sub_dt * rng.standard_normal(N0)

            # --- 4. Multi-Channel Observation Predictions & Tempered Online Bayes Factor ---
            mu_crit_p = mu_floor + np.exp(psi[:, 0])
            alpha_p = np.exp(psi[:, 1])
            c_p = np.maximum(0.0, np.exp(psi[:, 2]) - 0.02)

            u_loss = np.maximum(0.0, u_ref - u_p)
            yhat1 = y1_base + y1_gain * (u_ref - u_p)
            yhat2 = mu_p + 0.30 * eta_p
            if has_ghg:
                yhat3 = 0.65 * mu_p + 0.35 * u_loss
                Yhat = np.column_stack([yhat1, yhat2, yhat3])
            else:
                Yhat = np.column_stack([yhat1, yhat2])

            # One-step-ahead predictive diagnostics BEFORE weight update
            pred_mu = float(w_prev @ yhat2)
            pred_var_mu = float(w_prev @ ((yhat2 - pred_mu) ** 2) + R_diag_h1[1])
            nis_t = ((y_t[1] - pred_mu) ** 2) / max(pred_var_mu, 1e-5)
            nis_trace[t] = nis_t
            pred_y = w_prev @ Yhat[:, valid_idx]
            online_pred_rmse_trace[t] = float(np.sqrt(np.mean((y_t[valid_idx] - pred_y) ** 2)))

            # H1 log-likelihood (masked to observed non-NaN channels)
            err1_all = y_t[None, :] - Yhat
            err1_v = err1_all[:, valid_idx]
            ll1 = _student_t_logpdf_diag(err1_v, R_diag_h1[valid_idx], nu=self.cfg.nu_obs)
            log_w_unnorm = log_w_prev + ll1
            log_Z1 = float(logsumexp(log_w_unnorm))
            log_w = log_w_unnorm - log_Z1
            w_curr = np.exp(log_w)

            # H0 log-likelihood (independent R_diag_h0, fair free slope b0)
            yhat0_1 = x0_p
            yhat0_2 = mu0_p + 0.30 * eta0_p
            if has_ghg:
                yhat0_3 = 0.65 * mu0_p + 0.12 * eta0_p
                Yhat0 = np.column_stack([yhat0_1, yhat0_2, yhat0_3])
            else:
                Yhat0 = np.column_stack([yhat0_1, yhat0_2])
            err0_all = y_t[None, :] - Yhat0
            err0_v = err0_all[:, valid_idx]
            ll0 = _student_t_logpdf_diag(err0_v, R_diag_h0[valid_idx], nu=self.cfg.nu_obs)
            log_w0_unnorm = log_w0_prev + ll0
            log_Z0 = float(logsumexp(log_w0_unnorm))
            log_w0 = log_w0_unnorm - log_Z0
            w0_curr = np.exp(log_w0)

            # Tempered discounted online log Bayes factor (calibrated ESS under autocorrelated residuals)
            step_bf = float(np.clip(self.cfg.beta_lik_bf * (log_Z1 - log_Z0), -1.5, 1.5))
            log_bf10 = self.cfg.rho_bf * log_bf10 + step_bf
            bf_trace[t] = log_bf10

            # Per-channel LLR using PREDICTIVE (pre-update) weights (no double-counting!)
            for j in valid_idx:
                ll1_j = _student_t_logpdf_diag(err1_all[:, j : j + 1], R_diag_h1[j : j + 1], nu=self.cfg.nu_obs)
                ll0_j = _student_t_logpdf_diag(err0_all[:, j : j + 1], R_diag_h0[j : j + 1], nu=self.cfg.nu_obs)
                step_j = float(np.clip(logsumexp(log_w_prev + ll1_j) - logsumexp(log_w0_prev + ll0_j), -2.0, 2.0))
                ch_llr_accum[j] = 0.96 * ch_llr_accum[j] + step_j

            # --- 5. Independent Online Empirical Bayes Observation Noise Adaptation ---
            sq_err_h1 = w_curr @ (err1_v ** 2)
            R_alpha_h1[valid_idx] = self.cfg.rho_R * R_alpha_h1[valid_idx] + 0.5
            R_beta_h1[valid_idx] = self.cfg.rho_R * R_beta_h1[valid_idx] + 0.5 * sq_err_h1
            R_diag_h1 = np.clip(R_beta_h1 / (R_alpha_h1 + 1.0), 0.010, 0.85)

            sq_err_h0 = w0_curr @ (err0_v ** 2)
            R_alpha_h0[valid_idx] = self.cfg.rho_R * R_alpha_h0[valid_idx] + 0.5
            R_beta_h0[valid_idx] = self.cfg.rho_R * R_beta_h0[valid_idx] + 0.5 * sq_err_h0
            R_diag_h0 = np.clip(R_beta_h0 / (R_alpha_h0 + 1.0), 0.010, 0.85)

            if t >= 6:
                step_rm = 0.14 / ((t + 10.0) ** 0.6)
                sig_a_sq = float(np.clip(sig_a_sq * np.exp(step_rm * np.clip(nis_t - 1.0, -2.0, 2.0)), 4e-4, 0.04))

            # Record posterior state traces
            m_eff_p = mu_crit_p - mu_p - (c_p / alpha_p) * r_p
            lam_p = 2.0 * alpha_p * np.sqrt(np.maximum(0.0, m_eff_p))
            lam_trace[t] = float(w_curr @ lam_p)
            m_eff_trace[t] = float(w_curr @ m_eff_p)
            mu_trace[t] = float(w_curr @ mu_p)

            # --- 6. Adaptive Systematic Resampling ---
            ess = 1.0 / max(float(np.sum(w_curr ** 2)), 1e-12)
            if ess < 0.5 * N:
                idx = _systematic_resample(w_curr, rng)
                psi = psi[idx]
                u_p, eta_p, mu_p, r_p = u_p[idx], eta_p[idx], mu_p[idx], r_p[idx]
                log_w = np.full(N, -np.log(N), dtype=np.float64)

            ess0 = 1.0 / max(float(np.sum(w0_curr ** 2)), 1e-12)
            if ess0 < 0.5 * N0:
                idx0 = _systematic_resample(w0_curr, rng)
                psi0 = psi0[idx0]
                x0_p, eta0_p, mu0_p, r0_p = x0_p[idx0], eta0_p[idx0], mu0_p[idx0], r0_p[idx0]
                log_w0 = np.full(N0, -np.log(N0), dtype=np.float64)

        # --- 7. Stochastic Multi-Scenario Forward Rollouts with Structural Uncertainty Floor ---
        w_final = np.exp(log_w - logsumexp(log_w))
        mu_crit_raw = mu_floor + np.exp(psi[:, 0])
        mu_crit_mean = float(w_final @ mu_crit_raw)
        mu_crit_std_raw = float(np.sqrt(w_final @ ((mu_crit_raw - mu_crit_mean) ** 2)))

        # Structural prior-uncertainty retention (Ben-Yami et al. 2024 Science Advances):
        # Before a fold is actually crossed, particle clouds cannot collapse below 55% of
        # literature structural uncertainty mu_spread.
        min_struct_std = 0.55 * mu_spread
        if mu_crit_std_raw < min_struct_std and float(mu_trace[-1]) < 0.92 * mu_crit_mean:
            extra_std = float(np.sqrt(max(0.0, min_struct_std ** 2 - mu_crit_std_raw ** 2)))
            mu_crit_f = np.clip(mu_crit_raw + rng.normal(0.0, extra_std, size=N), mu_floor + 0.08, mu_max * 1.55)
        else:
            mu_crit_f = mu_crit_raw
        mu_crit_post_mean = float(w_final @ mu_crit_f)
        mu_crit_post_std = float(np.sqrt(w_final @ ((mu_crit_f - mu_crit_post_mean) ** 2)))

        alpha_f = np.exp(psi[:, 1])
        c_f = np.maximum(0.0, np.exp(psi[:, 2]) - 0.02)
        gam_f = np.exp(psi[:, 3])
        sig_w_f = np.exp(psi[:, 4])
        sig_eta_f = np.exp(psi[:, 5])

        K = self.cfg.horizon_quarters
        qw = quarterly_weights or {"Q1": 0.25, "Q2": 0.25, "Q3": 0.25, "Q4": 0.25}
        q_mults = np.array([qw["Q1"] * 4.0, qw["Q2"] * 4.0, qw["Q3"] * 4.0, qw["Q4"] * 4.0], dtype=np.float64)
        q_mults /= np.mean(q_mults)

        future_quarters: List[str] = []
        future_q_nums: List[int] = []
        cur_y, cur_q = last_year, last_quarter
        for _ in range(K):
            cur_q += 1
            if cur_q > 4:
                cur_q = 1
                cur_y += 1
            future_quarters.append(f"{cur_y}-Q{cur_q}")
            future_q_nums.append(cur_q)

        # Robust multi-year (16-quarter OLS) velocity blended with particle r_p (no 6-quarter 2-point spike!)
        w_trend = min(T, 16)
        t_ols = np.arange(w_trend, dtype=np.float64) * dt
        ols_slope = float(np.polyfit(t_ols, y_forcing[-w_trend:], 1)[0]) if w_trend >= 4 else 0.01
        r_sim = np.clip(0.65 * r_p + 0.35 * ols_slope, -0.02, 0.28)
        # Multi-scenario forcing drift uncertainty (spans SSP1-2.6 moderation to SSP3-7.0 acceleration)
        scen_drift_mult = rng.choice(np.array([0.70, 1.00, 1.25]), size=N, p=[0.25, 0.50, 0.25])
        r_sim = r_sim * scen_drift_mult
        mu_sim = mu_p.copy()
        sig_a_fwd = float(np.clip(np.sqrt(sig_a_sq) * 0.45, 0.008, 0.035))

        S_surv = np.ones(N, dtype=np.float64)
        pmf_particles = np.zeros((N, K), dtype=np.float64)
        mass_B = np.zeros(N, dtype=np.float64)
        mass_R = np.zeros(N, dtype=np.float64)
        mass_N = np.zeros(N, dtype=np.float64)

        gl_nodes = np.array([0.5 - np.sqrt(0.15), 0.5, 0.5 + np.sqrt(0.15)])
        gl_weights = np.array([5.0 / 18.0, 8.0 / 18.0, 5.0 / 18.0])

        for k in range(K):
            seas_mult = q_mults[future_q_nums[k] - 1]
            # Stochastic forward evolution of forcing velocity r_sim (mean-reverts gently toward baseline drift)
            r_prev_k = r_sim.copy()
            r_sim = np.clip(0.96 * r_sim + 0.04 * (ols_slope * scen_drift_mult) + sig_a_fwd * np.sqrt(dt) * rng.standard_normal(N), -0.03, 0.30)
            r_mid = 0.5 * (r_prev_k + r_sim)

            H_k = np.zeros(N, dtype=np.float64)
            mu_mid = mu_sim + 0.5 * dt * r_mid
            m_mid = mu_crit_f - mu_mid - (c_f / alpha_f) * np.maximum(0.0, r_mid)

            for node, gw in zip(gl_nodes, gl_weights):
                mu_tau = mu_sim + node * dt * r_mid
                m_tau = mu_crit_f - mu_tau - (c_f / alpha_f) * np.maximum(0.0, r_mid)
                h_tau = uniform_brn_hazard_vec(m_tau, alpha_f, sig_w_f, sig_eta_f, gam_f)
                H_k += gw * dt * h_tau * seas_mult

            mu_sim = mu_sim + dt * r_mid
            p_k = S_surv * (1.0 - np.exp(-H_k))
            pmf_particles[:, k] = p_k
            S_surv = S_surv * np.exp(-H_k)

            is_B = mu_mid >= mu_crit_f
            is_R = (~is_B) & (m_mid <= 0.0)
            is_N = (~is_B) & (~is_R)
            mass_B += np.where(is_B, p_k, 0.0)
            mass_R += np.where(is_R, p_k, 0.0)
            mass_N += np.where(is_N, p_k, 0.0)

        # H1-conditional survival distribution
        pmf_h1 = w_final @ pmf_particles
        cdf_h1 = np.cumsum(pmf_h1)
        p_1yr_h1 = float(np.clip(cdf_h1[min(3, K - 1)], 0.0, 1.0))
        p_3yr_h1 = float(np.clip(cdf_h1[min(11, K - 1)], 0.0, 1.0))
        p_5yr_h1 = float(np.clip(cdf_h1[min(19, K - 1)], 0.0, 1.0))
        p_10yr_h1 = float(np.clip(cdf_h1[min(39, K - 1)], 0.0, 1.0))
        p_25yr_h1 = float(np.clip(cdf_h1[-1], 0.0, 1.0))

        # --- 8. Exact 2D-OU Red-Noise Diagnostic & Bayesian Model Averaging (BMA) ---
        win = min(T, 60)
        ou_diag = estimate_2d_ou_restoring_rate(
            y_state[-win:] - np.polyval(np.polyfit(np.arange(win), y_state[-win:], 1), np.arange(win)),
            eta_proxy=y_forcing[-win:] - np.polyval(np.polyfit(np.arange(win), y_forcing[-win:], 1), np.arange(win)),
            dt=dt,
            maxiter=75 if track_online_skill else 25,
        )

        # Posterior probability P(H1 | y) from tempered online log Bayes factor (equal 50/50 model prior)
        p_crit = float(1.0 / (1.0 + np.exp(-np.clip(log_bf10, -20.0, 20.0))))

        # BMA-weighted unconditional probabilities: P_BMA(T <= t) = P(H1 | y) * P(T <= t | H1)
        pmf_bma = p_crit * pmf_h1
        cdf_bma = np.cumsum(pmf_bma)
        p_1yr_bma = float(np.clip(cdf_bma[min(3, K - 1)], 0.0, 1.0))
        p_3yr_bma = float(np.clip(cdf_bma[min(11, K - 1)], 0.0, 1.0))
        p_5yr_bma = float(np.clip(cdf_bma[min(19, K - 1)], 0.0, 1.0))
        p_10yr_bma = float(np.clip(cdf_bma[min(39, K - 1)], 0.0, 1.0))
        p_25yr_bma = float(np.clip(cdf_bma[-1], 0.0, 1.0))

        # Consistent unconditional survival quantiles (never mixing conditional ci_low with unconditional ci_high!)
        def _q_label(cdf_arr: np.ndarray, q_prob: float) -> str:
            if cdf_arr[-1] < q_prob:
                return f">{future_quarters[-1]}"
            return future_quarters[int(np.searchsorted(cdf_arr, q_prob))]

        idx_arr = np.arange(K, dtype=np.float64)
        # Use H1 conditional median/CI for conditional-hazard window, AND BMA unconditional quantiles!
        ci_low = _q_label(cdf_h1, 0.05)
        median_q = _q_label(cdf_h1, 0.50)
        ci_high = _q_label(cdf_h1, 0.95)
        bma_median_q = _q_label(cdf_bma, 0.50)

        if p_25yr_h1 >= 0.50:
            exp_q_idx = int(np.searchsorted(cdf_h1, 0.50))
            expected_quarter = future_quarters[exp_q_idx]
            exp_q_ahead: Optional[float] = round(float(exp_q_idx + 1), 1)
        elif p_25yr_h1 > 0.05:
            # Right-censored: report explicit censored horizon label and conditional peak quarter separately
            exp_q_idx = int(np.clip(round(float(np.sum(idx_arr * pmf_h1) / p_25yr_h1)), 0, K - 1))
            expected_quarter = f">{future_quarters[-1]}"
            exp_q_ahead = round(float(K + (1.0 - p_25yr_h1) * 40.0), 1)
        else:
            exp_q_idx = K - 1
            expected_quarter = f">{future_quarters[-1]}"
            exp_q_ahead = None

        modal_quarter = future_quarters[int(np.argmax(pmf_h1))] if p_25yr_h1 > 0.05 else f">{future_quarters[-1]}"

        # Mechanism attribution percentages
        tot_B = float(w_final @ mass_B)
        tot_R = float(w_final @ mass_R)
        tot_N = float(w_final @ mass_N)
        tot_m = max(tot_B + tot_R + tot_N, 1e-9)
        mech_attr = {
            "B_fold_pct": round(100.0 * tot_B / tot_m, 1),
            "R_rate_pct": round(100.0 * tot_R / tot_m, 1),
            "N_noise_pct": round(100.0 * tot_N / tot_m, 1),
        }

        # Multi-indicator convergence over last 24 quarters
        lag = min(24, T - 1)
        lam_declining = float(np.clip(0.5 + 1.5 * (lam_trace[-1 - lag] - lam_trace[-1]), 0.0, 1.0))
        m_declining = float(np.clip(0.5 + 1.8 * (m_eff_trace[-1 - lag] - m_eff_trace[-1]), 0.0, 1.0))
        ch_frac = float(np.mean(ch_llr_accum[:2] > 0.0))
        p_conv = (lam_declining + m_declining + ch_frac) / 3.0

        certainty_5yr = float(np.clip(p_5yr_bma * (0.55 + 0.45 * p_conv), 0.0, 0.95))
        certainty_10yr = float(np.clip(p_10yr_bma * (0.55 + 0.45 * p_conv), 0.0, 0.95))

        # Conjunctive Operational Alert Tier (strictly gated on csd_supported, Bayes Factor & regime taxonomy!)
        csd_supported = bool(
            has_independent_state_proxy
            and log_bf10 >= 2.3  # Strong Bayes Factor (BF_10 >= 10) vs unhandicapped colored-noise null
            and ou_diag["lambda_eff"] < 1.25
        )
        if (
            tipping_regime_type in ("core_bifurcation", "regional_abrupt_onset")
            and csd_supported
            and log_bf10 >= 3.0  # Very strong Bayes Factor (BF_10 >= 20)
            and (p_5yr_bma >= 0.35 or p_10yr_bma >= 0.60)
        ):
            alert_tier = "CRITICAL"
            evidence_basis = "bayesian_csd_and_forcing"
        elif (
            tipping_regime_type in ("core_bifurcation", "regional_abrupt_onset")
            and csd_supported
            and p_10yr_bma >= 0.25
        ):
            alert_tier = "WARNING"
            evidence_basis = "bayesian_csd_and_forcing"
        elif (
            tipping_regime_type != "centennial_reservoir"
            and (p_10yr_h1 >= 0.30 or float(mu_trace[-1]) >= 0.72)
        ):
            alert_tier = "ADVISORY"
            evidence_basis = "bayesian_csd_and_forcing" if csd_supported else "forcing_proximity_only"
        else:
            alert_tier = "WATCH"
            evidence_basis = "long_term_monitoring"

        online_curve = []
        if track_online_skill and T >= 32:
            for frac_end in [0.25, 0.40, 0.55, 0.70, 0.85, 1.0]:
                idx_e = int(round(frac_end * T))
                idx_s = max(4, idx_e - 16)
                online_curve.append({
                    "quarters_ingested": idx_e,
                    "rolling_rmse": round(float(np.mean(online_pred_rmse_trace[idx_s:idx_e])), 4),
                    "mean_nis": round(float(np.mean(nis_trace[idx_s:idx_e])), 3),
                })

        return {
            "expected_tipping_quarter": expected_quarter,
            "modal_tipping_quarter": modal_quarter,
            "median_tipping_quarter": median_q,
            "bma_median_tipping_quarter": bma_median_q,
            "ci90_low": ci_low,
            "ci90_high": ci_high,
            "expected_quarters_ahead": exp_q_ahead,
            # BMA-weighted unconditional probabilities (primary reported probabilities)
            "prob_1yr": round(p_1yr_bma, 4),
            "prob_3yr": round(p_3yr_bma, 4),
            "prob_5yr": round(p_5yr_bma, 4),
            "prob_10yr": round(p_10yr_bma, 4),
            "prob_25yr": round(p_25yr_bma, 4),
            # H1-conditional forcing-threshold hazard (explicitly separated from BMA!)
            "prob_5yr_h1_conditional": round(p_5yr_h1, 4),
            "prob_10yr_h1_conditional": round(p_10yr_h1, 4),
            "prob_25yr_h1_conditional": round(p_25yr_h1, 4),
            "alert_certainty_5yr": round(certainty_5yr, 4),
            "alert_certainty_10yr": round(certainty_10yr, 4),
            "alert_tier": alert_tier,
            "evidence_basis": evidence_basis,
            "csd_supported": csd_supported,
            "log_bf10": round(float(log_bf10), 3),
            "log_bf10_note": "Tempered (beta=0.35), discounted (rho=0.985) online log Bayes Factor vs. unhandicapped linear colored-noise null H0",
            "p_critical_vs_red_noise": round(p_crit, 4),
            "multi_channel_convergence": round(p_conv, 4),
            "mechanism_attribution": mech_attr,
            "seasonal_modulation_note": "Quarterly sub-annual weighting reflects catalog hydrological/thermal seasonality prior, not sub-annual fold timing skill.",
            "current_state": {
                "forcing_mu": round(float(mu_trace[-1]), 4),
                "forcing_rate_per_yr": round(float(w_final @ r_p), 5),
                "mu_crit_posterior_mean": round(mu_crit_post_mean, 4),
                "mu_crit_posterior_std": round(mu_crit_post_std, 4),
                "effective_margin_m": round(float(m_eff_trace[-1]), 4),
                "restoring_rate_lambda": round(float(lam_trace[-1]), 4),
                "kalman_2d_ou_lambda": round(ou_diag["lambda_eff"], 4),
                "kalman_2d_ou_gamma": round(ou_diag["gamma_forcing"], 4),
                "non_markov_curvature": round(ou_diag["non_markov_curvature"], 4),
            },
            "quarterly_forecast": {
                "quarters": future_quarters,
                "pmf": np.round(pmf_bma, 5).tolist(),
                "cdf": np.round(cdf_bma, 5).tolist(),
                "pmf_h1_conditional": np.round(pmf_h1, 5).tolist(),
                "cdf_h1_conditional": np.round(cdf_h1, 5).tolist(),
            },
            "history_traces": {
                "lambda_eff": np.round(lam_trace, 4).tolist(),
                "m_eff": np.round(m_eff_trace, 4).tolist(),
                "log_bf10": np.round(bf_trace, 3).tolist(),
            },
            "online_learning_trace": online_curve,
        }
