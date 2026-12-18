"""
GAIA-Tipping Engine: Global 11-Element Environmental GHG Tipping & Feedback Catalog.

Grounded in IPCC AR6 WG1 Ch. 5 & Ch. 7 (Table 5.6, Box 5.1, Table 7.15),
Armstrong McKay et al. (2022 Science), Global Tipping Points Report (Lenton et al. 2023/2025),
Flores et al. (2024 Nature), Turetsky et al. (2020 Nat. Geosci.), Garcin et al. (2022 Nature),
Ruppel & Kessler (2017 Rev. Geophys.), and Tian et al. (2024 Earth Syst. Sci. Data).

Taxonomy rigorously distinguishes four distinct physical regimes:
  - "core_bifurcation":        Recognized regional/sub-continental bifurcation candidate
  - "regional_abrupt_onset":   Patchwork landscape-scale abrupt thaw/regime-shift onset
                               (asynchronous; distinct from synchronous continental collapse)
  - "chronic_feedback_hotspot":Gradual nonlinear climate/land-use/biogeochemical feedback
                               (co-driven by human land-use, drainage, or fertilizer)
  - "centennial_reservoir":    Diffusive centennial-to-millennial reservoir (abrupt 21st-c
                               collapse assessed very unlikely by IPCC AR6 WG1 Ch. 5)
"""

from __future__ import annotations

from typing import Any, Dict, List

GWP100_AR6 = {
    "CO2": 1.0,
    "CH4": 27.0,           # Non-fossil biogenic CH4 (IPCC AR6 Table 7.15)
    "CH4_biogenic": 27.0,
    "CH4_ancient": 29.8,   # Fossil / ancient permafrost / peat / hydrate CH4
    "N2O": 273.0,
}


def _compute_peak_co2e(co2_gt: float, ch4_mt: float, n2o_mt: float, ancient_ch4: bool) -> float:
    gwp_ch4 = GWP100_AR6["CH4_ancient"] if ancient_ch4 else GWP100_AR6["CH4_biogenic"]
    return round(co2_gt + (ch4_mt * gwp_ch4) / 1000.0 + (n2o_mt * GWP100_AR6["N2O"]) / 1000.0, 3)


def _compute_co2e_split(co2_gt: float, ch4_mt: float, n2o_mt: float, ancient_ch4: bool) -> Dict[str, float]:
    gwp_ch4 = GWP100_AR6["CH4_ancient"] if ancient_ch4 else GWP100_AR6["CH4_biogenic"]
    c_part = max(0.0, co2_gt)
    m_part = max(0.0, (ch4_mt * gwp_ch4) / 1000.0)
    n_part = max(0.0, (n2o_mt * GWP100_AR6["N2O"]) / 1000.0)
    tot = max(c_part + m_part + n_part, 1e-6)
    return {
        "CO2": round(c_part / tot, 3),
        "CH4": round(m_part / tot, 3),
        "N2O": round(n_part / tot, 3),
    }


