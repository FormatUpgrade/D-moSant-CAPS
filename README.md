# Santé CAPS (démo)

Démonstration **fictive** d'une plateforme de dépôt de justificatifs d'absence (arrêt maladie, prolongation, justificatif d'absence).

> Ce projet est une simulation. Il n'est pas officiel, aucune donnée n'est envoyée, et tous les noms et documents sont inventés. Le logo appartient à son titulaire et n'est utilisé ici qu'à titre d'illustration.

## L'idée

Faciliter le dépôt des justificatifs pour les agents, et faciliter leur lecture pour les RH :

- **Côté agent** : un parcours en 4 étapes (type de document, dates, document, vérification). Nom, prénom, service et responsable sont récupérés du compte et ne sont pas modifiables par l'agent.
- **Côté gestionnaire** : une ligne par dossier avec le nom, la période d'arrêt, le fichier (aperçu en un clic), le statut et un bouton **Contacter**.
- **Messagerie intégrée** : le bouton Contacter envoie un message dans le dossier de l'agent (motifs prêts à cliquer). Le dossier passe en « À compléter » et l'agent peut redéposer un document ou répondre. Pas besoin d'adresse e-mail professionnelle.

## Comptes de démonstration

Pas de mot de passe. Depuis la page d'accueil :

- **Je suis agent** : Léa Bernard, Karim Haddad, Sophie Lemoine, Julien Roche, Nadia Cordier.
- **Je suis gestionnaire** : compte « Gestionnaire RH ».

Astuce : connectez-vous comme **Sophie Lemoine** pour voir un dossier « À compléter » avec un message du service RH.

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
app.js         logique (parcours agent, vue gestionnaire, messagerie)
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

Le bouton **Réinitialiser la démo** (bas de page) remet les données d'exemple.

## Avant une vraie mise en service

Les arrêts maladie sont des données de santé (RGPD). Un service réel nécessiterait notamment : hébergement adapté (HDS), authentification réelle, consentement, chiffrement, durée de conservation et audit d'accessibilité.
