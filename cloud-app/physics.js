/**
 * Real-Time IPCC AR6 Radiative Forcing, FaIR v2.1 Multi-Gas Chemistry,
 * Exact Matrix-Exponential 3-Layer Ocean-Atmosphere EBM &
 * Singularity-Free S^2 3D Spherical Lagrangian Dispersion Engine (Node.js).
 *
 * Maintains exact physical & numerical parity with backend/engine/atmosphere.py
 * and backend/engine/dispersion.py.
 */

const C0_PPM = 278.3;
const M0_PPB = 729.2;
const N0_PPB = 270.1; // IPCC AR6 WG1 Table 7.5
const K_C = 2.124;
const C_TO_CO2 = 44.0095 / 12.011;
const K_CH4 = 2.750;
const K_N2O = 7.526;
const MU_C_OVER_CH4 = 12.011 / 16.0425;
const ETA_OX_CH4_TO_CO2 = 0.75;

const CO2_A = [0.2173, 0.2240, 0.2824, 0.2763];
const CO2_TAU0 = [Infinity, 394.4, 36.54, 4.304];

// Exact matrix-exponential propagator for 3-layer EBM at dt = 0.25 yr (matches scipy.linalg.expm)
const EBM_PHI = [
  [0.8187899094065236, 0.1097560533331051, 0.001085165231242328],
  [0.02894815906660647, 0.9513940783051273, 0.018485479902879878],
  [0.000030167307482494233, 0.0019484036788279184, 0.9980206314811216],
];
const EBM_GAMMA = [0.05367572237157049, 0.0008941897218812383, 6.083391059350267e-7];
export const ARCTIC_AMP_FACTOR = 3.2302696405676046; // Exact area-weighted >66.5N mean of spatial pattern

const _G1 = (() => {
  let s = 0;
  for (let i = 1; i < 4; i++) {
    const t = CO2_TAU0[i];
    s += CO2_A[i] * t * (1 - (1 + 100 / t) * Math.exp(-100 / t));
  }
  return s;
})();
const _IIRF_ALPHA1 = (() => {
  let s = 100 * CO2_A[0];
  for (let i = 1; i < 4; i++) {
    const t = CO2_TAU0[i];
    s += CO2_A[i] * t * (1 - Math.exp(-100 / t));
  }
  return s;
})();
const _LN_G0 = -_IIRF_ALPHA1 / _G1;

export function erfCO2(C, N) {
  const a1 = -2.4785e-7, b1 = 7.5906e-4, c1 = -2.1492e-3, d1 = 5.2488;
  const cMax = C0_PPM - b1 / (2 * a1);
  const c = Math.max(C, 50);
  const n = Math.max(N, 1);
  let alphaP = d1;
  if (c > cMax) alphaP = d1 - (b1 * b1) / (4 * a1);
  else if (c > C0_PPM) {
    const dc = c - C0_PPM;
    alphaP = d1 + a1 * dc * dc + b1 * dc;
  }
  return 1.05 * (alphaP + c1 * Math.sqrt(n)) * Math.log(c / C0_PPM);
}

export function erfCH4(M, N) {
  const a3 = -8.9603e-5, b3 = -1.2462e-4, d3 = 0.045194;
  const m = Math.max(M, 50);
  const n = Math.max(N, 1);
  const dir = 0.86 * (a3 * Math.sqrt(m) + b3 * Math.sqrt(n) + d3) * (Math.sqrt(m) - Math.sqrt(M0_PPB));
  const dM = m - M0_PPB;
  const o3 = 1.58e-4 * dM;
  const h2o = 4.4e-5 * dM;
  return dir + o3 + h2o;
}

export function erfN2O(C, M, N) {
  const a2 = -3.4197e-4, b2 = 2.5455e-4, c2 = -2.4357e-4, d2 = 0.12173;
  const sarf =
    (a2 * Math.sqrt(Math.max(C, 50)) + b2 * Math.sqrt(Math.max(N, 50)) + c2 * Math.sqrt(Math.max(M, 50)) + d2) *
    (Math.sqrt(Math.max(N, 50)) - Math.sqrt(N0_PPB));
  return 1.07 * sarf;
}

