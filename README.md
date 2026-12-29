# Clutch

Mes équipes esport sur une seule page : prochains matchs avec horaires et
streams, résultats, face-à-face, classements, poules et brackets. Les données
viennent de [Liquipedia](https://liquipedia.net), le design est le mien, et
seules les compétitions où jouent mes équipes sont suivies.

Équipes suivies par défaut (dans [`src/config/follow.ts`](src/config/follow.ts)),
modifiables depuis la page **Réglages** du site :

| Jeu | Équipe |
|---|---|
| Rocket League | Gentle Mates |
| Counter-Strike 2 | Team Vitality |
| Call of Duty League | Paris Gentle Mates |

**Valorant** se suit aussi : ses équipes s'ajoutent depuis les Réglages, comme celles des trois autres jeux.

## Lancer

```bash
npm install
npm run dev
```

En local, le site tourne sur <http://localhost:3240>. `npm run dev` lance deux processus :
le site (`site`) et la synchronisation continue (`sync`).

| Commande | Effet |
|---|---|
| `npm run dev` | site + synchronisation continue |
| `npm run dev:site` | le site seul, sur les données déjà synchronisées |
| `npm run sync` | une passe de synchronisation, puis s'arrête |
| `npm run sync -- --force` | recharge toutes les pages une fois, même à jour |

La toute première synchronisation prend quelques minutes : voir plus bas.

## Comment les données arrivent

```
Liquipedia (API MediaWiki, action=parse)
        │   une page toutes les 31 s, au plus
        ▼
scripts/refresh.ts ──► instantané (fichier en local, Vercel Blob en ligne) ──► le site
```

Aucune page du site **n'attend Liquipedia** : elles lisent un instantané que
seule la synchronisation écrit (voir [`src/lib/sync/engine.ts`](src/lib/sync/engine.ts)).
Les pages s'affichent donc instantanément, et le rythme des appels ne dépend
pas du nombre de visites.

La synchronisation lit plusieurs sortes de pages :

1. **la page de chaque équipe** : matchs à venir (horaire, streams, compétition,
   phase), derniers résultats, effectif et derniers mouvements, carte d'identité,
   anciens joueurs, distinctions et records ;
2. **la page de chaque compétition** trouvée là, jouée dans les trois dernières
   semaines ou à venir : classements, poules, brackets, tous les matchs ;
3. **la page d'historique**, une fois par semaine : `Équipe/Matches`, ou
   `Équipe/Played Matches` selon le wiki (Rocket League, CDL). Tout l'historique,
   pour les face-à-face et les [statistiques](#statistiques-dune-équipe) ;
4. **la page `Équipe/Results`**, tous les 3 jours : le palmarès ;
5. **les compétitions des 12 derniers mois**, une seule fois chacune (S, A et
   B-Tier, 6 pages par équipe et par passe au plus) : les manches déjà jouées ;
6. **la page de chaque adversaire** des 7 prochains jours, une fois par jour :
   son effectif, sa forme et sa carte d'identité, pour la [page de match](#page-de-match) ;
7. les classements de saison (voir [Classements et forme](#classements-et-forme)) ;
8. les listes de compétitions et les saisons (voir [Calendrier](#calendrier)).

Elle choisit à chaque tour la page la plus urgente :

| Page | Rechargée |
|---|---|
| équipe | toutes les heures ; toutes les 30 min avec un match à moins de 24 h ; de 3 h avant à 5 h après un de ses matchs, à chaque passe de la synchro régulière (5 min) |
| compétition avec un match en cours ou imminent | à chaque passe de la synchro régulière (5 min) |
| compétition où mon équipe attend son horaire, joue d'ici 24 h ou vient de jouer | toutes les 10 min |
| compétition en cours | toutes les 3 h |
| compétition terminée | jamais |
| historique complet | chaque semaine |
| palmarès | tous les 3 jours |
| adversaire de la semaine | chaque jour |
| classement de saison | chaque jour |

**Pendant un match**, la page se recharge seule chaque minute (tant qu'elle
est visible) pour suivre le score.

**Les horaires viennent de la page de la compétition.** Liquipedia y publie l'heure
d'un tour au fil de la compétition, souvent peu avant. Celle de l'équipe peut garder
des heures un match déjà joué : elle ne suffit pas à suivre un tournoi rapide. Dès
qu'une équipe suivie attend un horaire, la page de la compétition est donc relue toutes
les 10 min. Elle affiche ensuite les heures à trois endroits : le **programme** en haut
(jour par jour, à l'heure de Paris), le **bracket** et le **parcours** de l'équipe. Un
match sans heure indique « Horaire à venir ».

## Règles de Liquipedia

Les [conditions d'utilisation de l'API](https://liquipedia.net/api-terms-of-use)
sont respectées par construction, dans
[`src/lib/liquipedia/client.ts`](src/lib/liquipedia/client.ts) :

- un **User-Agent** qui nomme le projet et donne un contact ;
- **une requête `action=parse` toutes les 30 s** au plus (31 s par sécurité),
  avec l'horodatage du dernier appel gardé sur disque : relancer le processus
  ne permet pas d'aller plus vite ;
- **gzip** accepté, et un cache aussi long que possible ;
- seule l'API est appelée, jamais les pages HTML du site ;
- les données sont sous **CC BY-SA 3.0** : le pied de page le dit et chaque
  compétition renvoie vers sa page source.

Le contact du User-Agent se règle dans `.env.local` (voir `.env.example`).

L'API structurée de Liquipedia (LPDB) demanderait une clé, accordée sur
demande. Elle n'est pas nécessaire : tout passe par l'API MediaWiki, libre.

## En production

Le site est déployé sur Vercel, relié au dépôt GitHub : **un push sur `main`
déploie**. Pour déployer à la main : `npx vercel --prod --yes`.

```
cron-job.org, toutes les 5 min ──► /api/sync (Vercel) ──► base Redis ──► le site
                                                              └─ une copie par jour ──► Vercel Blob
```

La synchronisation **ne committe jamais rien** : elle publie l'instantané en ligne,
où le site le lit ([`src/lib/store.ts`](src/lib/store.ts)). En local, sans stockage
en ligne, le site lit `data/snapshot.json`.

### La base de données

L'instantané, les équipes suivies et les pronostics vivent dans une base **Redis**
(Upstash, offre gratuite). Un compte gratuit n'a droit qu'à une base : celle-ci,
`upstash-kv-citrine-paddle`, est partagée avec le projet `ultimate-wrapped`. Rien ne s'y
mélange : les clés de Clutch commencent par `clutch:`, celles de l'autre projet par
`spotify:` ou `session:`. En revanche, les quotas ci-dessous sont communs.

Elle est reliée à la production seulement, pour qu'un déploiement de test n'y écrive pas :

```bash
npx vercel integration resource connect upstash-kv-citrine-paddle clutch --environment production --yes
```

Ceci écrit ses variables (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) dans le projet ; il
reste à redéployer. **Il n'y a rien d'autre à migrer** : à sa première lecture, chaque
document est repris de Vercel Blob. Sans ces variables, le site reste entièrement sur Blob.

Pourquoi elle plutôt que Blob seul : 2 000 écritures par mois au plus sur Blob, avec
l'accès coupé 30 jours au-delà (le site s'arrêterait), et une écriture qui met une
minute ou deux à traverser son CDN. La base répond sans délai, et chaque passe peut y
garder l'heure de lecture de chaque page.

Pourquoi pas Postgres : les données sont des documents qu'on lit et qu'on écrit en
entier. Le plan gratuit de Supabase est déjà pris par d'autres applis (2 projets
actifs au plus), et une passe toutes les 5 minutes empêcherait une base Neon de se
mettre en veille, ce qui consommerait vite ses heures de calcul gratuites.

Ce que ça consomme : l'offre gratuite donne 500 000 commandes et 10 Go par mois.
Compressé, l'instantané pèse moins de 100 Ko ; le cron fait 2 commandes par passe, soit
environ 17 000 par mois et 2 Go au plus, avant les visites.

**Blob reste la sauvegarde** : une copie par jour de chaque document, relue si la base
ne répond pas. Une écriture n'a jamais lieu à partir de cette copie : elle échoue plutôt
que d'écraser des données plus récentes.

### La synchro régulière : un cron externe

Un service de cron gratuit, [cron-job.org](https://cron-job.org), appelle
`/api/sync` toutes les 5 minutes. La réponse part aussitôt, la passe continue
ensuite sur Vercel ([`src/lib/sync/auto.ts`](src/lib/sync/auto.ts)) : elle lit
les pages dues (6 au plus, en moins de 3 minutes), et pendant un match relit le
score à chaque passe. Elle ne publie que si les données ont changé.

**Son calendrier.** Avec la base, chaque passe y note l'heure de ses lectures : une
page est relue quand elle a dépassé son âge. Sans base, sur Blob, une page relue sans
changement ne publie rien : l'âge noté dans l'instantané ne bouge pas, et le cron, qui
repart de cet instantané à chaque passe, la croirait toujours en retard. Il tire alors
les créneaux d'une page de son nom et de l'heure (`isDue`, dans
[`engine.ts`](src/lib/sync/engine.ts)) : une fois par période, à un moment qui varie
d'une page à l'autre.

Mise en place, une fois :

1. Vercel → projet `clutch` → Settings → Environment Variables : ajouter
   `CRON_SECRET`, une longue chaîne aléatoire, puis redéployer ;
2. sur cron-job.org, créer une tâche : adresse
   `https://clutch-ochre.vercel.app/api/sync`, toutes les 5 minutes, et dans
   « Advanced » un en-tête `Authorization` qui vaut `Bearer ` suivi du secret.

Le cron quotidien de Vercel ([`vercel.json`](vercel.json), 5 h 15 UTC) appelle la
même adresse avec le même secret, que Vercel ajoute de lui-même.

**Le quota de Blob, sans base.** Le plan Hobby compte 2 000 écritures et 10 000
lectures hors cache par mois, et coupe l'accès à Blob 30 jours au-delà : le site
s'arrêterait. D'où trois règles :

- la synchro régulière n'écrit rien tant que rien ne change, pas même un verrou ;
- le CDN garde l'instantané une heure (`CDN_MAX_AGE`) : les lectures sont
  servies par le cache et ne comptent pas, et une publication s'y voit quand
  même en moins d'une minute ;
- même sans changement, l'instantané est republié toutes les 2 h : c'est le
  signal de vie de la synchro.

### Les secours

Si la synchro régulière se tait plus de 2 h 30, un bandeau le signale en haut
du site, et deux secours prennent le relais, sous un verrou :

- **à la visite** : la page s'affiche tout de suite puis, la réponse envoyée,
  le serveur lit au plus 4 pages et publie ;
- **le cron quotidien de Vercel**, une passe par jour.

La synchro par GitHub Actions a été retirée : GitHub lançait ses tâches très
irrégulièrement, ses machines recevaient des 429 de Liquipedia, et il aurait fallu lui
confier l'accès à la base pour un secours qui ne servait pas.

Sans `CRON_SECRET`, c'est l'ancien fonctionnement : les visites déclenchent la
synchro quand un match est en cours ou que les équipes ont changé.

### L'API officielle de Liquipedia (LPDB)

Elle n'est pas branchée. Elle n'est pas en libre-service : l'accès se demande à
Liquipedia, par le formulaire de [liquipedia.net/api](https://liquipedia.net/api), et
ses conditions limitent à 60 requêtes par heure. Elle donnerait des données
structurées, moins sensibles à un changement de mise en page. Rien ne l'attend : tout
fonctionne sans elle, par l'API MediaWiki.

## Calendrier

L'onglet **Calendrier** (`/calendrier`) montre le mois : la durée de chaque
compétition en bandes continues, les matchs de mes équipes (heure, ou résultat
une fois joués), puis un agenda jour par jour et la liste des prochaines
compétitions. Une vue **Semaine** détaille sept jours, match par match. Deux
périmètres :

- **Mes équipes** : seulement les compétitions où elles jouent ;
- **Tout le circuit** : aussi les autres grandes compétitions de chaque jeu et
  tous les matchs des compétitions suivies.

Le bouton **Masquer** d'une compétition, dans la liste du calendrier, la retire
de la vue sur ce navigateur ; on la réaffiche depuis les Réglages.

Pour savoir à l'avance où jouent mes équipes, la synchro lit :

- toutes les 6 h, la liste des compétitions de chaque jeu
  (`Liquipedia:Tournaments`, une requête légère) : les prochaines semaines ;
- chaque jour, les listes par niveau (`TIER_LISTS` : S-Tier, et A-Tier pour la
  CDL) : les grandes compétitions, des mois à l'avance ;
- chaque jour, les saisons en cours (`SEASON_PREFIXES` : étapes RLCS, CDL) :
  chaque étape annoncée avec ses dates, avant même son ouverture ;
- la page de chaque compétition à venir ou en cours : dates, lieu, cashprize et
  **participants**.

Une compétition prend l'un de trois niveaux :

| Niveau | Quand | Affichage |
|---|---|---|
| confirmée | une équipe suivie est inscrite ou y joue | bande pleine |
| à surveiller | la règle `watch` de l'équipe la retient, inscription inconnue | bande hachurée, « à confirmer » |
| reste du circuit | le reste | vue « Tout le circuit » seulement |

Les règles `watch` (réglables pour chaque équipe dans les Réglages) : tout le circuit RLCS sauf
les étapes des autres régions pour Gentle Mates, le S-Tier pour Vitality,
toute la CDL pour Paris Gentle Mates ; en Valorant, le VCT entier ou la seule région de l'équipe. Une compétition surveillée dont la liste
de participants est close sans l'équipe repasse dans le reste du circuit. Le
wiki Call of Duty mêle plusieurs jeux : `OTHER_TITLES` écarte Call of Duty
Mobile et Warzone.

**Matchs sans heure.** Quand Liquipedia ne donne que le jour, le match
s'affiche ce jour-là, « heure à confirmer ». Un match à l'affiche connue mais
sans date du tout est listé dans « Matchs à programmer », avec la période de
sa compétition.

**Abonnement agenda** : `/calendrier.ics` publie les matchs de mes équipes et
leurs compétitions au format iCalendar. Le bouton « S'abonner » de la page
l'ajoute à l'agenda du téléphone, qui le relit tout seul ; dans Google Agenda,
« Autres agendas » → « À partir de l'URL ». Quand des équipes sont décochées dans
[Mon suivi](#mon-suivi), l'adresse donnée porte la sélection (`?equipes=id.id`) : une
appli d'agenda n'a pas le cookie du navigateur. Changer de sélection demande donc de se
réabonner.

## Page de match

Chaque match de mes équipes a sa page (`/match/…`), ouverte depuis « Détails du
match » sur l'accueil ou depuis le nom de l'adversaire dans les listes :

- le score, en direct pendant le match (la page se recharge seule), ou l'heure
  et le compte à rebours ;
- **Regarder** : le stream dans la page, une heure avant le début et pendant le
  match, avec un onglet par chaîne. Twitch et Kick s'intègrent ; YouTube reste
  un lien, Liquipedia ne donnant pas l'identifiant de chaîne que son lecteur
  réclame. Pendant un match, le bouton « Regarder » de l'accueil y mène ;
- les **manches** : arène et buts en Rocket League, carte et rounds en CS2 ;
- la **forme du moment** des deux équipes (10 derniers matchs, série en cours) ;
- le **face-à-face** complet et les **effectifs**.

On l'ouvre aussi depuis la page d'une compétition : toute la ligne (ou la
case de bracket) d'un match de mes équipes y mène, et le nom de chaque équipe
ouvre sa page.

**Chaînes françaises.** Chaque équipe suivie a ses chaînes Twitch
francophones, proposées en premier pour tous ses matchs (onglets du lecteur,
boutons marqués « FR ») avant les diffusions officielles : RocketBaguette pour
la Rocket League, CroissantStrike et KRL_Stream pour CS2, et les cofondateurs
de Gentle Mates (Gotaga, Squeezie, Brawks) pour les matchs du club. La liste se
règle équipe par équipe dans les Réglages.

**Fiches d'équipe.** Une équipe que je ne suis pas a sa fiche
(`/equipes/<jeu>/<équipe>`) : prochains matchs contre mes équipes,
face-à-face, classements et matchs dans les compétitions suivies, rang VRS ;
et, pour les adversaires des 7 prochains jours, forme, derniers résultats et
effectif lus sur sa page Liquipedia.

L'effectif et la forme de l'adversaire viennent de sa page Liquipedia, que la
synchro lit une fois par jour pour les adversaires des 7 prochains jours
(8 au plus). La forme de mes équipes s'affiche aussi sur leur page.

## Classements et forme

La page de chaque équipe montre sa **forme du moment** (10 derniers matchs,
bilan, série en cours) et son **classement de saison**, lu une fois par jour :

- **CS2** : le classement régional de Valve (VRS), recalculé chaque semaine :
  rang mondial, rang dans sa région, points, et les 10 premiers ;
- **CDL** : le classement de la saison régulière, dès que Liquipedia publie sa
  page (`Call of Duty League/Season N/Regular Season`), en général au début de
  la saison ;
- **Rocket League** : pas de tableau pour l'instant. Le circuit RLCS 2027 (Club
  Championship) n'a pas de classement à points sur Liquipedia : sa page
  « Qualification » ne liste que les équipes qualifiées. La note Liquipedia
  (LPRating) de la page de l'équipe donne quand même son rang.

Le haut du classement et les places de mes équipes et de leurs adversaires sont
gardés ; la page de match affiche le rang des deux équipes.

## Design et mouvement

Clutch s'habille comme un direct : grande typographie condensée et inclinée, logos qui
éclairent la scène de leurs propres couleurs (`src/components/versus.tsx`), fil de résultats
sous l'en-tête. Tout est dans [`src/app/globals.css`](src/app/globals.css) :

- **Couleurs d'équipe** : `src/lib/team-colors.ts`. Les clubs suivis ont les leurs, posées à la main ;
  les autres viennent de leur logo, relevées par `npx tsx scripts/team-colors.ts` dans
  `src/config/team-colors.json` (les logos de Liquipedia ne se lisent pas depuis le navigateur). Un logo
  encore inconnu garde la couleur du jeu : relancer le script de temps en temps suffit. Le script note aussi
  la plus grande vignette disponible : Liquipedia refuse une largeur supérieure à l'image d'origine.
- **Surfaces** : `.panel`, `.lift`, `.sheen`, `.arena` (la scène : `.arena-duel` à deux camps, `.arena-solo` à un).
- **Entre deux pages** (`src/lib/motion/nav.ts`) : le trait de progression, la carte et les logos qui
  s'envolent vers la page suivante avant même qu'elle n'arrive, le squelette si le serveur tarde
  (`data-nav-slow`). Rien de tout cela ne retient la navigation : Next navigue seul, tout vit dans
  `#fx-layer` hors de React et s'efface au plus tard au bout de 12 s.
- **Le VS** (`intro.ts`, `intro-fx.ts`) : joué à chaque lien vers un match, quel que soit son état, sauf les
  liens vers un endroit précis (« Regarder »). Un match déjà ouvert a droit à une version plus vive
  (`localStorage`, `clutch:intros`). Chaque jeu a sa signature. Un lien sans attributs marche aussi : le
  VS lit sur la vraie page ce qu'il ne savait pas.
- **Retour arrière** (`back.ts`) : la scène redescend dans la carte d'où elle vient. Le VS remonte la page
  avant de partir : `rememberScroll` garde la position, que le navigateur ne pourrait plus retrouver.
- **Onglets** (`components/Tabs.tsx`) : pages d'équipe et de compétition. Tout arrive dans la même réponse :
  changer d'onglet ne demande rien au serveur. L'onglet ouvert part en premier, les autres suivent juste
  derrière (`components/Later.tsx`, une frontière `Suspense`). L'adresse suit (`?onglet=stats`), le serveur
  la lit pour ouvrir le bon onglet, et un lien `#ancre` ouvre l'onglet qui la contient, même encore en route.
- **Une carte déclenche le passage** avec les attributs de `src/lib/morph-attrs.ts` ; la cible est la
  première `.arena` de la page suivante, et les logos se retrouvent par leur nom de fichier.
- **Moments de match** (`src/lib/motion/moments.ts`, `components/Moments.tsx`) : impact d'un changement de
  score, récit de la série à la première ouverture d'un match fini, jetons de Bo, or de la victoire, battement
  de la dernière minute. Ils suivent la donnée, donc le retard de Liquipedia.
- **Fond vivant** (`src/lib/motion/scenes.ts`) : une scène par jeu sur un canvas (boost et balle pour RL, radar,
  fumigènes et traçantes pour CS2, balayage et mini-carte du drone pour CoD), allégée sur téléphone, arrêtée
  quand l'onglet est masqué, absente en économie de données.
- **Intensité des effets** (Réglages, `components/EffectsSetting.tsx`) : « Sobre » pose `html[data-effects="sobre"]`
  avant le premier affichage (stockage local `clutch:effets`) : VS court, ni curseur, ni inclinaison, fond immobile
  (`sober()` dans `motion/fx.ts`).
- **Relief et survol** (`src/lib/motion/tilt.ts`, `glide.ts`) : inclinaison et lumière au curseur, surlignage qui
  glisse d'une ligne à l'autre, à la souris seulement.
- **Filtres** (`components/Pills.tsx`, `src/lib/motion/flip.ts`) : la pastille glisse dès le clic, et les cartes
  rejoignent leur nouvelle place au lieu de sauter.
- **Entrées** : chaque `section` de `main` entre quand on l'atteint. `watchSections` lui pose `data-in`,
  et le CSS fait le reste : `.stagger` pour une cascade, `.rate-fill` pour une barre, `<Num>` pour des
  chiffres à rouleaux, sans JavaScript.
- **Garde-fous** : rien n'est caché sans `html.motion`, posé par un script avant le premier affichage
  et retiré après 6 s si le JavaScript du site n'a pas démarré. Une section sans `data-in` est invisible :
  `watchSections` (`src/lib/reveal.ts`) ne tient donc aucune liste à part. Tout ce qui bouge est dans
  `prefers-reduced-motion: no-preference` : qui a coupé les animations voit tout, tout de suite.
- **Le logo** : un objet 3D rendu dans Blender, comme les pièces de `public/pieces` (`components/Piece.tsx`). Le projet Atelier
  les fabrique, icônes comprises : `python blender/reseau/logos.py`. `npx tsx scripts/icons.ts` ne fait plus que les icônes plates.
- **Appli installée** : raccourcis de l'icône (`manifest.ts`, une entrée par équipe suivie), tirer pour rafraîchir
  (`components/PullToRefresh.tsx`, seulement en plein écran), onglet qui affiche le direct (`LiveSignal.tsx`).
- **Interactions** : aperçu au survol ou à l'appui long (`motion/peek.ts`, données de `/api/apercu` mises en
  cache une minute), curseur de visée (`motion/cursor.ts`, à la souris), cartes retournables (`Flip.tsx`),
  accueil réorganisable (`Arrange.tsx`, ordre dans le cookie `clutch_accueil`), équipe préférée
  (`Favorite.tsx`, stockage local `clutch:fav`, posée avant le premier affichage par `layout.tsx`).
- **Pages d'équipe** : la saison en récit (`SeasonStory.tsx`, les douze derniers mois), « Remonter le temps »
  (`TimeMachine.tsx`, les matchs de l'effectif choisi) et l'effectif en cartes à collectionner (`RosterCards.tsx`).
- **Photos des joueurs** (`lib/sync/photos.ts`, `lib/photos.ts`, `components/Portrait.tsx`) : la photo en tête de
  chaque page de joueur (`pageprops.metaimage`), puis sa vignette de 480 px et son crédit sur Liquipedia Commons :
  deux requêtes légères par jeu, toutes les deux semaines, pour mes effectifs et les adversaires de la semaine.
  Ces photos ne sont pas libres (les organisateurs, BLAST ou l'Esports World Cup, en autorisent l'usage à
  Liquipedia) : **elles ne s'affichent que sur le navigateur déverrouillé** avec le code des réglages, avec le nom
  du photographe et de l'ayant droit, et restent sur les serveurs de Liquipedia. Rendu en deux tons (bleu nuit et
  couleur de l'équipe), trame de points et coupure en biais ; les vraies couleurs reviennent au survol. Elles
  habillent les cartes de l'effectif, l'en-tête de l'équipe (sa ligne en éventail), l'affiche et les effectifs
  de la feuille de match.
- **Compétitions** : le format en vignettes animées (`FormatStrip.tsx`, déduit des phases par
  `lib/format-kind.ts`), la route qui reste à mon équipe dans le bracket (pointillés) et le zoom
  (`BracketZoom.tsx` : boutons, pincement, Ctrl + molette).
- **Suivre ses équipes** : « Depuis ta dernière visite » sur l'accueil (`SinceVisit.tsx`, cookie `clutch_visite`
  posé en quittant le site par `VisitClock.tsx`), « Heure changée » et « En même temps que » sur les matchs
  (`lib/schedule.ts` : la synchro compare l'horaire avant et après chaque lecture et garde les déplacements dans
  `snapshot.moves`), le score qui suit sur toutes les pages pendant un direct (`ScoreToast.tsx`), le stream en
  fenêtre flottante (`lib/pip.ts`, Chrome et Edge sur ordinateur) et « Rejouer le VS » (`ReplayVs.tsx`).
- **Carte des LAN** (calendrier, `LanMap.tsx`) : terres en points (`scripts/world-dots.ts`, Natural Earth),
  villes et pays dans `config/places.ts` ; un lieu inconnu est listé sans point.
- **Pour contrôler** : toujours en cliquant, pas seulement en ouvrant une adresse, et dans un navigateur qui
  rend de vraies images (un onglet masqué n'en rend aucune, donc aucune entrée ne s'y déclenche).

## Ce soir

L'onglet **Ce soir** (`/ce-soir`) répond à une question : qu'est-ce que je regarde
ce soir ? Une soirée va de 6 h à 6 h le lendemain, à l'heure de Paris : un match de CDL
à 1 h du matin fait partie de la soirée de la veille
([`src/lib/tonight.ts`](src/lib/tonight.ts)).

- **À regarder maintenant** : un lecteur par match en cours ou qui commence dans
  l'heure. S'il y en a plusieurs, ils se placent côte à côte, le son coupé sur tous sauf
  le premier. Chacun garde ses onglets de chaînes, françaises d'abord.
- **Ensuite**, **Déjà joués ce soir** et **Horaire à venir** complètent la soirée.
- Si tes équipes ne jouent pas ce soir, la page annonce leur prochaine soirée.

L'accueil affiche un lien vers cette vue quand tes équipes jouent le soir même.

## Stats par effectif

Un club peut changer entièrement d'équipe du jour au lendemain : Gentle Mates a perdu
tous ses joueurs le 26 octobre 2026, et Vatira, Atow et zen sont arrivés le 28. Mélanger
leurs résultats ne dirait rien de l'équipe d'aujourd'hui.

**Les statistiques décrivent donc l'effectif actuel par défaut.** Le bloc « Par effectif »
de la page d'une équipe liste chaque période, avec ses joueurs, ses dates, son bilan et
ses titres : un clic y bascule toutes les statistiques, et « Tout l'historique du club »
reste à un clic.

Les périodes viennent de la section « Player Roster » de Liquipedia
([`src/lib/eras.ts`](src/lib/eras.ts)) : chaque arrivée ou départ de joueur en ouvre une.
Les coachs et les remplaçants n'en sont pas, un joueur écarté cesse de compter à sa mise à
l'écart, et une période sans match disparaît. La date d'arrivée d'un joueur n'est pas
toujours celle de son premier match : un joueur signé en avance peut compter un peu tôt.

Ailleurs, les pastilles de forme marquent d'un trait les matchs de l'effectif d'avant, et
le duel de la feuille de match compare depuis quand chaque équipe joue ensemble et son
bilan depuis. Pour un adversaire, Clutch ne connaît que ses 10 derniers résultats : si son
effectif est plus ancien, ce bilan reste vide.

## Statistiques d'une équipe

Tout vient de Liquipedia, et les calculs sont dans
[`src/lib/stats.ts`](src/lib/stats.ts). La page d'une équipe suivie montre, dans
[`src/components/team-stats.tsx`](src/components/team-stats.tsx) :

- **sa carte d'identité** : classement, gains, titres, âge du club, encadrement ;
- **ses bilans** par période et par niveau de compétition, et **sa courbe de
  forme** : la part de victoires sur les 10 matchs précédents, à chaque match ;
- **ses records** : meilleure et pire séries, balayages, manches décisives. Un Bo1
  de CS2 donne le score de la carte (13-4) : il compte dans les bilans, pas ici ;
- **ses victimes et ses bêtes noires**, à partir de 3 matchs ;
- **ses manches** : cartes en CS2, modes et cartes en CDL, buts et arènes en Rocket
  League. Elles sont relevées dans les pages de compétition, sur 400 jours au plus,
  donc un match sans score de manche sur Liquipedia n'y figure pas. La section dit
  combien de manches elle couvre ;
- **son palmarès** : seule une première place exacte compte comme titre (« 1st -
  3rd » est une phase de groupes, pas un titre) ;
- **ses anciens joueurs**, leur passage au club et leur équipe suivante. Un
  changement de rôle dans le club n'est pas un départ : ses deux lignes n'en font
  qu'une ;
- **ses distinctions et records**, dans le texte de Liquipedia, donc en anglais.

**Pas de statistiques par joueur** : Liquipedia n'en publie pas pour ces jeux (ni
K/D, ni rating). La page `Statistics` de la RLCS 2027 ne compte que les pays
représentés. Les seules données individuelles sont les distinctions et le temps
passé au club. Clutch n'invente rien à la place.

La fiche d'une équipe non suivie reprend la carte d'identité, si elle affronte une
de mes équipes dans les 7 jours. La feuille de match les compare dans **le duel**.

## Pronostics

Sur la page d'un match à venir, on choisit un score parmi ceux que permet le
format (en Bo5 : 3-0, 3-1, 3-2, 2-3, 1-3, 0-3), modifiable jusqu'au coup
d'envoi. Score exact : 3 points, bon vainqueur : 1 point. La page
**Pronostics** (`/pronostics`) tient le bilan : points, scores exacts, taux de
bons vainqueurs, par jeu.

En tête de cette page, les matchs de la semaine sans pronostic forment un tas de
cartes (`PickDeck.tsx`) : on glisse à droite si mon équipe gagne, à gauche sinon,
puis on choisit le score (Bo3, Bo5 et Bo7 quand le format n'est pas encore connu).
Une pastille sur l'icône du menu compte ceux des prochaines 24 h. Un verdict
récent arrive face cachée et se retourne une fois (`PronoReveal.tsx`, cookie
`clutch_revele`).

Le site étant public, pronostiquer demande le même code que les réglages
(navigateur déverrouillé). Les pronostics sont enregistrés dans Blob
(`predictions.json`), pour les retrouver sur tous les appareils. Chacun garde
l'équipe, l'adversaire et l'heure du match : le résultat se retrouve même si
Liquipedia corrige l'horaire.

## Sur le téléphone

Clutch s'installe comme une appli (PWA) :

- **Android, Chrome, Edge** : bouton « Installer » dans l'en-tête, ou menu du
  navigateur → « Installer l'application » ;
- **iPhone** : dans Safari, Partager → « Sur l'écran d'accueil ».

Le service worker ([`public/sw.js`](public/sw.js)) passe **d'abord par le
réseau** : en ligne, on voit toujours les données et la version du jour. Le
cache ne sert qu'hors connexion, avec la dernière version vue de chaque page.
Les icônes viennent du projet Atelier (`blender/reseau/logos.py`).

## Notifications

Web Push, même appli fermée : **Réglages → Notifications → Activer**, sur chaque appareil (navigateur
déverrouillé avec le code). Sur iPhone, seulement depuis l'appli installée sur l'écran d'accueil (iOS 16.4
ou plus) ; sur Android, depuis Chrome ou l'appli installée.

- **Ce qui part** (`src/lib/push/events.ts`) : un rappel un quart d'heure avant un match à heure connue,
  chaque manche du direct, le résultat, une heure changée par Liquipedia, et la **vie de l'équipe** : effectif
  qui change, inscription à une compétition, qualification, élimination (`src/lib/team-news.ts`). Chacun se
  coupe dans Réglages.
- **Pour quelles équipes** : celles cochées dans [Mon suivi](#mon-suivi) sur cet appareil. Décocher une équipe
  met l'abonnement à jour sans redemander le code (`PATCH /api/push`, qui exige l'adresse complète de
  l'abonnement).
- **Ce qui ne part pas** : l'effectif lu pour la première fois et les compétitions déjà jouées à l'arrivée
  d'une équipe sont notés sans rien envoyer.
- **Quand** : après chaque passe de la synchro régulière (`scheduledPass`, toutes les 5 minutes). Un journal
  (`push-sent`) empêche les doublons ; à sa toute première lecture, il note l'existant sans rien envoyer.
- **Où** : abonnements (`push`) et journal dans la base seulement, jamais dans la copie publique de Blob ;
  `data/` en local. Un abonnement expiré (404, 410) est oublié au premier envoi raté.
- **Clés VAPID** : la publique dans `src/config/push.ts`, la privée dans la variable `VAPID_PRIVATE_KEY`
  (Vercel, `.env.local`). Sans elle, rien ne part et Réglages le dit.
- **Affichage** : `public/sw.js` (événements `push` et `notificationclick`), icône de l'appli et pictogramme
  blanc `badge-96.png` (Android). Pas de logo d'équipe : l'appareil le demanderait à Liquipedia avec un Referer.

## Réseau Orbit

Clutch fait partie de mon [réseau Orbit](https://orbit-umber-sigma.vercel.app),
où il a sa carte dans la catégorie Jeux. Comme les autres applis, il porte la
signature du réseau, dans [`src/app/layout.tsx`](src/app/layout.tsx) :

- `<orbit-splash>` : l'écran d'ouverture, une fois par onglet ;
- `<orbit-header>` : le bandeau du réseau, avec un lien vers le hub, au-dessus
  de l'en-tête de Clutch (il défile avec la page).

Sa mascotte est le pingouin **esport** (thème `esport`, créé pour Clutch) :
casque-micro de joueur pro et trophée doré, sur l'accent bleu de Clutch.

Les deux scripts sont des copies servies depuis `public/`, et le service
worker les garde en cache : l'appli installée s'ouvre aussi hors connexion.
Après une évolution dans le dépôt Orbit, recopier `orbit-header.js` et
`orbit-splash.js` dans `public/` et incrémenter `VERSION` dans `public/sw.js`.

## Réglages

La page **Réglages** (icône d'engrenage, `/reglages`) sépare ce qui vaut pour
l'appareil (Mon suivi, groupes, notifications, effets) de ce qui vaut pour tout
le site (la liste des équipes).

### Mon suivi

Chaque appareil coche, parmi les équipes enregistrées, celles qu'il suit, **sans
code**. Une équipe décochée disparaît partout sur cet appareil : accueil, Ce soir,
calendrier, menu, pronos à faire, news, notifications. Elle reste enregistrée, et
son lien direct s'ouvre toujours. Il reste toujours au moins une équipe cochée.

Le cookie `clutch_suivi` ne retient que les équipes **décochées** : une équipe
ajoutée plus tard est donc suivie d'office. Un **groupe** (six au plus, cookie
`clutch_groupes`) garde une sélection sous un nom ; il se rappelle d'un clic, ici
ou en haut de l'accueil, de Ce soir et du calendrier. Au-delà de trois équipes,
le menu en montre deux et range toute la liste dans un panneau. Le filtre est posé
une fois pour toutes les pages par
`loadView` ([`src/lib/load-view.ts`](src/lib/load-view.ts)).

### Ajouter des équipes

Un onglet par jeu propose les équipes connues : celles du catalogue
([`src/config/catalogue.json`](src/config/catalogue.json)) et celles croisées dans
les compétitions suivies, sans celles déjà enregistrées. On en coche plusieurs, de
jeux différents, et une seule validation les ajoute. Une équipe absente se cherche
sur Liquipedia ou se saisit par le titre de sa page. Les compétitions à surveiller
se règlent toutes seules selon la région de l'équipe, ou à la main.

**Seize équipes au plus** : chaque page coûte 31 s de synchro. Avec leurs chaînes
françaises et leurs compétitions, elles se règlent ensuite une par une. La liste est
enregistrée dans la base (`config.json` en secours dans Blob) ; en local, dans
`data/config.json`. Les matchs d'une nouvelle équipe arrivent à la synchro suivante.

`npx tsx scripts/catalogue.ts` refait le catalogue quand un circuit change
d'équipes (requêtes légères, une toutes les 2 s, synchro arrêtée).

La liste vaut pour tous les visiteurs : la modifier demande un **code**,
défini dans la variable `CLUTCH_ADMIN_PIN` (Vercel → projet `clutch` →
Settings → Environment Variables, puis redéployer). On le saisit une fois ;
un cookie garde le navigateur déverrouillé 30 jours. Choisir un code long :
la page est publique. Sans la variable, les équipes sont en lecture seule.

Pour écarter une compétition pour tout le monde (une qualification, par
exemple), ajouter un motif à `IGNORE_TOURNAMENTS` dans `src/config/follow.ts`.

## Tests

```bash
npm test
```

Les parseurs sont testés sur de vraies pages Liquipedia, capturées et
compressées dans [`tests/fixtures`](tests/fixtures) : pages d'équipe des quatre
jeux, historique complet, compétitions (championnat, format suisse, double
élimination), listes par niveau. La CI GitHub les lance à chaque push, avec le
lint et la vérification des types. Si Liquipedia change sa mise en page, une
nouvelle capture montre tout de suite ce qui casse.

## Mettre au point un parseur

```bash
npx tsx scripts/dump.ts rocketleague "Gentle Mates"
npx tsx scripts/check-parsers.ts team rocketleague "Gentle Mates" "data/raw/rocketleague--Gentle Mates.html"
```

`dump.ts` enregistre le HTML d'une page (au rythme permis) dans `data/raw/`,
`dump-wikitext.ts` son wikitexte ; `check-parsers.ts` montre ce que les
parseurs en tirent, sans réseau. Pour en faire un test, compresser la capture
dans `tests/fixtures/` (`gzip -9`).
