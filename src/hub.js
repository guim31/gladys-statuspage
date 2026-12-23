// -----------------------------------------------------------------------------
// The Statuspage hub: the followed pages read on a timer of the container
// (the interval chosen in the configuration, 5 minutes at the most often);
// the states of the added devices published when they change, the scene
// events fired when an incident starts or ends, and the views the widget and
// the scene actions read.
//
// A page is followed when one of its devices (service or component) is added
// to Gladys, or when its address is typed in the configuration (it is then
// read to check it and to name it in the Discovery tab). The known services
// of src/catalog.js are proposed in the Discovery tab without being read.
//
// Gladys never polls these devices (should_poll: false): the interval is
// beyond the fixed list of the core scheduler. The unresolved incidents of
// each page are kept in /data (src/store.js): an incident that started or
// ended while the integration or Gladys restarted is still announced, once.
// A page read for the first time, or not read for a day, only records its
// incidents: the ones already open are not "new".
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import { KNOWN_SERVICES, knownService } from './catalog.js';
import { comparable, hostOf, normalizeConfig } from './config.js';
import {
  COMPONENT_TYPE,
  SERVICE_TYPE,
  buildComponentDevice,
  buildServiceDevice,
  componentState,
  componentValues,
  pageState,
  parseExternalId,
  serviceIds,
  serviceValues,
} from './devices.js';
import { ProblemLog } from './problems.js';
import { ERROR_KINDS, StatuspageError, fetchSummary } from './statuspage/client.js';
import {
  ACTION_TEXT,
  ActionFailure,
  ERROR_TEXT,
  IMPACT_TEXT,
  STATUS_TEXT,
  everyLanguage,
  fit,
  labelled,
  pick,
} from './texts.js';

const logger = createLogger({ name: 'statuspage-hub' });

export const WIDGET_KEY = 'statuspage';

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  STARTED: 'incident_started',
  RESOLVED: 'incident_resolved',
});

export const HUB_TIMINGS = {
  // An unchanged value is sent again this often: Gladys shows "no recent
  // value" after 48 hours.
  heartbeatMs: 12 * 3600_000,
  // A scene action, the widget button or a device just added read a page
  // again only when its last read is older.
  freshMs: 60_000,
  // A page not read for this long records its incidents again, without events.
  reseedMs: 24 * 3600_000,
  // The time of the last read is written to /data at most this often.
  seenEveryMs: 3600_000,
};

const MAX_TRANSPORTS_PER_REQUEST = 100;
const CONCURRENCY = 4;
const MINUTE = 60_000;

// Errors that are the page's fault, not the network's: shown in the status.
const PAGE_ERRORS = new Set([ERROR_KINDS.NOT_FOUND, ERROR_KINDS.NOT_STATUSPAGE, ERROR_KINDS.HTTP]);

