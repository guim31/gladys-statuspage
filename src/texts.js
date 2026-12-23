// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widget (src/widgets.js):
// connection status, errors, states of a page and of a component, the "Test
// the pages" report, scene outputs and errors. Four languages, the four of the
// Gladys interface; German says "du", Spanish "usted". test/i18n.test.js
// checks every table.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './statuspage/client.js';

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

// One short explanation per error kind (src/statuspage/client.js).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'does not answer',
    fr: 'ne répond pas',
    de: 'antwortet nicht',
    es: 'no responde',
  },
  [ERROR_KINDS.NOT_FOUND]: {
    en: 'no status page at this address',
    fr: 'aucune page de statut à cette adresse',
    de: 'keine Statusseite unter dieser Adresse',
    es: 'ninguna página de estado aquí',
  },
  [ERROR_KINDS.NOT_STATUSPAGE]: {
    en: 'not a Statuspage page (API v2)',
    fr: 'pas une page Statuspage (API v2)',
    de: 'keine Statuspage-Seite (API v2)',
    es: 'no es una página de Statuspage (API v2)',
  },
  [ERROR_KINDS.RATE_LIMITED]: {
    en: 'too many requests, read again later',
    fr: 'trop de requêtes, nouvel essai plus tard',
    de: 'zu viele Anfragen, später erneut',
    es: 'demasiadas solicitudes, más tarde',
  },
  [ERROR_KINDS.HTTP]: {
    en: 'unexpected answer, see the logs',
    fr: 'réponse inattendue, voir les logs',
    de: 'unerwartete Antwort, siehe Protokolle',
    es: 'respuesta inesperada, ver registros',
  },
};

// The overall state of a page (status indicator of Statuspage).
export const INDICATOR_TEXT = {
  none: { en: 'Operational', fr: 'Opérationnel', de: 'Betriebsbereit', es: 'Operativo' },
  minor: {
    en: 'Minor outage',
    fr: 'Panne mineure',
    de: 'Kleine Störung',
    es: 'Interrupción menor',
  },
  major: {
    en: 'Major outage',
    fr: 'Panne majeure',
    de: 'Größere Störung',
    es: 'Interrupción grave',
  },
  critical: {
    en: 'Critical outage',
    fr: 'Panne critique',
    de: 'Kritische Störung',
    es: 'Interrupción crítica',
  },
  maintenance: {
    en: 'Under maintenance',
    fr: 'En maintenance',
    de: 'In Wartung',
    es: 'En mantenimiento',
  },
  unknown: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
};

// The state of a component.
export const COMPONENT_TEXT = {
  operational: INDICATOR_TEXT.none,
  degraded_performance: {
    en: 'Degraded performance',
    fr: 'Performances dégradées',
    de: 'Eingeschränkte Leistung',
    es: 'Rendimiento degradado',
  },
  partial_outage: {
    en: 'Partial outage',
    fr: 'Panne partielle',
    de: 'Teilausfall',
    es: 'Interrupción parcial',
  },
  major_outage: {
    en: 'Major outage',
    fr: 'Panne majeure',
    de: 'Großer Ausfall',
    es: 'Interrupción grave',
  },
  under_maintenance: INDICATOR_TEXT.maintenance,
  unknown: INDICATOR_TEXT.unknown,
};

// The impact of an incident, as Statuspage rates it.
export const IMPACT_TEXT = {
  none: { en: 'No impact', fr: 'Sans impact', de: 'Keine Auswirkung', es: 'Sin impacto' },
  minor: { en: 'Minor', fr: 'Mineur', de: 'Gering', es: 'Menor' },
  major: { en: 'Major', fr: 'Majeur', de: 'Erheblich', es: 'Grave' },
  critical: { en: 'Critical', fr: 'Critique', de: 'Kritisch', es: 'Crítico' },
  maintenance: { en: 'Maintenance', fr: 'Maintenance', de: 'Wartung', es: 'Mantenimiento' },
};

// The value of the "current incident" text feature when there is none.
export const NO_INCIDENT = {
  en: 'No incident',
  fr: 'Aucun incident',
  de: 'Kein Vorfall',
  es: 'Ningún incidente',
};

