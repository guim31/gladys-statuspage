// -----------------------------------------------------------------------------
// The integration end to end, against the SDK's fake Gladys and the recorded
// pages: discovery, states of the added devices, components, the scene events
// of incidents (and their memory across restarts), errors, the connection
// status, scene actions, the widget, quiet logs, and the reading timer of the
// container.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { KNOWN_SERVICES } from '../src/catalog.js';
import { FEATURE_KEYS } from '../src/devices.js';
import { TRIGGERS, WIDGET_KEY } from '../src/hub.js';
import {
  FakeStatuspage,
  componentOf,
  createClock,
  createDevices,
  createWorld,
  fixture,
  follow,
  incident,
  networkError,
  serviceOf,
} from './helpers/world.js';

const MINUTE = 60_000;
const events = (world, key) => world.fake.sceneEvents.filter((event) => event.key === key);
const state = (world, ids, key) => world.fake.lastState(ids.feature(key));

async function captureLogs(t, level, fn) {
  const lines = [];
  const write = (chunk) => {
    lines.push(...String(chunk).split('\n').filter(Boolean));
    return true;
  };
  const before = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const stdout = t.mock.method(process.stdout, 'write', write);
  const stderr = t.mock.method(process.stderr, 'write', write);
  try {
    await fn();
  } finally {
    stdout.mock.restore();
    stderr.mock.restore();
    process.env.LOG_LEVEL = before;
  }
  return lines;
}

async function widget(world, settings = {}, language = 'en') {
  const ack = await world.fake.widgetGet(WIDGET_KEY, { settings, language });
  assert.equal(ack.success, true, ack.error);
  validateWidgetContent(ack.data.content);
  return ack.data.content;
}

/** Five minutes later, a read of every followed page. */
async function step(world) {
  world.clock.advance(5 * MINUTE);
  await world.hub.pollNow();
}

test('the known services are proposed at once, without reading any page', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  assert.equal(world.fake.discoveredDevices.length, KNOWN_SERVICES.length);
  assert.ok(world.fake.discoveredDevices.some((device) => device.name === 'GitHub'));
  assert.deepEqual(world.pages.requests, []);
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('adding a service reads its page and publishes its five states', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'cloudflare');
  assert.equal(world.pages.reads('cloudflare'), 1);
  const ids = serviceOf(world, 'cloudflare');
  assert.equal(state(world, ids, FEATURE_KEYS.LEVEL), 1);
  assert.equal(state(world, ids, FEATURE_KEYS.STATUS), 'Minor outage');
  assert.equal(state(world, ids, FEATURE_KEYS.INCIDENTS), 2);
  assert.equal(
    state(world, ids, FEATURE_KEYS.INCIDENT),
    'Incorrect geo location for some Cloudflare WARP users',
    'the newest incident',
  );
  assert.equal(state(world, ids, FEATURE_KEYS.MAINTENANCE), 0, 'maintenances only scheduled');
  assert.deepEqual(world.fake.transports.at(-1), {
    device_external_id: ids.device,
    transport: 'cloud',
  });
  // Only the added page is read on the next cycles.
  await step(world);
  assert.equal(world.pages.requests.length, 2);
});

test('the feature names follow the language of the configuration, French by default', async (t) => {
  const world = await createWorld({ config: {} });
  t.after(() => world.app.stop());
  const github = world.fake.discoveredDevices.find((d) => d.name === 'GitHub');
  assert.deepEqual(
    github.features.map((f) => f.name),
    ["Niveau d'alerte", 'État', 'Incidents en cours', 'Incident en cours', 'Maintenance en cours'],
  );
  await follow(world, 'github');
  const ids = serviceOf(world, 'github');
  assert.equal(state(world, ids, FEATURE_KEYS.STATUS), 'Opérationnel');
  assert.equal(state(world, ids, FEATURE_KEYS.INCIDENT), 'Aucun incident');
  assert.equal(state(world, ids, FEATURE_KEYS.LEVEL), 0);
});

