# Santé CAPS (démo)

Démonstration **fictive** d'une plateforme de dépôt de justificatifs d'absence (arrêt maladie, prolongation, justificatif d'absence).

> Ce projet est une simulation. Il n'est pas officiel, aucune donnée n'est envoyée, et tous les noms et documents sont inventés. Le logo appartient à son titulaire et n'est utilisé ici qu'à titre d'illustration.

## L'idée

Faciliter le dépôt des justificatifs pour les agents, et faciliter leur lecture pour les RH :

- **Côté agent** : un parcours en 4 étapes (type de document, dates, document, vérification). Nom, prénom, service et responsable sont récupérés du compte et ne sont pas modifiables par l'agent.
- **Côté gestionnaire** : une ligne par dossier avec le nom, la période d'arrêt, le fichier (aperçu en un clic), le statut et un bouton **Contacter**.
- **Messagerie intégrée** : le bouton Contacter envoie un message dans le dossier de l'agent (motifs prêts à cliquer). Le dossier passe en « À compléter » et l'agent peut redéposer un document ou répondre. Pas besoin d'adresse e-mail professionnelle.

## Scénario de démo (en 2 minutes)

La simulation démarre **à vide** : aucun dossier, aucune donnée d'exemple.

1. Connectez-vous comme **gestionnaire** puis cliquez sur **Ajouter une absence**.
2. Tapez quelques lettres d'un nom, d'un prénom ou d'un service : la barre de recherche propose les agents avec leur service (8 suggestions maximum, pensée pour des centaines d'agents). Choisissez-en un, indiquez le type et les dates, puis enregistrez. Le dossier passe en **En attente du justificatif** et l'agent reçoit un message.
3. Connectez-vous comme cet **agent**. Une alerte le prévient. Il dépose son justificatif.
4. À l'étape « Ajoutez votre document », l'**outil de démo** génère un faux justificatif au nom de l'agent, avec les dates de l'absence. Au choix : document correct (par défaut), erreur au hasard, ou une erreur précise (mauvaise date, nom d'un autre agent, cachet et signature absents, photo floue). Une note indique l'erreur introduite. Le document porte la mention SPÉCIMEN et peut être téléchargé.
5. Retour côté **gestionnaire** : la fiche du dossier met côte à côte l'absence enregistrée par le RH, les dates saisies par l'agent et l'aperçu du document. Le gestionnaire contrôle, puis clique sur **Document conforme : valider** ou **Document non conforme**.
6. « Document non conforme » ouvre un message prérempli (« le justificatif ne correspond pas à l'absence déclarée »). Le dossier passe en **À compléter** et l'agent peut redéposer : c'est la boucle de correction.

**Pas d'OCR.** L'application ne lit pas le contenu des documents. Elle compare uniquement les dates saisies par l'agent à l'absence enregistrée. Le nom, les dates écrites sur le document et le cachet sont vérifiés **à l'œil** par le gestionnaire, d'où l'aperçu à côté des informations attendues.

## Comptes de démonstration

Identifiant et mot de passe, tous fictifs. Mot de passe commun : `1234`.

- **Gestionnaire** : `gestionnaire.rh`
- **Agents** : `lea.bernard`, `karim.haddad`, `sophie.lemoine`, `julien.roche`, `nadia.cordier`

La page de connexion propose un bouton « Préremplir ». Dans l'onglet **Agents & accès**, le gestionnaire peut modifier les identifiants et retrouver un agent grâce à la même recherche.

## Accessibilité

Bonnes pratiques visées (niveau WCAG AA), **sans prétendre à une conformité RGAA** (qui demande un audit) :

- Réglages en haut de page : taille du texte (A, A+, A++), contraste renforcé, lecture facilitée, réduction des animations. Les choix sont mémorisés.
- Langage simple, une question par écran, barre de progression.
- Navigation complète au clavier, focus très visible, grandes zones cliquables.
- Statuts lisibles sans la couleur (texte et pictogramme).
- Photo depuis le téléphone, dictée vocale pour le message (si le navigateur la gère).
- Erreurs expliquées calmement, avec lien vers le champ concerné.

## Structure

```
index.html     page unique
style.css      styles
app.js         logique (parcours agent, vue gestionnaire, messagerie, recherche, générateur de justificatifs fictifs)
logo_caps.png  logo (à placer à la racine du dépôt)
README.md      ce fichier
```

## Mise en ligne avec GitHub Pages

1. Placer `index.html`, `style.css`, `app.js`, `README.md` et `logo_caps.png` à la **racine** du dépôt.
2. Sur GitHub : **Settings > Pages > Build and deployment**, source **Deploy from a branch**, branche `main`, dossier `/ (root)`.
3. Attendre une minute : le site est disponible à l'adresse `https://<compte>.github.io/<depot>/`.

## Fonctionnement technique

Aucun serveur. Les dossiers sont stockés dans le navigateur (`localStorage`), les fichiers déposés dans `IndexedDB`. Les photos sont réduites automatiquement (1600 px max).

Conséquence : un dépôt fait sur un téléphone n'apparaît pas dans la vue gestionnaire ouverte sur un autre appareil. La démo illustre le parcours complet sur un même appareil. Un vrai service demanderait un backend.

Le bouton **Réinitialiser la démo** (bas de page) efface tout et revient à une démo vide. La clé de stockage est `santecaps_demo_v4` : les anciennes données des versions précédentes sont supprimées automatiquement.

## Avant une vraie mise en service

Les arrêts maladie sont des données de santé (RGPD). Un service réel nécessiterait notamment : hébergement adapté (HDS), authentification réelle, consentement, chiffrement, durée de conservation et audit d'accessibilité.
