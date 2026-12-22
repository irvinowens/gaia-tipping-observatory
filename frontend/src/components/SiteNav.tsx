import React from 'react';
import { BookOpen, Code2, Compass, Globe, Github, LogIn, LogOut, Radio } from 'lucide-react';
import type { User } from 'firebase/auth';

export type SiteRoute = 'dispatch' | 'globe' | 'papers' | 'mcp' | 'sensors';

interface SiteNavProps {
  route: SiteRoute;
  onNavigate: (r: SiteRoute) => void;
  habitabilityPct: number | null;
  quarterLabel: string;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  githubUrl: string;
}

const NAV_ITEMS: Array<{
  id: SiteRoute;
  label: string;
  shortLabel: string;
  icon: React.FC<{ size?: number }>;
  badge?: string;
}> = [
  { id: 'dispatch', label: 'Dispatch', shortLabel: 'Dispatch', icon: Compass },
  { id: 'globe', label: '3D Earth', shortLabel: '3D Earth', icon: Globe },
  { id: 'papers', label: 'Scientific Papers', shortLabel: 'Papers', icon: BookOpen },
  { id: 'mcp', label: 'MCP & API', shortLabel: 'MCP', icon: Code2 },
  { id: 'sensors', label: 'Sensors', shortLabel: 'Sensors', icon: Radio, badge: 'ALPHA' },
];

export const SiteNav: React.FC<SiteNavProps> = ({
  route,
  onNavigate,
  habitabilityPct,
  quarterLabel,
  user,
  onSignIn,
  onSignOut,
  githubUrl,
}) => {
  const isOrbital = route === 'globe';

  return (
    <>
      <header className={`site-nav ${isOrbital ? 'orbital' : ''}`}>
        <div className="site-nav-inner">
          <button
            className="brand-btn"
            onClick={() => onNavigate('dispatch')}
            aria-label="GAIA Tipping Observatory Home"
          >
            <span className="brand-emblem" aria-hidden="true" />
            <div className="brand-text">
              <div className="brand-name">
                <span className="brand-name-full">GAIA Tipping Observatory</span>
                <span className="brand-name-short">GAIA Observatory</span>
              </div>
              <div className="brand-sub">
                <span className="hide-xs">GAIA-HSMC v2.0 &bull; </span>
                <span>{quarterLabel}</span>
              </div>
            </div>
          </button>

          <nav className="nav-links" aria-label="Primary Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  id={`nav-${item.id}`}
                  className={`nav-tab ${route === item.id ? 'active' : ''}`}
                  onClick={() => onNavigate(item.id)}
                  aria-current={route === item.id ? 'page' : undefined}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                  {item.badge && (
                    <>
                      <span className="nav-alpha-pill">{item.badge}</span>
                      <span className="nav-alpha-dot" aria-hidden="true" />
                    </>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="nav-right">
            {habitabilityPct !== null && (
              <button
                className="nav-pill-stat"
                onClick={() => onNavigate('dispatch')}
                title="View Biosphere Habitability Index"
              >
                <span className="hide-xs">P(Habitable)</span>
                <span>{habitabilityPct.toFixed(1)}%</span>
              </button>
            )}

            <a
              href={`${githubUrl}/issues`}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-gh-link hide-sm"
              title="Open GitHub Source & Peer-Review Issue Tracker"
            >
              <Github size={14} />
              <span>Issues</span>
            </a>

            {isOrbital && (
              user ? (
                <button
                  id="btn-sign-out"
                  className="nav-gh-link"
                  onClick={onSignOut}
                  title={`Signed in as ${user.email || user.displayName}`}
                >
                  <LogOut size={14} />
                  <span className="hide-sm">Sign out</span>
                </button>
              ) : (
                <button
                  id="btn-sign-in"
                  className="nav-gh-link"
                  onClick={onSignIn}
                  title="Sign in with Google to save custom scenarios and manage tipping-point alert subscriptions"
                >
                  <LogIn size={14} />
                  <span className="hide-sm">Sign in</span>
                </button>
              )
            )}
          </div>
        </div>
      </header>

      <nav className={`mobile-bottom-nav ${isOrbital ? 'orbital' : ''}`} aria-label="Mobile Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              id={`mnav-${item.id}`}
              className={`mobile-tab-btn ${route === item.id ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
              aria-current={route === item.id ? 'page' : undefined}
            >
              {item.badge && <span className="mobile-alpha-dot" aria-hidden="true" />}
              <Icon size={18} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
