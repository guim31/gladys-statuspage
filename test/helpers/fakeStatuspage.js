// -----------------------------------------------------------------------------
// In-memory status pages for the tests: the real answers recorded on
// 23/12/2026 (test/fixtures/statuspage, trimmed to a few components), served
// at their real addresses through the HTTP seam of src/statuspage/client.js.
// A test changes a page (an incident added or removed), makes it fail, or
// serves any other answer.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

/** A recorded answer, parsed (a fresh copy each time). */
export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/statuspage/${name}.json`, import.meta.url), 'utf8'));

// The address of each recorded page.
export const PAGES = Object.freeze({
  github: 'https://www.githubstatus.com',
  cloudflare: 'https://www.cloudflarestatus.com',
  notion: 'https://www.notion-status.com',
  supabase: 'https://status.supabase.com',
  nabucasa: 'https://status.nabucasa.com',
});

/** An unresolved incident, in the shape of the API. */
export function incident(id, name, extra = {}) {
  return {
    id,
    name,
    status: 'investigating',
    impact: 'minor',
    created_at: '2026-12-23T14:00:00.000Z',
    started_at: '2026-12-23T14:00:00.000Z',
    shortlink: `https://stspg.io/${id}`,
    components: [],
    incident_updates: [],
    ...extra,
  };
}

export class FakeStatuspage {
  constructor() {
    /** @type {Map<string, object>} summary by base URL */
    this.pages = new Map(Object.entries(PAGES).map(([name, url]) => [url, fixture(name)]));
    /** @type {Map<string, { status: number, body: string } | Error>} forced answers */
    this.answers = new Map();
    this.requests = [];
    this.request = this.request.bind(this);
  }

  /** The summary served for a page (change it in place). */
  page(name) {
    return this.pages.get(PAGES[name] ?? name);
  }

  /** Serve this answer (or throw this error) for a page, until `clear`. */
  answer(url, response) {
    this.answers.set(PAGES[url] ?? url, response);
  }

  clear(url) {
    this.answers.delete(PAGES[url] ?? url);
  }

  async request(url) {
    this.requests.push(url);
    const base = url.replace(/\/api\/v2\/summary\.json$/, '');
    const forced = this.answers.get(base);
    if (forced instanceof Error) {
      throw forced;
    }
    if (forced) {
      return forced;
    }
    const page = this.pages.get(base);
    return page ? { status: 200, body: JSON.stringify(page) } : { status: 404, body: 'Not found' };
  }

  /** How many times a page was read. */
  reads(name) {
    const base = PAGES[name] ?? name;
    return this.requests.filter((url) => url.startsWith(`${base}/`)).length;
  }
}

/** A network failure, as fetch throws it. */
export const networkError = () =>
  new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
