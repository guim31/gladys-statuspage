// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// Nothing is required: the known services are proposed in the Discovery tab
// as they are. The configuration adds other Statuspage pages (free
// addresses), the components to follow as devices of their own, how often
// the pages are read, and the language of the names.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Refresh intervals offered in the configuration, in seconds. Five minutes at
// the most often: a status page changes when a human writes an update.
export const POLL_INTERVALS = ['300', '600', '900', '1800'];

export const DEFAULT_CONFIG = {
  pages: '',
  components: '',
  poll_interval: '300',
  language: 'fr',
};

// Pages of a Statuspage site: a URL copied from the browser may point at one
// of them, the API lives at the root.
const PAGE_PATH = /\/(api|incidents|history|uptime|maintenances|subscriptions|components)(\/.*)?$/i;

export const MAX_PAGES = 30;
export const MAX_COMPONENT_NAMES = 30;

/**
 * Parse an address typed by the user into the base URL of a status page: a
 * bare host (`www.githubstatus.com`), or a URL copied from the browser
 * (`https://www.githubstatus.com/incidents/abc`, `…/api/v2/summary.json`).
 * HTTPS by default. A path is kept (a page behind a sub-path), the pages of
 * the site dropped.
 * @param {unknown} raw
 * @returns {string|null} `http(s)://host[/path]`, null when unusable
 */
export function parsePageUrl(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const text = raw.trim();
  if (!text) {
    return null;
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) {
    return null;
  }
  // Credentials in the address would end up in the logs.
  if (url.username || url.password) {
    return null;
  }
  const path = url.pathname.replace(PAGE_PATH, '').replace(/\/+$/, '');
  return `${url.protocol}//${url.host.toLowerCase()}${path}`;
}

/**
 * The platform id of a page: its host without `www.` (and its path, if any),
 * every other character than a letter or a digit turned into `-`. Built from
 * the address, not from the page id of the API: a service that moves its
 * page to another provider keeps its address, and its devices.
 * `www.githubstatus.com` → `githubstatus-com`.
 */
export function pageKeyOf(url) {
  const { host, pathname } = new URL(url);
  return `${host.replace(/^www\./, '')}${pathname}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/, '');
}

/** Host part shown to the user (no scheme). */
export const hostOf = (url) => url.replace(/^https?:\/\//, '');

/** Entries of a free list typed in one field: commas, semicolons or new lines. */
const entries = (text) =>
  text
    .split(/[,;\n]+/)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

/**
 * A component name made comparable: case, accents and spaces do not count
 * ("Git operations" finds "Git Operations").
 */
export const comparable = (name) =>
  String(name).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const text = (key) => (typeof source[key] === 'string' ? source[key].trim() : '');
  const choice = (key, options) =>
    options.includes(String(source[key])) ? String(source[key]) : DEFAULT_CONFIG[key];

  // Spaces separate addresses too: nobody puts one inside an address.
  const typed = entries(text('pages').replace(/\s+/g, ','));
  const pages = [];
  const invalid = [];
  for (const item of typed) {
    const url = parsePageUrl(item);
    if (!url) {
      invalid.push(item.slice(0, 60));
    } else if (!pages.some((page) => page.key === pageKeyOf(url))) {
      pages.push({ key: pageKeyOf(url), url });
    }
  }
  const components = [...new Set(entries(text('components')).map(comparable))];
  return {
    pages: pages.slice(0, MAX_PAGES),
    invalidPages: invalid,
    components: components.slice(0, MAX_COMPONENT_NAMES),
    pollIntervalMs: Number(choice('poll_interval', POLL_INTERVALS)) * 1000,
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