test('incident.io pages: no incident list, a maintenance in progress', async (t) => {
  const pages = new FakeStatuspage();
  pages.page('supabase').scheduled_maintenances[0].status = 'in_progress';
  const world = await createWorld({ pages });
  t.after(() => world.app.stop());
  await follow(world, 'supabase', 'notion');
  const supabase = serviceOf(world, 'supabase');
  assert.equal(state(world, supabase, FEATURE_KEYS.INCIDENTS), 0);
  assert.equal(state(world, supabase, FEATURE_KEYS.MAINTENANCE), 1);
  assert.equal(state(world, supabase, FEATURE_KEYS.LEVEL), 0);
  const notion = serviceOf(world, 'notion');
  assert.equal(
    state(world, notion, FEATURE_KEYS.INCIDENT),
    'Confluence imports into Notion not working',
  );
});

test('another page typed in the configuration is checked, named and proposed', async (t) => {
  const pages = new FakeStatuspage();
  const custom = fixture('github');
  custom.page.name = 'Example Corp';
  pages.pages.set('https://status.example.com', custom);
  const world = await createWorld({
    pages,
    config: { pages: 'https://status.example.com/history', language: 'en' },
  });
  t.after(() => world.app.stop());
  assert.equal(world.pages.reads('https://status.example.com'), 1);
  const device = world.fake.discoveredDevices.at(-1);
  assert.equal(device.name, 'Example Corp');
  assert.equal(device.external_id, serviceOf(world, 'https://status.example.com').device);
  assert.equal(world.fake.discoveredDevices.length, KNOWN_SERVICES.length + 1);
  // A known service typed again is not proposed twice.
  await world.fake.configUpdated({ pages: 'www.githubstatus.com', language: 'en' });
  assert.equal(world.fake.discoveredDevices.length, KNOWN_SERVICES.length);
});

