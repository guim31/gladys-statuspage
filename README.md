# Statuspage for Gladys Assistant

The state of the online services you depend on, in
[Gladys Assistant](https://gladysassistant.com): every service that publishes
a status page made with [Atlassian Statuspage](https://www.atlassian.com/software/statuspage)
(GitHub, Cloudflare, Discord, OpenAI, Dropbox, Reddit, Nabu Casa, Ring,
SmartThings, Tailscale…), read through its public API.

- **One device per service**: alert level (none, minor, major, critical),
  status in words, incidents in progress, title of the current incident,
  maintenance in progress.
- **Known services proposed in the Discover tab** (29 of them, no setup), and
  any other Statuspage page by its address, checked against the API v2.
- **Components as devices of their own**, chosen by name ("Actions" on
  GitHub, "WARP" on Cloudflare).
- **Scene triggers**: an incident starts (filter by service and impact), an
  incident ends (with its duration). **Scene actions**: the state of a service
  or a component, a summary of every followed service, with ready-made
  sentences.
- **Dashboard widget**: services affected, incidents, maintenances, and each
  service, the most affected first.
- English, French, German and Spanish.

Tested against the real pages (GitHub, Cloudflare, Discord, OpenAI, Notion,
Supabase, Nabu Casa, Scaleway and more): their answers are the test fixtures.
Feedback welcome on [the issues](https://github.com/guim31/gladys-statuspage/issues).

## Requirements

- Gladys Assistant 5.1.0 or later.
- Internet access from Gladys. No account, no API key.

## Installation

In Gladys, open **Integrations → Install from GitHub** and enter
`https://github.com/guim31/gladys-statuspage`. Then add the services to follow
from the Discover tab; other pages and components go in the configuration.

The full guide: [docs/en.md](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)).

## How it works

At the chosen interval (5 minutes by default, never more often), the container
reads `GET <page>/api/v2/summary.json` of each followed page: the pages of the
devices added to Gladys, and the pages typed in the configuration. The status
indicator, the unresolved incidents, the running maintenances and the
components chosen become the states of the devices, published when they
change (and every 12 hours otherwise). The unresolved incidents of each page
are kept in `/data`: an incident that starts or ends is announced once, even
across a restart; the ones already open when a page is read for the first time
are not announced. Pages served by incident.io in the Statuspage format work
too.

## Limits

- Five minutes at the most often; the state is the one the service declares,
  often after the outage itself starts.
- Only the Statuspage API v2 format: pages made with other tools (Better Stack,
  Instatus, status.io…) are not read.
- Incident titles stay in the language of the page.
- The public API has no key and no documented quota: one request per followed
  page per interval, with a clear User-Agent.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

See [CLAUDE.md](CLAUDE.md) for the project rules and the notes on the
Statuspage API.

## Credits

- [Atlassian Statuspage public API](https://developer.statuspage.io/#tag/Public-API).
  The answers in `test/fixtures/statuspage` were recorded from the public
  pages of GitHub, Cloudflare, Notion, Supabase and Nabu Casa (trimmed to a few
  components).
- The cover shows the Statuspage logo from
  [`@atlaskit/logo`](https://www.npmjs.com/package/@atlaskit/logo)
  (Apache-2.0, Atlassian).
- Built from the official
  [Gladys integration template](https://github.com/GladysAssistant/integration-template-js)
  and on the architecture of
  [gladys-kener](https://github.com/guim31/gladys-kener).

Not affiliated with Atlassian, Statuspage or the services listed.

## License

Apache-2.0, see [LICENSE](LICENSE).
