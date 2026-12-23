// -----------------------------------------------------------------------------
// Statuspage client: the public API v2 of the status pages hosted by Atlassian
// Statuspage (https://developer.statuspage.io/#tag/Public-API, no key), also
// served by the pages of incident.io in the same format. One route is read:
//
//   GET <page>/api/v2/summary.json
//       page        `id`, `name`, `url`
//       status      `indicator` none | minor | major | critical (maintenance
//                   on some pages), `description`
//       components  `id`, `name`, `status` operational | degraded_performance
//                   | partial_outage | major_outage | under_maintenance,
//                   `group` (a group has the worst status of its members)
//       incidents   the unresolved ones: `id`, `name`, `status`
//                   (investigating | identified | monitoring), `impact`,
//                   `started_at` (absent on incident.io: `created_at`),
//                   `shortlink`, `components`
//       scheduled_maintenances  the upcoming and running ones: `status`
//                   scheduled | in_progress | verifying
//
// incident.io leaves out the lists it has nothing in (`incidents`,
// `scheduled_maintenances`): an absent list is an empty one. The test
// fixtures are real answers (test/fixtures/statuspage).
// -----------------------------------------------------------------------------

export const ERROR_KINDS = Object.freeze({
  UNREACHABLE: 'unreachable', // no answer, timeout, 5xx: the page or the internet is down
  NOT_FOUND: 'not_found', // 404: no status page there
  NOT_STATUSPAGE: 'not_statuspage', // something answers, not the API v2 of Statuspage
  RATE_LIMITED: 'rate_limited', // 429
  HTTP: 'http', // any other HTTP error
});

export class StatuspageError extends Error {
  /**
   * @param {string} kind one of ERROR_KINDS
   * @param {string} message English, for the logs
   * @param {object} [extra] { status }
   */
  constructor(kind, message, extra = {}) {
    super(message);
    this.name = 'StatuspageError';
    this.kind = kind;
    Object.assign(this, extra);
  }
}

export const MAX_BODY_BYTES = 5 * 1024 * 1024;
export const USER_AGENT = 'gladys-statuspage (+https://github.com/guim31/gladys-statuspage)';

/**
 * The one function that talks to the network (fetch). The hub takes it as a
 * parameter: the tests replace it with in-memory pages
 * (test/helpers/fakeStatuspage.js). Redirects are followed: the pages are
 * public, nothing secret goes with the request.
 * @returns {Promise<{ status: number, body: string }>}
 */
export async function httpRequest(url, { timeoutMs = 15_000 } = {}) {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > MAX_BODY_BYTES) {
    await response.body?.cancel();
    throw new Error('Response too large');
  }
  // Read with a cap even without content-length: the sandbox has 256 MB.
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) {
      await response.body.cancel().catch(() => {});
      throw new Error('Response too large');
    }
    chunks.push(chunk);
  }
  return { status: response.status, body: Buffer.concat(chunks).toString('utf8') };
}

export const INDICATORS = ['none', 'minor', 'major', 'critical', 'maintenance'];
export const COMPONENT_STATUSES = [
  'operational',
  'degraded_performance',
  'partial_outage',
  'major_outage',
  'under_maintenance',
];
export const IMPACTS = ['none', 'minor', 'major', 'critical', 'maintenance'];
// A maintenance is running in these states (scheduled: not yet; completed: over).
export const RUNNING_MAINTENANCE = new Set(['in_progress', 'verifying']);

const clean = (value, max) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** An id of the API made safe for an external id (Statuspage: base 36, incident.io: ULID). */
export const cleanId = (value) =>
  typeof value === 'string' && /^[A-Za-z0-9]{1,40}$/.test(value) ? value.toLowerCase() : null;

