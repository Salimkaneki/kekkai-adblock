# Kekkai-Adblock

[English](README.md) | **Français**

Kekkai-Adblock est une extension Manifest V3 pour Chrome, Edge et Brave. Elle bloque les publicités, les popups et les redirections forcées sur les sites de streaming.

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Installation](#installation)
- [Démarrage rapide](#démarrage-rapide)
- [Dépannage](#dépannage)
- [Organisation du projet](#organisation-du-projet)
- [Tests](#tests)
- [Pistes d’évolution](#pistes-dévolution)

## Fonctionnalités

### Protection contre les publicités et les redirections

| Protection | Fonctionnement |
|---|---|
| Requêtes publicitaires | Bloquées partout avec `declarativeNetRequest` : environ 80 régies (Adsterra, PopAds, ExoClick, Propeller, Monetag, etc.) et une liste personnalisable |
| Popups et ouvertures forcées | Sur les sites protégés, les appels à `window.open`, y compris depuis les nouvelles iframes, sont bloqués s’ils mènent hors du site |
| Clics et liens forcés | Les appels programmatiques à `a.click()` et `dispatchEvent`, les liens pièges et les calques invisibles sont bloqués ou supprimés |
| Redirections JavaScript | La Navigation API annule les navigations qui n’ont pas été déclenchées par l’utilisateur |
| Onglets publicitaires | Si un onglet publicitaire s’ouvre quand même, il est fermé et l’extension revient à l’onglet précédent |
| Journal d’activité | Le popup affiche les actions bloquées pour aider à repérer les faux positifs |

### Outils pour les lecteurs vidéo

| Outil | Fonctionnement |
|---|---|
| Détection du lecteur | Après le lancement d’un épisode, le popup peut proposer de protéger le domaine du lecteur. Sélectionne **Ce n’est pas le lecteur** pour passer au domaine suivant |
| Sélecteur d’éléments | Sélectionne **Masquer un élément**, puis clique sur l’élément à retirer. Utilise la flèche vers le haut pour sélectionner son parent ou Échap pour annuler |
| Passage de l’opening | Un bouton apparaît sur la vidéo pendant les six premières minutes. Appuie sur **O** pour avancer de 85 secondes à tout moment ; l’action peut être annulée |
| Reprise de lecture | La position est mémorisée pour un maximum de 300 épisodes et une option **Reprendre** est proposée à ton retour |

Les outils vidéo fonctionnent également dans les lecteurs intégrés depuis un autre domaine, à condition que la page parente soit protégée.

### Protections et options supplémentaires

Les demandes d’autorisation de notifications sont toujours bloquées sur les sites protégés.

Dans **Paramètres**, tu peux aussi contourner certains anti-adblocks en remplaçant les scripts publicitaires par des leurres et en retirant les messages « Désactive ton bloqueur ».

## Installation

1. Ouvre la page des extensions de ton navigateur :
   - Chrome : `chrome://extensions`
   - Edge : `edge://extensions`
   - Brave : `brave://extensions`
2. Active le **Mode développeur**.
3. Sélectionne **Charger l’extension non empaquetée** et choisis le dossier du projet `kekkai-adblock`.
4. Épingle l’icône du bouclier dans la barre d’outils pour accéder rapidement au popup.

Après une modification du code, recharge l’extension depuis sa carte. Recharge la page concernée si nécessaire.

## Démarrage rapide

1. Ouvre un site de streaming et clique sur l’icône de Kekkai-Adblock.
2. Active **Protection sur ce site**. La protection est appliquée immédiatement, sans recharger la page.
3. Utilise **Alt+Maj+K** pour activer ou désactiver rapidement la protection du site actuel. Tu peux modifier ce raccourci dans `chrome://extensions/shortcuts`.
4. Consulte **Activité** dans le popup pour voir les actions bloquées. Les exceptions de domaine dans les paramètres s’appliquent aux requêtes réseau, pas aux popups ni aux redirections externes.

## Dépannage

- **Un lien ou une redirection externe est bloqué** : c’est le comportement de protection attendu. Les exceptions de domaine autorisent les requêtes réseau, mais pas les popups ni les redirections externes.
- **Le lecteur redirige vers un domaine miroir** : active aussi la protection pour ce domaine.
- **Un site ne fonctionne plus correctement** : désactive **Protection sur ce site**. Le blocage des requêtes publicitaires reste actif sur les autres sites ; si une règle réseau est en cause, autorise le domaine concerné dans les paramètres.

## Organisation du projet

- `manifest.json` : configuration de l’extension et permissions.
- `domain-utils.js` : utilitaires partagés de normalisation et de comparaison des domaines.
- `background.js` : service worker, gestion des onglets publicitaires, des redirections, des scripts et des règles personnalisées.
- `rules/ads.json` : règles statiques de blocage des régies publicitaires.
- `rules/antiadblock.json` : redirections vers les scripts leurres.
- `content/guard-main.js` : protections dans le contexte de la page, notamment `window.open`, les clics forcés et la Navigation API.
- `content/guard-isolated.js` : gestion des calques pièges, du sélecteur d’éléments et du journal des blocages.
- `content/cosmetic.css` : masquage des emplacements publicitaires courants.
- `content/video.js` : passage de l’opening et reprise de lecture.
- `stubs/` : scripts de remplacement pour `adsbygoogle`, GPT et FuckAdBlock.
- `popup/` : interface de l’extension.
- `icons/` : icônes de l’extension.

## Tests

Les tests des utilitaires de domaines utilisent le runner intégré à Node.js :

```sh
node --test tests/domain-utils.test.js
```

## Pistes d’évolution

- Ajouter des domaines à `rules/ads.json` à partir du journal d’activité ou de l’onglet Réseau des DevTools.
- Importer une liste comme EasyList après conversion au format DNR.
- Pour prendre en charge Firefox, adapter les APIs utilisées et ajouter `browser_specific_settings`. L’option `world: "MAIN"` de `registerContentScripts` nécessite Firefox 128 ou une version ultérieure.
