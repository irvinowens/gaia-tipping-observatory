/**
 * GAIA-Tipping Observatory — Public Model Context Protocol (MCP) Server
 *
 * Implements MCP Streamable HTTP JSON-RPC 2.0 (protocol 2025-03-26 & 2024-11-05)
 * exposing live GAIA-HSMC tipping forecasts, high-certainty alerts, 3D dispersion
 * & IPCC AR6 warming simulations, benchmark validation, and quarterly review logs
 * so external AI models & agents can query and reason over our climate model directly.
 */

import { simulateClimateImpact, simulateSphericalDispersion } from './physics.js';

export const MCP_SERVER_INFO = {
  name: 'gaia-tipping-observatory',
  version: '1.0.0',
  title: 'GAIA-HSMC Global GHG Tipping-Point & Dispersion MCP Server',
  description:
    'Live multi-GHG (CO2, CH4, N2O) environmental tipping-point forecasting down to the quarter, 3D spherical atmospheric dispersion, IPCC AR6 temperature attribution, and benchmark validation.',
};

export const MCP_TOOLS = [
  {
    name: 'gaia_get_global_overview',
    description:
      'Get latest real-world global GHG baselines (NOAA GML CO2/CH4/N2O/SF6, NASA GISTEMP warming) and a ranked summary of all 11 global environmental GHG tipping elements with expected tipping quarters and alert tiers.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'gaia_get_tipping_forecast',
    description:
      'Get the full GAIA-HSMC quarterly tipping-point forecast (expected quarter, 90% credible interval, 1y/3y/5y/10y/25y probabilities, restoring rate lambda, effective margin m_eff, Bayes Factor log BF10 vs colored-noise null, B/R/N mechanism attribution, and 50-year climate impact) for a specific global tipping element.',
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
          description: 'Include full 100-quarter probability mass & cumulative distribution arrays (default false for concise output).',
        },
      },
      required: ['element_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'gaia_get_high_certainty_alerts',
    description:
      'List active high-certainty environmental GHG tipping alerts (CRITICAL, WARNING, ADVISORY) with expected tipping quarters, release magnitudes, and projected 25-year global and Arctic warming.',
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
      'Retrieve GAIA-HSMC head-to-head comparative benchmark results against 4 standard EWS baselines (Rolling AR1, Rolling Variance, Linear Trend, Static Threshold), 6/6 IPCC AR6 physics checks, and online learning convergence metrics.',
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
    name: 'GAIA-HSMC Validation & IPCC AR6 Benchmarks',
    description: 'Comparative 5-scenario benchmark table and IPCC AR6 physics/chemistry verification.',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS = [
  {
    name: 'brief_climate_tipping_alerts',
    description: 'Generate an executive scientific briefing on the highest-certainty upcoming quarterly GHG tipping alerts and their atmospheric temperature impacts.',
    arguments: [
      { name: 'focus_region', description: 'Optional region or biome focus (e.g., permafrost, Amazon, methane).', required: false },
    ],
  },
];

export function buildDiscoveryManifest(baseUrl) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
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

export async function handleMcpRpc(body, dataProvider) {
  const { jsonrpc, id, method, params = {} } = body || {};
  if (jsonrpc !== '2.0' || !method) {
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
    };
  }

  // Notifications have no id and expect no error
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  try {
    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params.protocolVersion || '2025-03-26',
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
      const focus = params.arguments?.focus_region || 'all global tipping systems';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          description: 'Executive tipping-point risk briefing prompt',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Query gaia_get_high_certainty_alerts and gaia_get_global_overview for ${focus}, then summarize expected tipping quarters, 90% credible intervals, dominant GHGs, and 25-year global & Arctic temperature impacts.`,
              },
            },
          ],
        },
      };
    }

    if (method === 'resources/read') {
      const uri = params.uri;
      const state = await dataProvider.getGlobalState();
      const benchmarks = await dataProvider.getBenchmarks();
      let payload;
      if (uri === 'gaia://global-overview') {
        payload = {
          manifest: state.manifest,
          elements: state.elements.map((e) => ({
            id: e.id,
            name: e.name,
            region: e.region,
            primary_gas: e.primary_gas,
            alert_tier: e.forecast.alert_tier,
            expected_tipping_quarter: e.forecast.expected_tipping_quarter,
            ci90: [e.forecast.ci90_low, e.forecast.ci90_high],
            prob_5yr: e.forecast.prob_5yr,
            prob_10yr: e.forecast.prob_10yr,
            dT_25yr_C: e.climate_impact.summary.dT_25yr_C,
          })),
        };
      } else if (uri === 'gaia://alerts') {
        payload = { alerts: state.alerts };
      } else if (uri === 'gaia://benchmarks') {
        payload = benchmarks;
      } else {
        return { jsonrpc: '2.0', id, error: { code: -32002, message: `Unknown resource URI: ${uri}` } };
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
      const toolName = params.name;
      const args = params.arguments || {};
      const state = await dataProvider.getGlobalState();
      const benchmarks = await dataProvider.getBenchmarks();
      let out;

      if (toolName === 'gaia_get_global_overview') {
        out = {
          engine_version: state.engine_version,
          generated_utc: state.generated_utc,
          manifest: state.manifest,
          active_alert_count: state.alerts.length,
          elements: state.elements.map((e) => ({
            id: e.id,
            name: e.name,
            region: e.region,
            primary_gas: e.primary_gas,
            tier: e.forecast.alert_tier,
            expected_tipping_quarter: e.forecast.expected_tipping_quarter,
            ci90: [e.forecast.ci90_low, e.forecast.ci90_high],
            prob_5yr: e.forecast.prob_5yr,
            prob_10yr: e.forecast.prob_10yr,
            log_bf10: e.forecast.log_bf10,
            peak_release_GtCO2e_yr: e.peak_release.Gt_CO2e_yr,
            dT_25yr_global_C: e.climate_impact.summary.dT_25yr_C,
            dT_25yr_arctic_C: e.climate_impact.summary.dT_arctic_25yr_C,
          })),
        };
      } else if (toolName === 'gaia_get_tipping_forecast') {
        const el = state.elements.find((e) => e.id === args.element_id);
        if (!el) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: `Unknown element_id '${args.element_id}'. Valid IDs: ${state.elements.map((x) => x.id).join(', ')}` }],
            },
          };
        }
        const fc = { ...el.forecast };
        if (!args.include_quarterly_pmf) delete fc.quarterly_forecast;
        out = {
          id: el.id,
          name: el.name,
          region: el.region,
          biome: el.biome,
          coordinates: { lat: el.center_lat, lon: el.center_lon, radius_km: el.radius_km },
          primary_gas: el.primary_gas,
          mechanism: el.mechanism_summary,
          peak_release: el.peak_release,
          forecast: fc,
          climate_impact_summary: el.climate_impact.summary,
        };
      } else if (toolName === 'gaia_get_high_certainty_alerts') {
        const rank = { CRITICAL: 3, WARNING: 2, ADVISORY: 1, WATCH: 0 };
        const minR = rank[args.min_tier || 'ADVISORY'] ?? 1;
        out = {
          generated_utc: state.generated_utc,
          alerts: state.alerts.filter((a) => (rank[a.tier] ?? 0) >= minR),
        };
      } else if (toolName === 'gaia_simulate_dispersion_and_warming') {
        const el = args.element_id ? state.elements.find((e) => e.id === args.element_id) : null;
        const mult = Math.max(0.2, Math.min(5.0, Number(args.multiplier ?? 1.0)));
        const gas = args.gas || el?.primary_gas || 'CH4';
        const lat = Number(args.source_lat ?? el?.center_lat ?? 68.5);
        const lon = Number(args.source_lon ?? el?.center_lon ?? 145.0);
        const co2Yr = (el ? el.peak_release.Gt_CO2_yr : (gas === 'CO2' ? 2.0 : 0.2)) * mult;
        const ch4Yr = (el ? el.peak_release.Mt_CH4_yr : (gas === 'CH4' ? 35.0 : 2.0)) * mult;
        const n2oYr = (el ? el.peak_release.Mt_N2O_yr : (gas === 'N2O' ? 2.0 : 0.05)) * mult;
        const massKg = gas === 'CO2' ? co2Yr * 0.45 * 1e12 : gas === 'CH4' ? ch4Yr * 0.45 * 1e9 : n2oYr * 0.45 * 1e9;

        const impact = simulateClimateImpact({
          baseCO2: state.manifest.latest_co2_gl_ppm,
          baseCH4: state.manifest.latest_ch4_gl_ppb,
          baseN2O: state.manifest.latest_n2o_gl_ppb,
          baseDT: state.manifest.latest_global_dT_pi_C,
          co2GtYr: co2Yr,
          ch4MtYr: ch4Yr,
          n2oMtYr: n2oYr,
          ancientCH4: el ? Boolean(el.ch4_is_ancient_carbon) : true,
        });
        const disp = simulateSphericalDispersion({
          sourceLat: lat,
          sourceLon: lon,
          gas,
          releaseMassKg: massKg,
          startQuarter: Number(args.start_quarter ?? 3),
        });
        out = {
          scenario: { element_id: el?.id || 'custom', lat, lon, gas, multiplier: mult },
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
        out = benchmarks;
      } else if (toolName === 'gaia_get_quarterly_review_log') {
        out = { reviews: await dataProvider.getQuarterlyReviews() };
      } else {
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
      }

      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
        },
      };
    }

    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unsupported MCP method: ${method}` } };
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
    };
  }
}