function solveAlpha(iirfTarget) {
  const target = Math.max(100 * CO2_A[0] + 0.5, Math.min(97.0, iirfTarget));
  let u = Math.max(Math.log(1e-3), Math.min(Math.log(1e3), _LN_G0 + target / _G1));
  for (let it = 0; it < 6; it++) {
    const a = Math.exp(u);
    let f = 100 * CO2_A[0];
    let df = 0;
    for (let i = 1; i < 4; i++) {
      const tau = a * CO2_TAU0[i];
      const x = 100 / tau;
      const ex = Math.exp(-x);
      f += CO2_A[i] * tau * (1 - ex);
      df += CO2_A[i] * tau * (1 - (1 + x) * ex);
    }
    const err = f - target;
    if (Math.abs(err) < 1e-11 || df < 1e-12) break;
    u = Math.max(Math.log(1e-3), Math.min(Math.log(1e3), u - err / df));
  }
  return Math.exp(u);
}

function ch4Tau(M, dT) {
  const tauOH = 11.2 * Math.pow(Math.max(M, 100) / 1866.3, 0.31) * Math.exp(-0.032 * (dT - 1.1));
  const invChem = 1 / tauOH + 1 / 120 + 1 / 200;
  return { tauTot: 1 / (invChem + 1 / 150), tauChem: 1 / invChem };
}

function stepEBM(T, F) {
  return [
    EBM_PHI[0][0] * T[0] + EBM_PHI[0][1] * T[1] + EBM_PHI[0][2] * T[2] + EBM_GAMMA[0] * F,
    EBM_PHI[1][0] * T[0] + EBM_PHI[1][1] * T[1] + EBM_PHI[1][2] * T[2] + EBM_GAMMA[1] * F,
    EBM_PHI[2][0] * T[0] + EBM_PHI[2][1] * T[1] + EBM_PHI[2][2] * T[2] + EBM_GAMMA[2] * F,
  ];
}

