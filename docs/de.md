# Statuspage

Viele Onlinedienste veröffentlichen ihren Zustand auf einer mit
[Atlassian Statuspage](https://www.atlassian.com/software/statuspage)
erstellten Seite: GitHub, Cloudflare, Discord, OpenAI, Dropbox, Reddit, Nabu
Casa (Home Assistant Cloud), Ring, SmartThings… Diese Integration bringt diese
Seiten in Gladys: Jeder verfolgte Dienst wird ein Gerät mit seiner Warnstufe,
seinen laufenden Vorfällen und Wartungen, Szenen reagieren, wenn ein Vorfall
beginnt oder endet, und ein Dashboard-Widget zeigt alles auf einen Blick.

Die Integration liest die öffentliche API der Seiten (`/api/v2/summary.json`): kein Konto,
kein Schlüssel. Seiten von incident.io im gleichen Format funktionieren auch.

Am 23.12.2026 gegen die echten Seiten von GitHub, Cloudflare, Discord, OpenAI,
Notion, Supabase, Nabu Casa, Scaleway und weiteren getestet: alles
betriebsbereit, laufende Vorfälle, Wartungen, beeinträchtigte Komponenten,
eine Seite, die keine Statuspage ist, eine Adresse ohne Seite. Rückmeldungen
sind willkommen in [den Issues](https://github.com/guim31/gladys-statuspage/issues).

## Was du brauchst

- Gladys Assistant 5.1.0 oder neuer.
- Internetzugang von Gladys aus.

## Erste Schritte

### 1. Die zu verfolgenden Dienste hinzufügen

In Gladys, **Integrationen → Statuspage → Entdecken**: Die bekannten Dienste
stehen schon dort (Atlassian, Box, Claude, Cloudflare, DigitalOcean, Discord,
Docker, Dropbox, ecobee, Epic Games, Figma, GitHub, Jira, Linear, Nabu Casa,
Netlify, Notion, npm, OpenAI, Reddit, Ring, Scaleway, Sentry, SmartThings,
Supabase, Tailscale, Twilio, Ubiquiti, Vercel). Füge die hinzu, die dich
interessieren: Nur die hinzugefügten Dienste werden gelesen.

### 2. Weitere Seiten (optional)

Unter **Konfiguration**, **Weitere Statusseiten**: die Adressen anderer mit
Statuspage erstellter Seiten, durch Kommas getrennt, zum Beispiel
`https://status.example.com`. Eine aus dem Browser kopierte URL geht auch.
Jede Seite wird geprüft (sie muss die Statuspage-API v2 beantworten) und dann
mit ihrem Namen im Tab „Entdecken“ angeboten. Eine Seite, die nicht antwortet
oder keine Statuspage ist, wird unter dem Namen der Integration angezeigt.

### 3. Komponenten (optional)

Eine Statusseite listet Komponenten auf („Actions“ und „Git Operations“ bei
GitHub, „WARP“ bei Cloudflare). Gib unter **Zu verfolgende Komponenten** ihre
Namen wie auf der Seite ein, durch Kommas getrennt: Jede auf einer verfolgten
Seite gefundene wird im Tab „Entdecken“ als eigenes Gerät angeboten, mit dem
Namen „GitHub · Actions“. Groß- und Kleinschreibung und Akzente zählen nicht.
Die Komponenten eines bekannten Dienstes erscheinen, sobald der Dienst
hinzugefügt ist.

### 4. Optionen

- **Aktualisierungsintervall**: 5, 10, 15 oder 30 Minuten. Jedes Mal eine
  Anfrage pro verfolgter Seite.
- **Sprache der Namen**: die Sprache der Funktionsnamen (beim Anlegen eines
  Geräts festgelegt), der Zustände und der Szenen-Ergebnisse. Standardmäßig
  Französisch.

**Seiten testen** liest sofort jede verfolgte Seite und sagt, wie viele
geantwortet haben, welche Vorfälle und Wartungen laufen, oder was
fehlgeschlagen ist.

## Die Geräte

Ein Dienst hat fünf Funktionen:

| Funktion              | Wert                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Warnstufe**         | 0 bis 3: der Statusindikator der Seite (keine, gering, erheblich, kritisch). Gladys zeigt „Kein Risiko“ bis „Hoch“ |
| **Status**            | dasselbe in Worten: Betriebsbereit, Kleine Störung, Größere Störung, Kritische Störung, In Wartung                 |
| **Laufende Vorfälle** | die ungelösten Vorfälle                                                                                            |
| **Aktueller Vorfall** | der Titel des neuesten, „Kein Vorfall“, wenn es keinen gibt                                                        |
| **Laufende Wartung**  | ja, solange eine Wartung läuft                                                                                     |

Eine Komponente hat drei: **Warnstufe** (0 betriebsbereit, 1 eingeschränkte
Leistung, 2 Teilausfall, 3 großer Ausfall), **Status** und **Laufende
Wartung**.

Die Geräte zeigen „nicht erreichbar“, solange ihre Seite nicht antwortet,
ebenso eine von ihrer Seite entfernte Komponente.

## Dashboard

Das Widget **Onlinedienste** zeigt drei Kacheln (betroffene Dienste, laufende
Vorfälle, Wartungen), dann die Vorfälle (Titel, Dienst) und jeden verfolgten
Dienst, die am stärksten betroffenen zuerst. In seinen Einstellungen wählst du
Dienste oder Komponenten (leer: alle verfolgten Dienste) und blendest die
Vorfälle oder die Schaltfläche **Aktualisieren** aus, die die Seiten neu
liest.

## Szenen

### Auslöser

- **Ein Vorfall beginnt**: Ein verfolgter Dienst meldet einen neuen Vorfall.
  Filter: die Dienste, die Auswirkung (keine, gering, erheblich, kritisch).
  Variablen: der Dienst, der Titel des Vorfalls, seine Auswirkung, der Link
  zum Vorfall.
- **Ein Vorfall endet**: Ein Vorfall ist behoben. Filter: die Dienste.
  Variablen: der Dienst, der Titel, die Dauer in Minuten.

Vorfälle, die schon offen sind, wenn eine Seite zum ersten Mal gelesen wird,
werden nicht gemeldet. Ein Neustart von Gladys oder der Integration verliert
nichts: Was inzwischen begonnen oder geendet hat, wird einmal gemeldet.

### Aktionen

- **Zustand eines Dienstes**: für einen Dienst oder eine Komponente die
  Warnstufe, der Status, die laufenden Vorfälle und ihre Titel, die Wartung und
  ein Satz wie „GitHub: Kleine Störung. Laufende Vorfälle: Actions delayed.“.
- **Übersicht der Dienste**: für alle verfolgten oder die gewählten Dienste,
  wie viele betroffen sind und welche, die laufenden Vorfälle, die Wartungen
  und ein Satz für eine Nachricht.

### Szenen-Ideen

- Wenn bei Nabu Casa ein Vorfall beginnt, eine Nachricht senden: „Der
  Fernzugriff geht vielleicht nicht: {{title}}“.
- Jeden Morgen die Übersicht der Dienste lesen und ihren Satz senden.
- Eine Bedingung „Warnstufe von GitHub ≥ 2“ vor einer Szene, die davon
  abhängt.

## Fehlerbehebung

- **„Adresse nicht verstanden“**: Die Adresse ist keine Webadresse. Gib sie als
  `https://status.example.com` ein.
- **„Keine Statuspage-Seite (API v2)“**: Die Seite ist mit einem anderen
  Werkzeug erstellt (Better Stack, Instatus, status.io…). Nur Statuspage und
  sein Format werden gelesen.
- **„Keine Statusseite unter dieser Adresse“**: Die Seite antwortet 404 auf
  `/api/v2/summary.json`. Prüfe die Adresse auf der Website des Dienstes.
- **„Keine Seite antwortet“**: Gladys erreicht das Internet nicht.
- Eine Komponente wird nicht angeboten: Prüfe ihren Namen auf der Seite und ob
  der Dienst hinzugefügt ist (oder seine Adresse in der Konfiguration steht).

## Grenzen

- Höchstens alle fünf Minuten: Eine Statusseite ändert sich, wenn ihr Team ein
  Update schreibt, oft später als der Ausfall selbst.
- Der Zustand ist der, den der Dienst meldet: Ein Ausfall, den er noch nicht
  bestätigt hat, ist nicht zu sehen.
- Die öffentliche API von Statuspage hat weder Schlüssel noch dokumentiertes
  Kontingent; die Integration liest jede verfolgte Seite einmal pro Intervall,
  mit einem klaren User-Agent.
- Ein Vorfall behält seinen Titel in der Sprache der Seite (oft Englisch).
- Nicht mit Atlassian oder den genannten Diensten verbunden.
