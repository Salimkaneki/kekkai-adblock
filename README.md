# Kekkai-Adblock

Kekkai-Adblock est une extension pour Chrome, Edge et Brave (Manifest V3) qui bloque les publicités, les popups et les redirections forcées sur les sites de streaming.

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Installation](#installation)
- [Démarrage rapide](#démarrage-rapide)
- [Dépannage](#dépannage)
- [Organisation du projet](#organisation-du-projet)
- [Pistes d’évolution](#pistes-dévolution)

## Fonctionnalités

### Protection contre les publicités et redirections

| Protection | Fonctionnement |
|---|---|
| Requêtes publicitaires | Bloquées partout avec `declarativeNetRequest` : environ 80 régies (Adsterra, PopAds, ExoClick, Propeller, Monetag, etc.) et une liste personnalisable |
| Popups et ouvertures forcées | Sur les sites protégés, les appels à `window.open`, y compris depuis les nouvelles iframes, sont neutralisés s’ils mènent hors du site |
| Clics et liens forcés | Les appels à `a.click()` et `dispatchEvent`, les liens pièges et les calques invisibles sont bloqués ou supprimés |
| Redirections JavaScript | La Navigation API annule les navigations non déclenchées par l’utilisateur |
| Onglets publicitaires | Un onglet publicitaire qui s’ouvre malgré tout est fermé et l’extension revient à l’onglet précédent |
| Activité | Le popup affiche les blocages pour aider à repérer les faux positifs |

### Outils pour les lecteurs vidéo

| Outil | Fonctionnement |
|---|---|
| Détection du lecteur | Après le lancement d’un épisode, le popup peut proposer de protéger le domaine du lecteur. « Ce n’est pas le lecteur » permet de passer au domaine suivant |
| Masquage d’éléments | Clique sur **Masquer un élément** puis sur l’élément à retirer. Utilise la flèche vers le haut pour sélectionner son parent ou Échap pour annuler |
| Passage de l’opening | Un bouton apparaît sur la vidéo pendant les six premières minutes. La touche **O** permet aussi de passer 85 secondes ; l’action peut être annulée |
| Reprise de lecture | La position est mémorisée pour un maximum de 300 épisodes et une option **Reprendre** est proposée à la réouverture |

Les outils vidéo fonctionnent également dans les lecteurs intégrés depuis un autre domaine, à condition que la page parente soit protégée.

### Options supplémentaires

Dans **Paramètres**, tu peux aussi :

- bloquer en permanence les demandes d’autorisation de notifications sur les sites protégés ;
- contourner certains anti-adblocks en remplaçant les scripts publicitaires par des leurres et en retirant les fenêtres « Désactive ton bloqueur ».

## Installation

1. Ouvre la page des extensions de ton navigateur :
   - Chrome : `chrome://extensions`
   - Edge : `edge://extensions`
   - Brave : `brave://extensions`
2. Active le **Mode développeur**.
3. Clique sur **Charger l’extension non empaquetée** et sélectionne le dossier du projet `kekkai-adblock`.
4. Épingle l’icône du bouclier dans la barre d’outils pour accéder rapidement au popup.

Après une modification du code, recharge l’extension avec le bouton d’actualisation de sa carte. Recharge ensuite la page concernée si nécessaire.

## Démarrage rapide

1. Ouvre un site de streaming et clique sur l’icône de Kekkai.
2. Active **Protection sur ce site**. La protection est appliquée immédiatement, sans recharger la page.
3. Pour activer ou désactiver rapidement la protection du site actuel, utilise **Alt+Maj+K**. Le raccourci peut être modifié dans `chrome://extensions/shortcuts`.
4. Consulte **Activité** dans le popup pour voir les blocages. Les exceptions des paramètres s’appliquent aux requêtes réseau, pas aux popups ni aux redirections externes.

## Dépannage

- **Un lien ou une redirection externe est bloqué** : c’est le comportement de protection attendu. Les exceptions de domaine autorisent les requêtes réseau, mais ne permettent pas les popups ou redirections externes.
- **Le lecteur redirige vers un domaine miroir** : active aussi la protection pour ce domaine.
- **Un site ne fonctionne plus correctement** : désactive **Protection sur ce site**. Le blocage des requêtes publicitaires reste actif sur les autres sites ; si une règle réseau est en cause, autorise le domaine concerné.

## Organisation du projet

- `manifest.json` : configuration de l’extension et permissions.
- `domain-utils.js` : normalisation et comparaison des domaines, partagées par le service worker et les scripts.
- `background.js` : service worker, gestion des onglets publicitaires, des redirections, des scripts et des règles personnalisées.
- `rules/ads.json` : règles statiques de blocage des régies publicitaires.
- `rules/antiadblock.json` : redirections vers les scripts leurres.
- `content/guard-main.js` : protections dans le contexte de la page, notamment `window.open`, les clics forcés et la Navigation API.
- `content/guard-isolated.js` : gestion des calques pièges, du masquage d’éléments et du relais des statistiques.
- `content/cosmetic.css` : masquage des emplacements publicitaires courants.
- `content/video.js` : passage de l’opening et reprise de lecture.
- `stubs/` : scripts leurres pour `adsbygoogle`, GPT et FuckAdBlock.
- `popup/` : interface de l’extension.
- `icons/` : icônes de l’extension.

## Tests

Les tests des utilitaires de domaines utilisent le runner intégré à Node.js :

```sh
node --test tests/domain-utils.test.js
```

## Pistes d’évolution

- Compléter `rules/ads.json` avec les domaines repérés dans le journal d’activité ou dans l’onglet Réseau des DevTools.
- Importer une liste comme EasyList après conversion au format DNR.
- Pour une prise en charge de Firefox, adapter les APIs utilisées et ajouter `browser_specific_settings`. La valeur `world: "MAIN"` de `registerContentScripts` nécessite Firefox 128 ou une version ultérieure.