test('a page that is not a Statuspage, or not understood, is said in the status', async (t) => {
  const pages = new FakeStatuspage();
  pages.answer('https://example.com', { status: 200, body: '<!doctype html><p>Hello' });
  const world = await createWorld({ pages, config: { pages: 'example.com', language: 'fr' } });
  t.after(() => world.app.stop());
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.equal(
    world.fake.connectionStatus.message.fr,
    'Non lues : example.com : pas une page Statuspage (API v2).',
  );
  assert.equal(world.fake.discoveredDevices.length, KNOWN_SERVICES.length, 'not proposed');

  await world.fake.configUpdated({ pages: 'https://status.missing.example.org', language: 'fr' });
  assert.equal(
    world.fake.connectionStatus.message.en,
    'Not read: status.missing.example.org: no status page at this address.',
  );
  await world.fake.configUpdated({ pages: 'nowhere', language: 'fr' });
  assert.equal(
    world.fake.connectionStatus.message.fr,
    'Adresse incomprise : nowhere. Ex. https://status.example.com',
  );
  await world.fake.configUpdated({ pages: '', language: 'fr' });
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('components named in the configuration become devices of their own', async (t) => {
  const world = await createWorld({ config: { components: 'warp, Actions', language: 'en' } });
  t.after(() => world.app.stop());
  const isComponent = (device) => device.external_id.includes(':component:');
  assert.deepEqual(world.fake.discoveredDevices.filter(isComponent), [], 'no page read yet');
  await follow(world, 'cloudflare', 'github');
  assert.deepEqual(
    world.fake.discoveredDevices
      .filter(isComponent)
      .map((d) => d.name)
      .sort(),
    ['Cloudflare · WARP', 'GitHub · Actions'],
  );
  await createDevices(world, isComponent);
  const warp = componentOf(world, 'cloudflare', 'WARP');
  const status = world.pages.page('cloudflare').components.find((c) => c.name === 'WARP').status;
  assert.equal(
    state(world, warp, FEATURE_KEYS.STATUS),
    {
      operational: 'Operational',
      degraded_performance: 'Degraded performance',
      partial_outage: 'Partial outage',
    }[status],
  );
  const actions = componentOf(world, 'github', 'Actions');
  assert.equal(state(world, actions, FEATURE_KEYS.LEVEL), 0);

  // The component goes down, then leaves the page.
  world.pages.page('github').components.find((c) => c.name === 'Actions').status = 'major_outage';
  await step(world);
  assert.equal(state(world, actions, FEATURE_KEYS.LEVEL), 3);
  assert.equal(state(world, actions, FEATURE_KEYS.STATUS), 'Major outage');
  const page = world.pages.page('github');
  page.components = page.components.filter((c) => c.name !== 'Actions');
  await step(world);
  assert.deepEqual(world.fake.transports.at(-1), {
    device_external_id: actions.device,
    transport: 'unreachable',
  });
});

test('an incident that starts and ends fires the two triggers, once each', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'github');
  const ids = serviceOf(world, 'github');
  await step(world);
  assert.deepEqual(world.fake.sceneEvents, []);

  world.pages.page('github').status = { indicator: 'major', description: 'Partial System Outage' };
  world.pages
    .page('github')
    .incidents.push(incident('abc123def456', 'Actions delayed', { impact: 'major' }));
  await step(world);
  assert.deepEqual(
    events(world, TRIGGERS.STARTED).map((e) => e.data),
    [
      {
        device: ids.device,
        impact: 'major',
        service: 'GitHub',
        title: 'Actions delayed',
        severity: 'Major',
        url: 'https://stspg.io/abc123def456',
      },
    ],
  );
  assert.equal(state(world, ids, FEATURE_KEYS.LEVEL), 2);
  assert.equal(state(world, ids, FEATURE_KEYS.INCIDENT), 'Actions delayed');

  await step(world);
  assert.equal(events(world, TRIGGERS.STARTED).length, 1, 'not twice');

  world.pages.page('github').incidents = [];
  world.pages.page('github').status = { indicator: 'none', description: 'All good' };
  await step(world);
  // Started at 14:00 (started_at), resolved at 15:20.
  assert.deepEqual(
    events(world, TRIGGERS.RESOLVED).map((e) => e.data),
    [{ device: ids.device, service: 'GitHub', title: 'Actions delayed', duration_minutes: 80 }],
  );
  assert.equal(state(world, ids, FEATURE_KEYS.INCIDENT), 'No incident');
});

test('the incidents open at the first read are known, not new', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'cloudflare', 'nabucasa');
  await step(world);
  assert.deepEqual(world.fake.sceneEvents, []);
});

test('a restart neither misses an incident nor announces one twice', async (t) => {
  const clock = createClock();
  const pages = new FakeStatuspage();
  const first = await createWorld({ clock, pages });
  await follow(first, 'github');
  const devices = first.fake.devices;
  pages.page('github').incidents.push(incident('aaa111bbb222', 'API errors'));
  await step(first);
  assert.equal(events(first, TRIGGERS.STARTED).length, 1);
  await first.app.stop();

  // Restarted: the same incident is still open, a second one started meanwhile.
  clock.advance(30 * MINUTE);
  pages.page('github').incidents.push(incident('ccc333ddd444', 'Pages down'));
  const second = await createWorld({ clock, pages, devices, dataDir: first.dataDir });
  t.after(() => second.app.stop());
  assert.deepEqual(
    events(second, TRIGGERS.STARTED).map((e) => e.data.title),
    ['Pages down'],
  );
});

test('a page not read for a day records its incidents again, without events', async (t) => {
  const clock = createClock();
  const pages = new FakeStatuspage();
  const first = await createWorld({ clock, pages });
  await follow(first, 'github');
  const devices = first.fake.devices;
  await first.app.stop();
  clock.advance(25 * 3600_000);
  pages.page('github').incidents.push(incident('eee555fff666', 'Old news'));
  const second = await createWorld({ clock, pages, devices, dataDir: first.dataDir });
  t.after(() => second.app.stop());
  assert.deepEqual(second.fake.sceneEvents, []);
});

