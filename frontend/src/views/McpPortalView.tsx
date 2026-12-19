import React, { useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Flame,
  MessageSquareCode,
  Play,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { BenchmarkData, GlobalState, HabitabilityIndex } from '../types';
import { trackSiteEvent } from '../utils/telemetry';

interface McpPortalViewProps {
  globalState: GlobalState;
  benchmarks: BenchmarkData;
  habitability: HabitabilityIndex;
  githubUrl: string;
}

type ClientTab = 'claude' | 'cursor' | 'curl' | 'python';

interface ToolSpec {
  name: string;
  badge: string;
  description: string;
  params: string[];
  sampleArgs: Record<string, unknown>;
}

const BASE_TOOL_SPECS: ToolSpec[] = [
  {
    name: 'gaia_get_habitability_index',
    badge: 'NEW v1.1',
    description:
      'Retrieve the audited quarterly Bio + Synthetic Intelligence Biosphere Habitability Probability, prior-regime envelope, thermal cutoff staircase, and paired CRN counterfactuals.',
    params: ['include_trajectories?: boolean'],
    sampleArgs: {},
  },
  {
    name: 'gaia_get_global_overview',
    badge: 'CORE',
    description:
      'Get live NOAA GML CO₂/CH₄/N₂O/SF₆ baselines, NASA GISTEMP warming, and a ranked summary of all 11 monitored GHG tipping elements.',
    params: [],
    sampleArgs: {},
  },
  {
    name: 'gaia_get_tipping_forecast',
    badge: 'FORECAST',
    description:
      'Inspect the full GAIA-HSMC v2.0 forecast (expected tipping quarter, 90% CI, BMA & H₁ probabilities, restoring rate λ, log BF10, csd_supported status, B/R/N attribution) for any tipping element.',
    params: ['element_id: string (required)', 'include_quarterly_pmf?: boolean'],
    sampleArgs: { element_id: 'amazon_southern_eastern_arc', include_quarterly_pmf: false },
  },
  {
    name: 'gaia_get_high_certainty_alerts',
    badge: 'ALERTS',
    description:
      'List active conjunctive-gated tipping alerts (CRITICAL, WARNING, ADVISORY) with forcing-proximity vs. CSD-supported provenance.',
    params: ['min_tier?: "ADVISORY" | "WARNING" | "CRITICAL"'],
    sampleArgs: { min_tier: 'ADVISORY' },
  },
  {
    name: 'gaia_simulate_dispersion_and_warming',
    badge: 'PHYSICS',
    description:
      'Run an on-demand coupled IPCC AR6 / FaIR v2.1 warming simulation (1–50 yr) and 3D spherical Lagrangian puff dispersion (Days 3–365) for any element or custom lat/lon.',
    params: [
      'element_id?: string',
      'source_lat?: number',
      'source_lon?: number',
      'gas?: "CO2" | "CH4" | "N2O"',
      'multiplier?: number (0.2–5.0)',
      'start_quarter?: 1 | 2 | 3 | 4',
    ],
    sampleArgs: { element_id: 'east_siberian_yedoma', multiplier: 1.0, start_quarter: 3 },
  },
  {
    name: 'gaia_get_model_benchmarks',
    badge: 'VALIDATION',
    description:
      'Retrieve blind-prior 7-scenario comparative benchmarks (189 valid trials) and 6/6 IPCC AR6 physics/chemistry verification checks.',
    params: [],
    sampleArgs: {},
  },
  {
    name: 'gaia_get_quarterly_review_log',
    badge: 'AUDIT',
    description:
      'Retrieve scheduled quarterly model audit and recalibration logs verifying observational tracking and mathematical performance.',
    params: [],
    sampleArgs: {},
  },
];

const MCP_RESOURCES_DOC = [
  {
    uri: 'gaia://habitability-index',
    name: 'GAIA-BSHP v1.1 Biosphere Habitability Index',
    desc: 'Full JSON snapshot of the quarterly habitability odds, socio-technical regimes, thermal cutoff ladder, and CRN counterfactuals.',
  },
  {
    uri: 'gaia://quarterly-dispatch',
    name: 'Nature-Style Quarterly Scientific Dispatch',
    desc: 'Structured layman rationale, live planetary vital signs, Founder Note, and plain-language glossary.',
  },
  {
    uri: 'gaia://global-overview',
    name: 'Global GHG Baselines & 11-Element Summary',
    desc: 'NOAA GML CO₂/CH₄/N₂O/SF₆ concentrations, NASA GISTEMP warming, and ranked biome tipping status.',
  },
  {
    uri: 'gaia://alerts',
    name: 'Active Conjunctive-Gated Tipping Alerts',
    desc: 'Machine-readable feed of CRITICAL, WARNING, and forcing-proximity ADVISORY alerts.',
  },
  {
    uri: 'gaia://benchmarks',
    name: 'Blind-Prior Benchmarks & IPCC AR6 Checks',
    desc: 'Complete 7-scenario comparative leaderboard (189 valid trials) and 6/6 physics/chemistry verification suite.',
  },
];

const AGENT_USE_CASES = [
  {
    icon: Bot,
    title: 'Grounded Climate Briefings & Policy Agents',
    summary:
      'Replace stale LLM training snapshots with live NOAA/NASA telemetry and audited probability bounds when drafting executive briefings, climate risk memos, or newsroom fact sheets.',
    tools: ['gaia_get_habitability_index', 'gaia_get_global_overview', 'gaia_get_high_certainty_alerts'],
    examplePrompt:
      '“Using GAIA MCP, summarize our 2026-Q3 Biosphere Habitability odds, the live NOAA CO₂/CH₄ baselines, and explain why the 5 active advisories are forcing-proximity rather than CSD warnings.”',
  },
  {
    icon: Flame,
    title: 'On-Demand What-If Plume & Warming Simulators',
    summary:
      'Embed live IPCC AR6 / FaIR v2.1 radiative chemistry and 3D spherical Lagrangian dispersion directly inside research notebooks, climate dashboards, or autonomous scenario-planning agents.',
    tools: ['gaia_simulate_dispersion_and_warming'],
    examplePrompt:
      '“Simulate a 2.0× East Siberian Yedoma methane release starting in Q3 and report the 25-year global vs. Arctic warming and Day +90 Northern/Southern hemisphere plume split.”',
  },
  {
    icon: ShieldCheck,
    title: 'Anti-Alarmism Verification & Fact-Checking',
    summary:
      'Let AI assistants verify dramatic tipping-point headlines in real time by inspecting Bayes Factors (log BF₁₀), 2D-OU restoring rates (λ), and explicit csd_supported flags against colored climate noise.',
    tools: ['gaia_get_tipping_forecast', 'gaia_get_model_benchmarks'],
    examplePrompt:
      '“Check the Amazon Rainforest Arc forecast in GAIA-HSMC v2.0: compare its forcing-conditional H₁ hazard against its BMA probability and tell me if critical slowing down is statistically supported.”',
  },
  {
    icon: Sparkles,
    title: 'Continuous Alerting & Multi-Agent Climate Swarms',
    summary:
      'Connect autonomous monitoring bots, Slack/Discord climate trackers, or downstream climate-engineering agents to poll quarterly reviews, subscribe to RSS alerts, or read raw JSON resources.',
    tools: ['gaia_get_quarterly_review_log', 'gaia://alerts', 'brief_climate_tipping_alerts'],
    examplePrompt:
      '“Run the brief_climate_tipping_alerts prompt focused on permafrost and notify our team if any biome crosses from ADVISORY to a CSD-confirmed WARNING tier.”',
  },
];

export const McpPortalView: React.FC<McpPortalViewProps> = ({
  globalState,
  benchmarks,
  habitability,
  githubUrl,
}) => {
  const [clientTab, setClientTab] = useState<ClientTab>('claude');
  const [copied, setCopied] = useState(false);
  const [runningTool, setRunningTool] = useState<string | null>(null);
  const [toolOutput, setToolOutput] = useState<string>('');
  const [activeToolName, setActiveToolName] = useState<string>('');

  const origin = (() => {
    const fallback = 'https://gaiatippingobservatory.com';
    if (typeof window === 'undefined') return fallback;
    try {
      const parsed = new URL(window.location.origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback to canonical observatory origin
    }
    return fallback;
  })();
  const mcpUrl = `${origin}/mcp`;

  const snippetByTab: Record<ClientTab, string> = {
    claude: JSON.stringify(
      {
        mcpServers: {
          'gaia-tipping-observatory': {
            url: mcpUrl,
          },
        },
      },
      null,
      2
    ),
    cursor: JSON.stringify(
      {
        mcpServers: {
          'gaia-tipping-observatory': {
            transport: 'http',
            url: mcpUrl,
          },
        },
      },
      null,
      2
    ),
    curl: `curl -sS -X POST "${mcpUrl}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "gaia_get_habitability_index",
      "arguments": {}
    }
  }' | jq .`,
    python: `import requests

resp = requests.post(
    "${mcpUrl}",
    json={
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {
            "name": "gaia_get_tipping_forecast",
            "arguments": {"element_id": "amazon_southern_eastern_arc"},
        },
    },
    timeout=15,
)
print(resp.json()["result"]["content"][0]["text"])`,
  };

  const handleCopy = async () => {
    trackSiteEvent('mcp_portal_action', `copy_${clientTab}`);
    try {
      await navigator.clipboard.writeText(snippetByTab[clientTab]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS iframe
    }
  };

  const handleRunTool = async (name: string, args: Record<string, unknown>) => {
    trackSiteEvent('mcp_portal_action', 'run_tool', name);
    setRunningTool(name);
    setActiveToolName(name);
    try {
      const res = await fetch('/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json?.result?.content?.[0]?.text || JSON.stringify(json, null, 2);
        setToolOutput(text);
        setRunningTool(null);
        return;
      }
    } catch {
      // Offline / static fallback preview
    }

    let fallback: unknown = { note: 'Live MCP endpoint unavailable in static preview.' };
    if (name === 'gaia_get_habitability_index') fallback = habitability;
    else if (name === 'gaia_get_global_overview')
      fallback = { manifest: globalState.manifest, n_elements: globalState.elements.length };
    else if (name === 'gaia_get_model_benchmarks') fallback = benchmarks;
    else if (name === 'gaia_get_high_certainty_alerts') fallback = { alerts: globalState.alerts };
    setToolOutput(JSON.stringify(fallback, null, 2));
    setRunningTool(null);
  };

  const handleReadResource = async (uri: string) => {
    trackSiteEvent('mcp_portal_action', 'read_resource', uri);
    setRunningTool(uri);
    setActiveToolName(`resources/read → ${uri}`);
    try {
      const res = await fetch('/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'resources/read',
          params: { uri },
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json?.result?.contents?.[0]?.text || JSON.stringify(json, null, 2);
        setToolOutput(text);
        setRunningTool(null);
        return;
      }
    } catch {
      // Offline fallback
    }
    setToolOutput(JSON.stringify({ uri, note: 'Use POST /mcp with method resources/read.' }, null, 2));
    setRunningTool(null);
  };

  const toolSpecs: ToolSpec[] = [
    {
      ...BASE_TOOL_SPECS[0],
      description: `Retrieve the audited ${habitability.quarter_label} Bio + Synthetic Intelligence Biosphere Habitability Probability (${habitability.headline_probability_pct.toFixed(1)}%), prior-regime envelope (${habitability.structural_range_pct[0].toFixed(1)}%–${habitability.structural_range_pct[1].toFixed(1)}%), threshold sensitivity, and paired CRN counterfactuals.`,
    },
    ...BASE_TOOL_SPECS.slice(1),
  ];

  return (
    <main className="editorial-page">
      <section className="papers-header">
        <div className="ed-container">
          <div className="eyebrow-row">
            <span className="eyebrow-tag">
              <Code2 size={12} />
              <span>Model Context Protocol (MCP 2025-03-26) · Streamable HTTP</span>
            </span>
            <span className="eyebrow-meta">
              7 Live Tools &bull; 5 JSON Resources &bull; 1 Built-In Prompt &bull; Zero Auth Required
            </span>
          </div>
          <div className="section-header-ed" style={{ marginBottom: 0 }}>
            <h2>Connect Any AI Agent Directly to Live Planetary Telemetry</h2>
            <p>
              GAIA exposes an open, unauthenticated <strong>Model Context Protocol (MCP)</strong> server over Streamable HTTP so external AI assistants, climate-tech developers, and autonomous multi-agent swarms can query live audited tipping hazards, Biosphere Habitability odds, and on-demand 3D atmospheric physics—without scraping or relying on outdated training cutoffs.
            </p>
          </div>
        </div>
      </section>

      {/* What Developers & AI Agents Can Build */}
      <section style={{ padding: '36px 0 12px' }}>
        <div className="ed-container">
          <div className="card-kicker" style={{ marginBottom: 14 }}>
            <span>What Developers &amp; AI Agents Can Build With GAIA MCP</span>
            <span>Open Machine-to-Machine Climate Interface</span>
          </div>

          <div className="usecase-grid">
            {AGENT_USE_CASES.map((uc) => {
              const Icon = uc.icon;
              return (
                <article key={uc.title} className="usecase-card">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                      <div className="suite-icon" style={{ marginBottom: 0, width: 34, height: 34 }}>
                        <Icon size={17} />
                      </div>
                      <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 19, fontWeight: 500, margin: 0, color: 'var(--ed-ink)' }}>
                        {uc.title}
                      </h3>
                    </div>
                    <p style={{ fontSize: 13.5, color: 'var(--ed-ink-secondary)', margin: '0 0 12px', lineHeight: 1.58 }}>
                      {uc.summary}
                    </p>
                    <div className="param-pills" style={{ marginBottom: 10 }}>
                      {uc.tools.map((t) => (
                        <span key={t} className="param-pill">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="agent-prompt-sample">{uc.examplePrompt}</div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <div className="ed-container">
        <div className="mcp-grid">
          {/* Left Column: Quickstart Configs + Resources + Prompt + REST */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="mcp-card">
              <div className="card-kicker">
                <span>Quickstart Client Configuration</span>
                <span style={{ color: 'var(--ed-emerald)' }}>POST /mcp</span>
              </div>

              <div className="regime-pills" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                {(['claude', 'cursor', 'curl', 'python'] as ClientTab[]).map((tab) => (
                  <button
                    key={tab}
                    className={`regime-pill-btn ${clientTab === tab ? 'active' : ''}`}
                    onClick={() => setClientTab(tab)}
                  >
                    {tab === 'claude' ? 'Claude' : tab === 'cursor' ? 'Cursor' : tab === 'curl' ? 'cURL' : 'Python'}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ed-ink-muted)', wordBreak: 'break-all' }}>
                  Endpoint: <code>{mcpUrl}</code>
                </span>
                <button
                  className="btn-secondary-ed"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={handleCopy}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <pre className="code-block">{snippetByTab[clientTab]}</pre>
            </div>

            {toolOutput && (
              <div className="mcp-card">
                <div className="card-kicker">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Terminal size={13} /> Live Response: {activeToolName}
                  </span>
                  <button
                    className="suite-link-btn"
                    style={{ fontSize: 11.5 }}
                    onClick={() => setToolOutput('')}
                  >
                    Clear
                  </button>
                </div>
                <pre className="code-block" style={{ maxHeight: 360, overflowY: 'auto' }}>
                  {toolOutput}
                </pre>
              </div>
            )}

            {/* 5 Read-Only MCP Resources */}
            <div className="mcp-card">
              <div className="card-kicker">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Database size={13} /> 5 MCP Resources (resources/read)
                </span>
                <span>application/json</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {MCP_RESOURCES_DOC.map((res) => (
                  <div key={res.uri} className="tool-runner-item" style={{ marginBottom: 0, padding: '11px 13px' }}>
                    <div className="tool-runner-head">
                      <span className="tool-name-mono" style={{ fontSize: 12.5 }}>{res.uri}</span>
                      <button
                        className="btn-secondary-ed"
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
                        disabled={runningTool === res.uri}
                        onClick={() => handleReadResource(res.uri)}
                      >
                        {runningTool === res.uri ? 'Loading…' : 'Read Live'}
                      </button>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--ed-ink-secondary)', marginTop: 4 }}>
                      <strong>{res.name}:</strong> {res.desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Built-In MCP Prompt + REST Endpoints */}
            <div className="mcp-card">
              <div className="card-kicker">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <MessageSquareCode size={13} /> Built-In MCP Prompt &amp; Open REST Endpoints
                </span>
                <span>Open Governance</span>
              </div>

              <div className="tool-runner-item" style={{ marginBottom: 14, padding: '11px 13px' }}>
                <div className="tool-name-mono">brief_climate_tipping_alerts</div>
                <div className="param-pills" style={{ marginTop: 6 }}>
                  <span className="param-pill">focus_region?: string</span>
                  <span className="param-pill">method: prompts/get</span>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--ed-ink-secondary)' }}>
                  Reusable agent workflow prompt instructing connected models to synthesize the quarterly Biosphere Habitability Index, active tipping advisories, dominant GHGs, and 25-year global vs. Arctic warming.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 13.5 }}>
                <div>
                  <strong>MCP Discovery Manifest:</strong>{' '}
                  <a href="/.well-known/mcp.json" target="_blank" rel="noopener noreferrer">
                    <code>/.well-known/mcp.json</code>
                  </a>
                </div>
                <div>
                  <strong>Habitability Index JSON:</strong>{' '}
                  <a href="/api/habitability" target="_blank" rel="noopener noreferrer">
                    <code>/api/habitability</code>
                  </a>
                </div>
                <div>
                  <strong>Quarterly Nature Dispatch JSON:</strong>{' '}
                  <a href="/api/dispatch" target="_blank" rel="noopener noreferrer">
                    <code>/api/dispatch</code>
                  </a>
                </div>
                <div>
                  <strong>Global Tipping State &amp; RSS Alerts:</strong>{' '}
                  <a href="/api/global-state" target="_blank" rel="noopener noreferrer">
                    <code>/api/global-state</code>
                  </a>{' '}
                  &bull;{' '}
                  <a href="/api/alerts/rss" target="_blank" rel="noopener noreferrer">
                    <code>/api/alerts/rss</code>
                  </a>
                </div>
                <div>
                  <strong>Source Code &amp; Bug / Science Tracker:</strong>{' '}
                  <a href={`${githubUrl}/issues`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    GitHub Issues <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Live MCP Tool Explorer with Input Parameter Schemas */}
          <div className="mcp-card">
            <div className="card-kicker">
              <span>Interactive MCP Tool Explorer (7 Live Tools)</span>
              <span>Click &ldquo;Test Live&rdquo;</span>
            </div>

            {toolSpecs.map((tool) => (
              <div key={tool.name} className="tool-runner-item">
                <div className="tool-runner-head">
                  <div>
                    <span className="tool-name-mono">{tool.name}</span>
                    <span
                      style={{
                        marginLeft: 8,
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: 'var(--ed-emerald-soft)',
                        color: 'var(--ed-emerald)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    >
                      {tool.badge}
                    </span>
                  </div>
                  <button
                    className="btn-primary-ed"
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    disabled={runningTool === tool.name}
                    onClick={() => handleRunTool(tool.name, tool.sampleArgs)}
                  >
                    <Play size={12} />
                    <span>{runningTool === tool.name ? 'Running…' : 'Test Live'}</span>
                  </button>
                </div>
                <p style={{ margin: '7px 0 0', fontSize: 13, color: 'var(--ed-ink-secondary)', lineHeight: 1.5 }}>
                  {tool.description}
                </p>
                {tool.params.length > 0 && (
                  <div className="param-pills" style={{ marginTop: 8 }}>
                    {tool.params.map((p) => (
                      <span key={p} className="param-pill">
                        {p}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
};