// The connection status and the "Test the pages" report: language tables.
export const STATUS_TEXT = {
  en: {
    invalid: (items) => `Address not understood: ${items}. E.g. https://status.example.com`,
    failed: (pages) => `Not read: ${pages}.`,
    offline: 'No page answers: check the internet connection of Gladys.',
    noPage: 'No page followed: add a service from the Discover tab, or a page address.',
    read: (count) => `${count} page(s) read`,
    incidents: (count) => `${count} incident(s) in progress`,
    maintenances: (count) => `${count} maintenance(s) in progress`,
  },
  fr: {
    invalid: (items) => `Adresse incomprise : ${items}. Ex. https://status.example.com`,
    failed: (pages) => `Non lues : ${pages}.`,
    offline: 'Aucune page ne répond : vérifiez la connexion internet de Gladys.',
    noPage:
      "Aucune page suivie : ajoutez un service depuis l'onglet Découverte, ou une adresse de page.",
    read: (count) => `${count} page(s) lue(s)`,
    incidents: (count) => `${count} incident(s) en cours`,
    maintenances: (count) => `${count} maintenance(s) en cours`,
  },
  de: {
    invalid: (items) => `Adresse nicht verstanden: ${items}. Z. B. https://status.example.com`,
    failed: (pages) => `Nicht gelesen: ${pages}.`,
    offline: 'Keine Seite antwortet: Prüfe die Internetverbindung von Gladys.',
    noPage:
      'Keine Seite verfolgt: Füge einen Dienst im Tab „Entdecken“ hinzu oder eine Seitenadresse.',
    read: (count) => `gelesene Seiten: ${count}`,
    incidents: (count) => `laufende Vorfälle: ${count}`,
    maintenances: (count) => `laufende Wartungen: ${count}`,
  },
  es: {
    invalid: (items) => `Dirección no válida: ${items}. P. ej. https://status.example.com`,
    failed: (pages) => `No leídas: ${pages}.`,
    offline: 'Ninguna página responde: compruebe la conexión a internet de Gladys.',
    noPage:
      'Ninguna página seguida: añada un servicio desde la pestaña Descubrir, o una dirección de página.',
    read: (count) => `${count} página(s) leída(s)`,
    incidents: (count) => `${count} incidente(s) en curso`,
    maintenances: (count) => `${count} mantenimiento(s) en curso`,
  },
};

// Errors of the scene actions (shown in red in Gladys).
export const ACTION_TEXT = {
  unknownDevice: {
    en: 'This device is not a service or a component of the Statuspage integration.',
    fr: "Cet appareil n'est pas un service ou un composant de l'intégration Statuspage.",
    de: 'Dieses Gerät ist kein Dienst und keine Komponente der Statuspage-Integration.',
    es: 'Este dispositivo no es un servicio ni un componente de la integración Statuspage.',
  },
  notRead: {
    en: 'This page has not been read yet: add its device, or try again in a minute.',
    fr: "Cette page n'a pas encore été lue : ajoutez son appareil, ou réessayez dans une minute.",
    de: 'Diese Seite wurde noch nicht gelesen: Füge ihr Gerät hinzu oder versuche es in einer Minute erneut.',
    es: 'Esta página aún no se ha leído: añada su dispositivo o vuelva a intentarlo en un minuto.',
  },
  componentGone: {
    en: 'This component is no longer on its status page.',
    fr: "Ce composant n'est plus sur sa page de statut.",
    de: 'Diese Komponente ist nicht mehr auf ihrer Statusseite.',
    es: 'Este componente ya no está en su página de estado.',
  },
};

// The `sentence` outputs of the scene actions.
export const SENTENCE_TEXT = {
  en: {
    incidents: (titles) => `Incidents in progress: ${titles}.`,
    maintenance: 'A maintenance is in progress.',
    allOk: 'Every service is operational.',
    affected: (names) => `Affected: ${names}.`,
  },
  fr: {
    incidents: (titles) => `Incidents en cours : ${titles}.`,
    maintenance: 'Une maintenance est en cours.',
    allOk: 'Tous les services sont opérationnels.',
    affected: (names) => `Touchés : ${names}.`,
  },
  de: {
    incidents: (titles) => `Laufende Vorfälle: ${titles}.`,
    maintenance: 'Eine Wartung läuft.',
    allOk: 'Alle Dienste sind betriebsbereit.',
    affected: (names) => `Betroffen: ${names}.`,
  },
  es: {
    incidents: (titles) => `Incidentes en curso: ${titles}.`,
    maintenance: 'Hay un mantenimiento en curso.',
    allOk: 'Todos los servicios están operativos.',
    affected: (names) => `Afectados: ${names}.`,
  },
};

export const LANGUAGE_FALLBACK = 'en';

/** "Name: text", with the space French puts before a colon. */
export const labelled = (name, text, language) =>
  `${name}${language === 'fr' ? ' : ' : ': '}${text}`;
export const pick = (text, language) => text[language] ?? text[LANGUAGE_FALLBACK];

/** A text of every language, from a function of the language. */
export const everyLanguage = (render) =>
  Object.fromEntries(['en', 'fr', 'de', 'es'].map((language) => [language, render(language)]));

/** At most `max` characters, an ellipsis when cut. */
export const fit = (text, max) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/**
 * The error of an action: Gladys shows in red what a handler throws, in
 * green what it returns. The message is the object of the four languages.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}
