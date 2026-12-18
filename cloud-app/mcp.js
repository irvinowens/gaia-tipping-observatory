/**
 * GAIA-Tipping Observatory — Public Model Context Protocol (MCP) Server v2.0
 *
 * Implements MCP Streamable HTTP JSON-RPC 2.0 (protocol 2025-03-26 & 2024-11-05)
 * exposing live GAIA-HSMC v2.0 tipping forecasts, conjunctive-gated alerts,
 * GAIA-BSHP v1.1 Biosphere Habitability Index, 3D dispersion & IPCC AR6 warming
 * simulations, blind-prior benchmarks, and quarterly audit logs.
 */

import { simulateClimateImpact, simulateSphericalDispersion } from './physics.js';
import { runWithSimulationPermit, validateSimulationParams } from './security.js';

export const MAX_MCP_BATCH_SIZE = 5;
export const MAX_SIMULATIONS_PER_BATCH = 1;
const ALLOWED_PROTOCOL_VERSIONS = new Set(['2025-03-26', '2024-11-05']);

export const MCP_SERVER_INFO = {
  name: 'gaia-tipping-observatory',
  version: '2.0.0',
  title: 'GAIA-HSMC v2.0 & GAIA-BSHP v1.1 Global Climate Tipping & Habitability MCP Server',
  description:
    'Live multi-GHG (CO2, CH4, N2O) environmental tipping-point forecasting down to the quarter, Bio + Synthetic Intelligence Biosphere Habitability Index, 3D spherical atmospheric dispersion, IPCC AR6 temperature attribution, and blind-prior benchmark validation.',
};