TIPPING_ELEMENTS: List[Dict[str, Any]] = [
    {
        "id": "east_siberian_yedoma",
        "name": "East Siberian & Yedoma Abrupt Thaw Belt",
        "short_name": "East Siberian Yedoma",
        "region": "NE Siberia, Russia",
        "biome": "Arctic Ice-Rich Yedoma Permafrost & Thermokarst Tundra",
        "tipping_regime_type": "regional_abrupt_onset",
        "regime_label": "Patchwork Abrupt Thaw Onset",
        "has_independent_state_proxy": True,
        "center_lat": 68.5,
        "center_lon": 145.0,
        "sampling_points": [[68.5, 145.0], [70.2, 136.0], [66.8, 152.0], [67.5, 160.0]],
        "radius_km": 850,
        "region_bbox": [63.0, 125.0, 73.0, 168.0],
        "primary_gas": "CH4",
        "vulnerable_pool_GtC": {"min": 130.0, "central": 180.0, "max": 250.0},
        "peak_release": {
            "Gt_CO2_yr": 0.72,
            "Mt_CH4_yr": 16.0,
            "Mt_N2O_yr": 0.03,
            "cum_10yr_GtCO2e": 4.2,
            "cum_50yr_GtCO2e": 39.0,
        },
        "tau_rise_yr": 12.0,
        "tau_decay_yr": 120.0,
        "transition_timescale_yr": {"min": 100, "central": 200, "max": 300},
        "ch4_is_ancient_carbon": True,
        "primary_class": "B-tipping",
        "secondary_class": "R-tipping",
        "mechanism_summary": (
            "Asynchronous landscape-scale thermokarst ice-wedge collapse and perennial talik onset "
            "(~1.5°C regional onset per Armstrong McKay 2022; widespread permafrost collapse occurs near ~4.0°C)."
        ),
        "non_climate_codrivers": ["Arctic wildfire organic-layer combustion"],
        "threshold_global_C": {"min": 1.0, "central": 1.5, "max": 2.3},
        "threshold_local_C": {"min": 2.8, "central": 3.8, "max": 5.5},
        "rate_sensitivity_c": 0.55,
        "quarterly_weights": {"Q1": 0.08, "Q2": 0.17, "Q3": 0.50, "Q4": 0.25},
        "peak_quarters": ["Q3", "Q4"],
        "gistemp_band": "64N-90N",
        "driver_mode": "permafrost_thaw",
        "driver_label": "Arctic Summer Thaw & Ground-Air Thermal Stress",
        "noaa_stations": ["BRW", "ZEP", "TIK"],
    },
    {
        "id": "alaska_yukon_permafrost",
        "name": "Alaskan & Yukon Discontinuous Permafrost",
        "short_name": "Alaska-Yukon Permafrost",
        "region": "Interior Alaska & Yukon",
        "biome": "Discontinuous Boreal Permafrost & Peatlands",
        "tipping_regime_type": "regional_abrupt_onset",
        "regime_label": "Patchwork Abrupt Thaw Onset",
        "has_independent_state_proxy": True,
        "center_lat": 65.0,
        "center_lon": -148.0,
        "sampling_points": [[65.0, -148.0], [66.5, -155.0], [64.0, -139.0], [67.5, -142.0]],
        "radius_km": 650,
        "region_bbox": [60.5, -163.0, 70.0, -130.0],
        "primary_gas": "CO2",
        "vulnerable_pool_GtC": {"min": 80.0, "central": 110.0, "max": 150.0},
        "peak_release": {
            "Gt_CO2_yr": 0.42,
            "Mt_CH4_yr": 8.5,
            "Mt_N2O_yr": 0.02,
            "cum_10yr_GtCO2e": 2.3,
            "cum_50yr_GtCO2e": 22.0,
        },
        "tau_rise_yr": 14.0,
        "tau_decay_yr": 110.0,
        "transition_timescale_yr": {"min": 100, "central": 200, "max": 300},
        "ch4_is_ancient_carbon": True,
        "primary_class": "B-tipping",
        "secondary_class": "N-tipping",
        "mechanism_summary": (
            "Patchwork supra-permafrost talik formation and peat-plateau collapse across warm discontinuous "
            "permafrost, amplified by boreal wildfire organic-layer combustion (Turetsky et al. 2020)."
        ),
        "non_climate_codrivers": ["wildfire disturbance"],
        "threshold_global_C": {"min": 1.2, "central": 1.6, "max": 2.4},
        "threshold_local_C": {"min": 2.4, "central": 3.4, "max": 4.8},
        "rate_sensitivity_c": 0.35,
        "quarterly_weights": {"Q1": 0.12, "Q2": 0.16, "Q3": 0.44, "Q4": 0.28},
        "peak_quarters": ["Q3", "Q4"],
        "gistemp_band": "64N-90N",
        "driver_mode": "permafrost_thaw",
        "driver_label": "Discontinuous Permafrost Talik Thermal Stress",
        "noaa_stations": ["CRV", "BRW", "CBA"],
    },
    {
        "id": "tibetan_plateau_permafrost",
        "name": "Tibetan Plateau Alpine Permafrost",
        "short_name": "Tibetan Permafrost",
        "region": "Qinghai-Tibet Plateau",
        "biome": "High-Altitude Alpine Permafrost & Meadows",
        "tipping_regime_type": "regional_abrupt_onset",
        "regime_label": "Patchwork Abrupt Thaw Onset",
        "has_independent_state_proxy": True,
        "center_lat": 34.5,
        "center_lon": 93.0,
        "sampling_points": [[34.5, 93.0], [35.5, 86.0], [33.0, 97.5], [36.2, 95.5]],
        "radius_km": 650,
        "region_bbox": [30.5, 81.0, 38.5, 102.0],
        "primary_gas": "CO2",
        "vulnerable_pool_GtC": {"min": 16.0, "central": 28.0, "max": 40.0},
        "peak_release": {
            "Gt_CO2_yr": 0.18,
            "Mt_CH4_yr": 3.5,
            "Mt_N2O_yr": 0.04,
            "cum_10yr_GtCO2e": 1.0,
            "cum_50yr_GtCO2e": 9.8,
        },
        "tau_rise_yr": 15.0,
        "tau_decay_yr": 95.0,
        "transition_timescale_yr": {"min": 80, "central": 150, "max": 250},
        "ch4_is_ancient_carbon": True,
        "primary_class": "B-tipping",
        "secondary_class": "N-tipping",
        "mechanism_summary": (
            "Elevation-dependent warming (~2x global rate) and summer monsoon rain-on-permafrost "
            "driving retrogressive thaw slumps across alpine meadows."
        ),
        "non_climate_codrivers": ["alpine grazing & infrastructure disturbance"],
        "threshold_global_C": {"min": 1.4, "central": 1.8, "max": 2.6},
        "threshold_local_C": {"min": 2.3, "central": 3.2, "max": 4.4},
        "rate_sensitivity_c": 0.30,
        "quarterly_weights": {"Q1": 0.08, "Q2": 0.27, "Q3": 0.48, "Q4": 0.17},
        "peak_quarters": ["Q3", "Q2"],
        "gistemp_band": "24N-44N",
        "driver_mode": "alpine_thaw",
        "driver_label": "Alpine Thermal & Monsoon Thaw Slump Index",
        "noaa_stations": ["WLG", "KZM"],
    },
    {
        "id": "amazon_southern_eastern_arc",
        "name": "Amazon Rainforest Southern/Eastern Arc",
        "short_name": "Amazon Rainforest Arc",
        "region": "Brazil / Bolivia / Peru",
        "biome": "Neotropical Evergreen & Seasonal Rainforest",
        "tipping_regime_type": "core_bifurcation",
        "regime_label": "Core Biome Bifurcation Candidate",
        "has_independent_state_proxy": True,
        "center_lat": -8.5,
        "center_lon": -56.0,
        "sampling_points": [[-7.5, -62.5], [-10.0, -58.0], [-5.5, -55.0], [-11.5, -64.0], [-6.5, -51.5]],
        "radius_km": 950,
        "region_bbox": [-15.5, -67.0, -1.5, -46.0],
        "primary_gas": "CO2",
        "vulnerable_pool_GtC": {"min": 50.0, "central": 75.0, "max": 100.0},
        "peak_release": {
            "Gt_CO2_yr": 2.10,
            "Mt_CH4_yr": 9.0,
            "Mt_N2O_yr": 0.08,
            "cum_10yr_GtCO2e": 7.5,
            "cum_50yr_GtCO2e": 69.0,
        },
        "tau_rise_yr": 15.0,
        "tau_decay_yr": 65.0,
        "transition_timescale_yr": {"min": 50, "central": 100, "max": 200},
        "ch4_is_ancient_carbon": False,
        "primary_class": "B-tipping",
        "secondary_class": "N-tipping",
        "mechanism_summary": (
            "Forest-savanna moisture-recycling instability compounded by dry-season drought, fire, and "
            "deforestation (Armstrong McKay 2022 climate-only ~3.5°C [2.0–6.0°C], lowered to ~2.0–2.5°C "
            "under >20% compounded deforestation per Flores et al. 2024 Nature)."
        ),
        "non_climate_codrivers": ["deforestation fraction (>20% compound risk)", "agricultural fire ignition"],
        "threshold_global_C": {"min": 1.8, "central": 2.5, "max": 4.0},
        "threshold_local_C": {"min": 2.2, "central": 3.0, "max": 4.5},
        "rate_sensitivity_c": 0.30,
        "quarterly_weights": {"Q1": 0.10, "Q2": 0.15, "Q3": 0.45, "Q4": 0.30},
        "peak_quarters": ["Q3", "Q4"],
        "gistemp_band": "24S-EQU",
        "driver_mode": "moisture_drought",
        "driver_label": "Dry-Season Moisture Deficit & Hydraulic Stress",
        "noaa_stations": ["ABP", "RPB", "ASC"],
    },
    {
        "id": "se_asia_tropical_peatlands",
        "name": "SE Asian Tropical Peatlands (Kalimantan & Sumatra)",
        "short_name": "SE Asia Peatlands",
        "region": "Indonesia & Malaysia",
        "biome": "Equatorial Ombrotrophic Peat Swamp Forest",
        "tipping_regime_type": "chronic_feedback_hotspot",
        "regime_label": "Land-Use & ENSO Fire Risk Hotspot",
        "has_independent_state_proxy": True,
        "center_lat": -2.2,
        "center_lon": 113.9,
        "sampling_points": [[-2.2, 113.9], [0.5, 102.5], [-2.8, 104.8], [-0.4, 110.8]],
        "radius_km": 850,
        "region_bbox": [-4.5, 99.5, 3.0, 117.5],
        "primary_gas": "CO2",
        "vulnerable_pool_GtC": {"min": 45.0, "central": 57.0, "max": 68.0},
        "peak_release": {
            "Gt_CO2_yr": 1.15,
            "Mt_CH4_yr": 5.5,
            "Mt_N2O_yr": 0.06,
            "cum_10yr_GtCO2e": 6.4,
            "cum_50yr_GtCO2e": 34.5,
        },
        "tau_rise_yr": 6.0,
        "tau_decay_yr": 35.0,
        "transition_timescale_yr": {"min": 20, "central": 50, "max": 100},
        "ch4_is_ancient_carbon": True,
        "primary_class": "N-tipping",
        "secondary_class": "B-tipping",
        "mechanism_summary": (
            "Canal drainage plus El Niño/IOD water-table drawdown below -40 cm triggers episodic smoldering "
            "peat fires (CO2-dominated; CH4 elevated only during incomplete smoldering fire pulses, not aerobic drainage)."
        ),
        "non_climate_codrivers": ["artificial peatland canal drainage", "land-clearing fire ignition"],
        "threshold_global_C": {"min": 1.5, "central": 2.0, "max": 2.8},
        "threshold_local_C": {"min": 1.6, "central": 2.1, "max": 3.0},
        "rate_sensitivity_c": 0.30,
        "quarterly_weights": {"Q1": 0.10, "Q2": 0.14, "Q3": 0.44, "Q4": 0.32},
        "peak_quarters": ["Q3", "Q4"],
        "gistemp_band": "24S-24N",
        "driver_mode": "moisture_drought",
        "driver_label": "Peat Dome Water-Table Drawdown & ENSO Stress",
        "noaa_stations": ["BKT", "GMI"],
    },
    {
        "id": "congo_cuvette_peatlands",
        "name": "Congo Basin Cuvette Centrale Peatlands",
        "short_name": "Congo Basin Peatlands",
        "region": "DRC & Republic of Congo",
        "biome": "Intact Equatorial Swamp Forest Peat Complex",
        "tipping_regime_type": "regional_abrupt_onset",
        "regime_label": "Multi-Centennial Peat Vulnerability",
        "has_independent_state_proxy": True,
        "center_lat": 0.8,
        "center_lon": 17.8,
        "sampling_points": [[0.8, 17.8], [2.2, 17.2], [-0.8, 18.6], [0.2, 16.4]],
        "radius_km": 480,
        "region_bbox": [-2.5, 14.5, 4.0, 21.5],
        "primary_gas": "CO2",
        "vulnerable_pool_GtC": {"min": 24.0, "central": 29.5, "max": 35.0},
        "peak_release": {
            "Gt_CO2_yr": 0.62,
            "Mt_CH4_yr": -1.8,   # Drying shifts anaerobic peat -> aerobic CO2 oxidation, suppressing wetland CH4!
            "Mt_N2O_yr": 0.03,
            "cum_10yr_GtCO2e": 1.2,
            "cum_50yr_GtCO2e": 15.8,
        },
        "tau_rise_yr": 25.0,
        "tau_decay_yr": 130.0,
        "transition_timescale_yr": {"min": 150, "central": 400, "max": 1000},
        "ch4_is_ancient_carbon": True,
        "primary_class": "B-tipping",
        "secondary_class": "N-tipping",
        "mechanism_summary": (
            "Prolonged hydrological drying shifts intact waterlogged peat toward aerobic CO2 oxidation while "
            "suppressing anaerobic CH4 emissions (multi-centennial transition observed in Holocene, Garcin et al. 2022)."
        ),
        "non_climate_codrivers": ["logging & road drainage encroachment"],
        "threshold_global_C": {"min": 1.6, "central": 2.2, "max": 3.2},
        "threshold_local_C": {"min": 1.8, "central": 2.5, "max": 3.5},
        "rate_sensitivity_c": 0.25,
        "quarterly_weights": {"Q1": 0.34, "Q2": 0.16, "Q3": 0.32, "Q4": 0.18},
        "peak_quarters": ["Q1", "Q3"],
        "gistemp_band": "24S-24N",
        "driver_mode": "moisture_drought",
        "driver_label": "Equatorial Peat Hydrological Balance Deficit",
        "noaa_stations": ["ASC", "SEY"],
    },
    {
        "id": "esas_subsea_hydrates",
        "name": "East Siberian Arctic Shelf (ESAS) Subsea Hydrates",
        "short_name": "ESAS Subsea Hydrates",
        "region": "Laptev & East Siberian Seas",
        "biome": "Shallow Continental Shelf Subsea Permafrost & Clathrates",
        "tipping_regime_type": "centennial_reservoir",
        "regime_label": "Centennial Diffusive Reservoir (Watchlist)",
        "has_independent_state_proxy": False,
        "center_lat": 74.2,
        "center_lon": 136.0,
        "sampling_points": [[74.2, 136.0], [75.0, 126.0], [73.5, 152.0], [72.5, 165.0]],
        "radius_km": 750,
        "region_bbox": [69.5, 115.0, 77.5, 175.0],
        "primary_gas": "CH4",
        "vulnerable_pool_GtC": {"min": 20.0, "central": 60.0, "max": 140.0},
        "peak_release": {
            "Gt_CO2_yr": 0.05,
            "Mt_CH4_yr": 8.0,
            "Mt_N2O_yr": 0.001,
            "cum_10yr_GtCO2e": 0.35,
            "cum_50yr_GtCO2e": 6.4,
        },
        "tau_rise_yr": 40.0,
        "tau_decay_yr": 180.0,
        "transition_timescale_yr": {"min": 300, "central": 1000, "max": 5000},
        "ch4_is_ancient_carbon": True,
        "primary_class": "B-tipping",
        "secondary_class": "N-tipping",
        "mechanism_summary": (
            "Centennial-to-millennial diffusive warming of subsea permafrost and marine clathrates with >80-95% "
            "water-column CH4 oxidation. IPCC AR6 WG1 Ch. 5 Box 5.1 assesses abrupt 21st-century collapse as very unlikely; "
            "tracked strictly as a long-term watchlist reservoir."
        ),
        "non_climate_codrivers": [],
        "threshold_global_C": {"min": 2.5, "central": 3.5, "max": 5.0},
        "threshold_local_C": {"min": 4.5, "central": 6.0, "max": 8.5},
        "rate_sensitivity_c": 0.20,
        "quarterly_weights": {"Q1": 0.07, "Q2": 0.13, "Q3": 0.46, "Q4": 0.34},
        "peak_quarters": ["Q3", "Q4"],
        "gistemp_band": "64N-90N",
        "driver_mode": "arctic_marine",
        "driver_label": "Arctic Shelf Thermal Loading (Surface Proxy)",
        "noaa_stations": ["ZEP", "ALT", "TIK"],
    },
    {
        "id": "west_siberia_wetlands",
        "name": "West Siberian Lowlands & Subarctic Wetlands",
        "short_name": "West Siberia Wetlands",
        "region": "Ob-Vasyugan-Yamal Basin",
        "biome": "Subarctic Palsa Peatland & Methanogenic Mire Complex",
        "tipping_regime_type": "regional_abrupt_onset",
        "regime_label": "Patchwork Palsa & Wetland Feedback",
        "has_independent_state_proxy": True,
        "center_lat": 61.5,
        "center_lon": 74.0,
        "sampling_points": [[61.5, 74.0], [64.5, 72.0], [58.5, 77.5], [63.0, 67.5]],
        "radius_km": 700,
        "region_bbox": [56.0, 62.0, 68.5, 86.0],
        "primary_gas": "CH4",
        "vulnerable_pool_GtC": {"min": 55.0, "central": 70.0, "max": 85.0},
        "peak_release": {
            "Gt_CO2_yr": 0.45,
            "Mt_CH4_yr": 12.0,
            "Mt_N2O_yr": 0.02,
            "cum_10yr_GtCO2e": 3.0,
            "cum_50yr_GtCO2e": 25.5,
        },
        "tau_rise_yr": 10.0,
        "tau_decay_yr": 85.0,
        "transition_timescale_yr": {"min": 50, "central": 120, "max": 250},
        "ch4_is_ancient_carbon": True,
        "primary_class": "R-tipping",
        "secondary_class": "B-tipping",
        "mechanism_summary": (
            "Palsa peatland thaw collapse into wet methanogenic fens plus rapid-warming soil respiration "
            "amplification (~1.5-2x current regional wetland CH4 flux over multi-decadal thaw)."
        ),
        "non_climate_codrivers": ["hydrological drainage & energy extraction infrastructure"],
        "threshold_global_C": {"min": 1.4, "central": 1.9, "max": 2.7},
        "threshold_local_C": {"min": 2.6, "central": 3.6, "max": 5.0},
        "rate_sensitivity_c": 0.65,
        "quarterly_weights": {"Q1": 0.06, "Q2": 0.28, "Q3": 0.48, "Q4": 0.18},
        "peak_quarters": ["Q3", "Q2"],
        "gistemp_band": "44N-64N",
        "driver_mode": "wetland_methanogenesis",
        "driver_label": "Warm-Season Soil Methanogenesis & Rate Stress",
        "noaa_stations": ["PAL", "ZEP", "KZM"],
    },
    {
        "id": "canadian_boreal_megafire",
        "name": "Circumboreal Forest Megafire Regime (Canada)",
        "short_name": "Canadian Boreal Megafire",
        "region": "Canadian Boreal Shield & Taiga",
        "biome": "Continental Boreal Conifer Taiga",
        "tipping_regime_type": "core_bifurcation",
        "regime_label": "Regional Biome Shift Candidate",
        "has_independent_state_proxy": True,
        "center_lat": 57.5,
        "center_lon": -110.0,
        "sampling_points": [[57.5, -110.0], [54.5, -100.0], [59.5, -118.0], [52.5, -82.0], [61.5, -106.0]],
        "radius_km": 1050,
        "region_bbox": [50.0, -128.0, 65.0, -72.0],
        "primary_gas": "CO2",
        "vulnerable_pool_GtC": {"min": 65.0, "central": 95.0, "max": 140.0},
        "peak_release": {
            "Gt_CO2_yr": 0.95,
            "Mt_CH4_yr": 6.5,
            "Mt_N2O_yr": 0.09,
            "cum_10yr_GtCO2e": 4.2,
            "cum_50yr_GtCO2e": 34.0,
        },
        "tau_rise_yr": 12.0,
        "tau_decay_yr": 55.0,
        "transition_timescale_yr": {"min": 40, "central": 100, "max": 150},
        "ch4_is_ancient_carbon": False,
        "primary_class": "N-tipping",
        "secondary_class": "B-tipping",
        "mechanism_summary": (
            "Warm-season heat-dome drying and shortened fire-return intervals preventing black-spruce "
            "regeneration along the southern boreal margin (Armstrong McKay 2022: 1.4-5.0°C global, central ~4.0°C; "
            "regional fire-regime shifts onset near ~2.0-2.8°C)."
        ),
        "non_climate_codrivers": ["insect outbreaks (bark beetle)", "forest management"],
        "threshold_global_C": {"min": 1.5, "central": 2.8, "max": 4.5},
        "threshold_local_C": {"min": 2.7, "central": 5.0, "max": 7.5},
        "rate_sensitivity_c": 0.40,
        "quarterly_weights": {"Q1": 0.05, "Q2": 0.34, "Q3": 0.51, "Q4": 0.10},
        "peak_quarters": ["Q3", "Q2"],
        "gistemp_band": "44N-64N",
        "driver_mode": "fire_weather",
        "driver_label": "Warm-Season Boreal Fire-Weather & Duff Drying Index",
        "noaa_stations": ["ETL", "LEF", "ALT"],
    },
    {
        "id": "southern_ocean_carbon_sink",
        "name": "Southern Ocean High-Latitude Carbon Sink",
        "short_name": "Southern Ocean Sink",
        "region": "Circumpolar 45S-65S Belt",
        "biome": "Polar Front & Subantarctic Ocean Carbon Sink",
        "tipping_regime_type": "chronic_feedback_hotspot",
        "regime_label": "Chronic Carbon-Sink Feedback",
        "has_independent_state_proxy": False,
        "center_lat": -56.0,
        "center_lon": -35.0,
        "sampling_points": [[-55.0, -35.0], [-55.0, 45.0], [-55.0, 135.0], [-55.0, -125.0]],
        "radius_km": 1800,
        "region_bbox": [-65.0, -180.0, -45.0, 180.0],
        "primary_gas": "CO2",
        "vulnerable_pool_GtC": {"min": 70.0, "central": 120.0, "max": 200.0},
        "peak_release": {
            "Gt_CO2_yr": 0.55,
            "Mt_CH4_yr": 0.1,
            "Mt_N2O_yr": 0.04,
            "cum_10yr_GtCO2e": 1.4,
            "cum_50yr_GtCO2e": 16.0,
        },
        "tau_rise_yr": 20.0,
        "tau_decay_yr": 110.0,
        "transition_timescale_yr": {"min": 50, "central": 100, "max": 300},
        "ch4_is_ancient_carbon": False,
        "primary_class": "B-tipping",
        "secondary_class": "R-tipping",
        "mechanism_summary": (
            "Gradual CMIP6-projected fractional weakening (~15-30% of net sink) via Revelle carbonate buffering, "
            "surface warming solubility loss, and poleward westerly wind intensification (competing with overturning slowdown)."
        ),
        "non_climate_codrivers": ["stratospheric ozone recovery modulating SAM westerlies"],
        "threshold_global_C": {"min": 2.0, "central": 2.8, "max": 4.0},
        "threshold_local_C": {"min": 1.1, "central": 1.6, "max": 2.4},
        "rate_sensitivity_c": 0.30,
        "quarterly_weights": {"Q1": 0.14, "Q2": 0.26, "Q3": 0.42, "Q4": 0.18},
        "peak_quarters": ["Q3", "Q2"],
        "gistemp_band": "44S-64S",
        "driver_mode": "southern_ocean",
        "driver_label": "Circumpolar Subantarctic Thermal & Wind-Stress Anomaly",
        "noaa_stations": ["PSA", "CGO", "SYO"],
    },
    {
        "id": "south_asia_monsoon_n2o",
        "name": "South Asian Monsoon Soil & Arabian Sea OMZ N2O Hotspot",
        "short_name": "South Asia N2O Hotspot",
        "region": "Indo-Gangetic Plain & Arabian Sea OMZ",
        "biome": "Monsoon Alluvial Agroecosystem & Upwelling OMZ",
        "tipping_regime_type": "chronic_feedback_hotspot",
        "regime_label": "Chronic Biogeochemical N2O Hotspot",
        "has_independent_state_proxy": True,
        "center_lat": 23.5,
        "center_lon": 76.5,
        "sampling_points": [[26.5, 81.0], [23.0, 77.0], [18.5, 68.0], [22.5, 87.5]],
        "radius_km": 750,
        "region_bbox": [14.0, 64.0, 29.5, 92.0],
        "primary_gas": "N2O",
        "vulnerable_pool_GtC": {"min": 8.0, "central": 12.0, "max": 18.0},
        "annual_n_throughput_TgN_yr": {"min": 18.0, "central": 24.0, "max": 32.0},
        "peak_release": {
            "Gt_CO2_yr": 0.05,
            "Mt_CH4_yr": 4.5,
            "Mt_N2O_yr": 0.45,
            "cum_10yr_GtCO2e": 0.9,
            "cum_50yr_GtCO2e": 8.2,
        },
        "tau_rise_yr": 15.0,
        "tau_decay_yr": 60.0,
        "transition_timescale_yr": {"min": 30, "central": 75, "max": 150},
        "ch4_is_ancient_carbon": False,
        "primary_class": "B-tipping",
        "secondary_class": "N-tipping",
        "mechanism_summary": (
            "Chronic biogeochemical N2O climate-fertilizer feedback in warm monsoon agricultural soils (65-85% WFPS) "
            "and expanding Arabian Sea oxygen-minimum zones (not a classical fold bifurcation; Tian et al. 2024)."
        ),
        "non_climate_codrivers": ["synthetic nitrogen fertilizer throughput", "coastal nutrient runoff"],
        "threshold_global_C": {"min": 1.8, "central": 2.5, "max": 3.5},
        "threshold_local_C": {"min": 2.0, "central": 2.8, "max": 3.8},
        "rate_sensitivity_c": 0.25,
        "quarterly_weights": {"Q1": 0.11, "Q2": 0.26, "Q3": 0.47, "Q4": 0.16},
        "peak_quarters": ["Q3", "Q2"],
        "gistemp_band": "24N-44N",
        "driver_mode": "monsoon_n2o",
        "driver_label": "Warm-Monsoon Soil Heat-Moisture Redox Stress",
        "noaa_stations": ["CRI", "WLG", "SEY"],
    },
]

for _el in TIPPING_ELEMENTS:
    _pk = _el["peak_release"]
    _pk["Gt_CO2e_yr"] = _compute_peak_co2e(
        _pk["Gt_CO2_yr"], _pk["Mt_CH4_yr"], _pk["Mt_N2O_yr"], _el["ch4_is_ancient_carbon"]
    )
    _el["co2e_split"] = _compute_co2e_split(
        _pk["Gt_CO2_yr"], _pk["Mt_CH4_yr"], _pk["Mt_N2O_yr"], _el["ch4_is_ancient_carbon"]
    )

CATALOG_BY_ID: Dict[str, Dict[str, Any]] = {el["id"]: el for el in TIPPING_ELEMENTS}
