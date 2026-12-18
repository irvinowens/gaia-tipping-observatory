export interface TippingForecast {
  expected_tipping_quarter: string;
  modal_tipping_quarter: string;
  median_tipping_quarter: string;
  bma_median_tipping_quarter?: string;
  ci90_low: string;
  ci90_high: string;
  expected_quarters_ahead: number | null;
  prob_1yr: number;
  prob_3yr: number;
  prob_5yr: number;
  prob_10yr: number;
  prob_25yr: number;
  prob_5yr_h1_conditional?: number;
  prob_10yr_h1_conditional?: number;
  prob_25yr_h1_conditional?: number;
  alert_certainty_5yr: number;
  alert_certainty_10yr: number;
  alert_tier: 'CRITICAL' | 'WARNING' | 'ADVISORY' | 'WATCH';
  evidence_basis?: string;
  csd_supported?: boolean;
  log_bf10: number;
  log_bf10_note?: string;
  p_critical_vs_red_noise: number;
  multi_channel_convergence: number;
  mechanism_attribution: {
    B_fold_pct: number;
    R_rate_pct: number;
    N_noise_pct: number;
  };
  current_state: {
    forcing_mu: number;
    forcing_rate_per_yr: number;
    mu_crit_posterior_mean: number;
    mu_crit_posterior_std: number;
    effective_margin_m: number;
    restoring_rate_lambda: number;
    kalman_2d_ou_lambda: number;
    kalman_2d_ou_gamma: number;
    non_markov_curvature: number;
  };
  quarterly_forecast: {
    quarters: string[];
    pmf: number[];
    cdf: number[];
  };
  online_learning_curve?: Array<{
    quarters_ingested: number;
    rolling_rmse: number;
    mean_nis: number;
  }>;
}

export interface ClimateImpact {
  horizons_yr: number[];
  delta_co2_ppm: number[];
  delta_ch4_ppb: number[];
  delta_n2o_ppb: number[];
  delta_erf_Wm2: number[];
  delta_T_global_C: number[];
  delta_T_arctic_C: number[];
  summary: {
    dT_5yr_C: number;
    dT_10yr_C: number;
    dT_25yr_C: number;
    dT_50yr_C: number;
    dT_arctic_25yr_C: number;
    peak_dERF_Wm2: number;
    peak_dCO2_ppm: number;
    peak_dCH4_ppb: number;
    peak_dN2O_ppb: number;
    ch4_lifetime_shift_pct: number;
  };
}

export interface DispersionSnapshot {
  day: number;
  peak_sfc: number;
  mean_col: number;
  nh_fraction: number;
  sh_fraction: number;
  puffs: Array<[number, number, number, number]>;
  sfc_grid: number[][];
  col_grid: number[][];
}

export interface DispersionData {
  gas: 'CO2' | 'CH4' | 'N2O';
  unit: string;
  source_lat: number;
  source_lon: number;
  release_mass_kg: number;
  lats: number[];
  lons: number[];
  snapshots: DispersionSnapshot[];
}

export interface TippingElement {
  id: string;
  name: string;
  short_name: string;
  region: string;
  biome: string;
  tipping_regime_type?: string;
  regime_label?: string;
  tau_rise_yr?: number;
  tau_decay_yr?: number;
  center_lat: number;
  center_lon: number;
  radius_km: number;
  primary_gas: 'CO2' | 'CH4' | 'N2O';
  co2e_split: { CO2: number; CH4: number; N2O: number };
  vulnerable_pool_GtC: { min: number; central: number; max: number };
  peak_release: {
    Gt_CO2_yr: number;
    Mt_CH4_yr: number;
    Mt_N2O_yr: number;
    Gt_CO2e_yr: number;
    cum_10yr_GtCO2e: number;
    cum_50yr_GtCO2e: number;
  };
  primary_class: string;
  secondary_class: string;
  mechanism_summary: string;
  threshold_global_C: { min: number; central: number; max: number };
  threshold_local_C: { min: number; central: number; max: number };
  peak_quarters: string[];
  driver_label: string;
  noaa_stations: string[];
  forecast: TippingForecast;
  climate_impact: ClimateImpact;
  dispersion: DispersionData | null;
  recent_observations: {
    quarters: string[];
    t_anom_C: number[];
    physical_stress_C: number[];
    y_forcing: number[];
    lambda_eff: number[];
    m_eff: number[];
    n_total_quarters_assimilated: number;
  };
}

export interface AlertItem {
  alert_id: string;
  element_id: string;
  element_name: string;
  region: string;
  tier: 'CRITICAL' | 'WARNING' | 'ADVISORY' | 'WATCH';
  primary_gas: 'CO2' | 'CH4' | 'N2O';
  expected_tipping_quarter: string;
  ci90: [string, string];
  prob_5yr: number;
  prob_10yr: number;
  certainty_score: number;
  log_bf10: number;
  csd_supported?: boolean;
  evidence_basis?: string;
  peak_release_GtCO2e_yr: number;
  dT_25yr_C: number;
  dT_arctic_25yr_C: number;
  headline: string;
  summary: string;
  issued_utc: string;
}