export class StatuspageHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} options.store persistence (src/store.js)
   * @param {Function} [options.request] HTTP seam (src/statuspage/client.js)
   * @param {boolean} [options.timers] the reading timer (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {() => number} [options.now]
   */
  constructor({ gladys, store, request, timers = true, timings, now }) {
    this.gladys = gladys;
    this.store = store;
    this.request = request;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.now = now ?? (() => Date.now());
    this.config = normalizeConfig({});
    /** @type {Map<string, { key, url, summary, error, readAt }>} pages read, by key */
    this.pages = new Map();
    /** Reads in progress, by page key. */
    this.reading = new Map();
    this.polling = null;
    this.transports = new Map();
    this.connection = null;
    this.discovered = null;
    this.widgetSignature = null;
    this.saved = { pages: {} };
    this.pollTimer = null;
    this.stopped = false;
    // What fails again at every cycle (a page down, Gladys refusing): one line
    // when it starts, one when it ends.
    this.problems = new ProblemLog(logger);
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    const saved = await this.store.load();
    this.saved = {
      pages: saved.pages && typeof saved.pages === 'object' ? saved.pages : {},
    };
    await this.reconfigure(config);
    logger.info(`Following ${this.followed().size} page(s)`);
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.gladys.forgetPublishedStates?.();
    this.transports.clear();
    this.connection = null;
    this.discovered = null;
    this.widgetSignature = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    if (this.config.language !== config.language) {
      this.discovered = null; // new names for the Discovery tab
    }
    this.config = config;
    try {
      await this.pollNow({ publish: true });
    } finally {
      this.schedulePoll();
    }
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    await this.store.flush();
  }

  /** The next read by the timer, after `delayMs` (the refresh interval by default). */
  schedulePoll(delayMs = this.config.pollIntervalMs) {
    clearTimeout(this.pollTimer);
    if (!this.timersEnabled || this.stopped) {
      return;
    }
    this.pollTimer = setTimeout(async () => {
      try {
        await this.pollNow();
        this.problems.recover('poll', 'Reading the pages works again');
      } catch (err) {
        this.problems.fail('poll', `Poll failed: ${err.message}`, 'error');
      }
      this.schedulePoll();
    }, delayMs);
  }

  // --- The followed pages --------------------------------------------------------

  /** The address of a page key: the catalog, the configuration, then /data. */
  urlOf(key) {
    return (
      knownService(key)?.url ??
      this.config.pages.find((page) => page.key === key)?.url ??
      (typeof this.saved.pages[key]?.url === 'string' ? this.saved.pages[key].url : null)
    );
  }

  /** Our devices added to Gladys, parsed. */
  createdDevices() {
    return (this.gladys.devices ?? [])
      .map((device) => ({ device, id: parseExternalId(this.gladys, device.external_id) }))
      .filter(({ id }) => id);
  }

  /**
   * The followed pages: typed in the configuration, or with a device added.
   * @returns {Map<string, string>} url by page key
   */
  followed() {
    // The same address as urlOf: the catalog first.
    const pages = new Map(this.config.pages.map((page) => [page.key, this.urlOf(page.key)]));
    for (const { id } of this.createdDevices()) {
      const url = this.urlOf(id.key);
      if (url && !pages.has(id.key)) {
        pages.set(id.key, url);
      }
    }
    return pages;
  }

  /** The name of a page: the catalog, the page itself, else its address. */
  pageName(key) {
    const page = this.pages.get(key);
    return knownService(key)?.name ?? page?.summary?.name ?? hostOf(page?.url ?? key);
  }

  // --- Reading -----------------------------------------------------------------

  /** Read every followed page now and publish what changed. */
  async pollNow({ publish = false, maxAgeMs = 0 } = {}) {
    await this.poll(maxAgeMs);
    await this.afterChanges({ publish });
  }

  /** Read the pages older than `freshMs` (scene actions, the widget button). */
  async refreshIfStale(keys, maxAgeMs = this.timings.freshMs) {
    const followed = this.followed();
    await this.readPages(
      (keys ?? [...followed.keys()]).filter((key) => followed.has(key)),
      maxAgeMs,
    );
    await this.afterChanges();
  }

  /** Read every followed page. Concurrent calls share the read. */
  poll(maxAgeMs = 0) {
    if (!this.polling) {
      const polling = this.readPages([...this.followed().keys()], maxAgeMs).finally(() => {
        this.polling = null;
      });
      this.polling = polling;
    }
    return this.polling;
  }

  /** Read some pages (`CONCURRENCY` at a time), skipping the ones read less than `maxAgeMs` ago. */
  async readPages(keys, maxAgeMs = 0) {
    const followed = this.followed();
    // Pages no longer followed are forgotten (their /data record stays).
    for (const key of this.pages.keys()) {
      if (!followed.has(key)) {
        this.pages.delete(key);
      }
    }
    const now = this.now();
    const queue = keys.filter((key) => {
      const page = this.pages.get(key);
      return !page || page.url !== followed.get(key) || page.error || now - page.readAt >= maxAgeMs;
    });
    const worker = async () => {
      for (let key = queue.shift(); key; key = queue.shift()) {
        await this.readPage(key, followed.get(key));
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  }

  /** Read one page; concurrent reads of the same page share it. */
  readPage(key, url) {
    const running = this.reading.get(key);
    if (running && running.url === url) {
      return running.promise;
    }
    const promise = this.fetchPage(key, url).finally(() => {
      if (this.reading.get(key)?.promise === promise) {
        this.reading.delete(key);
      }
    });
    this.reading.set(key, { url, promise });
    return promise;
  }

  async fetchPage(key, url) {
    let summary;
    try {
      summary = await fetchSummary(url, this.request);
    } catch (err) {
      if (!(err instanceof StatuspageError)) {
        throw err;
      }
      this.applyFailure(key, url, err);
      return;
    }
    await this.applySuccess(key, url, summary);
  }

  applyFailure(key, url, err) {
    const previous = this.pages.get(key);
    // The last summary stays for the views; the devices show unreachable.
    this.pages.set(key, {
      key,
      url,
      summary: previous?.url === url ? previous.summary : null,
      error: { kind: err.kind, message: err.message },
      readAt: this.now(),
    });
    this.problems.fail(`page:${key}`, `${hostOf(url)}: ${err.message}`);
  }

  async applySuccess(key, url, summary) {
    const now = this.now();
    this.problems.recover(`page:${key}`, `${hostOf(url)} answers again`);
    logger.debug(`${hostOf(url)}: ${summary.indicator}, ${summary.incidents.length} incident(s)`);
    this.pages.set(key, { key, url, summary, error: null, readAt: now });
    const { events, commit } = this.transition(key, url, summary, now);
    let delivered = true;
    for (const [trigger, data] of events) {
      try {
        await this.gladys.publishSceneEvent(trigger, data);
      } catch (err) {
        delivered = false;
        logger.warn(`Scene event ${trigger} refused: ${err.message}`);
      }
    }
    // Saved only once Gladys took every event: a refused one is found and
    // sent again at the next read (the ones taken with it too, rarely).
    if (delivered) {
      commit();
    }
  }

  /**
   * Compare the unresolved incidents of a page with the saved ones: the
   * scene events, and `commit` to save the new incidents once they are sent.
   * @returns {{ events: Array<[string, object]>, commit: () => void }}
   * @returns {Array<[string, object]>}
   */
  transition(key, url, summary, now) {
    const saved = this.saved.pages[key];
    const known = saved?.incidents && typeof saved.incidents === 'object' ? saved.incidents : null;
    const seenAt = Number.isFinite(saved?.seenAt) ? saved.seenAt : 0;
    const fresh = known === null || now - seenAt >= this.timings.reseedMs;
    const next = {};
    for (const incident of summary.incidents) {
      next[incident.id] = {
        title: fit(incident.title, 200),
        impact: incident.impact,
        // The start given by the page, else when it was first seen.
        startedAt: incident.startedAt ?? known?.[incident.id]?.startedAt ?? now,
      };
    }
    const events = [];
    if (!fresh) {
      const language = this.config.language;
      const device = serviceIds(this.gladys, key).device;
      const service = this.serviceLabel(key);
      for (const incident of [...summary.incidents].reverse()) {
        if (known[incident.id]) {
          continue;
        }
        logger.info(`${service}: incident started: ${incident.title}`);
        events.push([
          TRIGGERS.STARTED,
          {
            device,
            impact: incident.impact,
            service,
            title: fit(incident.title, 500),
            severity: pick(IMPACT_TEXT[incident.impact] ?? IMPACT_TEXT.none, language),
            url: incident.url,
          },
        ]);
      }
      for (const [id, incident] of Object.entries(known)) {
        if (next[id]) {
          continue;
        }
        const started = Number.isFinite(incident?.startedAt) ? incident.startedAt : now;
        const minutes = Math.max(0, Math.round((now - started) / MINUTE));
        const title = typeof incident?.title === 'string' ? incident.title : id;
        logger.info(`${service}: incident resolved after ${minutes} min: ${title}`);
        events.push([TRIGGERS.RESOLVED, { device, service, title, duration_minutes: minutes }]);
      }
    }
    // Written only when something changed (or hourly for the time of the
    // last read): no wear of the SD card at every read.
    const commit = () => {
      if (
        fresh ||
        saved.url !== url ||
        JSON.stringify(next) !== JSON.stringify(known) ||
        now - seenAt >= this.timings.seenEveryMs
      ) {
        this.saved.pages[key] = { url, seenAt: now, incidents: next };
        this.store.save(this.saved);
      }
    };
    return { events, commit };
  }

  // --- Views (widget, scene actions, events) -------------------------------------

  isCreated(externalId) {
    return (this.gladys.devices ?? []).some((device) => device.external_id === externalId);
  }

  /** The name the user gave a device in Gladys, null when not added. */
  gladysName(externalId) {
    const device = (this.gladys.devices ?? []).find((item) => item.external_id === externalId);
    return typeof device?.name === 'string' && device.name.trim() ? device.name.trim() : null;
  }

  serviceLabel(key) {
    return this.gladysName(serviceIds(this.gladys, key).device) ?? this.pageName(key);
  }

  /**
   * A followed page as the views read it: `label`, `error`, and its state
   * (`level`, `statusText`, `incidents`, `maintenance`) when read once.
   */
  serviceView(key) {
    const page = this.pages.get(key);
    const externalId = serviceIds(this.gladys, key).device;
    return {
      type: SERVICE_TYPE,
      key,
      externalId,
      label: this.serviceLabel(key),
      url: page?.url ?? this.urlOf(key),
      error: page?.error ?? null,
      read: Boolean(page?.summary),
      ...(page?.summary ? pageState(page.summary, this.now()) : {}),
    };
  }

  /** A component device as the views read it; `missing` when the page no longer lists it. */
  componentView(key, componentId, externalId) {
    const page = this.pages.get(key);
    const component = page?.summary?.components.find((item) => item.id === componentId);
    const label =
      this.gladysName(externalId) ??
      (component ? `${this.pageName(key)} · ${component.name}` : this.pageName(key));
    return {
      type: COMPONENT_TYPE,
      key,
      componentId,
      externalId,
      label,
      url: page?.url ?? this.urlOf(key),
      error: page?.error ?? null,
      read: Boolean(component),
      missing: Boolean(page?.summary) && !component,
      ...(component ? componentState(page.summary, component, this.now()) : {}),
    };
  }

  /** The view of a device external id, null when it is not one of ours. */
  find(externalId) {
    const id = parseExternalId(this.gladys, externalId);
    if (!id) {
      return null;
    }
    return id.type === SERVICE_TYPE
      ? this.serviceView(id.key)
      : this.componentView(id.key, id.componentId, externalId);
  }

  /** Every followed page, as a service view. */
  services() {
    return [...this.followed().keys()].map((key) => this.serviceView(key));
  }

  // --- Publishing to Gladys ----------------------------------------------------

  discoveredDevices() {
    const language = this.config.language;
    const devices = [];
    const seen = new Set();
    const custom = this.config.pages
      .filter((page) => this.pages.get(page.key)?.summary)
      .map((page) => ({ ...page, name: this.pageName(page.key) }));
    for (const page of [...KNOWN_SERVICES, ...custom]) {
      if (!seen.has(page.key)) {
        seen.add(page.key);
        devices.push(buildServiceDevice(this.gladys, page, language));
      }
    }
    if (this.config.components.length > 0) {
      for (const [key, page] of this.pages) {
        for (const component of page.summary?.components ?? []) {
          if (this.config.components.includes(comparable(component.name))) {
            devices.push(
              buildComponentDevice(
                this.gladys,
                { key, url: page.url, name: this.pageName(key) },
                component,
                language,
              ),
            );
          }
        }
      }
    }
    return devices;
  }

  /** Publish the Discovery list when it changed (a page or a component found…). */
  async publishDevices({ force = false } = {}) {
    const devices = this.discoveredDevices();
    const key = JSON.stringify(devices);
    if (!force && key === this.discovered) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discovered = key;
      this.problems.recover('discovered', 'Discovered devices accepted again');
    } catch (err) {
      this.problems.fail('discovered', `Discovered devices refused: ${err.message}`);
    }
  }

  /** "Search" in the Discovery tab: read the pages, publish the list again. */
  async rediscover() {
    await this.pollNow({ publish: true, maxAgeMs: this.timings.freshMs });
  }

  /**
   * The user added (or updated) a device: read its page if it is new, send
   * its states (the SDK forgot them) and its badge.
   */
  async onDeviceCreated(device) {
    const id = parseExternalId(this.gladys, device.external_id);
    this.transports.delete(device.external_id);
    if (id) {
      const url = this.urlOf(id.key);
      if (url && !this.pages.has(id.key)) {
        await this.readPage(id.key, url);
      }
    }
    await this.afterChanges();
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  /** Gladys asks for a refresh (onPoll, only if it polls anyway). */
  async pollDevice() {
    await this.pollNow({ maxAgeMs: this.timings.freshMs });
  }

  /** The states of the added devices. The SDK skips the values Gladys already has. */
  async publishStates() {
    const language = this.config.language;
    const states = [];
    for (const { device, id } of this.createdDevices()) {
      const page = this.pages.get(id.key);
      if (!page?.summary || page.error) {
        continue;
      }
      if (id.type === SERVICE_TYPE) {
        states.push(...serviceValues(this.gladys, id.key, this.serviceView(id.key), language));
      } else {
        const view = this.componentView(id.key, id.componentId, device.external_id);
        if (view.read) {
          states.push(...componentValues(this.gladys, id.key, id.componentId, view, language));
        }
      }
    }
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeatMs });
      this.problems.recover('states', 'States accepted again');
    } catch (err) {
      this.problems.fail('states', `States refused: ${err.message}`);
    }
  }

  /** The badge of the added devices: cloud, or unreachable. */
  async publishTransports() {
    const entries = [];
    for (const { device, id } of this.createdDevices()) {
      const page = this.pages.get(id.key);
      let transport;
      if (!this.urlOf(id.key)) {
        transport = DEVICE_TRANSPORTS.UNREACHABLE; // a page removed from the configuration
      } else if (!page) {
        continue; // not read yet
      } else if (page.error) {
        transport = DEVICE_TRANSPORTS.UNREACHABLE;
      } else if (id.type === COMPONENT_TYPE && !this.componentView(id.key, id.componentId).read) {
        transport = DEVICE_TRANSPORTS.UNREACHABLE; // the page no longer lists it
      } else {
        transport = DEVICE_TRANSPORTS.CLOUD;
      }
      if (this.transports.get(device.external_id) !== transport) {
        entries.push({ external_id: device.external_id, transport });
      }
    }
    for (let at = 0; at < entries.length; at += MAX_TRANSPORTS_PER_REQUEST) {
      const batch = entries.slice(at, at + MAX_TRANSPORTS_PER_REQUEST);
      try {
        await this.gladys.publishTransports(batch);
        for (const entry of batch) {
          this.transports.set(entry.external_id, entry.transport);
        }
        this.problems.recover('transports', 'Transports accepted again');
      } catch (err) {
        this.problems.fail('transports', `Transports refused: ${err.message}`);
      }
    }
  }

  /** The pages read with an error, as "name: reason" in a language. */
  failures(language, kinds) {
    return [...this.followed().keys()]
      .map((key) => this.pages.get(key))
      .filter((page) => page?.error && (!kinds || kinds.has(page.error.kind)))
      .map((page) =>
        labelled(this.pageName(page.key), pick(ERROR_TEXT[page.error.kind], language), language),
      );
  }

  /** The status under the integration name. */
  connectionStatus() {
    if (this.config.invalidPages.length > 0) {
      const items = this.config.invalidPages.join(', ');
      return {
        connected: false,
        message: everyLanguage((language) => fit(STATUS_TEXT[language].invalid(items), 200)),
      };
    }
    if (this.failures('en', PAGE_ERRORS).length > 0) {
      return {
        connected: false,
        message: everyLanguage((language) =>
          fit(STATUS_TEXT[language].failed(this.failures(language, PAGE_ERRORS).join(', ')), 200),
        ),
      };
    }
    const read = [...this.followed().keys()].map((key) => this.pages.get(key)).filter(Boolean);
    if (read.length > 0 && read.every((page) => page.error)) {
      return { connected: false, message: everyLanguage((l) => STATUS_TEXT[l].offline) };
    }
    return { connected: true };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.problems.recover('connection', 'Connection status accepted again');
    } catch (err) {
      this.problems.fail('connection', `Connection status refused: ${err.message}`);
    }
  }

  /** What the widget shows changed: ask Gladys to reload it. */
  refreshWidgetIfChanged() {
    const views = [
      ...this.services(),
      ...this.createdDevices()
        .filter(({ id }) => id.type === COMPONENT_TYPE)
        .map(({ device }) => this.find(device.external_id)),
    ];
    const signature = JSON.stringify(
      views.map((view) => {
        return [
          view.externalId,
          view.label,
          view.error?.kind,
          view.level,
          view.statusText?.en,
          view.maintenance,
          (view.incidents ?? []).map((incident) => [incident.id, incident.title]),
        ];
      }),
    );
    if (signature !== this.widgetSignature) {
      this.widgetSignature = signature;
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    }
  }

  async afterChanges({ publish = false } = {}) {
    await this.publishDevices({ force: publish });
    await this.publishStates();
    await this.publishTransports();
    await this.publishConnectionStatus();
    this.refreshWidgetIfChanged();
  }

  // --- Commands ------------------------------------------------------------------

  /** "Test the pages": read every followed page now, one line. */
  async testConnection() {
    const followed = this.followed();
    if (followed.size === 0 && this.config.invalidPages.length === 0) {
      throw new ActionFailure(everyLanguage((l) => STATUS_TEXT[l].noPage));
    }
    await this.pollNow({ publish: true });
    const views = this.services();
    const ok = views.filter((view) => view.read && !view.error);
    const report = (language) => {
      const text = STATUS_TEXT[language];
      const parts = [text.read(ok.length)];
      const incidents = ok.reduce((sum, view) => sum + view.incidents.length, 0);
      if (incidents > 0) {
        parts.push(text.incidents(incidents));
      }
      const maintenances = ok.filter((view) => view.maintenance).length;
      if (maintenances > 0) {
        parts.push(text.maintenances(maintenances));
      }
      return parts.join(', ');
    };
    const failed = this.failures('en');
    if (this.config.invalidPages.length > 0 || failed.length > 0) {
      throw new ActionFailure(
        everyLanguage((language) => {
          const text = STATUS_TEXT[language];
          const lines = [];
          if (this.config.invalidPages.length > 0) {
            lines.push(text.invalid(this.config.invalidPages.join(', ')));
          }
          if (failed.length > 0) {
            lines.push(text.failed(this.failures(language).join(', ')));
          }
          return fit([...lines, `${report(language)}.`].join(' '), 200);
        }),
      );
    }
    return everyLanguage((language) => fit(`${report(language)}.`, 200));
  }

  /** The view of a device for a scene action; throws what is wrong. */
  async actionView(externalId) {
    const id = parseExternalId(this.gladys, externalId);
    if (!id || !this.urlOf(id.key)) {
      throw new ActionFailure(ACTION_TEXT.unknownDevice);
    }
    await this.refreshIfStale([id.key]);
    const view = this.find(externalId);
    // A page that does not answer: its last state may be stale, say so.
    if (view.error) {
      throw new ActionFailure(
        everyLanguage((language) =>
          labelled(view.label, pick(ERROR_TEXT[view.error.kind], language), language),
        ),
      );
    }
    if (view.missing) {
      throw new ActionFailure(ACTION_TEXT.componentGone);
    }
    if (!view.read) {
      throw new ActionFailure(ACTION_TEXT.notRead);
    }
    return view;
  }
}
