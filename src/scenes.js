// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// "Is GitHub in trouble?" is already a scene condition on the alert level of
// the device. The actions are about what a condition cannot do: put the state
// of a service in a message ("GitHub: Minor outage. Incidents in progress:
// Actions delayed."), and sum up every followed service, or a few, for a
// morning message or a vocal answer. Both read the pages again when the last
// read is older than a minute.
//
// What fails is thrown (shown in red), with the object of the four languages
// (ActionFailure): a device that is not ours, a page that does not answer.
// -----------------------------------------------------------------------------

import {
  ACTION_TEXT,
  ActionFailure,
  ERROR_TEXT,
  SENTENCE_TEXT,
  STATUS_TEXT,
  everyLanguage,
  labelled,
  pick,
} from './texts.js';

// Names or titles listed in a text output, at most (the rest is counted).
export const MAX_LISTED = 10;

export const listed = (items) => {
  const shown = items.slice(0, MAX_LISTED);
  return items.length > shown.length
    ? `${shown.join(', ')}, +${items.length - shown.length}`
    : shown.join(', ');
};

// An incident can be open while the page says "operational" (an incident in
// monitoring at Nabu Casa): then the incidents say why the service is listed.
const affectedBy = (view, language) =>
  view.level > 0
    ? pick(view.statusText, language)
    : STATUS_TEXT[language].incidents(view.incidents.length);

const titlesOf = (views) => [
  ...new Set(views.flatMap((view) => (view.incidents ?? []).map((incident) => incident.title))),
];

export const SCENE_ACTIONS = {
  async get_service_status(hub, { fields = {} }) {
    const view = await hub.actionView(fields.device);
    const language = hub.config.language;
    const text = SENTENCE_TEXT[language];
    const status = pick(view.statusText, language);
    const titles = titlesOf([view]);
    const sentence = [`${labelled(view.label, status, language)}.`];
    if (titles.length > 0) {
      sentence.push(text.incidents(listed(titles)));
    }
    if (view.maintenance && view.level === 0) {
      sentence.push(text.maintenance);
    }
    return {
      name: view.label,
      // -1: an indicator this code does not know (not "no risk").
      level: view.level ?? -1,
      status,
      incidents: view.incidents.length,
      incident_titles: listed(titles),
      maintenance: view.maintenance,
      sentence: sentence.join(' '),
    };
  },

  async get_summary(hub, { fields = {} }) {
    const language = hub.config.language;
    const chosen = [fields.devices ?? []].flat().filter((id) => typeof id === 'string' && id);
    const keys = chosen.length > 0 ? null : [...hub.followed().keys()];
    if (chosen.length === 0 && keys.length === 0) {
      throw new ActionFailure(everyLanguage((l) => STATUS_TEXT[l].noPage));
    }
    await hub.refreshIfStale(
      keys ?? chosen.map((id) => hub.find(id)?.key).filter((key) => typeof key === 'string'),
    );
    const views =
      chosen.length > 0
        ? [...new Set(chosen)].map((id) => hub.find(id)).filter(Boolean)
        : hub.services();
    if (views.length === 0) {
      throw new ActionFailure(ACTION_TEXT.unknownDevice);
    }
    const ok = views.filter((view) => view.read && !view.error);
    if (ok.length === 0 && !views.some((view) => view.error)) {
      throw new ActionFailure(ACTION_TEXT.notRead);
    }
    const failed = views.filter((view) => view.error);
    const affected = ok.filter((view) => view.level > 0 || view.incidents.length > 0);
    const titles = titlesOf(ok);
    const text = SENTENCE_TEXT[language];
    const sentence = [];
    if (affected.length > 0) {
      sentence.push(
        text.affected(
          listed(affected.map((view) => `${view.label} (${affectedBy(view, language)})`)),
        ),
      );
    } else if (ok.length > 0) {
      sentence.push(text.allOk);
    }
    if (titles.length > 0) {
      sentence.push(text.incidents(listed(titles)));
    }
    if (failed.length > 0) {
      sentence.push(
        STATUS_TEXT[language].failed(
          listed(
            failed.map((view) =>
              labelled(view.label, pick(ERROR_TEXT[view.error.kind], language), language),
            ),
          ),
        ),
      );
    }
    return {
      affected: affected.length,
      affected_names: listed(affected.map((view) => view.label)),
      incidents: ok.reduce((sum, view) => sum + view.incidents.length, 0),
      incident_titles: listed(titles),
      maintenances: ok.filter((view) => view.maintenance).length,
      sentence: sentence.join(' '),
    };
  },
};