export function simulateClimateImpact({
  baseCO2 = 427.0,
  baseCH4 = 1938.0,
  baseN2O = 338.2,
  baseDT = 1.42,
  co2GtYr = 0.72,
  ch4MtYr = 16.0,
  n2oMtYr = 0.03,
  ancientCH4 = true,
  tauRiseYr = 12.0,
  tauDecayYr = 120.0,
  years = 50,
}) {
  const dt = 0.25;
  const nSteps = years * 4;
  const dCGtC = Math.max(0, (baseCO2 - C0_PPM) * K_C);
  const initPools = () => [dCGtC * 0.497, dCGtC * 0.363, dCGtC * 0.120, dCGtC * 0.020];
  const initState = () => ({
    pools: initPools(),
    cumEm: dCGtC * 2.30,
    ch4: baseCH4,
    ch4New: 0,
    n2o: baseN2O,
    T: [baseDT, baseDT * 0.670, baseDT * 0.178],
  });

  // Precompute normalized release shape matching pipeline.py _build_release_profile
  const shapes = new Float64Array(nSteps);
  let maxShape = 1e-6;
  for (let k = 0; k < nSteps; k++) {
    const tYr = k * dt;
    const s = (1 - Math.exp(-tYr / Math.max(tauRiseYr, 0.5))) * Math.exp(-Math.max(0, tYr - tauRiseYr) / Math.max(tauDecayYr, 5.0));
    shapes[k] = s;
    if (s > maxShape) maxShape = s;
  }
  for (let k = 0; k < nSteps; k++) shapes[k] /= maxShape;

  const sBase = initState();
  const sTip = initState();
  const horizons_yr = [];
  const delta_co2_ppm = [];
  const delta_ch4_ppb = [];
  const delta_n2o_ppb = [];
  const delta_erf_Wm2 = [];
  const delta_T_global_C = [];
  const delta_T_arctic_C = [];

  const advance = (st, eC, eM, eN, eMNew, fOther) => {
    const dTCurr = st.T[0];
    // 2-step predictor-corrector for CH4 OH self-feedback (exact parity with atmosphere.py)
    const { tauTot: tau0 } = ch4Tau(st.ch4, dTCurr);
    const eMTot = 271.0 + eM;
    const d0 = Math.exp(-dt / tau0);
    const mPred = st.ch4 * d0 + ((eMTot * tau0) / K_CH4) * (1 - d0);
    const mMid = 0.5 * (st.ch4 + mPred);

    const { tauTot: tauM } = ch4Tau(mMid, dTCurr);
    const dm = Math.exp(-dt / tauM);
    st.ch4 = st.ch4 * dm + ((eMTot * tauM) / K_CH4) * (1 - dm);

    const prevNew = st.ch4New;
    st.ch4New = prevNew * dm + ((eMNew * tauM) / K_CH4) * (1 - dm);
    const dMLossMt = eMNew * dt - K_CH4 * (st.ch4New - prevNew);
    const eCFromM = ETA_OX_CH4_TO_CO2 * MU_C_OVER_CH4 * (dMLossMt / dt) * 1e-3;

    const tauN = 116.0 * Math.pow(Math.max(st.n2o, 50) / 332.1, -0.064);
    const dn = Math.exp(-dt / tauN);
    st.n2o = st.n2o * dn + (((17.48 + eN) * tauN) / K_N2O) * (1 - dn);

    const eCGtC = eC / C_TO_CO2 + eCFromM;
    const atmC = st.pools[0] + st.pools[1] + st.pools[2] + st.pools[3];
    const accC = Math.max(0, st.cumEm - atmC);
    const alpha = solveAlpha(33.9 + 0.0188 * accC + 2.75 * dTCurr + 0.0055 * atmC);
    st.pools[0] += CO2_A[0] * eCGtC * dt;
    for (let i = 1; i < 4; i++) {
      const ti = alpha * CO2_TAU0[i];
      const phi = Math.exp(-dt / ti);
      st.pools[i] = st.pools[i] * phi + CO2_A[i] * eCGtC * ti * (1 - phi);
    }
    st.cumEm += eCGtC * dt;

    const co2ppm = C0_PPM + (st.pools[0] + st.pools[1] + st.pools[2] + st.pools[3]) / K_C;
    const F = erfCO2(co2ppm, st.n2o) + erfCH4(st.ch4, st.n2o) + erfN2O(co2ppm, st.ch4, st.n2o) + fOther;
    st.T = stepEBM(st.T, F);
    return { co2ppm, ch4: st.ch4, n2o: st.n2o, F, dT: st.T[0] };
  };

  for (let k = 0; k < nSteps; k++) {
    const tYr = k * dt;
    const shape = shapes[k];
    const scale = Math.max(0.35, 1 - 0.010 * tYr);
    const eC0 = 38.0 * scale;
    const eM0 = 365.0 * Math.max(0.65, 1 - 0.005 * tYr);
    const eN0 = 11.2;
    const fOther = -0.45 * Math.max(0.2, 1 - 0.018 * tYr);

    const rb = advance(sBase, eC0, eM0, eN0, 0, fOther);
    const tipM = ch4MtYr * shape;
    const rt = advance(
      sTip,
      eC0 + co2GtYr * shape,
      eM0 + tipM,
      eN0 + n2oMtYr * shape,
      ancientCH4 ? Math.max(0, tipM) : 0,
      fOther
    );

    if (k % 4 === 3) {
      horizons_yr.push(Math.floor(k / 4) + 1);
      delta_co2_ppm.push(Number((rt.co2ppm - rb.co2ppm).toFixed(3)));
      delta_ch4_ppb.push(Number((rt.ch4 - rb.ch4).toFixed(2)));
      delta_n2o_ppb.push(Number((rt.n2o - rb.n2o).toFixed(3)));
      delta_erf_Wm2.push(Number((rt.F - rb.F).toFixed(4)));
      const dT = rt.dT - rb.dT;
      delta_T_global_C.push(Number(dT.toFixed(4)));
      delta_T_arctic_C.push(Number((dT * ARCTIC_AMP_FACTOR).toFixed(4)));
    }
  }

  return {
    horizons_yr,
    delta_co2_ppm,
    delta_ch4_ppb,
    delta_n2o_ppb,
    delta_erf_Wm2,
    delta_T_global_C,
    delta_T_arctic_C,
    summary: {
      dT_5yr_C: delta_T_global_C[4] ?? 0,
      dT_10yr_C: delta_T_global_C[9] ?? 0,
      dT_25yr_C: delta_T_global_C[24] ?? 0,
      dT_50yr_C: delta_T_global_C[delta_T_global_C.length - 1] ?? 0,
      dT_arctic_25yr_C: delta_T_arctic_C[24] ?? 0,
      peak_dERF_Wm2: Math.max(...delta_erf_Wm2),
    },
  };
}

// ---------------------------------------------------------------------------
// Singularity-Free S^2 3D Spherical Lagrangian Dispersion Simulator (Node.js)
// Exact parity with backend/engine/dispersion.py
// ---------------------------------------------------------------------------

const R_EARTH = 6.371e6;
const H_SCALE = 8000.0;
const RHO_0 = 1.225;
const M_AIR_DRY = 5.1352e18;
const SIGMA_AIR = M_AIR_DRY / (4 * Math.PI * R_EARTH * R_EARTH);
const MU_AIR = 28.970;
const Z_TOP = 25000.0;
const TAU_IH_YR = 1.10;
const SEC_PER_YEAR = 365.25 * 86400.0;
const DEG2RAD = Math.PI / 180.0;
const RAD2DEG = 180.0 / Math.PI;

