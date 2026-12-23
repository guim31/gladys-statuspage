// -----------------------------------------------------------------------------
// The Statuspage client and the configuration, against the real answers
// recorded on 23/12/2026 (test/fixtures/statuspage): Atlassian Statuspage
// (GitHub, Cloudflare, Nabu Casa) and incident.io in the same format (Notion,
// Supabase), then every error a page can answer.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KNOWN_SERVICES } from '../src/catalog.js';
import { normalizeConfig, pageKeyOf, parsePageUrl } from '../src/config.js';
import {
  ERROR_KINDS,
  StatuspageError,
  fetchSummary,
  isRunning,
  normalizeSummary,
} from '../src/statuspage/client.js';
import { PAGES, fixture, networkError } from './helpers/fakeStatuspage.js';

const serve = (status, body) => async () => ({ status, body });

test('GitHub, all operational: indicator, components, no incident', () => {
  const summary = normalizeSummary(fixture('github'), PAGES.github);
  assert.equal(summary.name, 'GitHub');
  assert.equal(summary.indicator, 'none');
  assert.ok(summary.components.length >= 10);
  assert.ok(summary.components.some((c) => c.name === 'Actions' && c.status === 'operational'));
  assert.deepEqual(summary.incidents, []);
  assert.deepEqual(summary.maintenances, []);
});

test('Cloudflare, minor outage: incidents newest first, their components, maintenances', () => {
  const summary = normalizeSummary(fixture('cloudflare'), PAGES.cloudflare);
  assert.equal(summary.indicator, 'minor');
  assert.deepEqual(
    summary.incidents.map((i) => [i.id, i.status, i.impact]),
    [
      ['qknwl1v68721', 'investigating', 'minor'],
      ['0ocqieaifg7h', 'identified', 'minor'],
    ],
  );
  const warp = summary.components.find((c) => c.name === 'WARP');
  assert.deepEqual(summary.incidents[0].componentIds, [warp.id]);
  assert.equal(
    summary.incidents[0].url,
    'https://www.cloudflarestatus.com/incidents/qknwl1v68721',
    'the shortlink',
  );
  assert.equal(summary.incidents[0].startedAt, Date.parse('2026-12-18T07:25:49.797Z'));
  const statuses = new Set(summary.components.map((c) => c.status));
  for (const status of [
    'operational',
    'degraded_performance',
    'partial_outage',
    'under_maintenance',
  ]) {
    assert.ok(statuses.has(status), status);
  }
  assert.ok(summary.components.some((c) => c.group));
  assert.equal(summary.maintenances.length, 2);
  assert.ok(summary.maintenances.every((m) => m.status === 'scheduled'));
});

test('incident.io pages: lists left out, no started_at, upper-case ids', () => {
  const notion = normalizeSummary(fixture('notion'), PAGES.notion);
  assert.equal(notion.indicator, 'minor');
  assert.deepEqual(notion.maintenances, [], 'no scheduled_maintenances key');
  assert.equal(notion.incidents.length, 1);
  assert.equal(notion.incidents[0].id, '01maf3dtc174btc2e61vh781yn');
  assert.equal(notion.incidents[0].startedAt, Date.parse('2026-12-22T14:45:28Z'), 'created_at');
  assert.equal(
    notion.incidents[0].url,
    'https://www.notion-status.com/incidents/01MAF3DTC174BTC2E61VH781YN',
  );
  const supabase = normalizeSummary(fixture('supabase'), PAGES.supabase);
  assert.deepEqual(supabase.incidents, [], 'no incidents key');
  assert.equal(supabase.maintenances.length, 2);
});

test('Nabu Casa: an incident in monitoring while the indicator says none', () => {
  const summary = normalizeSummary(fixture('nabucasa'), PAGES.nabucasa);
  assert.equal(summary.indicator, 'none');
  assert.equal(summary.incidents[0].status, 'monitoring');
});

test('a maintenance runs by its state, or by its window when the state is missing', () => {
  const now = Date.UTC(2026, 11, 23, 15);
  const base = { status: 'scheduled', scheduledFor: now - 1000, scheduledUntil: now + 1000 };
  assert.equal(isRunning(base, now), false, 'scheduled: not yet started by the page');
  assert.equal(isRunning({ ...base, status: 'in_progress' }, now), true);
  assert.equal(isRunning({ ...base, status: 'verifying' }, now), true);
  assert.equal(isRunning({ ...base, status: 'completed' }, now), false);
  assert.equal(isRunning({ ...base, status: '' }, now), true);
  assert.equal(isRunning({ ...base, status: '' }, now + 2000), false);
});

