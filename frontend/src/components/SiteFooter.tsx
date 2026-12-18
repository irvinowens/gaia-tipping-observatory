import React from 'react';
import { GlobalState, HabitabilityIndex } from '../types';

interface SiteFooterProps {
  globalState: GlobalState;
  habitability: HabitabilityIndex;
  githubUrl: string;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({
  globalState,
  habitability,
  githubUrl,
}) => {
  return (
    <footer className="site-footer">
      <div className="ed-container">
        <div className="footer-grid">
          <div>
            <strong>GAIA Tipping Observatory</strong> &bull; {habitability.model_version} &bull;{' '}
            {globalState.engine_version}
            <div style={{ marginTop: 4 }}>
              Data sources: NOAA Global Monitoring Laboratory, NASA GISTEMP v4, NASA POWER MERRA-2.
              Monthly open-sensor discovery &amp; quarterly audit cadence (Jan / Apr / Jul / Oct 18).
            </div>
          </div>

          <div className="footer-right-col">
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                Source Repository
              </a>
              <a href={`${githubUrl}/issues`} target="_blank" rel="noopener noreferrer">
                Report Bug / Critique Paper
              </a>
              <a href="/api/alerts/rss" target="_blank" rel="noopener noreferrer">
                RSS Alerts Feed
              </a>
              <a href="/.well-known/mcp.json" target="_blank" rel="noopener noreferrer">
                MCP Discovery JSON
              </a>
            </div>

            <a
              href="https://antigravity.google/"
              target="_blank"
              rel="noopener noreferrer"
              className="ag-credit-badge"
              aria-label="Made and maintained with Antigravity"
            >
              <img
                src="/antigravity-logo.svg"
                alt="Google Antigravity logo"
                width={20}
                height={20}
                className="ag-credit-logo"
              />
              <span>Made and maintained with Antigravity</span>
            </a>
          </div>
        </div>

        <div className="footer-legal">
          <span>Copyright &copy; 2027 Irvin Owens Jr.</span>
          <span aria-hidden="true">&bull;</span>
          <span>
            The views and opinions expressed on this site are solely those of Irvin Owens Jr. and
            do not represent the views, policies, or positions of his employer.
          </span>
        </div>
      </div>
    </footer>
  );
};
