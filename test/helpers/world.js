// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, in-memory status pages, a
// temporary /data and a manual clock, with the integration wired on top
// through registerHandlers. No timer runs: the tests read the pages with
// `world.hub.pollNow()`. (Adapted from guim31/gladys-kener.)
// -----------------------------------------------------------------------------

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { pageKeyOf } from '../../src/config.js';
import { componentIds, serviceIds } from '../../src/devices.js';
import { Store } from '../../src/store.js';
import { FakeStatuspage, PAGES, fixture, incident, networkError } from './fakeStatuspage.js';

// The integration logs every change; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

/** A manual clock, shared by the hub and the tests. */
export function createClock(start = Date.UTC(2026, 11, 23, 15, 0, 0)) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

export async function createWorld({
  clock = createClock(),
  pages = new FakeStatuspage(),
  config = { language: 'en' },
  devices = [],
  connect = true,
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-statuspage-')),
  timings = {},
  timers = false,
} = {}) {
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    store: new Store(dataDir),
    request: pages.request,
    timers,
    timings,
    now: clock.now,
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return { gladys, fake: gladys.fake, pages, app, hub: app.hub, clock, dataDir };
}

/** External ids of the service device of a recorded page (`github`…). */
export const serviceOf = (world, name) => serviceIds(world.gladys, pageKeyOf(PAGES[name] ?? name));

/** External ids of a component device, by page and component name. */
export function componentOf(world, name, componentName) {
  const component = world.pages.page(name).components.find((c) => c.name === componentName);
  return componentIds(world.gladys, pageKeyOf(PAGES[name]), component.id.toLowerCase());
}

/** Add discovered devices in Gladys, as the user would. */
export async function createDevices(world, filter = () => true) {
  for (const device of world.fake.discoveredDevices.filter(filter)) {
    await world.fake.deviceCreated(device);
  }
}

/** Add the service device of recorded pages (`github`, `cloudflare`…). */
export async function follow(world, ...names) {
  const ids = names.map((name) => serviceOf(world, name).device);
  await createDevices(world, (device) => ids.includes(device.external_id));
}

export { FakeStatuspage, PAGES, fixture, incident, networkError };
