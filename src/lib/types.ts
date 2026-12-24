import type { TeamConfig } from "../config/follow";

/** Les wikis Liquipedia suivis. Le nom est celui du sous-domaine de l'API. */
export type GameId = "rocketleague" | "counterstrike" | "callofduty" | "valorant";

export interface TeamRef {
  /** Nom complet tel qu'affiché par Liquipedia. */
  name: string;
  /** Abréviation (M8, VIT…). */
  short?: string;
  /** Titre de la page Liquipedia, avec des espaces (« Gentle Mates »). */
  page?: string;
  /** URL absolue du logo, variante sombre de préférence. */
  logo?: string;
}

export interface Stream {
  platform: string;
  channel: string;
  url: string;
  /** Chaîne française ajoutée par Clutch (co-stream, dirigeants du club), pas une diffusion officielle. */
  fr?: boolean;
}

/** Une manche (map) d'un match. */
export interface GameResult {
  map?: string;
  /** Mode de jeu (CoD : Hardpoint, Search and Destroy…). */
  mode?: string;
  score1?: string;
  score2?: string;
  winner?: 1 | 2;
}

export interface TournamentRef {
  name: string;
  /** Titre de la page de la compétition. */
  page?: string;
  /** Ancre de la phase dans la page (« Day 2 »). */
  anchor?: string;
  stage?: string;
}

export interface Match {
  /** Identifiant stable : sert à dédoublonner un même match vu sur deux pages. */
  id: string;
  wiki: GameId;
  /** Secondes depuis l'epoch ; absent quand Liquipedia n'a pas encore d'horaire. */
  timestamp?: number;
  /**
   * Le jour est connu, pas l'heure. `timestamp` vaut alors la fin de soirée de
   * ce jour (heure de Paris), pour le ranger après les matchs à l'heure connue.
   */
  timeTbd?: boolean;
  finished: boolean;
  opponents: [TeamRef | null, TeamRef | null];
  scores: [string | null, string | null];
  winner?: 1 | 2;
  bestOf?: number;
  tournament?: TournamentRef;
  /** Tour dans la phase (« Round 1 », « Upper Bracket Semifinals »). */
  round?: string;
  streams: Stream[];
  games: GameResult[];
}

/** Une ronde d'un classement suisse : résultat, score et adversaire. */
export interface SwissRound {
  result?: "win" | "loss" | "draw";
  score?: string;
  opponent?: TeamRef | null;
}

export interface StandingRow {
  rank: string;
  team: TeamRef | null;
  /** Cellules chiffrées dans l'ordre de Liquipedia (bilan, manches, différence…). */
  cells: string[];
  status?: "up" | "down" | "stay" | "stayup" | "staydown" | "draw";
  rounds?: SwissRound[];
}

export interface StandingTable {
  title: string;
  /** Intitulés des cellules chiffrées, quand Liquipedia les donne. */
  headers?: string[];
  rows: StandingRow[];
}

export interface BracketNode {
  match: Match | null;
  /** Équipes qualifiées affichées dans la dernière colonne, sans match. */
  qualified?: TeamRef[];
  /** Colonnes laissées vides entre ce match et son parent (`--skip-round` de Liquipedia). */
  skip?: number;
  children: BracketNode[];
}

/** Une ligne d'en-têtes de tours et les arbres qu'elle coiffe (bracket haut, bas…). */
export interface BracketSection {
  headers: string[];
  roots: BracketNode[];
}

export interface Bracket {
  sections: BracketSection[];
}

export interface Matchlist {
  title: string;
  matches: Match[];
}

export type StageBlock =
  | { kind: "group"; table: StandingTable }
  | { kind: "bracket"; bracket: Bracket }
  | { kind: "matchlist"; list: Matchlist };

export interface Stage {
  title: string;
  /** Ancre de la section sur Liquipedia, pour retrouver la phase d'un lien. */
  anchor: string;
  blocks: StageBlock[];
}