export const MCP_TOOLS = [
  {
    name: 'gaia_get_habitability_index',
    description:
      'Retrieve the audited quarterly GAIA-BSHP v1.1 Biosphere Habitability Probability (likelihood that biological and synthetic intelligence keep Earth within the Holocene safe operating space through 2100), including prior-regime sensitivity envelope, thermal cutoff staircase, and paired CRN counterfactual ablations.',
    inputSchema: {
      type: 'object',
      properties: {
        include_trajectories: {
          type: 'boolean',
          description: 'Include 2026-2100 median/p10/p90 warming trajectory arrays (default false).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'gaia_get_global_overview',
    description:
      'Get latest real-world global GHG baselines (NOAA GML CO2/CH4/N2O/SF6, NASA GISTEMP warming) and a ranked summary of all 11 global environmental GHG tipping elements with BMA & H1 probabilities and alert tiers.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'gaia_get_tipping_forecast',
    description:
      'Get the full GAIA-HSMC v2.0 quarterly tipping-point forecast (expected quarter, 90% credible interval, BMA & H1-conditional probabilities, restoring rate lambda, effective margin m_eff, Bayes Factor log BF10 vs unhandicapped colored-noise null, csd_supported status, B/R/N mechanism attribution, and 50-year climate impact) for a specific global tipping element.',
    inputSchema: {
      type: 'object',
      properties: {
        element_id: {
          type: 'string',
          description:
            'Tipping element ID (e.g., amazon_southern_eastern_arc, se_asia_tropical_peatlands, east_siberian_yedoma, alaska_yukon_permafrost, west_siberia_wetlands, esas_subsea_hydrates, tibetan_plateau_permafrost, congo_cuvette_peatlands, canadian_boreal_megafire, southern_ocean_carbon_sink, south_asia_monsoon_n2o).',
        },
        include_quarterly_pmf: {
          type: 'boolean',
          description: 'Include full 100-quarter probability mass & cumulative distribution arrays (default false).',
        },
      },
      required: ['element_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'gaia_get_high_certainty_alerts',
    description:
      'List active conjunctive-gated environmental GHG tipping alerts (CRITICAL, WARNING, ADVISORY) with forcing-proximity vs. CSD-supported provenance, release magnitudes, and projected 25-year global and Arctic warming.',
    inputSchema: {
      type: 'object',
      properties: {
        min_tier: {
          type: 'string',
          enum: ['ADVISORY', 'WARNING', 'CRITICAL'],
          description: 'Minimum alert severity tier to include (default ADVISORY).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'gaia_simulate_dispersion_and_warming',
    description:
      'Run an on-demand coupled IPCC AR6 / FaIR v2.1 atmospheric chemistry + 3-layer EBM warming simulation (1-50 years) and 3D spherical Lagrangian puff dispersion (Days 3-365) for any tipping element or custom coordinates.',
    inputSchema: {
      type: 'object',
      properties: {
        element_id: {
          type: 'string',
          description: 'Optional tipping element ID to use as source location and baseline emission profile.',
        },
        source_lat: { type: 'number', description: 'Source latitude (-89 to 89) if element_id is omitted.' },
        source_lon: { type: 'number', description: 'Source longitude (-180 to 180) if element_id is omitted.' },
        gas: { type: 'string', enum: ['CO2', 'CH4', 'N2O'], description: 'Primary greenhouse gas to track in 3D dispersion.' },
        multiplier: { type: 'number', description: 'Release intensity multiplier relative to central peak flux (0.2 to 5.0, default 1.0).' },
        start_quarter: { type: 'integer', minimum: 1, maximum: 4, description: 'Calendar quarter (1-4) of release onset.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'gaia_get_model_benchmarks',
    description:
      'Retrieve GAIA-HSMC v2.0 head-to-head blind-prior comparative benchmark results across 7 scenarios (189 valid trials, including 2 out-of-model mechanistic ODEs) and 6/6 IPCC AR6 physics verification checks.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'gaia_get_quarterly_review_log',
    description:
      'Retrieve the scheduled quarterly model audit & recalibration history verifying observational tracking and mathematical performance.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: 'gaia://habitability-index',
    name: 'GAIA-BSHP v1.1 Biosphere Habitability Index',
    description: 'Quarterly Biological + Synthetic Intelligence Biosphere Habitability Probability, regimes, and CRN counterfactuals.',
    mimeType: 'application/json',
  },
  {
    uri: 'gaia://quarterly-dispatch',
    name: 'GAIA Quarterly Nature-Style Scientific Dispatch',
    description: 'Latest quarterly layman rationale, planetary vital signs, Founder Note, and plain-language glossary.',
    mimeType: 'application/json',
  },
  {
    uri: 'gaia://global-overview',
    name: 'GAIA Global GHG & Tipping Overview',
    description: 'Latest NOAA GML, NASA GISTEMP v4 baselines and summary of all 11 global tipping elements.',
    mimeType: 'application/json',
  },
  {
    uri: 'gaia://alerts',
    name: 'Active High-Certainty Climate Tipping Alerts',
    description: 'Ranked list of CRITICAL, WARNING, and ADVISORY environmental tipping alerts.',
    mimeType: 'application/json',
  },
  {
    uri: 'gaia://benchmarks',
    name: 'GAIA-HSMC v2.0 Validation & IPCC AR6 Benchmarks',
    description: 'Comparative 7-scenario blind-prior benchmark table and IPCC AR6 physics/chemistry verification.',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS = [
  {
    name: 'brief_climate_tipping_alerts',
    description: 'Generate an executive scientific briefing on the quarterly Biosphere Habitability Index, active tipping advisories, and atmospheric temperature impacts.',
    arguments: [
      { name: 'focus_region', description: 'Optional region or biome focus (e.g., permafrost, Amazon, methane).', required: false },
    ],
  },
];

export function buildDiscoveryManifest(baseUrl) {
  const cleanBase = String(baseUrl || 'https://gaiatippingobservatory.com').replace(/\/+$/, '');
  return {
    mcp_version: '2025-03-26',
    server: MCP_SERVER_INFO,
    transport: {
      type: 'streamable-http',
      endpoint: `${cleanBase}/mcp`,
      methods: ['POST', 'GET'],
    },
    capabilities: {
      tools: true,
      resources: true,
      prompts: true,
    },
    limits: {
      max_batch_size: MAX_MCP_BATCH_SIZE,
      max_simulations_per_batch: MAX_SIMULATIONS_PER_BATCH,
      rate_limit_rpm: 60,
    },
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
    resources: MCP_RESOURCES.map((r) => ({ uri: r.uri, name: r.name })),
    client_config_example: {
      mcpServers: {
        'gaia-tipping-observatory': {
          url: `${cleanBase}/mcp`,
        },
      },
    },
  };
}

function sanitizeJsonRpcId(id) {
  if (typeof id === 'string') return id.slice(0, 128);
  if (typeof id === 'number' && Number.isFinite(id)) return id;
  return null;
}

export async function handleMcpRpc(body, dataProvider) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
    };
  }

  const { jsonrpc, method } = body;
  const id = sanitizeJsonRpcId(body.id);
  const params = body.params && typeof body.params === 'object' && !Array.isArray(body.params) ? body.params : {};

  if (jsonrpc !== '2.0' || typeof method !== 'string' || method.length === 0 || method.length > 64) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
    };
  }

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  try {
    if (method === 'initialize') {
      const requestedVer = typeof params.protocolVersion === 'string' ? params.protocolVersion : '2025-03-26';
      const protocolVersion = ALLOWED_PROTOCOL_VERSIONS.has(requestedVer) ? requestedVer : '2025-03-26';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          serverInfo: MCP_SERVER_INFO,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
    }

    if (method === 'resources/list') {
      return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };
    }

    if (method === 'prompts/list') {
      return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } };
    }

    if (method === 'prompts/get') {
      const rawFocus = typeof params.arguments?.focus_region === 'string' ? params.arguments.focus_region : '';
      const cleanFocus = rawFocus.replace(/[^A-Za-z0-9 ,._-]/g, '').trim().slice(0, 80) || 'all global tipping systems';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          description: 'Executive tipping-point & biosphere habitability briefing prompt',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Query gaia_get_habitability_index, gaia_get_high_certainty_alerts, and gaia_get_global_overview for ${cleanFocus}, then summarize the Biosphere Habitability Index, active forcing-proximity vs. CSD-supported alerts, dominant GHGs, and 25-year global & Arctic temperature impacts.`,
              },
            },
          ],
        },
      };
    }

    if (method === 'resources/read') {
      const uri = typeof params.uri === 'string' ? params.uri : '';
      let payload;
      if (uri === 'gaia://habitability-index') {
        payload = await dataProvider.getHabitability();
      } else if (uri === 'gaia://quarterly-dispatch') {
        payload = await dataProvider.getDispatch();
      } else if (uri === 'gaia://global-overview') {
        const state = await dataProvider.getGlobalState();
        payload = {
          manifest: state.manifest,
          elements: state.elements.map((e) => ({
            id: e.id,
            name: e.name,
            region: e.region,
            tipping_regime_type: e.tipping_regime_type,
            primary_gas: e.primary_gas,
            alert_tier: e.forecast.alert_tier,
            csd_supported: e.forecast.csd_supported,
            expected_tipping_quarter: e.forecast.expected_tipping_quarter,
            ci90: [e.forecast.ci90_low, e.forecast.ci90_high],
            prob_10yr_bma: e.forecast.prob_10yr,
            prob_10yr_h1_conditional: e.forecast.prob_10yr_h1_conditional,
            dT_25yr_C: e.climate_impact.summary.dT_25yr_C,
          })),
        };
      } else if (uri === 'gaia://alerts') {
        const state = await dataProvider.getGlobalState();
        payload = { alerts: state.alerts };
      } else if (uri === 'gaia://benchmarks') {
        payload = await dataProvider.getBenchmarks();
      } else {
        return { jsonrpc: '2.0', id, error: { code: -32002, message: 'Unknown resource URI.' } };
      }
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(payload, null, 2) }],
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = typeof params.name === 'string' ? params.name : '';
      const args = params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments) ? params.arguments : {};
      let out;

      if (toolName === 'gaia_get_habitability_index') {
        const hab = await dataProvider.getHabitability();
        if (args.include_trajectories === true) {
          out = hab;
        } else {
          const stripTraj = (r) => {
            if (!r) return r;
            const { trajectory_years, trajectory_median_dT, trajectory_p10_dT, trajectory_p90_dT, ...rest } = r;
            return rest;
          };
          out = {
            ...hab,
            central: stripTraj(hab.central),
            prior_regimes: Object.fromEntries(
              Object.entries(hab.prior_regimes || {}).map(([k, v]) => [k, stripTraj(v)])
            ),
            counterfactuals: Object.fromEntries(
              Object.entries(hab.counterfactuals || {}).map(([k, v]) => [k, stripTraj(v)])
            ),
          };
        }
      } else if (toolName === 'gaia_get_global_overview') {
        const state = await dataProvider.getGlobalState();
        out = {
          engine_version: state.engine_version,
          generated_utc: state.generated_utc,
          manifest: state.manifest,
          active_alert_count: state.alerts.length,
          elements: state.elements.map((e) => ({
            id: e.id,
            name: e.name,
            region: e.region,
            tipping_regime_type: e.tipping_regime_type,
            primary_gas: e.primary_gas,
            tier: e.forecast.alert_tier,
            csd_supported: e.forecast.csd_supported,
            expected_tipping_quarter: e.forecast.expected_tipping_quarter,
            ci90: [e.forecast.ci90_low, e.forecast.ci90_high],
            prob_5yr_bma: e.forecast.prob_5yr,
            prob_10yr_bma: e.forecast.prob_10yr,
            prob_10yr_h1_conditional: e.forecast.prob_10yr_h1_conditional,
            log_bf10: e.forecast.log_bf10,
            peak_release_GtCO2e_yr: e.peak_release.Gt_CO2e_yr,
            dT_25yr_global_C: e.climate_impact.summary.dT_25yr_C,
            dT_25yr_arctic_C: e.climate_impact.summary.dT_arctic_25yr_C,
          })),
        };
      } else if (toolName === 'gaia_get_tipping_forecast') {
        const state = await dataProvider.getGlobalState();
        const elId = typeof args.element_id === 'string' ? args.element_id : '';
        const el = state.elements.find((e) => e.id === elId);
        if (!el) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: `Unknown element_id. Valid IDs: ${state.elements.map((x) => x.id).join(', ')}` }],
            },
          };
        }
        const fc = { ...el.forecast };
        if (args.include_quarterly_pmf !== true) delete fc.quarterly_forecast;
        out = {
          id: el.id,
          name: el.name,
          region: el.region,
          biome: el.biome,
          tipping_regime_type: el.tipping_regime_type,
          coordinates: { lat: el.center_lat, lon: el.center_lon, radius_km: el.radius_km },
          primary_gas: el.primary_gas,
          mechanism: el.mechanism_summary,
          peak_release: el.peak_release,
          forecast: fc,
          climate_impact_summary: el.climate_impact.summary,
        };
      } else if (toolName === 'gaia_get_high_certainty_alerts') {
        const state = await dataProvider.getGlobalState();
        const rank = { CRITICAL: 3, WARNING: 2, ADVISORY: 1, WATCH: 0 };
        const tierArg = args.min_tier === undefined ? 'ADVISORY' : String(args.min_tier);
        if (!Object.hasOwn(rank, tierArg)) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Invalid min_tier parameter.' } };
        }
        const minR = rank[tierArg];
        out = {
          generated_utc: state.generated_utc,
          alerts: state.alerts.filter((a) => (rank[a.tier] ?? 0) >= minR),
        };
      } else if (toolName === 'gaia_simulate_dispersion_and_warming') {
        const state = await dataProvider.getGlobalState();
        const checked = validateSimulationParams(args, state.elements);
        if (!checked.ok) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: checked.error } };
        }
        const { el, multiplier: mult, gas, lat, lon, startQuarter } = checked;
        const co2Yr = (el ? el.peak_release.Gt_CO2_yr : gas === 'CO2' ? 2.0 : 0.2) * mult;
        const ch4Yr = (el ? el.peak_release.Mt_CH4_yr : gas === 'CH4' ? 35.0 : 2.0) * mult;
        const n2oYr = (el ? el.peak_release.Mt_N2O_yr : gas === 'N2O' ? 2.0 : 0.05) * mult;
        const massKg = gas === 'CO2' ? co2Yr * 0.25 * 1e12 : gas === 'CH4' ? ch4Yr * 0.25 * 1e9 : n2oYr * 0.25 * 1e9;

        const { impact, disp } = await runWithSimulationPermit(() => ({
          impact: simulateClimateImpact({
            baseCO2: state.manifest.latest_co2_gl_ppm,
            baseCH4: state.manifest.latest_ch4_gl_ppb,
            baseN2O: state.manifest.latest_n2o_gl_ppb,
            baseDT: state.manifest.trailing_5yr_global_dT_pi_C ?? state.manifest.latest_global_dT_pi_C,
            co2GtYr: co2Yr,
            ch4MtYr: ch4Yr,
            n2oMtYr: n2oYr,
            tauRiseYr: el?.tau_rise_yr ?? 12.0,
            tauDecayYr: el?.tau_decay_yr ?? 85.0,
            ancientCH4: el ? Boolean(el.ch4_is_ancient_carbon) : true,
          }),
          disp: simulateSphericalDispersion({
            sourceLat: lat,
            sourceLon: lon,
            gas,
            releaseMassKg: massKg,
            startQuarter,
          }),
        }));

        out = {
          scenario: { element_id: el?.id || 'custom', lat, lon, gas, multiplier: mult, start_quarter: startQuarter },
          climate_impact_summary: impact.summary,
          dispersion_summary: disp.snapshots.map((s) => ({
            day: s.day,
            peak_sfc: s.peak_sfc,
            mean_col: s.mean_col,
            unit: disp.unit,
            nh_fraction: s.nh_fraction,
            sh_fraction: s.sh_fraction,
            active_puffs: s.puffs.length,
          })),
        };
      } else if (toolName === 'gaia_get_model_benchmarks') {
        out = await dataProvider.getBenchmarks();
      } else if (toolName === 'gaia_get_quarterly_review_log') {
        out = { reviews: await dataProvider.getQuarterlyReviews() };
      } else {
        return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown MCP tool.' } };
      }

      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
        },
      };
    }

    return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unsupported MCP method.' } };
  } catch (err) {
    if (err && typeof err === 'object' && err.rpcCode === -32029) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32029, message: err.message },
      };
    }
    console.error('MCP RPC error:', err instanceof Error ? err.message : String(err));
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: 'Internal server error' },
    };
  }
}
