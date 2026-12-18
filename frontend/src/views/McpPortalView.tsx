import React, { useState } from 'react';
import { Check, Code2, Copy, ExternalLink, Play, Terminal } from 'lucide-react';
import { BenchmarkData, GlobalState, HabitabilityIndex } from '../types';

interface McpPortalViewProps {
  globalState: GlobalState;
  benchmarks: BenchmarkData;
  habitability: HabitabilityIndex;
  githubUrl: string;
}

type ClientTab = 'claude' | 'cursor' | 'curl' | 'python';

const MCP_TOOL_SPECS = [
  {
    name: 'gaia_get_habitability_index',
    badge: 'NEW v1.1',
    description:
      'Retrieve the audited 2026-Q3 Bio + Synthetic Intelligence Biosphere Habitability Probability (44.9%), prior-regime envelope (8.9%–92.7%), threshold sensitivity, and paired CRN counterfactuals.',
    sampleArgs: {},
  },
  {
    name: 'gaia_get_global_overview',
    badge: 'CORE',
    description:
      'Get live NOAA GML CO₂/CH₄/N₂O/SF₆ baselines, NASA GISTEMP warming, and a ranked summary of all 11 monitored GHG tipping elements.',
    sampleArgs: {},
  },
  {
    name: 'gaia_get_tipping_forecast',
    badge: 'FORECAST',
    description:
      'Inspect the full GAIA-HSMC v2.0 forecast (expected tipping quarter, 90% CI, BMA & H₁ probabilities, restoring rate λ, log BF10, B/R/N attribution) for any tipping element.',
    sampleArgs: { element_id: 'amazon_southern_eastern_arc', include_quarterly_pmf: false },
  },
  {
    name: 'gaia_get_high_certainty_alerts',
    badge: 'ALERTS',
    description:
      'List active conjunctive-gated tipping alerts (CRITICAL, WARNING, ADVISORY) with forcing-proximity vs. CSD-supported provenance.',
    sampleArgs: { min_tier: 'ADVISORY' },
  },
  {
    name: 'gaia_simulate_dispersion_and_warming',
    badge: 'PHYSICS',
    description:
      'Run an on-demand coupled IPCC AR6 / FaIR v2.1 warming simulation (1–50 yr) and 3D spherical Lagrangian puff dispersion (Days 3–365).',
    sampleArgs: { element_id: 'east_siberian_yedoma', multiplier: 1.0, start_quarter: 3 },
  },
  {
    name: 'gaia_get_model_benchmarks',
    badge: 'VALIDATION',
    description:
      'Retrieve blind-prior 7-scenario comparative benchmarks (189 valid trials) and 6/6 IPCC AR6 physics/chemistry verification checks.',
    sampleArgs: {},
  },
  {
    name: 'gaia_get_quarterly_review_log',
    badge: 'AUDIT',
    description:
      'Retrieve scheduled quarterly model audit and recalibration logs verifying observational tracking and mathematical performance.',
    sampleArgs: {},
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

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://gaia-tipping-observatory-791542423367.us-east1.run.app';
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
    try {
      await navigator.clipboard.writeText(snippetByTab[clientTab]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS iframe
    }
  };

  const handleRunTool = async (name: string, args: Record<string, unknown>) => {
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

    // Local fallback when running without backend
    let fallback: unknown = { note: 'Live MCP endpoint unavailable in static preview.' };
    if (name === 'gaia_get_habitability_index') fallback = habitability;
    else if (name === 'gaia_get_global_overview') fallback = { manifest: globalState.manifest, n_elements: globalState.elements.length };
    else if (name === 'gaia_get_model_benchmarks') fallback = benchmarks;
    else if (name === 'gaia_get_high_certainty_alerts') fallback = { alerts: globalState.alerts };
    setToolOutput(JSON.stringify(fallback, null, 2));
    setRunningTool(null);
  };

  const toolSpecs = [
    {
      name: 'gaia_get_habitability_index',
      badge: 'NEW v1.1',
      description: `Retrieve the audited ${habitability.quarter_label} Bio + Synthetic Intelligence Biosphere Habitability Probability (${habitability.headline_probability_pct.toFixed(1)}%), prior-regime envelope (${habitability.structural_range_pct[0].toFixed(1)}%–${habitability.structural_range_pct[1].toFixed(1)}%), threshold sensitivity, and paired CRN counterfactuals.`,
      sampleArgs: {},
    },
    ...MCP_TOOL_SPECS.slice(1),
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
            <span className="eyebrow-meta">7 Public Tools &bull; 5 JSON Resources &bull; Zero Auth Required</span>
          </div>
          <div className="section-header-ed" style={{ marginBottom: 0 }}>
            <h2>Connect Any AI Agent Directly to Live Planetary Telemetry</h2>
            <p>
              Other AI systems, research assistants, and autonomous climate workflows can call our public MCP JSON-RPC 2.0 endpoint directly to inspect audited tipping-point forecasts, query the quarterly Biosphere Habitability Index, or run on-demand 3D atmospheric dispersion simulations.
            </p>
          </div>
        </div>
      </section>

      <div className="ed-container">
        <div className="mcp-grid">
          {/* Left Column: Quickstart Configs + REST & Provenance */}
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

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ed-ink-muted)' }}>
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

            <div className="mcp-card">
              <div className="card-kicker">
                <span>Public REST, Discovery &amp; Issue Tracker</span>
                <span>Open Governance</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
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
                  <strong>Global Tipping State &amp; Alerts:</strong>{' '}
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
          </div>

          {/* Right Column: Interactive Live MCP Tool Explorer */}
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
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
};
