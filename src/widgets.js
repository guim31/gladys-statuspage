// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `statuspage`.
//
// The use case: a glance at the wall tablet tells whether the online services
// the household depends on work (the smart home cloud, the remote access, the
// tools of the home office), and when one does not, what the incident is.
// Three tiles (services affected, incidents in progress, maintenances), then
// one status list: the incidents first (title, service), unless hidden, then
// one row per service or component, the most affected first.
//
// Every followed service by default (added to Gladys, or typed in the
// configuration), or the devices chosen in the widget settings (services and
// components). The figures are sent as values, not bound to device features.
//
// Budget (8 components, 2 texts): three tiles, one text when a page does not
// answer, the status list, a Refresh button (can be hidden).
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { WIDGET_KEY } from './hub.js';
import { listed } from './scenes.js';
import {
  ActionFailure,
  ERROR_TEXT,
  STATUS_TEXT,
  everyLanguage,
  fit,
  labelled,
  pick,
} from './texts.js';

// Action key of the button: permanent once published.
export const ACTIONS = Object.freeze({ REFRESH: 'refresh' });

export const MAX_ROWS = 10;
// The incidents leave room for the services: the tile counts them all.
export const MAX_INCIDENT_ROWS = 4;

export const TEXT = {
  affected: { en: 'Affected', fr: 'Touchés', de: 'Betroffen', es: 'Afectados' },
  incidents: { en: 'Incidents', fr: 'Incidents', de: 'Vorfälle', es: 'Incidentes' },
  maintenances: {
    en: 'Maintenance',
    fr: 'Maintenance',
    de: 'Wartung',
    es: 'Mantenimiento',
  },
  waiting: {
    en: 'Not read yet',
    fr: 'Pas encore lu',
    de: 'Noch nicht gelesen',
    es: 'Aún no leído',
  },
  more: { en: 'Others', fr: 'Autres', de: 'Weitere', es: 'Otros' },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  refreshed: {
    en: 'Status pages read again.',
    fr: 'Pages de statut relues.',
    de: 'Statusseiten neu gelesen.',
    es: 'Páginas de estado leídas de nuevo.',
  },
};

const LEVEL_STYLE = [
  { icon: 'check-circle', color: WIDGET_COLORS.SUCCESS },
  { icon: 'alert-circle', color: WIDGET_COLORS.WARNING },
  { icon: 'x-circle', color: WIDGET_COLORS.DANGER },
  { icon: 'x-octagon', color: WIDGET_COLORS.DANGER },
];

const enabled = (value) => value !== false && value !== 'false';

/** The views the widget shows: the chosen devices, else every followed service. */
export function selectViews(hub, settings) {
  const chosen = [settings?.devices ?? []].flat().filter((id) => typeof id === 'string' && id);
  if (chosen.length > 0) {
    return [...new Set(chosen)].map((id) => hub.find(id)).filter(Boolean);
  }
  return hub.services();
}

// What needs attention first: the level, then a maintenance, then the name.
const rank = (view) => {
  if (view.error) {
    return 1.5;
  }
  if (!view.read || view.level === null) {
    return -1;
  }
  return view.level + (view.maintenance ? 0.5 : 0);
};

function viewRow(view, language) {
  if (view.error) {
    return {
      label: fit(view.label, 40),
      value: fit(pick(ERROR_TEXT[view.error.kind], language), 40),
      icon: 'cloud-off',
      color: WIDGET_COLORS.NEUTRAL,
    };
  }
  if (!view.read || view.level === null) {
    return {
      label: fit(view.label, 40),
      value: fit(pick(view.read ? view.statusText : TEXT.waiting, language), 40),
      icon: 'circle',
      color: WIDGET_COLORS.NEUTRAL,
    };
  }
  const style =
    view.level === 0 && view.maintenance
      ? { icon: 'tool', color: WIDGET_COLORS.INFO }
      : LEVEL_STYLE[view.level];
  return {
    label: fit(view.label, 40),
    value: fit(pick(view.statusText, language), 40),
    ...style,
  };
}

