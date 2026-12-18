import React from 'react';
import { ClimateImpact, TippingElement } from '../types';

export const QuarterlyPMFChart: React.FC<{
  quarters: string[];
  pmf: number[];
  cdf: number[];
  activeIdx: number;
}> = ({ quarters, pmf, cdf, activeIdx }) => {
  const W = 352;
  const H = 122;
  const padL = 28;
  const padR = 26;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = Math.min(quarters.length, 100);
  const maxPmf = Math.max(...pmf.slice(0, n), 0.02);
  const barW = Math.max(1.5, plotW / n - 0.6);

  const cdfPoints = cdf
    .slice(0, n)
    .map((v, i) => {
      const x = padL + ((i + 0.5) / n) * plotW;
      const y = padT + (1 - Math.min(1, v)) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const curX = padL + ((Math.min(activeIdx, n - 1) + 0.5) / n) * plotW;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {/* Horizontal grid */}
      {[0, 0.5, 1].map((f) => {
        const y = padT + (1 - f) * plotH;
        return (
          <g key={f}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="2 3" />
            <text x={W - padR + 3} y={y + 3} fontSize="9" fill="#64748b" fontFamily="monospace">
              {Math.round(f * 100)}%
            </text>
          </g>
        );
      })}
      {/* Quarterly PMF bars */}
      {pmf.slice(0, n).map((v, i) => {
        const h = (v / maxPmf) * plotH;
        const x = padL + (i / n) * plotW;
        const isCur = i === activeIdx;
        return (
          <rect
            key={i}
            x={x}
            y={padT + plotH - h}
            width={barW}
            height={Math.max(0.5, h)}
            fill={isCur ? '#f97316' : 'rgba(56, 189, 248, 0.58)'}
          />
        );
      })}
      {/* Cumulative CDF curve */}
      <polyline fill="none" stroke="#f97316" strokeWidth="1.6" points={cdfPoints} />
      {/* Active quarter cursor */}
      <line x1={curX} y1={padT} x2={curX} y2={padT + plotH} stroke="#f1f5f9" strokeWidth="1" strokeDasharray="2 2" />
      {/* X-axis ticks */}
      {[0, 24, 48, 72, n - 1].map((idx) => (
        <text
          key={idx}
          x={padL + (idx / n) * plotW}
          y={H - 5}
          fontSize="9"
          fill="#94a3b8"
          fontFamily="monospace"
          textAnchor={idx === n - 1 ? 'end' : idx === 0 ? 'start' : 'middle'}
        >
          {quarters[idx]?.slice(0, 4)}
        </text>
      ))}
    </svg>
  );
};

export const TemperatureImpactChart: React.FC<{
  impact: ClimateImpact;
  activeYearIdx: number;
}> = ({ impact, activeYearIdx }) => {
  const W = 352;
  const H = 122;
  const padL = 36;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = impact.horizons_yr.length;
  const maxVal = Math.max(...impact.delta_T_arctic_C, 0.02) * 1.1;

  const toPath = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = padL + (i / Math.max(1, n - 1)) * plotW;
        const y = padT + (1 - v / maxVal) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const curX = padL + (Math.min(activeYearIdx, n - 1) / Math.max(1, n - 1)) * plotW;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {[0, 0.5, 1].map((f) => {
        const y = padT + (1 - f) * plotH;
        return (
          <g key={f}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="2 3" />
            <text x={padL - 4} y={y + 3} fontSize="9" fill="#64748b" fontFamily="monospace" textAnchor="end">
              +{(f * maxVal).toFixed(2)}°
            </text>
          </g>
        );
      })}
      <polyline fill="none" stroke="#ef4444" strokeWidth="1.8" points={toPath(impact.delta_T_arctic_C)} />
      <polyline fill="none" stroke="#38bdf8" strokeWidth="1.8" points={toPath(impact.delta_T_global_C)} />
      <line x1={curX} y1={padT} x2={curX} y2={padT + plotH} stroke="#f1f5f9" strokeWidth="1" strokeDasharray="2 2" />
      {[0, 9, 24, 49].filter((i) => i < n).map((i) => (
        <text
          key={i}
          x={padL + (i / Math.max(1, n - 1)) * plotW}
          y={H - 5}
          fontSize="9"
          fill="#94a3b8"
          fontFamily="monospace"
          textAnchor={i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle'}
        >
          +{impact.horizons_yr[i]}y
        </text>
      ))}
    </svg>
  );
};

export const ResilienceTraceChart: React.FC<{ element: TippingElement }> = ({ element }) => {
  const obs = element.recent_observations;
  const W = 352;
  const H = 92;
  const padL = 30;
  const padR = 10;
  const padT = 10;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const lam = obs.lambda_eff;
  const n = lam.length;
  const maxLam = Math.max(...lam, 1.5);
  const pts = lam
    .map((v, i) => {
      const x = padL + (i / Math.max(1, n - 1)) * plotW;
      const y = padT + (1 - Math.max(0, v) / maxLam) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="rgba(239,68,68,0.45)" strokeDasharray="3 3" />
      <text x={padL - 4} y={padT + 6} fontSize="8.5" fill="#64748b" fontFamily="monospace" textAnchor="end">
        {maxLam.toFixed(1)}
      </text>
      <text x={padL - 4} y={padT + plotH + 2} fontSize="8.5" fill="#ef4444" fontFamily="monospace" textAnchor="end">
        0.0
      </text>
      <polyline fill="none" stroke="#10b981" strokeWidth="1.7" points={pts} />
      <text x={padL} y={H - 4} fontSize="8.5" fill="#94a3b8" fontFamily="monospace">
        {obs.quarters[0]}
      </text>
      <text x={W - padR} y={H - 4} fontSize="8.5" fill="#94a3b8" fontFamily="monospace" textAnchor="end">
        {obs.quarters[n - 1]}
      </text>
    </svg>
  );
};