test('fetchSummary reads /api/v2/summary.json of the page', async () => {
  const urls = [];
  const summary = await fetchSummary(PAGES.github, async (url) => {
    urls.push(url);
    return { status: 200, body: JSON.stringify(fixture('github')) };
  });
  assert.deepEqual(urls, ['https://www.githubstatus.com/api/v2/summary.json']);
  assert.equal(summary.name, 'GitHub');
});

test('fetchSummary: every failure has its kind', async () => {
  const cases = [
    [serve(404, 'Not found'), ERROR_KINDS.NOT_FOUND],
    [serve(429, ''), ERROR_KINDS.RATE_LIMITED],
    [serve(503, 'Service unavailable'), ERROR_KINDS.UNREACHABLE],
    [serve(403, 'Forbidden'), ERROR_KINDS.HTTP],
    [serve(200, '<!doctype html><title>Status</title>'), ERROR_KINDS.NOT_STATUSPAGE],
    [serve(200, '{"status":"ok"}'), ERROR_KINDS.NOT_STATUSPAGE],
    [serve(200, '{"page":{"name":"x"},"status":{}}'), ERROR_KINDS.NOT_STATUSPAGE],
    [
      async () => {
        throw networkError();
      },
      ERROR_KINDS.UNREACHABLE,
    ],
  ];
  for (const [request, kind] of cases) {
    await assert.rejects(
      fetchSummary('https://status.example.com', request),
      (err) => err instanceof StatuspageError && err.kind === kind,
      kind,
    );
  }
});

test('an address typed by the user becomes the base URL of the page', () => {
  assert.equal(parsePageUrl('www.githubstatus.com'), 'https://www.githubstatus.com');
  assert.equal(parsePageUrl(' https://www.githubstatus.com/ '), 'https://www.githubstatus.com');
  assert.equal(
    parsePageUrl('https://www.githubstatus.com/api/v2/summary.json'),
    'https://www.githubstatus.com',
  );
  assert.equal(
    parsePageUrl('https://Status.Example.com/incidents/abc'),
    'https://status.example.com',
  );
  assert.equal(parsePageUrl('http://status.example.com/team'), 'http://status.example.com/team');
  for (const bad of [
    '',
    'not-an-address',
    'ftp://status.example.com',
    'https://user:pw@status.example.com',
    'http://[::1',
  ]) {
    assert.equal(parsePageUrl(bad), null, bad);
  }
});

test('the key of a page is its host without www., stable and safe', () => {
  assert.equal(pageKeyOf('https://www.githubstatus.com'), 'githubstatus-com');
  assert.equal(pageKeyOf('http://www.githubstatus.com'), 'githubstatus-com');
  assert.equal(pageKeyOf('https://status.example.com/team'), 'status-example-com-team');
  const keys = KNOWN_SERVICES.map((service) => service.key);
  assert.equal(new Set(keys).size, keys.length, 'one key per known service');
  for (const service of KNOWN_SERVICES) {
    assert.match(service.key, /^[a-z0-9][a-z0-9-]*$/);
    assert.equal(parsePageUrl(service.url), service.url, `${service.name}: a clean address`);
  }
});

test('the configuration: pages separated by commas, spaces or lines; components compared loosely', () => {
  const config = normalizeConfig({
    pages: 'status.example.com, https://www.githubstatus.com/history\nstatus.example.com nope',
    components: ' Git  Operations ;Actions, actions,Côté',
    poll_interval: '900',
    language: 'de',
  });
  assert.deepEqual(config.pages, [
    { key: 'status-example-com', url: 'https://status.example.com' },
    { key: 'githubstatus-com', url: 'https://www.githubstatus.com' },
  ]);
  assert.deepEqual(config.invalidPages, ['nope']);
  assert.deepEqual(config.components, ['git operations', 'actions', 'cote']);
  assert.equal(config.pollIntervalMs, 900_000);
  assert.equal(config.language, 'de');
  const defaults = normalizeConfig({ poll_interval: '60', language: 'it' });
  assert.equal(defaults.pollIntervalMs, 300_000, 'never more often than 5 minutes');
  assert.equal(defaults.language, 'fr');
  assert.deepEqual(defaults.pages, []);
});
