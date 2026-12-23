// -----------------------------------------------------------------------------
// Gladys devices, proposed in the Discovery tab (the user adds the ones to
// follow, nothing is created on their behalf):
//
//   - one device per service (a status page), its key built from the address
//     (pageKeyOf in src/config.js):
//       level        risk/integer 0-3     the status indicator of the page:
//                                         0 none (or maintenance), 1 minor,
//                                         2 major, 3 critical — Gladys labels
//                                         it "No risk", "Low", "Medium", "High"
//       status       text/text            the same, in words ("Minor outage")
//       incidents    counter-sensor/integer  unresolved incidents
//       incident     text/text            title of the newest one, "No incident"
//       maintenance  input/binary         1 while a maintenance is running
//   - one device per component chosen in the configuration ("Actions" on
//     GitHub), `<page key>_<component id>`:
//       level        risk/integer 0-3     0 operational (or under maintenance),
//                                         1 degraded performance, 2 partial
//                                         outage, 3 major outage
//       status       text/text            the same, in words
//       maintenance  input/binary         1 under maintenance
//
// Published with should_poll: false: the integration reads the pages on its
// own timer (src/hub.js), every 5 minutes at the most often, beyond the fixed
// list of the core scheduler.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { isRunning } from './statuspage/client.js';
import { COMPONENT_TEXT, INDICATOR_TEXT, NO_INCIDENT, fit, pick } from './texts.js';

export const SERVICE_TYPE = 'service';
export const COMPONENT_TYPE = 'component';
export const MODEL = 'Statuspage';

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  LEVEL: 'level',
  STATUS: 'status',
  INCIDENTS: 'incidents',
  INCIDENT: 'incident',
  MAINTENANCE: 'maintenance',
});

// Feature names, in the language chosen in the configuration (Gladys does not
// tell a device integration the user's language). Frozen at creation in Gladys.
export const NAMES = {
  en: {
    [FEATURE_KEYS.LEVEL]: 'Alert level',
    [FEATURE_KEYS.STATUS]: 'Status',
    [FEATURE_KEYS.INCIDENTS]: 'Incidents in progress',
    [FEATURE_KEYS.INCIDENT]: 'Current incident',
    [FEATURE_KEYS.MAINTENANCE]: 'Maintenance in progress',
  },
  fr: {
    [FEATURE_KEYS.LEVEL]: "Niveau d'alerte",
    [FEATURE_KEYS.STATUS]: 'État',
    [FEATURE_KEYS.INCIDENTS]: 'Incidents en cours',
    [FEATURE_KEYS.INCIDENT]: 'Incident en cours',
    [FEATURE_KEYS.MAINTENANCE]: 'Maintenance en cours',
  },
  de: {
    [FEATURE_KEYS.LEVEL]: 'Warnstufe',
    [FEATURE_KEYS.STATUS]: 'Status',
    [FEATURE_KEYS.INCIDENTS]: 'Laufende Vorfälle',
    [FEATURE_KEYS.INCIDENT]: 'Aktueller Vorfall',
    [FEATURE_KEYS.MAINTENANCE]: 'Laufende Wartung',
  },
  es: {
    [FEATURE_KEYS.LEVEL]: 'Nivel de alerta',
    [FEATURE_KEYS.STATUS]: 'Estado',
    [FEATURE_KEYS.INCIDENTS]: 'Incidentes en curso',
    [FEATURE_KEYS.INCIDENT]: 'Incidente en curso',
    [FEATURE_KEYS.MAINTENANCE]: 'Mantenimiento en curso',
  },
};

export const INDICATOR_LEVEL = { none: 0, maintenance: 0, minor: 1, major: 2, critical: 3 };
export const COMPONENT_LEVEL = {
  operational: 0,
  under_maintenance: 0,
  degraded_performance: 1,
  partial_outage: 2,
  major_outage: 3,
};

// Display bound of the counter (the core never applies it on write).
export const MAX_COUNT = 1000;
// A text state is cut there: the dashboard shows one line anyway.
export const MAX_TEXT = 250;

export const serviceIds = (gladys, key) => gladys.externalIds(SERVICE_TYPE, key);
export const componentIds = (gladys, key, componentId) =>
  gladys.externalIds(COMPONENT_TYPE, `${key}_${componentId}`);

const KEY = '[a-z0-9][a-z0-9-]{0,99}';

/**
 * What a device external id of ours points at: `{ type, key, componentId? }`,
 * null when it is not one of ours.
 */
export function parseExternalId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  const servicePrefix = serviceIds(gladys, '').device;
  const componentPrefix = gladys.externalIds(COMPONENT_TYPE, '').device;
  if (externalId.startsWith(servicePrefix)) {
    const key = externalId.slice(servicePrefix.length);
    return new RegExp(`^${KEY}$`).test(key) ? { type: SERVICE_TYPE, key } : null;
  }
  if (externalId.startsWith(componentPrefix)) {
    const match = externalId
      .slice(componentPrefix.length)
      .match(new RegExp(`^(${KEY})_([a-z0-9]{1,40})$`));
    return match ? { type: COMPONENT_TYPE, key: match[1], componentId: match[2] } : null;
  }
  return null;
}

const sensor = (name, externalId, category, type, extra) => ({
  name,
  external_id: externalId,
  category,
  type,
  read_only: true,
  has_feedback: false,
  ...extra,
});

const level = (name, externalId) =>
  sensor(name, externalId, DEVICE_FEATURE_CATEGORIES.RISK, DEVICE_FEATURE_TYPES.RISK.INTEGER, {
    keep_history: true,
    min: 0,
    max: 3,
  });

