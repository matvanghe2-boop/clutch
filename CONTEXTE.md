# Clutch — contexte du projet

> Mémoire du projet pour Claude : ce qu'il faut savoir pour reprendre sans relire les conversations.
> Le code se lit par la carte graphify (`graphify-out/`) ; le README (long) détaille chaque fonctionnalité.

## But et utilisateurs
Tableau de bord esport perso : **mes équipes sur une seule page** — prochains matchs avec horaires et streams,
résultats, face-à-face, classements, brackets. Données de **Liquipedia**, design propre, seules les compétitions
où jouent les équipes suivies. Équipes choisies : **Gentle Mates** (Rocket League), **Team Vitality** (CS2),
**Paris Gentle Mates** (CDL). Elles se gèrent dans la page Réglages (`DEFAULT_TEAMS` n'est que le repli).
L'utilisateur veut de **vraies fonctionnalités qui changent l'usage**, pas des stats en plus, et un design très dynamique.

## Stack et déploiement
- Next.js 15.5 (turbopack), React 19, Tailwind 4, Vitest, cheerio (parsing wikitexte), web-push.
- Dev : `npm run dev` = site (port **3240**) + synchro continue ; `npm run dev:site` = site seul.
- Production : **https://clutch-ochre.vercel.app** (l'adresse `-matvanghe2-boops-projects` est protégée par connexion Vercel).
  Dépôt **public** `matvanghe2-boop/clutch` : un push sur `main` déploie ; manuel : `npx -y vercel@latest --prod --yes`.
- Stockage : `src/lib/store.ts` → Redis Upstash `upstash-kv-citrine-paddle` (gratuit, **partagé avec ultimate-wrapped**,
  clés `clutch:*`, production seule) + Vercel Blob `clutch-data` en sauvegarde (une copie par jour).
- Synchro régulière : **cron-job.org → `/api/sync` toutes les 5 min** (`Authorization: Bearer CRON_SECRET`).
  Secours : passe après visite si les données ont > 2 h 30, cron Vercel quotidien. Synchro GitHub Actions retirée.
- Variables posées par l'utilisateur : `CLUTCH_ADMIN_PIN` (Réglages, navigateur déverrouillé), `VAPID_PRIVATE_KEY`, `CRON_SECRET`.
- Vérification imposée en fin de tour (hook global) : `npm run typecheck && npm test` (`.claude/verify.json`).

## Architecture (repères)
- Moteur de synchro : `src/lib/sync/engine.ts` (`runPass`), appelé par `scripts/refresh.ts`, `after()` et `/api/sync`.
  **Aucune page n'attend jamais Liquipedia pour s'afficher.**
- `src/lib/stats.ts`, `eras.ts` (stats par effectif, défaut = effectif actuel), `schedule.ts`, `bracket.ts`,
  `push/` (Web Push), `motion/` (animations), `team-colors.ts`, `brand-mark.ts` (logo).
- Pages : accueil, `/match/[id]`, `/ce-soir`, `/calendrier` (+ flux `/calendrier.ics`), `/pronostics`, Réglages.
- Tests Vitest sur captures gzip dans `tests/fixtures`, lancés par la CI.

## Décisions et ce qui a été écarté exprès
- **Règles Liquipedia, sous peine de bannissement d'IP** : API MediaWiki seulement (`action=parse`), **1 page / 30 s**
  (ne pas réduire l'écart de 31 s), User-Agent avec contact, **jamais de scraping HTML**.
- **Jamais de commit de données.** LPDB **refusée** par l'utilisateur : ne plus la proposer.
- Horaires : **seule la page de la compétition donne l'heure à temps** ; relecture toutes les 10 min quand une équipe
  attend un horaire (ne pas rallonger). L'id d'un match change quand l'heure arrive (`findMatch` suit).
- Le **VS se joue à chaque clic** sur une feuille de match, quel que soit l'état du match (demande explicite).
- **Photos de joueurs** : non libres, visibles **seulement sur le navigateur déverrouillé**, avec crédit ; jamais de copie
  ni de proxy. Ne pas les rendre publiques sans redemander.
- Notifications Web Push : demandées le 2026-11-12, livrées et reçues sur son Android. **Discord reste écarté.**
- **Écartés définitivement, ne pas reproposer** : alertes Discord, pages joueurs, stats individuelles (n'existent pas sur
  Liquipedia pour ces jeux), autres jeux, recherche et comparateur, probabilité de victoire, textes par IA, comptes et ligue
  de pronostics entre amis, Clutch TV, notifications sans spoiler / image de partage / page d'état de synchro,
  simulateur de bracket, vibrations, son, toute la thématique téléphone (barre d'onglets en bas, écran de lancement iPhone,
  glisser entre équipes, hors-ligne lisible, écran allumé), « direct plus réactif », VOD, rappels ICS, domaine perso.
- Rose et violet pour Gentle Mates : choix de Claude (déduit du logo de Paris), à changer si l'utilisateur le dit.
- Réseau Orbit : carte Jeux, thème **esport** ; Clutch sert ses copies de `orbit-header.js` / `orbit-splash.js` depuis
  `public/` (à recopier après une évolution dans Orbit).

## État actuel
- En production depuis le 2026-11-04. Dernier travail le 2026-11-12 (Web Push, pronostics sans heure).

## Tâche en cours

Aucune. Avant de modifier du code, écrire ici l'objectif, des lignes « Fini quand : … » vérifiables et, au fil du travail, les impasses (pistes essayées qui ont échoué).

## Prochaines étapes / idées en attente
- Aucune demande en cours.

## Pièges connus
- **CDN de Blob** : ignore les paramètres d'URL et sert l'ancienne version 1–2 min ; vérifier une écriture avec `head()`.
  Quota Hobby : 2 000 écritures / 10 000 lectures hors cache par mois.
- Le calendrier repart de l'instantané publié : ne pas revenir à un test d'âge pour le profil cron (`isDue`, créneaux par hash).
- Images Liquipedia : avec un Referer étranger, bandeau « hotlinking is not allowed ». Toute nouvelle image :
  `referrerPolicy` avant `src` ; le SW redemande sans Referer.
- Pronostics : un match a deux identifiants (ordre des équipes inversé) → `samePick` / `dedupePredictions`.
- **Tester en cliquant**, pas seulement en ouvrant l'URL (pages vides après clic déjà arrivées). Chrome sans fenêtre via CDP.
  Le volet Browser masqué ne rend aucune image : ni animation ni IntersectionObserver n'y prouvent rien.
- **Ne pas lancer `next build` pendant que le dev tourne** (il écrase `.next`). Ne pas tronquer la sortie d'une simulation
  sur `data/snapshot.json`. Sur téléphone, un texte qui dépasse élargit toute la page.
- Après une action serveur, une redirection vide l'écran : préférer `useActionState`.
- Éditer les regex avec Edit/Write, pas via un script node en heredoc (les antislashs disparaissent).
