# Clutch — contexte du projet

> Mémoire du projet pour Claude : ce qu'il faut savoir pour reprendre sans relire les conversations.
> Le code se lit par la carte graphify (`graphify-out/`) ; le README (long) détaille chaque fonctionnalité.

## But et utilisateurs
Tableau de bord esport perso : **mes équipes sur une seule page** — prochains matchs avec horaires et streams,
résultats, face-à-face, classements, brackets. Données de **Liquipedia**, design propre, seules les compétitions
où jouent les équipes suivies. Équipes choisies : **Gentle Mates** (Rocket League), **Team Vitality** (CS2),
**Paris Gentle Mates** (CDL). Elles se gèrent dans la page Réglages (`DEFAULT_TEAMS` n'est que le repli), 16 au plus,
sur quatre jeux (Valorant depuis le 2026-12-23) ; chaque appareil coche celles qu'il suit (« Mon suivi »).
L'utilisateur veut de **vraies fonctionnalités qui changent l'usage**, pas des stats en plus, et un design très dynamique.

## Stack et déploiement
- Next.js 16.5 (`cacheComponents`, `partialPrefetching`), React 19.3, Tailwind 4, Vitest, cheerio (parsing wikitexte), web-push.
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
  `push/` (Web Push), `motion/` (animations), `team-colors.ts`, `brand-mark.ts` (pastille des notifications ; le logo 3D est `public/pieces/`, `components/Piece.tsx`).
- Sources lues par le moteur : pages d'équipe, de compétition **et leurs sous-pages de phases**, listes du wiki,
  `Liquipedia:Matches` (« ticker », `liquipedia/ticker.ts`), `Portal:Transfers` (`liquipedia/transfers.ts`), et hors
  Liquipedia les flux RSS (`lib/news.ts`, tâche `free` : ne compte pas dans les pages de la passe).
- **Mon suivi** : cookie `clutch_suivi` (équipes **décochées**) + `clutch_groupes`, lus par `lib/load-view.ts`. Une page qui
  montre les équipes prend `loadView`, pas `loadSnapshot` ; la synchro, l'ajout et les liens directs gardent tout. Le tri se
  fait sur la liste **enregistrée**, pas sur celle de l'instantané, qui a jusqu'à une synchro de retard.
- Ajout d'équipes : `lib/catalogue.ts` (suggestions = `config/catalogue.json` + équipes croisées dans l'instantané),
  `lib/team-list.ts` (plafond, doublons). Alertes d'équipe : `lib/team-news.ts`, tirées de l'instantané par le moteur.
- Pages : accueil, `/match/[id]`, `/ce-soir`, `/calendrier` (+ flux `/calendrier.ics`), `/pronostics` (plateau
  `components/PronoBoard.tsx`), `/news` (`lib/mercato.ts`), Réglages.
- **Une page part en deux temps** : sa forme, préparée au build et préchargée par les liens (`components/PageWait.tsx`, `HeaderShell`), puis son
  contenu, fait à la demande dans `<Suspense>`. L'instantané n'entre jamais dans la forme : la synchro le change toutes les 5 min, et un horaire
  périmé serait pire qu'une attente. Seul le manifeste est en `use cache`. `await io()` ou `loadSnapshot()` avant toute lecture de l'heure.
- **Next 16 garde trois pages dans le document, les quittées en `display: none`** : toute animation cherche la page par `lib/motion/page.ts`
  (`currentPage`, `inPage`, `pageReady`), jamais dans `document` (`tests/page-visible.test.ts`).
- **Page commune (accueil)** : `src/proxy.ts` + `lib/common-page.ts`. Un visiteur sans aucun réglage reçoit `/commune` (l'accueil en une seule
  réponse, que le CDN peut garder), fabriquée sans cookie et gardée 30 s par le CDN. Tout cookie personnel **ou inconnu** donne une page faite pour lui : un nouveau réglage lu par la
  page n'a donc rien à déclarer, mais un cookie anodin s'ajoute à `HARMLESS_COOKIES`. Ce qui dépend de la visite se trie dans le navigateur.
- **Style** : `app/globals.css` et `app/fx.css` partent partout ; `src/styles/*.css`, importée par son composant, seulement avec lui
  (un test suit les imports de chaque page et refuse une classe sans sa feuille).
  Décors : `lib/motion/scenes/<jeu>.ts`, chargés à la demande. Une boucle n'anime que l'opacité et la position (`tests/perf-css.test.ts`).