test('a page that does not answer: unreachable badge, no state, one log line', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'github', 'cloudflare');
  const ids = serviceOf(world, 'github');
  const sent = world.fake.states.length;
  world.pages.answer('github', networkError());
  const lines = await captureLogs(t, 'info', async () => {
    await step(world);
    await step(world);
    await step(world);
  });
  assert.equal(lines.length, 1, 'one line for an outage, not one per read');
  assert.match(lines[0], /www\.githubstatus\.com: no answer \(ECONNREFUSED\)/);
  assert.equal(world.fake.states.length, sent);
  assert.ok(
    world.fake.transports.some(
      (e) => e.device_external_id === ids.device && e.transport === 'unreachable',
    ),
  );
  assert.equal(world.fake.connectionStatus.connected, true, 'Cloudflare still answers');

  world.pages.answer('cloudflare', networkError());
  await step(world);
  assert.deepEqual(
    world.fake.connectionStatus.message.en,
    'No page answers: check the internet connection of Gladys.',
  );

  world.pages.clear('github');
  world.pages.clear('cloudflare');
  await step(world);
  assert.equal(world.fake.connectionStatus.connected, true);
  assert.equal(world.fake.transports.at(-1).transport, 'cloud');
});

test('a device whose page left the configuration is still read: its address stays in /data', async (t) => {
  const pages = new FakeStatuspage();
  pages.pages.set('https://status.example.com', fixture('github'));
  const world = await createWorld({
    pages,
    config: { pages: 'status.example.com', language: 'en' },
  });
  t.after(() => world.app.stop());
  const ids = serviceOf(world, 'https://status.example.com');
  await createDevices(world, (d) => d.external_id === ids.device);
  // The address stays in /data: removing it from the configuration keeps the device read.
  await world.fake.configUpdated({ pages: '', language: 'en' });
  assert.equal(world.fake.transports.at(-1).transport, 'cloud');
  assert.equal(world.hub.followed().has('status-example-com'), true);
});

test('test the pages: a report, or what failed in red', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const empty = await world.fake.action('test_connection', {});
  assert.equal(empty.success, false);
  assert.match(empty.error.fr, /^Aucune page suivie/);

  await follow(world, 'cloudflare', 'github');
  const ok = await world.fake.action('test_connection', {});
  assert.equal(ok.success, true, JSON.stringify(ok.error));

  world.pages.answer('github', { status: 404, body: 'Not found' });
  const failed = await world.fake.action('test_connection', {});
  assert.equal(failed.success, false);
  assert.equal(
    failed.error.fr,
    'Non lues : GitHub : aucune page de statut à cette adresse. 1 page(s) lue(s), 2 incident(s) en cours.',
  );
});

