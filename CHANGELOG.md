# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

### Added

- One device per online service that publishes a Statuspage page: alert level,
  status, incidents in progress, current incident, maintenance in progress.
- 29 known services proposed in the Discover tab (GitHub, Cloudflare, Discord,
  OpenAI, Nabu Casa, Ring, SmartThings, Tailscale…), and any other Statuspage
  page by its address, checked against the API v2.
- Components followed as devices of their own, chosen by name.
- Scene triggers "An incident starts" (filter by service and impact) and "An
  incident ends" (with its duration), remembered across restarts.
- Scene actions "State of a service" and "Summary of the services", with a
  ready-made sentence.
- Dashboard widget "Online services": services affected, incidents,
  maintenances, each service the most affected first, Refresh button.
- "Test the pages" action; English, French, German and Spanish.
