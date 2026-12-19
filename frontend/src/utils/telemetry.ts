/**
 * Privacy-first, zero-PII first-party resonance telemetry helper.
 * Sends strictly allowlisted, anonymous interaction counts to POST /api/telemetry/event.
 * Never sets cookies, never generates visitor IDs, and fails silently offline.
 */

export type SiteTelemetryEvent =
  | 'page_view'
  | 'element_inspect'
  | 'simulation_run'
  | 'paper_view'
  | 'paper_action'
  | 'mcp_portal_action'
  | 'regime_switch';

export function trackSiteEvent(
  event: SiteTelemetryEvent,
  target: string,
  detail?: string,
  referrer?: string
): void {
  if (typeof window === 'undefined' || !window.location.protocol.startsWith('http')) {
    return;
  }
  try {
    const payload: Record<string, string> = { event, target };
    if (detail) payload.detail = detail;
    if (referrer) payload.referrer = referrer;
    void fetch('/api/telemetry/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-critical telemetry must never interrupt UI
  }
}
