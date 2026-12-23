// -----------------------------------------------------------------------------
// Known services: proposed in the Discovery tab as they are, without any
// configuration. Every address was checked on 23/12/2026 to answer the
// Statuspage API v2 (`/api/v2/summary.json`): Atlassian Statuspage itself, or
// a compatible page (incident.io serves the same format for OpenAI, Docker,
// Notion, Tailscale, Linear…). Any other page goes in the configuration.
//
// The key of a service is the key of its address (pageKeyOf): never change an
// address here without keeping its key, the devices of the users hang on it.
// -----------------------------------------------------------------------------

import { pageKeyOf } from './config.js';

const SERVICES = [
  ['Atlassian', 'https://status.atlassian.com'],
  ['Box', 'https://status.box.com'],
  ['Claude', 'https://status.claude.com'],
  ['Cloudflare', 'https://www.cloudflarestatus.com'],
  ['DigitalOcean', 'https://status.digitalocean.com'],
  ['Discord', 'https://discordstatus.com'],
  ['Docker', 'https://www.dockerstatus.com'],
  ['Dropbox', 'https://status.dropbox.com'],
  ['ecobee', 'https://status.ecobee.com'],
  ['Epic Games', 'https://status.epicgames.com'],
  ['Figma', 'https://status.figma.com'],
  ['GitHub', 'https://www.githubstatus.com'],
  ['Jira', 'https://jira-software.status.atlassian.com'],
  ['Linear', 'https://linearstatus.com'],
  ['Nabu Casa', 'https://status.nabucasa.com'],
  ['Netlify', 'https://www.netlifystatus.com'],
  ['Notion', 'https://www.notion-status.com'],
  ['npm', 'https://status.npmjs.org'],
  ['OpenAI', 'https://status.openai.com'],
  ['Reddit', 'https://www.redditstatus.com'],
  ['Ring', 'https://status.ring.com'],
  ['Scaleway', 'https://status.scaleway.com'],
  ['Sentry', 'https://status.sentry.io'],
  ['SmartThings', 'https://status.smartthings.com'],
  ['Supabase', 'https://status.supabase.com'],
  ['Tailscale', 'https://status.tailscale.com'],
  ['Twilio', 'https://status.twilio.com'],
  ['Ubiquiti', 'https://status.ui.com'],
  ['Vercel', 'https://www.vercel-status.com'],
];

/** @type {{ key: string, name: string, url: string }[]} */
export const KNOWN_SERVICES = SERVICES.map(([name, url]) => ({ key: pageKeyOf(url), name, url }));

const BY_KEY = new Map(KNOWN_SERVICES.map((service) => [service.key, service]));

/** The known service of a page key, undefined when it is not one. */
export const knownService = (key) => BY_KEY.get(key);