- **Logos** : `components/Logo.tsx` (serveur) prend la petite version (`s` de `config/team-colors.json`, taille vérifiée : la moitié des
  logos n'existe pas en 80 px pile) ; un composant client prend `LogoImage` avec l'adresse que la page lui donne.
- « Ce qui a changé » : `lib/changes.ts` (les faits) + `lib/since.ts` (le tri par le navigateur). « Le chemin vers le titre » :
  `lib/title-path.ts`. Rappel de prono : `lib/push/events.ts`, clé par affiche et non par identifiant de match, gardée un mois (report).
- Tests Vitest sur captures gzip dans `tests/fixtures`, lancés par la CI.

## Décisions et ce qui a été écarté exprès
- **Règles Liquipedia, sous peine de bannissement d'IP** : API MediaWiki seulement (`action=parse`), **1 page / 30 s**
  (ne pas réduire l'écart de 31 s), User-Agent avec contact, **jamais de scraping HTML**.
- **Jamais de commit de données.** LPDB **refusée** par l'utilisateur : ne plus la proposer.
- Sources (2026-12-17) : **Liquipedia élargi, pas de PandaScore** (choix de l'utilisateur). News = transferts Liquipedia
  + RSS publics HLTV, Dexerto RL, Dexerto CoD (titre, date, lien ; UA générique « Clutch/0.1 (lecteur RSS) »).
  Écartés à l'essai : Dotesports (403), Dexerto CS (404).
- Calendrier : **pas de bande de plus de 45 jours** (saisons CDL : Regular Season, Season 8, Challengers), demande de
  l'utilisateur ; une phase incluse dans sa compétition mère ne fait pas de seconde bande. Les matchs restent.
- Pronos : design **« plateau télé »** choisi par l'utilisateur (remplace le tas de cartes).
- Horaires : **seule la page de la compétition donne l'heure à temps** ; relecture toutes les 10 min quand une équipe
  attend un horaire (ne pas rallonger). L'id d'un match change quand l'heure arrive (`findMatch` suit).
- Le **VS se joue à chaque clic** sur une feuille de match, quel que soit l'état du match (demande explicite).
- **Photos de joueurs** : non libres, visibles **seulement sur le navigateur déverrouillé**, avec crédit ; jamais de copie
  ni de proxy. Ne pas les rendre publiques sans redemander.
- Notifications Web Push : demandées le 2026-11-12, livrées et reçues sur son Android. **Discord reste écarté.**
- **Écartés définitivement, ne pas reproposer** : alertes Discord, pages joueurs, stats individuelles (n'existent pas sur
  Liquipedia pour ces jeux), autres jeux que Valorant (levé pour lui seul le 2026-12-23 : ni LoL ni R6), recherche et comparateur, probabilité de victoire, textes par IA, comptes et ligue
  de pronostics entre amis, Clutch TV, notifications sans spoiler / image de partage / page d'état de synchro,
  simulateur de bracket, vibrations, son, toute la thématique téléphone (barre d'onglets en bas, écran de lancement iPhone,
  glisser entre équipes, hors-ligne lisible, écran allumé), « direct plus réactif », VOD, rappels ICS, domaine perso.
- **Mon suivi (2026-12-23)** : par appareil et **sans code** ; une équipe décochée disparaît de **tout**, notifications
  comprises, mais reste enregistrée. Le cookie garde les décochées, pour qu'une équipe ajoutée soit suivie d'office.
  `PATCH /api/push` met l'abonnement à jour sans code : il exige l'adresse complète de l'abonnement.
- **Plafond de 16 équipes** (était 8) : tenable parce qu'une équipe sans match dans les 24 h n'est relue que toutes les
  heures. L'aller plus loin mangerait le budget de 1 page / 31 s.
- Valorant : actus par le flux RSS de VLR.gg. Violet `#b78bff` : choix de Claude.
- Proposés et **non retenus** le 2026-12-23 : notifications sur mesure (délai, heures calmes, résumé), bouton « Suivre »
  et compétition épinglée.
- Rose et violet pour Gentle Mates : choix de Claude (déduit du logo de Paris), à changer si l'utilisateur le dit.
- Audit du 2026-12-24 : **rappel de prono** une heure avant, sous « Avant le match », sans réglage de plus. **Chaîne préférée** : une seule, par
  appareil (cookie `clutch_chaine`). « Ce soir » : un seul lecteur démarre. **YouTube** : seulement les chaînes dont l'identifiant est noté
  dans `config/youtube.ts` (Liquipedia ne donne pas l'identifiant que le lecteur demande) ; les autres restent des liens.
  « Le chemin vers le titre » : ni simulateur ni probabilité, et rien tant que Liquipedia n'a pas replacé une équipe repêchée.
- Réseau Orbit : carte Jeux, thème **esport** ; copies de `orbit-header.js` / `orbit-splash.js` dans `public/`, fabriquées dans
  Orbit (`npm run modules`), ne pas les modifier ici. Le menu du site se range dans l'en-tête du réseau (`components/site.tsx`) et le
  pingouin fête une victoire du jour ; « Une idée ou un bug ? » est en pied de page. `/api/orbit` donne au hub le match en direct, le prochain ou la dernière victoire,
  lu dans l'instantané : jamais d'attente de Liquipedia.

## État actuel
- 2026-12-30 : **logo et pièces 3D**, faits dans Blender (projet Atelier, `blender/reseau/`), envoyés sur `main` à la demande de l'utilisateur, sans relecture ni contrôle en ligne : C fendu (logo), trophée (chemin vers le titre, palmarès), buzzer (Pronos), un objet par jeu (écrans vides).
- 2026-12-27, **mis en ligne** : Next 16.5 et React 19.3, pages en deux temps, fond allégé sur téléphone (la scène s'anime 2,4 s, se pose en image,
  puis dérive en CSS). La relecture par l'agent a été coupée avant son verdict : l'utilisateur a demandé d'arrêter et de mettre en ligne.
  Mesuré en local (téléphone simulé, processeur ÷ 4, machine chargée, ancienne → nouvelle version en alternance, médianes) : processeur au
  repos 61 → **12 %** ; contenu de l'accueil en place 1,49 → 1,59 s ; clic calendrier 3,20 → 2,47 s, ce soir 1,19 → 0,70 s, news 0,85 → 1,04 s (une
  autre série donnait calendrier 1,55 → 2,10 s). **Moins bon : première image de l'accueil, 2,28 → 2,94 s.**
- 2026-12-26, **en ligne** : l'accueil retire une compétition terminée depuis plus de 7 jours (`longOver`, `lib/derive.ts`) ; la page de
  l'équipe la garde. Une compétition dont la date de fin est à venir n'est plus « Terminée » mais « En cours » (saison CDL, jusqu'en juillet).
- 2026-12-25, **mis en ligne** : audit, points CL2 à CL18 (CL7 et CL9 en partie), puis CL19 (polices) et CL20 (scores de manche). Vitesse : page commune gardée 30 s, fond à
  30 images/s, curseur à l'arrêt, boucles suspendues hors de l'écran, polices de 9 à 5 fichiers, petits logos, style par page, cache `v7`
  (30 pages). Fonctions : rappel de prono, chaîne préférée, YouTube dans la page, « Ce qui a changé », « Le chemin vers le titre », série
  encadrée, « Ce soir » aux couleurs de l'équipe seule.
- 2026-12-24, **en ligne** : modules Orbit 2.1.0, `/api/orbit`, pingouin des victoires, menu fusionné, affiche du prochain match entière au
  téléphone (`.arrange` a une colonne bornée), icône allégée (`scripts/icons.ts`).
- En production depuis le 2026-11-04. Le 2026-12-23 : Valorant, 16 équipes, Mon suivi, groupes, alertes d'équipe (notifications réelles
  non essayées). Le 2026-12-17 : sous-pages de phases, `Liquipedia:Matches`, /news, pronos en « plateau télé ».

## Tâche en cours
Aucune.

## Prochaines étapes / idées en attente
- À vérifier par l'utilisateur (2026-12-30) : son goût pour les objets 3D, et l'icône sur son téléphone. Au téléphone, l'en-tête ne montre que le pingouin du réseau, pas le C ; coupes du palmarès en or plutôt qu'argent.
- À vérifier par l'utilisateur : l'allure avec les polices prévues (Barlow Condensed et Geist), affichées depuis le 2026-12-25 seulement. Leurs variables
  doivent rester sur `<html>`, là où `--font-sans` et `--font-display` se calculent (`tests/polices.test.ts`) ; sur `<body>`, rien ne s'affiche.
- Contrôle de la page commune en ligne : `X-Clutch-Commune` vaut `MISS` puis `HIT` sans réglage, et n'apparaît jamais avec un cookie personnel.
- **À vérifier par l'utilisateur** (mise en ligne du 2026-12-25) : le rappel de prono sur son Android, un direct YouTube dans le lecteur
  (aucun n'était en cours le 24), et son goût sur les nouveautés.
- **À vérifier par l'utilisateur** (mise en ligne du 2026-12-23) : sur son Android, seules les équipes cochées notifient ;
  l'allure lui plaît.
- **À vérifier par l'utilisateur** (mise en ligne du 2026-12-27) : l'allure du fond sur son téléphone, et si l'ouverture lui paraît plus lente.
- **Première image de l'accueil** : plus tardive qu'avec Next 15 en local ; à mesurer en ligne, où le CDN sert la forme sans attendre le serveur.
- Les « zz » du pingouin ne tournent plus éveillé : corrigé à la source dans Orbit (2026-12-27, cache `v8`). La parade de Clutch (`restPenguin`,
  `lib/motion/idle.ts`) ne sert donc plus ; la retirer est sans risque, elle ne gêne pas non plus.
- 28 avertissements des nouvelles règles React d'ESLint (`react-hooks/*`), laissés en avertissement (`eslint.config.mjs`).
- Une fois 16 équipes en production, surveiller le quota Upstash (10 Go/mois, partagé) : l'instantané grossit avec elles.
- Repérés sans les faire : vider un jeu à moitié coché demande deux clics ; à la toute première visite, Liquipedia refuse les deux grands
  logos de l'accueil (l'en-tête `Link` de Next les précharge avec un Referer), redemandés aussitôt : un bandeau d'erreur peut passer une seconde ; sur /pronostics, le tampon « Validé » ne se voit jamais,
  car l'enregistrement rafraîchit la page et la ligne quitte le plateau aussitôt.
- Le plateau des pronos ne se voit en production que sur le navigateur déverrouillé, avec un match dans les 7 jours
  (rien pendant la trêve de décembre) : à regarder à la reprise de janvier.
- Le flux Dexerto CoD n'a que de vieux articles esport (55 à 83 jours le 2026-12-17) : une meilleure source CDL
  serait à chercher si l'utilisateur le demande.

## Pièges connus
- **Premier affichage** (`FIRST_PAINT`, `components/PageWait.tsx`) : ne pas laisser React montrer le contenu à l'image suivante (il attend la fin du
  JavaScript, 3 à 4 s sur un téléphone lent), ni placer le repère `rel="expect"` dans le contenu, ni montrer la forme sans retenue : essayés, pires.
- Une page introuvable répond 200 avec `noindex` : la forme est partie avant qu'on sache. `connection()` échoue hors d'une requête (tests) : `io()`.
- **CDN de Blob** : ignore les paramètres d'URL et sert l'ancienne version 1–2 min ; vérifier une écriture avec `head()`.
  Quota Hobby : 2 000 écritures / 10 000 lectures hors cache par mois.
- Le calendrier repart de l'instantané publié : ne pas revenir à un test d'âge pour le profil cron (`isDue`, créneaux par hash).
- Images Liquipedia : avec un Referer étranger, bandeau « hotlinking is not allowed ». Toute nouvelle image :
  `referrerPolicy` avant `src` ; le SW redemande sans Referer.
- Pronostics : un match a deux identifiants (ordre des équipes inversé) → `samePick` / `dedupePredictions`.
  Un prono posé contre « à déterminer » (`…~tbd`) ne vaut que rattaché : `resolvePredictions` lui donne le match connu
  le plus proche (< 3 h) ; passer par elle avant tout `findPick` / jugement.
- **Un Major range ses matchs sur des sous-pages** (`…/Stage 3`) : la page mère n'en a aucun et la page d'équipe ne
  montre que les matchs à l'heure connue (Stage 3 de la PGL Singapour ratée le 2026-12). Ne pas retirer la lecture
  des sous-pages ni de `Liquipedia:Matches`.
- Transferts : une case sans équipe peut porter un statut en italique (« Retired ») ; « None » = sans équipe.
- Contrôle local de la vue déverrouillée sans lire `.env` : entrée temporaire du launch.json avec un
  `CLUTCH_ADMIN_PIN` jetable (port 3241), à retirer après. En local, pronos et données vont dans `data/`.
- **Tester en cliquant**, pas seulement en ouvrant l'URL (pages vides après clic déjà arrivées). Chrome sans fenêtre via CDP.
  Le volet Browser masqué ne rend aucune image : ni animation ni IntersectionObserver n'y prouvent rien.
- **Ne pas lancer `next build` pendant que le dev tourne** (il écrase `.next`). Ne pas tronquer la sortie d'une simulation
  sur `data/snapshot.json`. Sur téléphone, un texte qui dépasse élargit toute la page,
  et une grille sans colonne bornée s'élargit avec lui : `grid-template-columns: minmax(0, 1fr)`.
- Après une action serveur, une redirection vide l'écran : préférer `useActionState`.
- Éditer les regex avec Edit/Write, pas via un script node en heredoc (les antislashs disparaissent).
