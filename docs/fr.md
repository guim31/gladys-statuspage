# Statuspage

Beaucoup de services en ligne publient leur état sur une page faite avec
[Atlassian Statuspage](https://www.atlassian.com/software/statuspage) : GitHub,
Cloudflare, Discord, OpenAI, Dropbox, Reddit, Nabu Casa (Home Assistant
Cloud), Ring, SmartThings… Cette intégration amène ces pages dans Gladys :
chaque service suivi devient un appareil avec son niveau d'alerte, ses
incidents en cours et ses maintenances, des scènes réagissent quand un
incident commence ou se termine, et un widget du tableau de bord montre tout
d'un coup d'œil.

Elle lit l'API publique des pages (`/api/v2/summary.json`) : ni compte, ni
clé. Les pages d'incident.io qui servent le même format fonctionnent aussi.

Testée contre les vraies pages de GitHub, Cloudflare, Discord, OpenAI, Notion,
Supabase, Nabu Casa, Scaleway et d'autres le 23/12/2026 : tout opérationnel,
incidents en cours, maintenances, composants dégradés, une page qui n'est pas
une Statuspage, une adresse sans page. Vos retours sont les bienvenus dans
[les issues](https://github.com/guim31/gladys-statuspage/issues).

## Ce qu'il faut

- Gladys Assistant 5.1.0 ou plus récent.
- Un accès à internet depuis Gladys.

## Mise en route

### 1. Ajouter les services à suivre

Dans Gladys, **Intégrations → Statuspage → Découverte** : les services connus
y sont déjà (Atlassian, Box, Claude, Cloudflare, DigitalOcean, Discord, Docker,
Dropbox, ecobee, Epic Games, Figma, GitHub, Jira, Linear, Nabu Casa, Netlify,
Notion, npm, OpenAI, Reddit, Ring, Scaleway, Sentry, SmartThings, Supabase,
Tailscale, Twilio, Ubiquiti, Vercel). Ajoutez ceux qui vous intéressent : seuls
les services ajoutés sont lus.

### 2. Autres pages (facultatif)

Dans **Configuration**, **Autres pages de statut** : les adresses d'autres
pages faites avec Statuspage, séparées par des virgules, par exemple
`https://status.example.com`. Une URL copiée depuis le navigateur convient
aussi. Chaque page est vérifiée (elle doit répondre à l'API v2 de Statuspage),
puis proposée dans l'onglet Découverte avec son nom. Une page qui ne répond
pas, ou qui n'est pas une Statuspage, est signalée sous le nom de
l'intégration.

### 3. Composants (facultatif)

Une page de statut liste des composants (« Actions » et « Git Operations » sur
GitHub, « WARP » sur Cloudflare). Dans **Composants à suivre**, saisissez leurs
noms comme sur la page, séparés par des virgules : chacun trouvé sur une page
suivie est proposé dans l'onglet Découverte comme un appareil à part, nommé
« GitHub · Actions ». La casse et les accents ne comptent pas. Les composants
d'un service connu apparaissent une fois le service ajouté.

### 4. Options

- **Intervalle de rafraîchissement** : 5, 10, 15 ou 30 minutes. Une requête
  par page suivie à chaque fois.
- **Langue des noms** : la langue des noms des fonctionnalités (fixés à l'ajout
  d'un appareil), des états et des résultats de scène. Français par défaut.

**Tester les pages** lit aussitôt chaque page suivie et dit combien ont
répondu, les incidents et les maintenances en cours, ou ce qui a échoué.

## Les appareils

Un service a cinq fonctionnalités :

| Fonctionnalité           | Valeur                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| **Niveau d'alerte**      | 0 à 3 : l'indicateur d'état de la page (aucun, mineur, majeur, critique). Gladys affiche « Pas de risque » à « Élevé » |
| **État**                 | le même en mots : Opérationnel, Panne mineure, Panne majeure, Panne critique, En maintenance                           |
| **Incidents en cours**   | les incidents non résolus                                                                                              |
| **Incident en cours**    | le titre du plus récent, « Aucun incident » s'il n'y en a pas                                                          |
| **Maintenance en cours** | oui pendant une maintenance                                                                                            |

Un composant en a trois : **Niveau d'alerte** (0 opérationnel, 1 performances
dégradées, 2 panne partielle, 3 panne majeure), **État** et **Maintenance en
cours**.

Les appareils passent « injoignables » tant que leur page ne répond pas, de
même qu'un composant retiré de sa page.

## Tableau de bord

Le widget **Services en ligne** montre trois tuiles (services touchés,
incidents en cours, maintenances), puis les incidents (titre, service) et
chaque service suivi, les plus touchés d'abord. Dans ses réglages, choisissez
des services ou des composants (vide : tous les services suivis), et masquez
les incidents ou le bouton **Actualiser**, qui relit les pages.

## Scènes

### Déclencheurs

- **Un incident commence** : un service suivi déclare un nouvel incident.
  Filtres : les services, l'impact (sans impact, mineur, majeur, critique).
  Variables : le service, le titre de l'incident, son impact, le lien vers
  l'incident.
- **Un incident se termine** : un incident est résolu. Filtre : les services.
  Variables : le service, le titre, la durée en minutes.

Les incidents déjà ouverts quand une page est lue pour la première fois ne
sont pas annoncés. Un redémarrage de Gladys ou de l'intégration ne fait rien
perdre : ce qui a commencé ou s'est terminé entre-temps est annoncé une fois.

### Actions

- **État d'un service** : pour un service ou un composant, le niveau d'alerte,
  l'état, les incidents en cours et leurs titres, la maintenance, et une phrase
  comme « GitHub : Panne mineure. Incidents en cours : Actions delayed. ».
- **Résumé des services** : pour tous les services suivis, ou ceux choisis,
  combien sont touchés et lesquels, les incidents en cours, les maintenances,
  et une phrase pour un message.

### Idées de scènes

- Quand un incident commence chez Nabu Casa, envoyer un message : « L'accès à
  distance risque de ne pas marcher : {{title}} ».
- Chaque matin, lire le résumé des services et envoyer sa phrase.
- Une condition « niveau d'alerte de GitHub ≥ 2 » avant une scène qui en
  dépend.

## Dépannage

- **« Adresse incomprise »** : l'adresse n'est pas une adresse web. Saisissez-la
  sous la forme `https://status.example.com`.
- **« Pas une page Statuspage (API v2) »** : la page est faite avec un autre
  outil (Better Stack, Instatus, status.io…). Seuls Statuspage et son format
  sont lus.
- **« Aucune page de statut à cette adresse »** : la page répond 404 sur
  `/api/v2/summary.json`. Vérifiez l'adresse sur le site du service.
- **« Aucune page ne répond »** : Gladys n'accède pas à internet.
- Un composant n'est pas proposé : vérifiez son nom sur la page, et que le
  service est ajouté (ou son adresse saisie dans la configuration).

## Limites

- Cinq minutes au plus souvent : une page de statut change quand son équipe
  publie une mise à jour, souvent après le début de la panne.
- L'état est celui que le service déclare : une panne qu'il n'a pas encore
  reconnue ne se voit pas.
- L'API publique de Statuspage n'a ni clé ni quota documenté ; l'intégration
  lit chaque page suivie une fois par intervalle, avec un User-Agent explicite.
- Un incident garde son titre dans la langue de la page (souvent l'anglais).
- Sans lien avec Atlassian ni avec les services cités.
