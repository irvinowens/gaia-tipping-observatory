import dns from 'node:dns/promises';
import net from 'node:net';

export const CANONICAL_BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://gaiatippingobservatory.com').replace(/\/+$/, '');

export const ALLOWED_PUBLIC_HOSTS = new Set([
  'gaiatippingobservatory.com',
  'www.gaiatippingobservatory.com',
  'gaiatippingobservatory.org',
  'www.gaiatippingobservatory.org',
  'gaia-tipping-observatory-791542423367.us-east1.run.app',
  'gaia-tipping-observatory-eik2j77j5a-ue.a.run.app',
]);

export const ALLOWED_WEB_ORIGINS = new Set([
  'https://gaiatippingobservatory.com',
  'https://www.gaiatippingobservatory.com',
  'https://gaiatippingobservatory.org',
  'https://www.gaiatippingobservatory.org',
  'https://gaia-tipping-observatory-791542423367.us-east1.run.app',
  'https://gaia-tipping-observatory-eik2j77j5a-ue.a.run.app',
  ...(!process.env.K_SERVICE ? ['http://localhost:5173', 'http://localhost:8080', 'http://127.0.0.1:8080'] : []),
]);

export function getCanonicalBaseUrl(req) {
  const rawHost = String(req?.hostname || '').toLowerCase().replace(/:\d+$/, '');
  if (ALLOWED_PUBLIC_HOSTS.has(rawHost)) {
    return `https://${rawHost}`;
  }
  return CANONICAL_BASE_URL;
}

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inCidr4(ipInt, networkStr, prefixLen) {
  const netInt = ipv4ToInt(networkStr);
  if (netInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

export function isPublicIp(address) {
  if (typeof address !== 'string' || !address) return false;
  const lower = address.toLowerCase().trim();

  if (net.isIPv4(lower)) {
    const ipInt = ipv4ToInt(lower);
    if (ipInt === null) return false;
    const blockedRanges = [
      ['0.0.0.0', 8],       // "This host" / unspecified
      ['10.0.0.0', 8],      // RFC1918
      ['100.64.0.0', 10],   // CGNAT (RFC6598)
      ['127.0.0.0', 8],     // Loopback
      ['169.254.0.0', 16],  // Link-local & Cloud metadata (169.254.169.254)
      ['172.16.0.0', 12],   // RFC1918
      ['192.0.0.0', 24],    // IETF Protocol Assignments
      ['192.0.2.0', 24],    // TEST-NET-1
      ['192.168.0.0', 16],  // RFC1918
      ['198.18.0.0', 15],   // Benchmarking
      ['198.51.100.0', 24], // TEST-NET-2
      ['203.0.113.0', 24],  // TEST-NET-3
      ['224.0.0.0', 4],     // Multicast
      ['240.0.0.0', 4],     // Reserved / Broadcast
    ];
    return !blockedRanges.some(([netAddr, bits]) => inCidr4(ipInt, netAddr, bits));
  }

  if (net.isIPv6(lower)) {
    // Unwrap IPv4-mapped IPv6 (e.g. ::ffff:169.254.169.254 or ::ffff:a9fe:a9fe)
    const mappedV4 = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedV4) {
      return isPublicIp(mappedV4[1]);
    }
    const mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPublicIp(v4);
    }
    // Block unspecified, loopback, ULA (fc00::/7), link-local (fe80::/10), site-local (fec0::/10), multicast (ff00::/8), NAT64 (64:ff9b::/96), doc (2001:db8::/32)
    if (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      /^fe[89ab]/.test(lower) ||
      /^fe[cdef]/.test(lower) ||
      lower.startsWith('ff') ||
      lower.startsWith('::ffff:') ||
      lower.startsWith('64:ff9b:') ||
      lower.startsWith('2001:db8:') ||
      lower.startsWith('100::')
    ) {
      return false;
    }
    // Only allow standard global unicast IPv6 (2000::/3 -> starts with 2 or 3)
    return /^[23][0-9a-f]{0,3}:/.test(lower);
  }

  return false;
}

const BLOCKED_HOST_SUFFIXES = [
  '.local',
  '.internal',
  '.localhost',
  '.arpa',
  '.home',
  '.lan',
  '.corp',
  '.intranet',
  '.localdomain',
];

