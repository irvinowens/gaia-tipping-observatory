import React from 'react';
import { SiteRoute } from './SiteNav';

interface RouteLoadingFallbackProps {
  route: SiteRoute;
}

const ROUTE_STATUS_LABELS: Record<SiteRoute, string> = {
  globe: 'Initializing 3D Earth & tipping-point layers…',
  papers: 'Loading peer-reviewed scientific papers…',
  mcp: 'Loading MCP & public API portal…',
  sensors: 'Loading Open Hardware field workbench…',
  dispatch: 'Loading Quarterly Biosphere Dispatch…',
};

export const RouteLoadingFallback: React.FC<RouteLoadingFallbackProps> = ({ route }) => {
  const statusLabel = ROUTE_STATUS_LABELS[route] || 'Loading GAIA Tipping Observatory…';

  if (route === 'globe') {
    return (
      <main className="route-fallback route-fallback-orbital" role="status" aria-live="polite" aria-busy="true">
        <div className="orb-fallback-stage">
          <div className="orb-fallback-center">
            <div className="orb-wireframe" aria-hidden="true">
              <div className="orb-wireframe-inner" />
            </div>
            <div className="orb-telemetry-capsule">
              <span className="orb-status-dot" aria-hidden="true" />
              <span>{statusLabel}</span>
            </div>
          </div>

          <aside className="orb-fallback-hud" aria-hidden="true">
            <div className="orb-hud-bar orb-hud-bar-sm" />
            <div className="orb-hud-bar orb-hud-bar-lg" />
            <div className="orb-hud-bar orb-hud-bar-md" />
            <div className="orb-hud-bar orb-hud-bar-md" />
          </aside>
        </div>
      </main>
    );
  }

  return (
    <main className="route-fallback editorial-page" role="status" aria-live="polite" aria-busy="true">
      <div className="ed-container route-fallback-inner">
        <div className={`route-status-pill ${route === 'sensors' ? 'amber' : 'emerald'}`}>
          <span className="route-status-dot" aria-hidden="true" />
          <span>{statusLabel}</span>
        </div>

        {route === 'papers' && (
          <div aria-hidden="true">
            <div className="ed-skel" style={{ width: 'min(520px, 78%)', height: 38, margin: '18px 0 12px' }} />
            <div className="ed-skel" style={{ width: 'min(420px, 62%)', height: 16, marginBottom: 28 }} />
            <div className="route-skel-papers-grid">
              {[0, 1].map((idx) => (
                <div key={idx} className="route-skel-card">
                  <div className="ed-skel" style={{ width: 110, height: 20, borderRadius: 999, marginBottom: 14 }} />
                  <div className="ed-skel" style={{ width: '88%', height: 22, marginBottom: 10 }} />
                  <div className="ed-skel" style={{ width: '64%', height: 22, marginBottom: 18 }} />
                  <div className="ed-skel" style={{ width: '100%', height: 13, marginBottom: 8 }} />
                  <div className="ed-skel" style={{ width: '94%', height: 13, marginBottom: 8 }} />
                  <div className="ed-skel" style={{ width: '76%', height: 13 }} />
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'mcp' && (
          <div aria-hidden="true">
            <div className="ed-skel" style={{ width: 'min(480px, 76%)', height: 38, margin: '18px 0 12px' }} />
            <div className="ed-skel" style={{ width: 'min(380px, 58%)', height: 16, marginBottom: 28 }} />
            <div className="route-skel-mcp-grid">
              <div className="route-skel-card">
                <div className="ed-skel" style={{ width: '48%', height: 14, marginBottom: 16 }} />
                <div className="ed-skel" style={{ width: '100%', height: 38, marginBottom: 12 }} />
                <div className="ed-skel" style={{ width: '100%', height: 38, marginBottom: 12 }} />
                <div className="ed-skel" style={{ width: '82%', height: 38 }} />
              </div>
              <div className="route-skel-code-card">
                <div className="route-skel-code-line" style={{ width: '42%' }} />
                <div className="route-skel-code-line" style={{ width: '86%' }} />
                <div className="route-skel-code-line" style={{ width: '74%' }} />
                <div className="route-skel-code-line" style={{ width: '62%' }} />
              </div>
            </div>
          </div>
        )}

        {route === 'sensors' && (
          <div aria-hidden="true">
            <div className="ed-skel" style={{ width: 'min(580px, 84%)', height: 38, margin: '18px 0 12px' }} />
            <div className="ed-skel" style={{ width: 'min(460px, 68%)', height: 16, marginBottom: 28 }} />
            <div className="route-skel-sensors-grid">
              <div className="route-skel-card">
                <div className="ed-skel" style={{ width: '44%', height: 14, marginBottom: 16 }} />
                <div className="ed-skel" style={{ width: '100%', height: 76, marginBottom: 12 }} />
                <div className="ed-skel" style={{ width: '100%', height: 76 }} />
              </div>
              <div className="route-skel-card">
                <div className="ed-skel" style={{ width: '56%', height: 14, marginBottom: 14 }} />
                <div className="ed-skel" style={{ width: '72%', height: 36, marginBottom: 16 }} />
                <div className="ed-skel" style={{ width: '100%', height: 14, marginBottom: 10 }} />
                <div className="ed-skel" style={{ width: '86%', height: 14 }} />
              </div>
            </div>
            <div className="route-skel-plate" />
          </div>
        )}

        {route === 'dispatch' && (
          <div className="route-skel-dispatch-grid" aria-hidden="true">
            <div>
              <div className="ed-skel" style={{ width: 'min(260px, 68%)', height: 84, borderRadius: 12, margin: '20px 0 16px' }} />
              <div className="ed-skel" style={{ width: '88%', height: 24, marginBottom: 12 }} />
              <div className="ed-skel" style={{ width: '74%', height: 15, marginBottom: 10 }} />
              <div className="ed-skel" style={{ width: '56%', height: 15, marginBottom: 22 }} />
              <div style={{ display: 'flex', gap: 12 }}>
                <div className="ed-skel" style={{ width: 168, height: 44, borderRadius: 999 }} />
                <div className="ed-skel" style={{ width: 144, height: 44, borderRadius: 999 }} />
              </div>
            </div>
            <div className="route-skel-card">
              <div className="ed-skel" style={{ width: '42%', height: 12, marginBottom: 18 }} />
              <div className="ed-skel" style={{ width: '100%', height: 38, marginBottom: 12 }} />
              <div className="ed-skel" style={{ width: '100%', height: 38, marginBottom: 12 }} />
              <div className="ed-skel" style={{ width: '100%', height: 38, marginBottom: 12 }} />
              <div className="ed-skel" style={{ width: '100%', height: 38 }} />
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
