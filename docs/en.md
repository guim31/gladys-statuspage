# Statuspage

Many online services publish their state on a page made with
[Atlassian Statuspage](https://www.atlassian.com/software/statuspage): GitHub,
Cloudflare, Discord, OpenAI, Dropbox, Reddit, Nabu Casa (Home Assistant
Cloud), Ring, SmartThings… This integration brings these pages into Gladys:
each followed service becomes a device with its alert level, its incidents in
progress and its maintenance, scenes react when an incident starts or ends, and
a dashboard widget shows everything at a glance.

It reads the public API of the pages (`/api/v2/summary.json`): no account, no
key. Pages of incident.io that serve the same format work too.

Tested against the real pages of GitHub, Cloudflare, Discord, OpenAI, Notion,
Supabase, Nabu Casa, Scaleway and more on 23/12/2026: all operational,
incidents in progress, maintenances, components degraded, a page that is not a
Statuspage, an address without page. Feedback welcome on
[the issues](https://github.com/guim31/gladys-statuspage/issues).

## What you need

- Gladys Assistant 5.1.0 or later.
- Internet access from Gladys.

## Getting started

### 1. Add the services to follow

In Gladys, **Integrations → Statuspage → Discover**: the known services are
already listed (Atlassian, Box, Claude, Cloudflare, DigitalOcean, Discord,
Docker, Dropbox, ecobee, Epic Games, Figma, GitHub, Jira, Linear, Nabu Casa,
Netlify, Notion, npm, OpenAI, Reddit, Ring, Scaleway, Sentry, SmartThings,
Supabase, Tailscale, Twilio, Ubiquiti, Vercel). Add the ones you care about:
only the added services are read.

### 2. Other pages (optional)

In **Configuration**, **Other status pages**: the addresses of other pages made
with Statuspage, separated by commas, for example
`https://status.example.com`. A URL copied from the browser works too. Each
page is checked (it must answer the Statuspage API v2), then proposed in the
Discover tab with its name. A page that does not answer, or that is not a
Statuspage, is shown under the integration name.

### 3. Components (optional)

A status page lists components ("Actions" and "Git Operations" on GitHub,
"WARP" on Cloudflare). In **Components to follow**, type their names as on the
page, separated by commas: each one found on a followed page is proposed in
the Discover tab as a device of its own, named "GitHub · Actions". Case and
accents do not count. The components of a known service appear once the
service is added.

### 4. Options

- **Refresh interval**: 5, 10, 15 or 30 minutes. One request per followed page
  each time.
- **Language of the names**: the language of the feature names (set when a
  device is added), of the states and of the scene results. French by default.

**Test the pages** reads every followed page at once and tells how many
answered, the incidents and the maintenances in progress, or what failed.

## The devices

A service has five features:

| Feature                     | Value                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Alert level**             | 0 to 3: the status indicator of the page (none, minor, major, critical). Gladys shows "No risk" to "High" |
| **Status**                  | the same in words: Operational, Minor outage, Major outage, Critical outage, Under maintenance            |
| **Incidents in progress**   | the unresolved incidents                                                                                  |
| **Current incident**        | the title of the newest one, "No incident" when there is none                                             |
| **Maintenance in progress** | yes while a maintenance is running                                                                        |

A component has three: **Alert level** (0 operational, 1 degraded
performance, 2 partial outage, 3 major outage), **Status** and **Maintenance
in progress**.

The devices show "unreachable" while their page does not answer, and a
component removed from its page too.

## Dashboard

The **Online services** widget shows three tiles (services affected, incidents
in progress, maintenances), then the incidents (title, service) and each
followed service, the most affected first. In its settings, choose services or
components (empty: every followed service), and hide the incidents or the
**Refresh** button, which reads the pages again.

## Scenes

### Triggers

- **An incident starts**: a followed service declares a new incident. Filters:
  the services, the impact (no impact, minor, major, critical). Variables: the
  service, the incident title, its impact, the link to the incident.
- **An incident ends**: an incident is resolved. Filter: the services.
  Variables: the service, the title, the duration in minutes.

The incidents already open when a page is read for the first time are not
announced. A restart of Gladys or of the integration loses nothing: what
started or ended meanwhile is announced once.

### Actions

- **State of a service**: for a service or a component, the alert level, the
  status, the incidents in progress and their titles, the maintenance, and a
  sentence such as "GitHub: Minor outage. Incidents in progress: Actions
  delayed.".
- **Summary of the services**: for every followed service, or the ones chosen,
  how many are affected and which ones, the incidents in progress, the
  maintenances, and a sentence for a message.

### Scene ideas

- When an incident starts on Nabu Casa, send a message: "Remote access may not
  work: {{title}}".
- Every morning, read the summary of the services and send its sentence.
- A condition "alert level of GitHub ≥ 2" before running a scene that depends
  on it.

## Troubleshooting

- **"Address not understood"**: the address is not a web address. Type it as
  `https://status.example.com`.
- **"Not a Statuspage page (API v2)"**: the page is made with another tool
  (Better Stack, Instatus, status.io…). Only Statuspage and its format are
  read.
- **"No status page at this address"**: the page answers 404 at
  `/api/v2/summary.json`. Check the address on the service website.
- **"No page answers"**: Gladys cannot reach the internet.
- A component is not proposed: check its name on the page, and that the
  service is added (or its address typed in the configuration).

## Limits

- Five minutes at the most often: a status page changes when its team writes an
  update, often later than the outage itself.
- The state is the one the service declares: an outage it has not acknowledged
  yet is not seen.
- The public API of Statuspage has no key and no documented quota; the
  integration reads each followed page once per interval, with a clear
  User-Agent.
- An incident shows its title in the language of the page (often English).
- Not affiliated with Atlassian or with the services listed.