export async function validateWebhookUrl(rawUrl, lookupFn = dns.lookup) {
  const cleanUrl = String(rawUrl ?? '').trim();
  if (!cleanUrl) {
    return { ok: true, url: '' };
  }
  if (cleanUrl.length > 512) {
    return { ok: false, error: 'webhookUrl exceeds maximum length (512 characters).' };
  }

  let parsed;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    return { ok: false, error: 'webhookUrl must be a valid HTTPS URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'webhookUrl must use https:// (plaintext http:// is prohibited).' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'webhookUrl must not include embedded credentials.' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, error: 'webhookUrl must use standard HTTPS port 443.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || !host.includes('.') || net.isIP(host) !== 0) {
    return { ok: false, error: 'webhookUrl must target a public domain name (IP literals are prohibited).' };
  }
  if (
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))
  ) {
    return { ok: false, error: 'webhookUrl hostname is not publicly routable.' };
  }

  let records;
  try {
    records = await lookupFn(host, { all: true, verbatim: true });
  } catch {
    return { ok: false, error: 'webhookUrl hostname could not be resolved.' };
  }

  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, error: 'webhookUrl hostname resolved to no addresses.' };
  }
  for (const rec of records) {
    if (!isPublicIp(rec.address)) {
      return { ok: false, error: 'webhookUrl resolves to a private, loopback, or restricted IP range.' };
    }
  }

  return { ok: true, url: parsed.toString() };
}

// Shared in-process concurrency guard for CPU-bound spherical dispersion simulations
export const MAX_CONCURRENT_SIMULATIONS = 3;
let activeSimulations = 0;

export async function runWithSimulationPermit(fn) {
  if (activeSimulations >= MAX_CONCURRENT_SIMULATIONS) {
    const err = new Error('Simulation capacity temporarily saturated; please retry shortly.');
    err.statusCode = 429;
    err.rpcCode = -32029;
    throw err;
  }
  activeSimulations += 1;
  try {
    return await fn();
  } finally {
    activeSimulations -= 1;
  }
}

export function validateSimulationParams(raw, elements) {
  const { element_id, source_lat, source_lon, gas, multiplier = 1.0, start_quarter = 3 } = raw || {};

  let el = null;
  if (element_id !== undefined && element_id !== null && element_id !== '') {
    if (typeof element_id !== 'string' || !/^[a-z0-9_]{1,64}$/.test(element_id)) {
      return { ok: false, error: 'Invalid element_id format.' };
    }
    el = elements.find((e) => e.id === element_id) || null;
    if (!el) {
      return { ok: false, error: 'Unknown element_id.' };
    }
  }

  const multNum = Number(multiplier);
  if (!Number.isFinite(multNum) || multNum < 0.2 || multNum > 5.0) {
    return { ok: false, error: 'multiplier must be a finite number between 0.2 and 5.0.' };
  }

  const targetGas = gas === undefined || gas === null || gas === '' ? el?.primary_gas || 'CH4' : String(gas);
  if (!['CO2', 'CH4', 'N2O'].includes(targetGas)) {
    return { ok: false, error: 'gas must be one of CO2, CH4, or N2O.' };
  }

  const latNum = source_lat === undefined || source_lat === null || source_lat === '' ? el?.center_lat ?? 68.5 : Number(source_lat);
  const lonNum = source_lon === undefined || source_lon === null || source_lon === '' ? el?.center_lon ?? 145.0 : Number(source_lon);
  if (!Number.isFinite(latNum) || latNum < -89 || latNum > 89) {
    return { ok: false, error: 'source_lat must be a finite number between -89 and 89.' };
  }
  if (!Number.isFinite(lonNum) || lonNum < -180 || lonNum > 180) {
    return { ok: false, error: 'source_lon must be a finite number between -180 and 180.' };
  }

  const qNum = Number(start_quarter);
  if (!Number.isInteger(qNum) || qNum < 1 || qNum > 4) {
    return { ok: false, error: 'start_quarter must be an integer between 1 and 4.' };
  }

  return {
    ok: true,
    el,
    multiplier: multNum,
    gas: targetGas,
    lat: latNum,
    lon: lonNum,
    startQuarter: qNum,
  };
}