const GAS_SPECS = {
  CO2: { mu: 44.0095, unit: 'ppm', mult: 1e6, tauYr: 150.0 },
  CH4: { mu: 16.0425, unit: 'ppb', mult: 1e9, tauYr: 9.15 },
  N2O: { mu: 44.0128, unit: 'ppb', mult: 1e9, tauYr: 116.0 },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGaussianRng(seed) {
  const u = mulberry32(seed);
  let spare = null;
  return {
    uniform: u,
    normal() {
      if (spare !== null) {
        const v = spare;
        spare = null;
        return v;
      }
      const u1 = Math.max(1e-12, u());
      const u2 = u();
      const mag = Math.sqrt(-2.0 * Math.log(u1));
      spare = mag * Math.sin(2.0 * Math.PI * u2);
      return mag * Math.cos(2.0 * Math.PI * u2);
    },
  };
}

function erfApprox(x) {
  const sgn = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-ax * ax);
  return sgn * y;
}

function itczLatDeg(tYrFrac) {
  return 6.0 * Math.sin(2.0 * Math.PI * (tYrFrac - 0.25));
}

function verticalDiffusivity(zM, latDeg, phiItcz) {
  const phi = latDeg * DEG2RAD;
  const cp = Math.cos(phi);
  const zTrop = 8500.0 + 8000.0 * cp * cp;
  const dlatItcz = latDeg - phiItcz;
  const thPbl = Math.tanh((zM - 1500.0) / 300.0);
  const sPbl = 0.5 * (1.0 + thPbl);
  const dsPbl = (0.5 * (1.0 - thPbl * thPbl)) / 300.0;
  const thTrop = Math.tanh((zM - zTrop) / 1000.0);
  const sTrop = 0.5 * (1.0 + thTrop);
  const dsTrop = (0.5 * (1.0 - thTrop * thTrop)) / 1000.0;
  const kFt = 5.0 + 10.0 * Math.exp(-(dlatItcz * dlatItcz) / 128.0);
  const kPbl = 25.0;
  const kStrat = 0.25;
  const Kv = kPbl * (1.0 - sPbl) + kFt * sPbl * (1.0 - sTrop) + kStrat * sTrop;
  const dKv = -kPbl * dsPbl + kFt * (dsPbl * (1.0 - sTrop) - sPbl * dsTrop) + kStrat * dsTrop;
  return { Kv, dKv };
}