export interface Tournament {
  key: string;
  wiki: GameId;
  page: string;
  name: string;
  /** Champs de l'infobox : Start Date, End Date, Prize Pool, Location… */
  info: Record<string, string>;
  /** L'affiche de la compétition, quand son infobox en a une. */
  logo?: string;
  /** Dates de l'infobox, AAAA-MM-JJ, quand elles sont complètes. */
  startDate?: string;
  endDate?: string;
  /** Équipes annoncées dans la section Participants. */
  participants?: TeamRef[];
  /**
   * Une équipe suivie y joue (participants, matchs ou poules). Faux pour une
   * compétition connue par la liste du jeu seulement : ses phases ne sont pas
   * gardées, elle ne sert qu'à la vue d'ensemble du calendrier.
   */
  participating?: boolean;
  stages: Stage[];
  /**
   * Phases tenues sur des sous-pages (« …/Stage 3 », « …/Playoffs »), d'après les onglets de la page :
   * un Major y range tous ses matchs, la page mère n'en a aucun.
   */
  subpages?: string[];
  fetchedAt: string;
}

/** Une ligne de la liste des compétitions d'un jeu (Liquipedia:Tournaments). */
export interface PortalEntry {
  wiki: GameId;
  page: string;
  name: string;
  status: "upcoming" | "ongoing" | "completed";
  /** AAAA-MM-JJ ; l'année, absente de la liste, est déduite. */
  startDate?: string;
  endDate?: string;
  /** Renseignés par les listes par niveau (« S-Tier Tournaments »). */
  location?: string;
  prize?: string;
  tier?: string;
}

export interface Portal {
  entries: PortalEntry[];
  fetchedAt: string;
}

export interface RecentMatch {
  timestamp: number;
  tournament: TournamentRef;
  tier?: string;
  /** Score du point de vue de l'équipe suivie : [elle, adversaire]. */
  score: [string, string];
  result: "win" | "loss" | "draw";
  opponent: TeamRef | null;
}

export interface RosterEntry {
  /** Pseudo. */
  id: string;
  /** Titre de sa page Liquipedia (« ApEX »), quand elle existe : sa photo s'y lit. */
  page?: string;
  name?: string;
  /** Rôle ou statut (« RFA », « Coach »…), quand Liquipedia le précise. */
  role?: string;
  /** Date d'arrivée, AAAA-MM-JJ. */
  joined?: string;
  country?: string;
  captain?: boolean;
}

export interface TeamSnapshot {
  id: string;
  name: string;
  logo?: string;
  upcoming: Match[];
  recent: RecentMatch[];
  /** Effectif actif. */
  roster?: RosterEntry[];
  /** Derniers mouvements de la chronologie (« 28 octobre – X rejoint l'équipe »), du plus récent au plus ancien. */
  timeline?: string[];
  info?: TeamInfo;
  /** Anciens joueurs, du départ le plus récent au plus ancien. */
  former?: FormerPlayer[];
  stints?: RosterStint[];
  awards?: TeamAward[];
  /** Faits marquants du club (section Records). */
  records?: string[];
  fetchedAt: string;
}