test('scene action: the state of a service or of a component', async (t) => {
  const world = await createWorld({ config: { components: 'WARP', language: 'fr' } });
  t.after(() => world.app.stop());
  await follow(world, 'cloudflare');
  await createDevices(world, (d) => d.external_id.includes(':component:'));
  const cloudflare = await world.fake.sceneAction('get_service_status', {
    device: serviceOf(world, 'cloudflare').device,
  });
  assert.equal(cloudflare.success, true, JSON.stringify(cloudflare.error));
  assert.deepEqual(cloudflare.data.outputs, {
    name: 'Cloudflare',
    level: 1,
    status: 'Panne mineure',
    incidents: 2,
    incident_titles:
      'Incorrect geo location for some Cloudflare WARP users, Changes to Cloudflare Workers are not producing Event Subscription events',
    maintenance: false,
    sentence:
      'Cloudflare : Panne mineure. Incidents en cours : Incorrect geo location for some Cloudflare WARP users, Changes to Cloudflare Workers are not producing Event Subscription events.',
  });
  const warp = await world.fake.sceneAction('get_service_status', {
    device: componentOf(world, 'cloudflare', 'WARP').device,
  });
  assert.equal(warp.data.outputs.name, 'Cloudflare · WARP');
  assert.equal(warp.data.outputs.incidents, 1, 'the incidents that name the component');

  const unknown = await world.fake.sceneAction('get_service_status', { device: 'ext:other:x' });
  assert.equal(unknown.success, false);
  assert.match(unknown.error.fr, /n'est pas un service/);

  world.pages.answer('cloudflare', networkError());
  world.clock.advance(2 * MINUTE);
  const down = await world.fake.sceneAction('get_service_status', {
    device: serviceOf(world, 'cloudflare').device,
  });
  assert.equal(down.success, false);
  assert.equal(down.error.en, 'Cloudflare: does not answer');
});

test('scene action: the summary of the services', async (t) => {
  const world = await createWorld({ config: { language: 'en' } });
  t.after(() => world.app.stop());
  const none = await world.fake.sceneAction('get_summary', {});
  assert.equal(none.success, false);
  assert.match(none.error.de, /^Keine Seite verfolgt/);

  await follow(world, 'github', 'notion');
  const ack = await world.fake.sceneAction('get_summary', {});
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.deepEqual(ack.data.outputs, {
    affected: 1,
    affected_names: 'Notion',
    incidents: 1,
    incident_titles: 'Confluence imports into Notion not working',
    maintenances: 0,
    sentence:
      'Affected: Notion (Minor outage). Incidents in progress: Confluence imports into Notion not working.',
  });
  await follow(world, 'nabucasa');
  const nabucasa = await world.fake.sceneAction('get_summary', {
    devices: [serviceOf(world, 'nabucasa').device],
  });
  assert.equal(
    nabucasa.data.outputs.sentence,
    'Affected: Nabu Casa (1 incident(s) in progress). Incidents in progress: Remote access (na-3).',
  );
  const github = await world.fake.sceneAction('get_summary', {
    devices: [serviceOf(world, 'github').device],
  });
  assert.equal(github.data.outputs.sentence, 'Every service is operational.');
});

test('the widget: incidents first, the most affected services, the Refresh button', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const empty = await widget(world);
  assert.match(empty.components[0].text, /^No page followed/);

  await follow(world, 'github', 'cloudflare', 'notion');
  const content = await widget(world);
  const tiles = content.components.filter((c) => c.type === 'value');
  assert.deepEqual(
    tiles.map((c) => [c.label, c.value]),
    [
      ['Affected', 2],
      ['Incidents', 3],
      ['Maintenance', 0],
    ],
  );
  const rows = content.components.find((c) => c.type === 'status').items;
  assert.deepEqual(
    rows.slice(3).map((row) => [row.label, row.value]),
    [
      ['Cloudflare', 'Minor outage'],
      ['Notion', 'Minor outage'],
      ['GitHub', 'Operational'],
    ],
  );
  assert.equal(rows[0].value, 'Cloudflare');
  assert.ok(content.components.some((c) => c.type === 'button'));

  const quiet = await widget(world, {
    devices: [serviceOf(world, 'github').device],
    show_incidents: false,
    show_refresh: false,
  });
  assert.deepEqual(
    quiet.components.find((c) => c.type === 'status').items.map((row) => row.label),
    ['GitHub'],
  );
  assert.ok(!quiet.components.some((c) => c.type === 'button'));

  const refreshed = await world.fake.widgetAction(WIDGET_KEY, 'refresh', {}, { settings: {} });
  assert.equal(refreshed.success, true, JSON.stringify(refreshed.error));
  world.pages.answer('notion', networkError());
  world.clock.advance(2 * MINUTE);
  const failed = await world.fake.widgetAction(WIDGET_KEY, 'refresh', {}, { settings: {} });
  assert.equal(failed.success, false);
  assert.equal(failed.error.en, 'Not read: Notion: does not answer.');
  const shown = await widget(world);
  assert.equal(
    shown.components.find((c) => c.type === 'text').text,
    'Not read: Notion: does not answer.',
  );
});