function windAndDiffusivity(latDeg, lonDeg, zM, tSec, tYrFrac) {
  const phiItcz = itczLatDeg(tYrFrac);
  const phiIRad = phiItcz * DEG2RAD;
  const phi = latDeg * DEG2RAD;
  const lam = lonDeg * DEG2RAD;
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const zTrop = 8500.0 + 8000.0 * cp * cp;
  const dzTropDphi = -16000.0 * cp * sp;
  const rho = RHO_0 * Math.exp(-zM / H_SCALE);

  const uTrade = Math.abs(latDeg) < 30.0
    ? -9.5 * Math.pow(Math.cos((Math.PI * latDeg) / 60.0), 2) * Math.exp(-zM / 4500.0)
    : 0.0;
  const cosSeason = Math.cos(2.0 * Math.PI * tYrFrac);
  const phiJetNh = 38.0 - 7.0 * cosSeason;
  const phiJetSh = 38.0 + 7.0 * cosSeason;
  const dzJet = -Math.pow(zM - 10500.0, 2) / (2.0 * 3500.0 * 3500.0);
  const uJetNh = (30.0 + 9.0 * cosSeason) * Math.exp(-Math.pow(latDeg - phiJetNh, 2) / 242.0 + dzJet);
  const uJetSh = (34.0 - 7.0 * cosSeason) * Math.exp(-Math.pow(latDeg + phiJetSh, 2) / 242.0 + dzJet);
  const uMid = 8.5 * (Math.exp(-Math.pow(latDeg - 48.0, 2) / 200.0) + Math.exp(-Math.pow(latDeg + 50.0, 2) / 200.0)) * Math.exp(-zM / 7000.0);
  const uPol = -4.5 * (Math.exp(-Math.pow(latDeg - 76.0, 2) / 128.0) + Math.exp(-Math.pow(latDeg + 76.0, 2) / 128.0)) * Math.exp(-zM / 5000.0);
  const uZonal = uTrade + uJetNh + uJetSh + uMid + uPol;

  // C^infinity anelastic overturning streamfunction (exact parity with dispersion.py)
  const xi = phi - phiIRad * cp;
  const dxiDphi = 1.0 + phiIRad * sp;
  const ACell = 5.5e3;
  const cXi = Math.cos(xi);
  const sXi = Math.sin(xi);
  const envXi = 0.28 + 0.72 * cXi * cXi;
  const denvDxi = -1.44 * cXi * sXi;
  const s6 = Math.sin(6.0 * xi);
  const c6 = Math.cos(6.0 * xi);
  const gPhi = ACell * s6 * envXi;
  const dgDphi = ACell * (6.0 * c6 * envXi + s6 * denvDxi) * dxiDphi;
  const phiClip = Math.max(-1.55, Math.min(1.55, phi));
  const dpsiLatOverCos = dgDphi - Math.tan(phiClip) * gPhi;

  let vCell = 0.0;
  let wCell = 0.0;
  if (zM >= 0.0 && zM <= zTrop) {
    const argZ = (Math.PI * zM) / zTrop;
    const eZh = Math.exp(-zM / (2.0 * H_SCALE));
    const sinZ = Math.sin(argZ);
    const cosZ = Math.cos(argZ);
    const ZVert = sinZ * eZh;
    const dZdz = ((Math.PI / zTrop) * cosZ - (0.5 / H_SCALE) * sinZ) * eZh;
    const dZdphi = -cosZ * eZh * ((Math.PI * zM) / (zTrop * zTrop)) * dzTropDphi;
    vCell = -(gPhi * dZdz) / rho;
    wCell = (dpsiLatOverCos * ZVert + gPhi * dZdphi) / (rho * R_EARTH);
  }

  // Strictly non-divergent Rossby waves from streamfunction psi_R
  const omegaBase = 6.0 / (R_EARTH * Math.cos(45.0 * DEG2RAD));
  const AR = 14.0;
  const Fz = Math.exp(-Math.pow(zM - 9000.0, 2) / (2.0 * 4500.0 * 4500.0));
  const ph4 = 4.0 * lam - 4.0 * omegaBase * tSec + 0.4;
  const ph5 = 5.0 * lam - 5.0 * omegaBase * tSec + 1.9;
  const Wwave = 0.25 * Math.sin(ph4) + (0.7 / 5.0) * Math.sin(ph5);
  const dWdlam = Math.cos(ph4) + 0.7 * Math.cos(ph5);
  const dMdphi = cp * cp * sp * (2.0 * cp * cp - 3.0 * sp * sp);
  const uRossby = -AR * Fz * dMdphi * Wwave;
  const vRossby = AR * Fz * (cp * cp * sp * sp) * dWdlam;

  const dlatItcz = latDeg - phiItcz;
  const gItcz = Math.exp(-(dlatItcz * dlatItcz) / 98.0);
  const s2p = Math.sin(2.0 * phi);
  const Kh = 1.5e6 * s2p * s2p + 4.0e5 * (1.0 - 0.72 * gItcz);
  const dKhDphi = 1.5e6 * 2.0 * Math.sin(4.0 * phi) + 4.0e5 * 0.72 * gItcz * (dlatItcz / 49.0) * RAD2DEG;
  const { Kv, dKv } = verticalDiffusivity(zM, latDeg, phiItcz);

  return { u: uZonal + uRossby, v: vCell + vRossby, w: wCell, Kh, dKhDphi, Kv, dKv };
}