export interface Snapshot {
  version: 1;
  updatedAt: string | null;
  /**
   * Fin de la dernière passe de synchro, qu'elle ait trouvé du nouveau ou non.
   * Publiée au moins toutes les deux heures : c'est le signal de vie de la synchro.
   */
  checkedAt?: string;
  /** Les équipes suivies lors de la dernière passe (réglages du site, sinon valeurs par défaut). */
  followed?: TeamConfig[];
  /**
   * Historique des matchs de chaque équipe suivie : page « /Matches » quand elle
   * existe, plus tous les résultats vus depuis. Sert aux face-à-face.
   */
  history?: Record<string, RecentMatch[]>;
  /** Dernière lecture de la page d'historique de chaque équipe. */
  historyFetchedAt?: Record<string, string>;
  /** Page d'historique lue pour chaque équipe (« Matches » ou « Played Matches », « none » sans page). */
  historySource?: Record<string, string>;
  /** Palmarès de chaque équipe suivie (sous-page Results). */
  palmares?: Record<string, Palmares>;
  /** Manches de chaque équipe suivie : équipe → match → manches. */
  games?: Record<string, Record<string, MapSample[]>>;
  /** Pages de compétition déjà parcourues pour y relever les manches, par équipe. */
  harvested?: Record<string, string[]>;
  teams: Record<string, TeamSnapshot>;
  tournaments: Record<string, Tournament>;
  /** Liste des compétitions à venir, en cours et terminées de chaque jeu. */
  portals?: Partial<Record<GameId, Portal>>;
  /**
   * Listes par niveau (« S-Tier Tournaments »…), clé « wiki:page » : elles
   * annoncent les grandes compétitions des mois à l'avance.
   */
  listings?: Record<string, Portal>;
  /**
   * Adversaires des prochains matchs, clé « wiki:page » : effectif et derniers
   * résultats lus sur leur page Liquipedia, une fois par jour.
   */
  opponents?: Record<string, OpponentSnapshot>;
  /** Classements de saison par jeu (clé : le wiki). */
  rankings?: Partial<Record<GameId, Ranking>>;
  /**
   * Horaires déplacés par Liquipedia depuis qu'on les affichait, par affiche
   * (« équipe:adversaire ») : voir src/lib/schedule.ts.
   */
  moves?: Record<string, ScheduleMove>;
  /** Adversaires longtemps « à déterminer », par affiche, et quand on les a connus : voir src/lib/schedule.ts. */
  drawn?: Record<string, { at: string }>;
  /**
   * Photos des joueurs (effectifs suivis et adversaires de la semaine), clé « wiki:page ».
   * Elles ne s'affichent que sur le navigateur déverrouillé : voir src/lib/photos.ts.
   */
  photos?: Record<string, PlayerPhoto>;
  /**
   * Page « Liquipedia:Matches » de chaque jeu : les prochains matchs du wiki, dont ceux que la page d'une
   * équipe n'affiche pas encore. On n'en garde que ceux des équipes suivies.
   */
  tickers?: Partial<Record<GameId, { matches: Match[]; fetchedAt: string }>>;
  /** Mercato de chaque jeu (Portal:Transfers de Liquipedia), du plus récent au plus ancien. */
  transfers?: Partial<Record<GameId, { rows: Transfer[]; fetchedAt: string }>>;
  /** Actus de chaque jeu, lues dans des flux RSS publics (voir src/lib/news.ts). */
  news?: Partial<Record<GameId, { items: NewsItem[]; fetchedAt: string }>>;
  /** La vie de mes équipes (effectif, inscriptions, qualifications, éliminations) : voir src/lib/team-news.ts. */
  teamNews?: TeamNews[];
  /** Depuis quand chaque équipe suivie est observée : ce qu'on découvre en l'ajoutant n'est pas une nouvelle. */
  teamNewsSince?: Record<string, string>;
  /** Échecs récents par clé de tâche, pour espacer les nouvelles tentatives. */
  failures: Record<string, { at: string; message: string }>;
}

/** La photo d'un joueur sur Liquipedia Commons, avec son crédit. Sans `src`, on a cherché et rien trouvé. */
export interface PlayerPhoto {
  /** Vignette de 480 px de large. */
  src?: string;
  /** Page de la photo sur Liquipedia, pour le crédit. */
  file?: string;
  /** Photographe. */
  author?: string;
  /** Détenteur des droits (organisateur). */
  owner?: string;
  fetchedAt: string;
}

/** Un fait marquant d'une équipe suivie, noté une seule fois par la synchro. */
export interface TeamNews {
  /** Ce qui rend le fait unique : il n'est jamais noté deux fois. */
  key: string;
  teamId: string;
  kind: "roster" | "registered" | "qualified" | "eliminated";
  /** Quand la synchro l'a vu. */
  at: string;
  /** Pseudos arrivés et partis (effectif). */
  joined?: string[];
  left?: string[];
  tournament?: { wiki: GameId; page: string; name: string };
  /** La phase quittée ou atteinte, ou le tour de l'élimination. */
  stage?: string;
  /** Vu en découvrant l'équipe, ou trop ancien : gardé pour ne pas y revenir, jamais annoncé. */
  silent?: boolean;
}

/** Un horaire déplacé : l'heure qu'on affichait, la nouvelle (secondes), et quand on l'a vu. */
export interface ScheduleMove {
  from: number;
  to: number;
  at: string;
}

