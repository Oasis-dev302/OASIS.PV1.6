# Oasis – serveur en ligne (prototype 1.10)

Ce dossier contient le jeu **et** son serveur. Une fois en ligne, n'importe qui peut jouer avec le lien,
sans compte claude.ai et sans invitation.

Le serveur gère :
- l'annuaire des pseudos (un pseudo = un joueur, « Ce pseudo est déjà pris » sinon) ;
- la recherche d'amis (« Utilisateur inexistant » si le pseudo n'est pas inscrit) ;
- les escouades en temps réel (lien d'invitation `https://ton-site/#party-xxxxxx`).

## Tester chez toi (ordinateur)
1. Installe Node.js (https://nodejs.org, version 18 ou plus).
2. Dans ce dossier : `npm install` puis `npm start`.
3. Ouvre http://localhost:3000 dans deux onglets (ou deux navigateurs) pour simuler deux joueurs.

## Mettre en ligne gratuitement (exemple : Render)
1. Crée un dépôt GitHub avec le contenu de ce dossier (sans `node_modules`).
2. Sur https://render.com : **New → Web Service**, choisis ton dépôt.
3. Réglages : Build Command `npm install` — Start Command `npm start`.
4. Render te donne une adresse du type `https://oasis-xxxx.onrender.com` : c'est le lien du jeu à envoyer à tes amis.

Autres hébergeurs qui marchent de la même façon : Railway, Fly.io, Glitch, un petit VPS.
Le serveur lit le port dans la variable `PORT` et accepte les WebSocket sur `/ws`.

## À savoir
- **Données** : l'annuaire est enregistré dans `data.json`. Sur l'offre gratuite de Render le disque est effacé à
  chaque redéploiement : les pseudos sont alors perdus. Pour les garder, ajoute un disque persistant et
  indique son dossier dans la variable `DATA_DIR`.
- **Réveil** : un service gratuit s'endort sans visite ; la première ouverture peut prendre une minute.
- **Pseudos** : il n'y a pas de mot de passe. Chaque appareil reçoit un identifiant secret enregistré dans le
  navigateur ; si on efface les données du navigateur, on perd la propriété de son pseudo.
- **Mises à jour** : remplace `public/index.html` et redéploie ; tout le monde a la nouvelle version au
  prochain chargement de la page.
- Maximum 8 joueurs par escouade.