export function simulateSphericalDispersion({
  sourceLat = 68.5,
  sourceLon = 145.0,
  gas = 'CH4',
  releaseMassKg = 14.4e9,
  startQuarter = 3,
  nPuffs = 120,
  gridNlat = 18,
  gridNlon = 36,
  seed = 5026,
}) {
  const spec = GAS_SPECS[gas] || GAS_SPECS.CH4;
  const muGas = spec.mu;
  const mult = spec.mult;
  const tauSec = spec.tauYr * SEC_PER_YEAR;
  const startYrFrac = ({ 1: 0.05, 2: 0.30, 3: 0.55, 4: 0.80 }[startQuarter] ?? 0.55);

  const rng = makeGaussianRng(seed);
  const dtSec = 6.0 * 3600.0;
  const nZSub = 36; // 600 s vertical substeps -> well-mixed across PBL top
  const dtZ = dtSec / nZSub;
  const sqrtDtZ = Math.sqrt(dtZ);
  const totalDays = 365;
  const releaseDays = 91.31;
  const nSteps = Math.round((totalDays * 86400.0) / dtSec);
  const fTurb = 0.65;
  const tauIhSec = TAU_IH_YR * SEC_PER_YEAR;
  const snapDays = [3, 7, 14, 30, 60, 120, 180, 365];
  const snapStepMap = new Map(snapDays.map((d) => [Math.round((d * 86400.0) / dtSec), d]));

  const phi0 = sourceLat * DEG2RAD;
  const lam0 = sourceLon * DEG2RAD;
  const r0 = [Math.cos(phi0) * Math.cos(lam0), Math.cos(phi0) * Math.sin(lam0), Math.sin(phi0)];

  const rx = new Float64Array(nPuffs);
  const ry = new Float64Array(nPuffs);
  const rz = new Float64Array(nPuffs);
  const zp = new Float64Array(nPuffs);
  const sh = new Float64Array(nPuffs);
  const sz = new Float64Array(nPuffs);
  const mp = new Float64Array(nPuffs);
  const spawnStep = new Int32Array(nPuffs);
  const active = new Uint8Array(nPuffs);
  const retired = new Uint8Array(nPuffs);

  for (let i = 0; i < nPuffs; i++) {
    rx[i] = r0[0];
    ry[i] = r0[1];
    rz[i] = r0[2];
    zp[i] = 600.0;
    sh[i] = 110e3;
    sz[i] = 500.0;
    mp[i] = releaseMassKg / nPuffs;
    spawnStep[i] = Math.floor((i / Math.max(nPuffs, 1)) * ((releaseDays * 86400.0) / dtSec));
  }

  // Evaluation spherical grid & exact cell solid-angle areas
  const lats = Array.from({ length: gridNlat }, (_, i) => -90 + ((i + 0.5) * 180) / gridNlat);
  const lons = Array.from({ length: gridNlon }, (_, j) => -180 + ((j + 0.5) * 360) / gridNlon);
  const G = gridNlat * gridNlon;
  const gRx = new Float64Array(G);
  const gRy = new Float64Array(G);
  const gRz = new Float64Array(G);
  const gLat = new Float64Array(G);
  const cellAreas = new Float64Array(G);
  const dLat = 180.0 / gridNlat;
  const dLonRad = (360.0 / gridNlon) * DEG2RAD;
  let totalArea = 0.0;
  for (let i = 0; i < gridNlat; i++) {
    const lat = lats[i];
    const phi = lat * DEG2RAD;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    const dSin = Math.sin(Math.min(90, lat + 0.5 * dLat) * DEG2RAD) - Math.sin(Math.max(-90, lat - 0.5 * dLat) * DEG2RAD);
    const area = R_EARTH * R_EARTH * dSin * dLonRad;
    for (let j = 0; j < gridNlon; j++) {
      const idx = i * gridNlon + j;
      const lam = lons[j] * DEG2RAD;
      gRx[idx] = cp * Math.cos(lam);
      gRy[idx] = cp * Math.sin(lam);
      gRz[idx] = sp;
      gLat[idx] = lat;
      cellAreas[idx] = area;
      totalArea += area;
    }
  }
  const minSigmaGrid = 0.75 * R_EARTH * (dLat * DEG2RAD);

  let Bnh = 0.0;
  let Bsh = 0.0;
  const decayStep = Math.exp(-dtSec / tauSec);
  const ihDecay = Math.exp(-dtSec / tauIhSec);
  const scaleFactor = (mult / SIGMA_AIR) * (MU_AIR / muGas);
  const snapshots = [];

  for (let stepIdx = 1; stepIdx <= nSteps; stepIdx++) {
    const tSec = stepIdx * dtSec;
    const tYrFrac = (startYrFrac + tSec / SEC_PER_YEAR) % 1.0;
    const tYrPrev = (startYrFrac + (tSec - dtSec) / SEC_PER_YEAR) % 1.0;
    const tYrMid = (startYrFrac + (tSec - 0.5 * dtSec) / SEC_PER_YEAR) % 1.0;
    const phiItcz = itczLatDeg(tYrFrac);

    for (let i = 0; i < nPuffs; i++) {
      if (!active[i] && !retired[i] && spawnStep[i] <= stepIdx) {
        active[i] = 1;
        zp[i] = 250.0 + rng.uniform() * 1150.0;
      }
      if (!active[i]) continue;

      const latA = Math.asin(Math.max(-1, Math.min(1, rz[i]))) * RAD2DEG;
      const lonA = Math.atan2(ry[i], rx[i]) * RAD2DEG;
      const w1 = windAndDiffusivity(latA, lonA, zp[i], tSec - dtSec, tYrPrev);

      const phiA = latA * DEG2RAD;
      const lamA = lonA * DEG2RAD;
      const sL = Math.sin(lamA), cL = Math.cos(lamA), sP = Math.sin(phiA), cP = Math.cos(phiA);
      const eLx = -sL, eLy = cL;
      const ePx = -sP * cL, ePy = -sP * sL, ePz = cP;

      const hdt = 0.5 * dtSec;
      let mx = rx[i] + (hdt * (w1.u * eLx + w1.v * ePx)) / R_EARTH;
      let my = ry[i] + (hdt * (w1.u * eLy + w1.v * ePy)) / R_EARTH;
      let mz = rz[i] + (hdt * (w1.v * ePz)) / R_EARTH;
      const mn = Math.hypot(mx, my, mz);
      mx /= mn; my /= mn; mz /= mn;
      const zMid = Math.max(0, Math.min(Z_TOP, zp[i] + hdt * w1.w));

      const latM = Math.asin(Math.max(-1, Math.min(1, mz))) * RAD2DEG;
      const lonM = Math.atan2(my, mx) * RAD2DEG;
      const w2 = windAndDiffusivity(latM, lonM, zMid, tSec - hdt, tYrMid);

      const phiM = latM * DEG2RAD;
      const lamM = lonM * DEG2RAD;
      const sLm = Math.sin(lamM), cLm = Math.cos(lamM), sPm = Math.sin(phiM), cPm = Math.cos(phiM);
      const eLmx = -sLm, eLmy = cLm;
      const ePmx = -sPm * cLm, ePmy = -sPm * sLm, ePmz = cPm;

      const stdH = Math.sqrt(2.0 * fTurb * w2.Kh * dtSec);
      const dispU = w2.u * dtSec + stdH * rng.normal();
      const dispV = (w2.v + (fTurb / R_EARTH) * w2.dKhDphi) * dtSec + stdH * rng.normal();

      let nx = rx[i] + (dispU * eLmx + dispV * ePmx) / R_EARTH;
      let ny = ry[i] + (dispU * eLmy + dispV * ePmy) / R_EARTH;
      let nz = rz[i] + (dispV * ePmz) / R_EARTH;
      const nn = Math.hypot(nx, ny, nz);
      rx[i] = nx / nn; ry[i] = ny / nn; rz[i] = nz / nn;

      // Sub-stepped Thomson well-mixed vertical SDE
      let zCur = zp[i];
      for (let s = 0; s < nZSub; s++) {
        const { Kv, dKv } = verticalDiffusivity(zCur, latM, phiItcz);
        const driftZ = w2.w + fTurb * (dKv - Kv / H_SCALE);
        zCur = zCur + driftZ * dtZ + Math.sqrt(2.0 * fTurb * Kv) * sqrtDtZ * rng.normal();
        if (zCur < 0) zCur = -zCur;
        if (zCur > Z_TOP) zCur = 2.0 * Z_TOP - zCur;
        zCur = Math.max(0, Math.min(Z_TOP, zCur));
      }
      zp[i] = zCur;
      sh[i] = Math.sqrt(sh[i] * sh[i] + 2.0 * (1.0 - fTurb) * w2.Kh * dtSec);
      sz[i] = Math.min(H_SCALE, Math.sqrt(sz[i] * sz[i] + 2.0 * (1.0 - fTurb) * w2.Kv * dtSec));
      mp[i] *= decayStep;

      if (sh[i] > 4.5e6) {
        const latRet = Math.asin(Math.max(-1, Math.min(1, rz[i]))) * RAD2DEG;
        const angStdDeg = Math.max(1.0, (sh[i] / R_EARTH) * RAD2DEG);
        const fNh = 0.5 * (1.0 + erfApprox((latRet - phiItcz) / (Math.SQRT2 * angStdDeg)));
        Bnh += mp[i] * fNh;
        Bsh += mp[i] * (1.0 - fNh);
        active[i] = 0;
        retired[i] = 1;
      }
    }

    if (Bnh > 0 || Bsh > 0) {
      const meanB = 0.5 * (Bnh + Bsh);
      const diffB = 0.5 * (Bnh - Bsh) * ihDecay;
      Bnh = (meanB + diffB) * decayStep;
      Bsh = (meanB - diffB) * decayStep;
    }

    if (snapStepMap.has(stepIdx)) {
      const day = snapStepMap.get(stepIdx);
      const colGrid = new Float64Array(G);
      const sfcGrid = new Float64Array(G);
      const puffsOut = [];
      let mRem = 0.0;
      let mNh = 0.0;

      for (let i = 0; i < nPuffs; i++) {
        if (!active[i]) continue;
        const latP = Math.asin(Math.max(-1, Math.min(1, rz[i]))) * RAD2DEG;
        const lonP = Math.atan2(ry[i], rx[i]) * RAD2DEG;
        mRem += mp[i];
        if (latP >= 0) mNh += mp[i];
        puffsOut.push([
          Number(latP.toFixed(2)),
          Number(lonP.toFixed(2)),
          Number((zp[i] / 1000.0).toFixed(2)),
          Number((sh[i] / 1000.0).toFixed(1)),
        ]);

        // Solid-angle normalized VMF kernel for puff i
        const shEff = Math.max(sh[i], minSigmaGrid);
        const kappa = (R_EARTH * R_EARTH) / Math.max(shEff * shEff, 1e6);
        const ker = new Float64Array(G);
        let integral = 0.0;
        for (let g = 0; g < G; g++) {
          const dot = Math.max(-1, Math.min(1, gRx[g] * rx[i] + gRy[g] * ry[i] + gRz[g] * rz[i]));
          const val = Math.exp(-kappa * (1.0 - dot));
          ker[g] = val;
          integral += val * cellAreas[g];
        }
        const invInt = 1.0 / Math.max(integral, 1e-30);
        const sza = Math.max(sz[i], 50.0);
        const za = zp[i];
        const gaussSfc = Math.sqrt(2.0 / Math.PI) * (H_SCALE / sza) * Math.exp(-0.5 * Math.pow(za / sza, 2));
        const mixWt = 1.0 - Math.exp(-Math.pow(sza / H_SCALE, 2));
        const tropGate = Math.exp(-Math.max(0.0, za - 12000.0) / 2500.0);
        const vSfc = (1.0 - mixWt) * gaussSfc + mixWt * tropGate;
        const coefCol = scaleFactor * mp[i] * invInt;
        const coefSfc = coefCol * vSfc;
        for (let g = 0; g < G; g++) {
          colGrid[g] += coefCol * ker[g];
          sfcGrid[g] += coefSfc * ker[g];
        }
      }

      if (Bnh > 0 || Bsh > 0) {
        let sumWnh = 0.0;
        const wNh = new Float64Array(G);
        for (let g = 0; g < G; g++) {
          const w = 0.5 * (1.0 + Math.tanh((gLat[g] - phiItcz) / 8.0));
          wNh[g] = w;
          sumWnh += w * cellAreas[g];
        }
        const meanWnh = sumWnh / totalArea;
        const meanWsh = 1.0 - meanWnh;
        const bgScale = (mult * (MU_AIR / muGas)) / M_AIR_DRY;
        for (let g = 0; g < G; g++) {
          const qBg = bgScale * ((Bnh / Math.max(meanWnh, 1e-9)) * wNh[g] + (Bsh / Math.max(meanWsh, 1e-9)) * (1.0 - wNh[g]));
          colGrid[g] += qBg;
          sfcGrid[g] += qBg;
        }
      }

      let peakSfc = 0.0;
      let sumColArea = 0.0;
      for (let g = 0; g < G; g++) {
        if (sfcGrid[g] > peakSfc) peakSfc = sfcGrid[g];
        sumColArea += colGrid[g] * cellAreas[g];
      }
      const meanCol = sumColArea / totalArea;
      const mTot = mRem + Bnh + Bsh;
      const expectedMeanCol = (mult * (mTot / M_AIR_DRY) * (MU_AIR / muGas));
      const nhFrac = (mNh + Bnh) / Math.max(mTot, 1e-12);

      snapshots.push({
        day,
        peak_sfc: Number(peakSfc.toFixed(4)),
        mean_col: Number(meanCol.toFixed(6)),
        expected_mean_col: Number(expectedMeanCol.toFixed(6)),
        mass_conservation_rel_err: Math.abs(meanCol - expectedMeanCol) / Math.max(expectedMeanCol, 1e-15),
        nh_fraction: Number(nhFrac.toFixed(4)),
        sh_fraction: Number((1.0 - nhFrac).toFixed(4)),
        puffs: puffsOut,
      });
    }
  }

  return {
    gas,
    unit: spec.unit,
    source_lat: sourceLat,
    source_lon: sourceLon,
    release_mass_kg: releaseMassKg,
    lats,
    lons,
    snapshots,
  };
}