const time = (value) => {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

const list = (value) => (Array.isArray(value) ? value : []);

const componentIdsOf = (raw) =>
  list(raw.components)
    .map((component) => cleanId(component?.id))
    .filter(Boolean);

function normalizeComponent(raw) {
  const id = cleanId(raw?.id);
  const name = clean(raw?.name, 200);
  if (!id || !name) {
    return null;
  }
  const status = COMPONENT_STATUSES.includes(raw.status) ? raw.status : 'unknown';
  return { id, name, status, group: raw.group === true };
}

function normalizeIncident(raw, pageUrl) {
  const id = cleanId(raw?.id);
  if (!id) {
    return null;
  }
  const shortlink = clean(raw.shortlink, 500);
  return {
    id,
    title: clean(raw.name, 500) || id,
    status: clean(raw.status, 40),
    impact: IMPACTS.includes(raw.impact) ? raw.impact : 'none',
    startedAt: time(raw.started_at) ?? time(raw.created_at),
    url: /^https:\/\//.test(shortlink) ? shortlink : `${pageUrl}/incidents/${raw.id}`,
    componentIds: componentIdsOf(raw),
  };
}

function normalizeMaintenance(raw) {
  const id = cleanId(raw?.id);
  if (!id) {
    return null;
  }
  return {
    id,
    title: clean(raw.name, 500) || id,
    status: clean(raw.status, 40),
    scheduledFor: time(raw.scheduled_for),
    scheduledUntil: time(raw.scheduled_until),
    componentIds: componentIdsOf(raw),
  };
}

/**
 * A summary of the API, normalized; throws NOT_STATUSPAGE when the JSON is
 * not one (no page, no status indicator).
 * @param {unknown} json
 * @param {string} pageUrl the base URL that was read (for the incident links)
 */
export function normalizeSummary(json, pageUrl) {
  const page = json?.page;
  const status = json?.status;
  if (
    !page ||
    typeof page !== 'object' ||
    typeof page.name !== 'string' ||
    !status ||
    typeof status.indicator !== 'string'
  ) {
    throw new StatuspageError(ERROR_KINDS.NOT_STATUSPAGE, 'not a Statuspage API v2 answer');
  }
  const indicator = status.indicator.toLowerCase();
  const byId = (items) => [...new Map(items.map((item) => [item.id, item])).values()];
  const incidents = byId(
    list(json.incidents)
      .map((raw) => normalizeIncident(raw, pageUrl))
      .filter(Boolean),
  );
  // Newest first: the "current incident" of a device is the first one.
  incidents.sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0) || a.id.localeCompare(b.id));
  return {
    name: clean(page.name, 100) || pageUrl,
    indicator: INDICATORS.includes(indicator) ? indicator : 'unknown',
    description: clean(status.description, 200),
    components: byId(list(json.components).map(normalizeComponent).filter(Boolean)),
    incidents,
    maintenances: byId(list(json.scheduled_maintenances).map(normalizeMaintenance).filter(Boolean)),
  };
}

/** Is a maintenance running now (by its state; by its window when the state says nothing)? */
export function isRunning(maintenance, now) {
  if (RUNNING_MAINTENANCE.has(maintenance.status)) {
    return true;
  }
  if (maintenance.status !== '' || maintenance.scheduledFor === null) {
    return false;
  }
  return (
    maintenance.scheduledFor <= now &&
    (maintenance.scheduledUntil === null || now < maintenance.scheduledUntil)
  );
}

/**
 * Read the summary of a page.
 * @param {string} pageUrl base URL (src/config.js parsePageUrl)
 * @param {Function} [request] the HTTP seam (httpRequest by default)
 */
export async function fetchSummary(pageUrl, request = httpRequest) {
  const url = `${pageUrl}/api/v2/summary.json`;
  let response;
  try {
    response = await request(url);
  } catch (err) {
    const reason = err?.cause?.code ?? err?.name ?? 'error';
    throw new StatuspageError(ERROR_KINDS.UNREACHABLE, `no answer (${reason})`);
  }
  const { status, body } = response;
  if (status === 404 || status === 410) {
    throw new StatuspageError(ERROR_KINDS.NOT_FOUND, `HTTP ${status}`, { status });
  }
  if (status === 429) {
    throw new StatuspageError(ERROR_KINDS.RATE_LIMITED, 'HTTP 429', { status });
  }
  if (status >= 500) {
    throw new StatuspageError(ERROR_KINDS.UNREACHABLE, `HTTP ${status}`, { status });
  }
  if (status !== 200) {
    throw new StatuspageError(ERROR_KINDS.HTTP, `HTTP ${status}`, { status });
  }
  let json;
  try {
    json = JSON.parse(body);
  } catch {
    throw new StatuspageError(ERROR_KINDS.NOT_STATUSPAGE, 'the answer is not JSON');
  }
  return normalizeSummary(json, pageUrl);
}