export interface GlobalState {
  engine_version: string;
  generated_utc: string;
  manifest: {
    fetched_utc: string;
    latest_co2_gl_ppm: number;
    latest_co2_gl_quarter: string;
    latest_co2_mlo_ppm: number;
    latest_ch4_gl_ppb: number;
    latest_ch4_gl_quarter: string;
    latest_n2o_gl_ppb: number;
    latest_n2o_gl_quarter: string;
    latest_sf6_gl_ppt: number;
    latest_global_dT_pi_C: number;
    trailing_5yr_global_dT_pi_C?: number;
    latest_global_dT_quarter: string;
    n_regional_elements: number;
  };
  global_timeseries: {
    co2: { quarters: string[]; values: number[] };
    ch4: { quarters: string[]; values: number[] };
    n2o: { quarters: string[]; values: number[] };
    dT_pi: { quarters: string[]; values: number[] };
  };
  spatial_warming_pattern: {
    lats: number[];
    lons: number[];
    pattern: number[][];
  };
  alerts: AlertItem[];
  elements: TippingElement[];
}

export interface BenchmarkData {
  n_trials_per_scenario: number;
  physics_verification: Array<{
    test: string;
    model_value: string | number;
    reference: string;
    unit: string;
    passed: boolean;
  }>;
  leaderboard: Array<{
    model: string;
    auroc: number;
    colored_noise_fpr_pct: number;
    r_tipping_recall_pct: number;
    out_of_model_ode_recall_pct?: number;
    brier_5yr: number;
    quarter_mae: number;
  }>;
  colored_noise_separation_demo: {
    true_stable_lambda: number;
    estimated_2d_ou_lambda: number;
    estimated_forcing_gamma: number;
    non_markov_curvature?: number;
  };
  online_learning_curve: Array<{
    quarters_observed: number;
    quarter_mae: number | null;
    brier_10yr: number | null;
  }>;
}

export interface HabitabilityRegime {
  regime: string;
  p_habitability: number;
  p_habitability_pct: number;
  p_thermal_niche_pct: number;
  p_no_cascade_pct: number;
  threshold_sensitivity_pct: {
    lt_175C_2100: number;
    lt_200C_paris_2100: number;
    lt_210C_hab_2100: number;
    lt_225C_2100: number;
  };
  p_paris_lt20_pct: number;
  p_strong_stabilization_lt175_pct: number;
  p_severe_tail_gt3C_pct: number;
  median_peak_dT_C: number;
  ci90_peak_dT_C: [number, number];
  median_2100_dT_C: number;
  mean_tipping_dT_C: number;
  mean_core_biomes_collapsed: number;
  trajectory_years: number[];
  trajectory_median_dT: number[];
  trajectory_p10_dT: number[];
  trajectory_p90_dT: number[];
}

export interface HabitabilityIndex {
  model_version: string;
  quarter_label: string;
  updated_utc: string;
  n_monte_carlo_trials: number;
  headline_probability_pct: number;
  structural_range_pct: [number, number];
  definition: string;
  central: HabitabilityRegime;
  prior_regimes: {
    high_friction_pessimistic: HabitabilityRegime;
    central_structured_prior: HabitabilityRegime;
    accelerated_cooperation: HabitabilityRegime;
  };
  counterfactuals: {
    human_only: HabitabilityRegime;
    no_tipping_feedback: HabitabilityRegime;
    optimistic_ai_stalled_governance: HabitabilityRegime;
  };
  attribution: {
    human_biological_only_pct: number;
    bio_plus_synthetic_net_lift_pp: number;
    natural_tipping_cascade_drag_pp: number;
    no_tipping_counterfactual_pct: number;
    optimistic_ai_stalled_gov_pct: number;
    note: string;
    components: Array<{
      label: string;
      value_pp: number;
      direction: 'baseline' | 'positive' | 'negative';
      detail: string;
    }>;
  };
  live_signals_snapshot: {
    co2_ppm: number;
    co2_mlo_ppm: number;
    co2_quarter: string;
    ch4_ppb: number;
    ch4_quarter: string;
    n2o_ppb: number;
    n2o_quarter: string;
    sf6_ppt: number;
    trailing_5yr_dT_C: number;
    latest_quarter_dT_C: number;
    latest_quarter: string;
    alerts_critical: number;
    alerts_warning: number;
    alerts_advisory: number;
  };
  epistemic_caveat: string;
}

export interface QuarterlyDispatch {
  quarter_label: string;
  published_date: string;
  kicker: string;
  headline: string;
  dek: string;
  byline: string;
  reading_time_min: number;
  lead_paragraph: string;
  sections: Array<{
    heading: string;
    paragraphs: string[];
    callout?: { title: string; body: string };
  }>;
  founder_note: {
    kicker: string;
    quote: string;
    context: string;
  };
  glossary: Array<{ term: string; definition: string }>;
  editors_signoff?: string;
}

export interface PaperDocument {
  id: string;
  badge: string;
  shortTitle: string;
  filename: string;
  markdown: string;
}