test('a widget refresh is asked when what it shows changes, not at every read', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'github');
  const before = world.fake.widgetRefreshes.length;
  await step(world);
  await step(world);
  assert.equal(world.fake.widgetRefreshes.length, before);
  world.pages.page('github').incidents.push(incident('ggg777hhh888', 'Slow pushes'));
  await step(world);
  assert.equal(world.fake.widgetRefreshes.length, before + 1);
});

test('a normal reading cycle writes nothing at the info level', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'github', 'cloudflare', 'notion');
  const lines = await captureLogs(t, 'info', async () => {
    for (let cycle = 0; cycle < 6; cycle += 1) {
      await step(world);
    }
  });
  assert.deepEqual(lines, []);
});

test('the states are sent again after 12 hours, even unchanged', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'github');
  const ids = serviceOf(world, 'github');
  const count = () =>
    world.fake.states.filter((s) => s.device_feature_external_id === ids.feature('level')).length;
  const first = count();
  await step(world);
  assert.equal(count(), first, 'unchanged: not sent');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 13 * 3600_000 });
  await step(world);
  assert.equal(count(), first + 1, 'heartbeat');
});

test('the internal timer reads the pages, without any poll from Gladys', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const world = await createWorld({ timers: true });
  t.after(() => world.app.stop());
  await follow(world, 'github');
  const ids = serviceOf(world, 'github');
  const reads = world.pages.reads('github');
  world.pages.page('github').status = { indicator: 'critical', description: 'Major outage' };
  world.clock.advance(5 * MINUTE);
  t.mock.timers.tick(300_000);
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.ok(world.pages.reads('github') > reads);
  assert.equal(state(world, ids, FEATURE_KEYS.LEVEL), 3);
});

test('an incident event refused by Gladys is sent again at the next read', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'github');
  world.pages.page('github').incidents.push(incident('iii999jjj000', 'Webhooks delayed'));
  const refused = t.mock.method(world.gladys, 'publishSceneEvent', async () => {
    throw new Error('HTTP 503');
  });
  await step(world);
  assert.equal(refused.mock.callCount(), 1);
  refused.mock.restore();
  await step(world);
  assert.deepEqual(
    events(world, TRIGGERS.STARTED).map((e) => e.data.title),
    ['Webhooks delayed'],
  );
  await step(world);
  assert.equal(events(world, TRIGGERS.STARTED).length, 1, 'then once only');
});

test('a scene action on a device whose page is not read says so in four languages', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  // GitHub is a known service, but no device of it is added: its page is not followed.
  const ack = await world.fake.sceneAction('get_service_status', {
    device: serviceOf(world, 'github').device,
  });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /pas encore été lue/);
  assert.ok(ack.error.de && ack.error.es);
});

test('an indicator the integration does not know publishes no level', async (t) => {
  const pages = new FakeStatuspage();
  pages.page('github').status = { indicator: 'catastrophic', description: '?' };
  const world = await createWorld({ pages });
  t.after(() => world.app.stop());
  await follow(world, 'github');
  const ids = serviceOf(world, 'github');
  assert.equal(state(world, ids, FEATURE_KEYS.LEVEL), undefined);
  assert.equal(state(world, ids, FEATURE_KEYS.STATUS), 'Unknown');
  const row = (await widget(world)).components.find((c) => c.type === 'status').items[0];
  assert.deepEqual([row.value, row.color], ['Unknown', 'neutral']);
});

test('the Refresh button reads the pages again, however recent the last read', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await follow(world, 'github');
  const reads = world.pages.reads('github');
  await world.fake.widgetAction(WIDGET_KEY, 'refresh', {}, { settings: {} });
  await world.fake.widgetAction(WIDGET_KEY, 'refresh', {}, { settings: {} });
  assert.equal(world.pages.reads('github'), reads + 2);
});