/** Carte d'identité d'une équipe, lue dans l'infobox de sa page. */
export interface TeamInfo {
  location?: string;
  region?: string;
  /** Date de création, AAAA-MM-JJ. */
  created?: string;
  /** Gains totaux estimés, tels que Liquipedia les écrit (« $646,200 »). */
  winnings?: string;
  /** Note et rang Liquipedia (Rocket League). */
  lpRating?: number;
  lpRank?: number;
  /** Encadrement : rôle (« Manager », « Coachs »…) et noms. */
  staff: { role: string; names: string[] }[];
}

/** Un passage dans le club à un rôle donné (joueur, remplaçant, coach…). */
export interface RosterStint {
  id: string;
  role?: string;
  joined: string;
  left: string;
}

export interface FormerPlayer {
  id: string;
  name?: string;
  /** AAAA-MM-JJ. */
  joined?: string;
  left?: string;
  /** Son équipe suivante. */
  next?: string;
}

/** Une distinction : MVP d'un joueur (tableau) ou titre du club (texte libre). */
export interface TeamAward {
  award: string;
  date?: string;
  tier?: string;
  tournament?: string;
  player?: string;
}

/** Une ligne du palmarès (sous-page Results). */
export interface PalmaresRow {
  date?: string;
  /** « 1st », « 3rd - 4th ». */
  place: string;
  /** Rang exact ; absent pour une plage (« 3rd - 4th ») ou un simple résultat (« W »). */
  rank?: number;
  tier?: string;
  tournament: TournamentRef;
  prize?: string;
}

export interface Palmares {
  /** Les lignes les plus récentes. */
  rows: PalmaresRow[];
  /** Compté sur tout le palmarès, pas seulement les lignes gardées. */
  events: number;
  titles: number;
  finals: number;
  podiums: number;
  /** Titres en S-Tier. */
  majorTitles: number;
  fetchedAt: string;
}

/** Une manche jouée par une équipe suivie, de son point de vue : de quoi calculer son bilan par carte. */
export interface MapSample {
  /** Carte (CS2, CoD) ou arène (Rocket League). */
  map?: string;
  /** Mode de jeu (CoD : Hardpoint, Search and Destroy…). */
  mode?: string;
  us: number;
  them: number;
  won: boolean;
  /** Date du match (secondes). */
  at: number;
}

export interface RankingRow {
  rank: number;
  team: TeamRef;
  points?: string;
  /** Région de l'équipe (VRS : EU, AM, AS) et son rang dans sa région. */
  region?: string;
  regionRank?: number;
  regionName?: string;
  /** Cellules du tableau, dans l'ordre de `columns` (classement CDL : matchs, manches, points…). */
  cells?: string[];
}

/** Un classement de saison (VRS de Valve, saison régulière CDL). */
export interface Ranking {
  wiki: GameId;
  page: string;
  title: string;
  /** Date de mise à jour annoncée par la page, AAAA-MM-JJ. */
  updated?: string;
  columns: string[];
  /** Les premiers du classement, plus mes équipes et leurs adversaires où qu'ils soient. */
  rows: RankingRow[];
  fetchedAt: string;
}

export interface OpponentSnapshot {
  wiki: GameId;
  page: string;
  name: string;
  logo?: string;
  roster: RosterEntry[];
  /** Ses derniers résultats, de son point de vue, du plus récent au plus ancien. */
  recent: RecentMatch[];
  info?: TeamInfo;
  fetchedAt: string;
}

/** Un mouvement du mercato : un ou plusieurs joueurs, d'une équipe (ou de nulle part) vers une autre. */
export interface Transfer {
  /** AAAA-MM-JJ. */
  date: string;
  players: { name: string; page?: string }[];
  /** Équipe quittée ; absente pour un joueur sans équipe. */
  from?: TeamRef;
  to?: TeamRef;
  /** Rôle tenu avant ou après, quand ce n'est pas joueur titulaire (« Coach », « Substitute », « Inactive »). */
  fromRole?: string;
  toRole?: string;
  /** L'annonce citée par Liquipedia. */
  ref?: string;
}

/** Un article d'un flux d'actus. */
export interface NewsItem {
  title: string;
  link: string;
  /** Nom du site (« HLTV », « Dexerto »). */
  source: string;
  /** Date de publication, ISO. */
  at?: string;
  /** Début du chapeau, en texte brut. */
  summary?: string;
}