function incidentRows(views) {
  const rows = [];
  const seen = new Set();
  for (const view of views) {
    for (const incident of view.incidents ?? []) {
      if (seen.has(incident.id)) {
        continue;
      }
      seen.add(incident.id);
      rows.push({
        label: fit(incident.title, 40),
        value: fit(view.type === 'service' ? view.label : view.label.split(' · ')[0], 40),
        icon: 'alert-triangle',
        color: incident.impact === 'critical' ? WIDGET_COLORS.DANGER : WIDGET_COLORS.WARNING,
      });
    }
  }
  return rows.slice(0, MAX_INCIDENT_ROWS);
}

function message(text, language) {
  return {
    ttl_seconds: 300,
    components: [{ type: 'text', variant: 'body', text: pick(text, language) }],
  };
}

async function get(hub, { settings, language = 'en' }) {
  const views = selectViews(hub, settings).sort(
    (a, b) => rank(b) - rank(a) || a.label.localeCompare(b.label),
  );
  if (views.length === 0) {
    return message(
      everyLanguage((l) => STATUS_TEXT[l].noPage),
      language,
    );
  }
  const ok = views.filter((view) => view.read && !view.error);
  const affected = ok.filter((view) => view.level > 0 || view.incidents.length > 0).length;
  const incidents = new Set(ok.flatMap((view) => view.incidents.map((incident) => incident.id)))
    .size;
  const maintenances = ok.filter((view) => view.maintenance).length;
  const components = [
    {
      type: 'value',
      value: affected,
      label: pick(TEXT.affected, language),
      icon: 'alert-circle',
      color: affected > 0 ? WIDGET_COLORS.WARNING : WIDGET_COLORS.NEUTRAL,
    },
    {
      type: 'value',
      value: incidents,
      label: pick(TEXT.incidents, language),
      icon: 'alert-triangle',
      color: incidents > 0 ? WIDGET_COLORS.WARNING : WIDGET_COLORS.NEUTRAL,
    },
    {
      type: 'value',
      value: maintenances,
      label: pick(TEXT.maintenances, language),
      icon: 'tool',
      color: maintenances > 0 ? WIDGET_COLORS.INFO : WIDGET_COLORS.NEUTRAL,
    },
  ];

  const failed = views.filter((view) => view.error);
  if (failed.length > 0) {
    components.push({
      type: 'text',
      variant: 'body',
      text: fit(
        STATUS_TEXT[language]?.failed(
          listed(
            failed.map((view) =>
              labelled(view.label, pick(ERROR_TEXT[view.error.kind], language), language),
            ),
          ),
        ) ?? '',
        200,
      ),
    });
  }

  let rows = [
    ...(enabled(settings?.show_incidents) ? incidentRows(ok) : []),
    ...views.map((view) => viewRow(view, language)),
  ];
  if (rows.length > MAX_ROWS) {
    const hidden = rows.length - (MAX_ROWS - 1);
    rows = [
      ...rows.slice(0, MAX_ROWS - 1),
      {
        label: pick(TEXT.more, language),
        value: `+${hidden}`,
        icon: 'more-horizontal',
        color: WIDGET_COLORS.NEUTRAL,
      },
    ];
  }
  components.push({ type: 'status', items: rows });

  if (enabled(settings?.show_refresh)) {
    components.push({
      type: 'button',
      label: pick(TEXT.refresh, language),
      icon: 'refresh-cw',
      style: 'secondary',
      action: { key: ACTIONS.REFRESH },
    });
  }

  // The pages are read every 5 minutes at the most often.
  return { ttl_seconds: 120, components };
}

async function action(hub, { actionKey, settings }) {
  if (actionKey !== ACTIONS.REFRESH) {
    throw new Error(`Unknown action ${actionKey}`);
  }
  const keys = selectViews(hub, settings).map((view) => view.key);
  // The button reads again, however recent the last read.
  await hub.refreshIfStale([...new Set(keys)], 0);
  const failed = selectViews(hub, settings).filter((view) => view.error);
  if (failed.length > 0) {
    throw new ActionFailure(
      everyLanguage((language) =>
        fit(
          STATUS_TEXT[language].failed(
            listed(
              failed.map((view) =>
                labelled(view.label, pick(ERROR_TEXT[view.error.kind], language), language),
              ),
            ),
          ),
          200,
        ),
      ),
    );
  }
  return { message: TEXT.refreshed };
}

export const WIDGETS = {
  [WIDGET_KEY]: { get, action },
};