const text = (name, externalId) =>
  sensor(name, externalId, DEVICE_FEATURE_CATEGORIES.TEXT, DEVICE_FEATURE_TYPES.TEXT.TEXT, {
    keep_history: false,
    min: 0,
    max: 0,
  });

const binary = (name, externalId) =>
  sensor(name, externalId, DEVICE_FEATURE_CATEGORIES.INPUT, DEVICE_FEATURE_TYPES.SENSOR.BINARY, {
    keep_history: true,
    min: 0,
    max: 1,
  });

const counter = (name, externalId) =>
  sensor(
    name,
    externalId,
    DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
    DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
    { keep_history: true, min: 0, max: MAX_COUNT },
  );

/**
 * The discovery payload of a service.
 * @param {{ key: string, name: string, url: string }} page
 */
export function buildServiceDevice(gladys, page, language = 'en') {
  const ids = serviceIds(gladys, page.key);
  const names = NAMES[language] ?? NAMES.en;
  return {
    name: page.name,
    external_id: ids.device,
    model: MODEL,
    should_poll: false,
    params: [{ name: 'STATUSPAGE_URL', value: page.url.slice(0, 255) }],
    features: [
      level(names[FEATURE_KEYS.LEVEL], ids.feature(FEATURE_KEYS.LEVEL)),
      text(names[FEATURE_KEYS.STATUS], ids.feature(FEATURE_KEYS.STATUS)),
      counter(names[FEATURE_KEYS.INCIDENTS], ids.feature(FEATURE_KEYS.INCIDENTS)),
      text(names[FEATURE_KEYS.INCIDENT], ids.feature(FEATURE_KEYS.INCIDENT)),
      binary(names[FEATURE_KEYS.MAINTENANCE], ids.feature(FEATURE_KEYS.MAINTENANCE)),
    ],
  };
}

/**
 * The discovery payload of a component of a page.
 * @param {{ key: string, name: string, url: string }} page
 * @param {{ id: string, name: string }} component
 */
export function buildComponentDevice(gladys, page, component, language = 'en') {
  const ids = componentIds(gladys, page.key, component.id);
  const names = NAMES[language] ?? NAMES.en;
  return {
    name: fit(`${page.name} · ${component.name}`, 100),
    external_id: ids.device,
    model: MODEL,
    should_poll: false,
    params: [{ name: 'STATUSPAGE_URL', value: page.url.slice(0, 255) }],
    features: [
      level(names[FEATURE_KEYS.LEVEL], ids.feature(FEATURE_KEYS.LEVEL)),
      text(names[FEATURE_KEYS.STATUS], ids.feature(FEATURE_KEYS.STATUS)),
      binary(names[FEATURE_KEYS.MAINTENANCE], ids.feature(FEATURE_KEYS.MAINTENANCE)),
    ],
  };
}

/** The state of a page, from its summary: what the features, widget and scenes show. */
export function pageState(summary, now) {
  const indicator = summary.indicator;
  return {
    // An indicator this code does not know: no level rather than "no risk".
    level: INDICATOR_LEVEL[indicator] ?? null,
    statusText: INDICATOR_TEXT[indicator] ?? INDICATOR_TEXT.unknown,
    incidents: summary.incidents,
    maintenance:
      indicator === 'maintenance' || summary.maintenances.some((item) => isRunning(item, now)),
  };
}

/** The state of a component, with the incidents that name it. */
export function componentState(summary, component, now) {
  const incidents = summary.incidents.filter((incident) =>
    incident.componentIds.includes(component.id),
  );
  return {
    level: COMPONENT_LEVEL[component.status] ?? null,
    statusText: COMPONENT_TEXT[component.status] ?? COMPONENT_TEXT.unknown,
    incidents,
    maintenance:
      component.status === 'under_maintenance' ||
      summary.maintenances.some(
        (item) => item.componentIds.includes(component.id) && isRunning(item, now),
      ),
  };
}

const state = (externalId, value) => ({ device_feature_external_id: externalId, state: value });
const textState = (externalId, value) => ({
  device_feature_external_id: externalId,
  text: fit(value, MAX_TEXT),
});

/** The values of a service device. */
export function serviceValues(gladys, key, view, language) {
  const ids = serviceIds(gladys, key);
  const newest = view.incidents[0];
  return [
    ...(view.level === null ? [] : [state(ids.feature(FEATURE_KEYS.LEVEL), view.level)]),
    textState(ids.feature(FEATURE_KEYS.STATUS), pick(view.statusText, language)),
    state(ids.feature(FEATURE_KEYS.INCIDENTS), Math.min(view.incidents.length, MAX_COUNT)),
    textState(
      ids.feature(FEATURE_KEYS.INCIDENT),
      newest ? newest.title : pick(NO_INCIDENT, language),
    ),
    state(ids.feature(FEATURE_KEYS.MAINTENANCE), view.maintenance ? 1 : 0),
  ];
}

/** The values of a component device. */
export function componentValues(gladys, key, componentId, view, language) {
  const ids = componentIds(gladys, key, componentId);
  return [
    ...(view.level === null ? [] : [state(ids.feature(FEATURE_KEYS.LEVEL), view.level)]),
    textState(ids.feature(FEATURE_KEYS.STATUS), pick(view.statusText, language)),
    state(ids.feature(FEATURE_KEYS.MAINTENANCE), view.maintenance ? 1 : 0),
  ];
}
