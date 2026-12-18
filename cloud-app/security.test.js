import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCanonicalBaseUrl,
  isPublicIp,
  validateSimulationParams,
  validateWebhookUrl,
} from './security.js';
import { handleMcpRpc } from './mcp.js';

test('isPublicIp blocks loopback, RFC1918, metadata, CGNAT, and private IPv6', () => {
  const blocked = [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.5.1',
    '192.168.1.10',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
    '2001:db8::1',
  ];
  for (const ip of blocked) {
    assert.equal(isPublicIp(ip), false, `Expected ${ip} to be blocked`);
  }
  assert.equal(isPublicIp('93.184.216.34'), true);
  assert.equal(isPublicIp('2606:4700:4700::1111'), true);
});

test('validateWebhookUrl rejects SSRF vectors and accepts public HTTPS webhooks', async () => {
  const fakePublicDns = async () => [{ address: '93.184.216.34', family: 4 }];
  const fakePrivateDns = async () => [{ address: '169.254.169.254', family: 4 }];

  assert.equal((await validateWebhookUrl('', fakePublicDns)).ok, true);
  assert.equal((await validateWebhookUrl('http://example.com/hook', fakePublicDns)).ok, false);
  assert.equal((await validateWebhookUrl('https://169.254.169.254/computeMetadata/v1/', fakePublicDns)).ok, false);
  assert.equal((await validateWebhookUrl('https://127.0.0.1/hook', fakePublicDns)).ok, false);
  assert.equal((await validateWebhookUrl('https://localhost/hook', fakePublicDns)).ok, false);
  assert.equal((await validateWebhookUrl('https://metadata.google.internal/hook', fakePublicDns)).ok, false);
  assert.equal((await validateWebhookUrl('https://user:pass@example.com/hook', fakePublicDns)).ok, false);
  assert.equal((await validateWebhookUrl('https://example.com:8443/hook', fakePublicDns)).ok, false);
  assert.equal((await validateWebhookUrl('https://rebind.example.com/hook', fakePrivateDns)).ok, false);

  const valid = await validateWebhookUrl('https://hooks.example.org/gaia', fakePublicDns);
  assert.equal(valid.ok, true);
  assert.equal(valid.url, 'https://hooks.example.org/gaia');
});

test('getCanonicalBaseUrl ignores spoofed hosts and preserves allowlisted hosts', () => {
  assert.equal(getCanonicalBaseUrl({ hostname: 'evil.attacker.com' }), 'https://gaiatippingobservatory.com');
  assert.equal(getCanonicalBaseUrl({ hostname: 'gaiatippingobservatory.org' }), 'https://gaiatippingobservatory.org');
  assert.equal(getCanonicalBaseUrl({ hostname: 'www.gaiatippingobservatory.com' }), 'https://www.gaiatippingobservatory.com');
});

test('validateSimulationParams rejects NaN, out-of-range coordinates, and unknown elements', () => {
  const els = [{ id: 'amazon_southern_eastern_arc', primary_gas: 'CO2', center_lat: -9, center_lon: -56 }];
  assert.equal(validateSimulationParams({ source_lat: 999 }, els).ok, false);
  assert.equal(validateSimulationParams({ source_lon: Number.NaN }, els).ok, false);
  assert.equal(validateSimulationParams({ multiplier: 99 }, els).ok, false);
  assert.equal(validateSimulationParams({ start_quarter: 2.5 }, els).ok, false);
  assert.equal(validateSimulationParams({ gas: 'SF6' }, els).ok, false);
  assert.equal(validateSimulationParams({ element_id: '../etc/passwd' }, els).ok, false);
  assert.equal(validateSimulationParams({ element_id: 'amazon_southern_eastern_arc', multiplier: 2.0, start_quarter: 3 }, els).ok, true);
});

test('handleMcpRpc sanitizes internal errors and prompt focus strings', async () => {
  const brokenProvider = {
    getHabitability: async () => {
      throw new Error('SECRET_INTERNAL_STACK_PATH /srv/private/db');
    },
    getGlobalState: async () => ({ elements: [], alerts: [], manifest: {} }),
    getBenchmarks: async () => ({}),
    getDispatch: async () => ({}),
    getQuarterlyReviews: async () => [],
  };

  const errReply = await handleMcpRpc(
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'gaia_get_habitability_index', arguments: {} } },
    brokenProvider
  );
  assert.equal(errReply.error.code, -32603);
  assert.equal(errReply.error.message, 'Internal server error');
  assert.ok(!JSON.stringify(errReply).includes('SECRET_INTERNAL_STACK_PATH'));

  const promptReply = await handleMcpRpc(
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'prompts/get',
      params: { name: 'brief_climate_tipping_alerts', arguments: { focus_region: 'Arctic <script>alert(1)</script>' } },
    },
    brokenProvider
  );
  assert.ok(!promptReply.result.messages[0].content.text.includes('<script>'));
});
