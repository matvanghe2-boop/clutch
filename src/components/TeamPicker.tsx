"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { type AddOutcome, addTeams, searchTeams } from "@/app/actions";
import { GAME_IDS, GAMES, MAX_TEAMS, presetsFor, WATCH_PRESETS, type WatchPreset } from "@/config/follow";
import type { Suggestion } from "@/lib/catalogue";
import { syncPushFollow } from "@/lib/push-follow";
import type { GameId } from "@/lib/types";
import { Tick } from "./FollowPicker";
import { LogoImage } from "./ui";
import "@/styles/follow.css";

/** Le début de la liste ; la suite s'ouvre d'un clic. */
const FIRST = 18;
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
/** Les quatre onglets tiennent sur un téléphone. */
const TAB: Record<GameId, string> = { rocketleague: "Rocket League", counterstrike: "CS2", callofduty: "CDL", valorant: "Valorant" };
const keyOf = (game: GameId, page: string) => `${game}:${page}`;

type Pick = Suggestion & { game: GameId };

/** Ajouter des équipes : on coche dans la liste du jeu, on cherche les autres, une seule validation pour toutes. */
export function TeamPicker({ suggestions, count, saved }: { suggestions: Record<GameId, Suggestion[]>; count: number; /** « jeu:page » des équipes déjà enregistrées. */ saved: string[] }) {
  const [game, setGame] = useState<GameId>("rocketleague");
  const [query, setQuery] = useState("");
  const [more, setMore] = useState(false);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [found, setFound] = useState<Partial<Record<GameId, Suggestion[]>>>({});
  const [watch, setWatch] = useState<Partial<Record<GameId, WatchPreset>>>({});
  const [note, setNote] = useState<{ text?: string; good?: string }>();
  const [searching, startSearch] = useTransition();
  const [adding, startAdd] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const text = query.trim();
  const isSaved = (page: string) => saved.includes(keyOf(game, page));
  const picked = (page: string) => picks.some((p) => p.game === game && p.page === page);
  const room = MAX_TEAMS - count - picks.length;

  const shown = useMemo(() => {
    const q = plain(text);
    const own = suggestions[game].filter((s) => !q || plain(`${s.name} ${s.page} ${s.region ?? ""}`).includes(q));
    const extra = (found[game] ?? []).filter((s) => (!q || plain(s.page).includes(q) || picks.some((p) => p.page === s.page)) && !own.some((o) => o.page === s.page));
    return [...extra, ...own];
  }, [suggestions, found, game, text, picks]);
  const visible = more || text ? shown : shown.slice(0, FIRST);
  const already = text.length < 2 ? [] : saved.filter((k) => k.startsWith(`${game}:`)).map((k) => k.slice(game.length + 1)).filter((page) => plain(page).includes(plain(text)));

  const toggle = (s: Suggestion) => {
    setNote(undefined);
    if (picked(s.page)) setPicks(picks.filter((p) => !(p.game === game && p.page === s.page)));
    else if (room > 0) setPicks([...picks, { ...s, game }]);
    else setNote({ text: `${MAX_TEAMS} équipes au plus : retires-en une avant d'en ajouter.` });
  };

  const search = () =>
    startSearch(async () => {
      const r = await searchTeams(game, text).catch(() => ({ pages: [] as string[], error: "La recherche n'a pas abouti : réessaie." }));
      if (r.error) return setNote({ text: r.error });
      const fresh = r.pages.filter((p) => !isSaved(p)).map((page) => ({ page, name: page }));
      setFound((f) => ({ ...f, [game]: [...fresh, ...(f[game] ?? []).filter((s) => !fresh.some((x) => x.page === s.page))] }));
      // Une seule réponse, ou le nom exact : c'est elle qu'on cherchait.
      const hit = fresh.length === 1 ? fresh[0] : fresh.find((s) => plain(s.page) === plain(text));
      if (hit && !picked(hit.page) && room > 0) setPicks((p) => [...p, { ...(suggestions[game].find((s) => s.page === hit.page) ?? hit), game }]);
      const known = r.pages.filter(isSaved);
      setNote(
        fresh.length
          ? { good: hit ? `${hit.page} : trouvée et cochée.` : `${fresh.length} équipes trouvées : coche la bonne.` }
          : { text: known.length ? `${known.join(", ")} : déjà enregistrée.` : `Aucune équipe ne commence par « ${text} » sur le wiki ${GAMES[game].label}.` },
      );
      // Le nom trouvé peut différer du texte saisi (« dig » → « Dignitas ») : sans filtre, la réponse reste en tête.
      if (fresh.some((s) => !plain(s.page).includes(plain(text)))) setQuery("");
    });

  const add = () =>
    startAdd(async () => {
      const r = await addTeams(picks.map((p) => ({ game: p.game, page: p.page, watch: watch[p.game] ?? "auto" }))).catch((): AddOutcome => ({ trouble: "L'ajout n'a pas abouti : réessaie.", added: [] }));
      setNote({ good: r.message, text: r.trouble });
      // Une équipe remise après avoir été décochée notifie de nouveau.
      if (r.message) await syncPushFollow().catch(() => undefined);
      setPicks((all) => all.filter((p) => !r.added.includes(keyOf(p.game, p.page))));
      if (r.message && !r.trouble) setQuery("");
    });

  return (
    <div className="picker panel" data-game={game}>
      <div className="picker-games" role="tablist" aria-label="Jeu">
        {GAME_IDS.map((g) => {
          const n = picks.filter((p) => p.game === g).length;
          return (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={g === game}
              data-game={g}
              title={GAMES[g].label}
              className="picker-game"
              onClick={() => {
                setGame(g);
                setMore(false);
                setNote(undefined);
              }}
            >
              {TAB[g]}
              {n > 0 && <span className="picker-badge">{n}</span>}
            </button>
          );
        })}
      </div>

      <form
        className="picker-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.length >= 2 && !searching) search();
        }}
      >
        <input
          ref={input}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setNote(undefined);
          }}
          placeholder="Nom de l'équipe"
          aria-label={`Chercher une équipe de ${GAMES[game].label}`}
          enterKeyHint="search"
          maxLength={80}
          className="field min-w-0 flex-1"
        />
        <button type="submit" className="btn-line" disabled={text.length < 2 || searching}>
          {searching ? "Recherche…" : "Chercher"}
          {!searching && <span className="hidden sm:inline"> sur Liquipedia</span>}
        </button>
      </form>

      <div className="follow-grid" role="group" aria-label={`Équipes de ${GAMES[game].label}`}>
        {visible.map((s) => (
          <button key={s.page} type="button" role="checkbox" aria-checked={picked(s.page)} className="team-tile" onClick={() => toggle(s)}>
            <LogoImage team={{ name: s.name, logo: s.logo }} size={30} />
            <span className="min-w-0 flex-1 text-left">
              <b className="team-tile-name">{s.name}</b>
              {s.region && <span className="block truncate text-xs">{s.region}</span>}
            </span>
            <Tick />
          </button>
        ))}
        {already.map((page) => (
          <div key={page} className="team-tile team-tile-saved">
            <span className="min-w-0 flex-1 text-left">
              <b className="team-tile-name">{page}</b>
              <span className="block truncate text-xs">déjà enregistrée</span>
            </span>
          </div>
        ))}
        {text.length >= 2 && !shown.length && !already.length && (
          <button type="button" role="checkbox" aria-checked={picked(text)} className="team-tile team-tile-raw" onClick={() => toggle({ page: text, name: text })}>
            <span className="min-w-0 flex-1 text-left">
              <b className="block truncate text-sm">« {text} »</b>
              <span className="block truncate text-xs">titre de page, vérifié à l&apos;ajout</span>
            </span>
            <Tick />
          </button>
        )}
      </div>
      {!text && shown.length > FIRST && (
        <button type="button" className="btn-line justify-self-start" onClick={() => setMore(!more)}>
          {more ? "Réduire la liste" : `Voir les ${shown.length} équipes`}
        </button>
      )}

      <label className="picker-watch">
        <span>Compétitions à surveiller en {GAMES[game].label}</span>
        <select value={watch[game] ?? "auto"} onChange={(e) => setWatch({ ...watch, [game]: e.target.value === "auto" ? undefined : (e.target.value as WatchPreset) })} className="field min-w-0">
          <option value="auto">Automatique, selon l&apos;équipe</option>
          {presetsFor(game).map((p) => (
            <option key={p} value={p}>
              {WATCH_PRESETS[p].label}
            </option>
          ))}
        </select>
      </label>

      <div className="picker-cart" data-empty={picks.length ? undefined : ""}>
        {picks.length > 0 && (
          <ul className="picker-chosen" aria-label="Équipes à ajouter">
            {picks.map((p) => (
              <li key={keyOf(p.game, p.page)} data-game={p.game}>
                <button type="button" className="picker-chip" onClick={() => setPicks(picks.filter((x) => x !== p))} aria-label={`Ne plus ajouter ${p.name}`}>
                  <LogoImage team={{ name: p.name, logo: p.logo }} size={18} />
                  <span className="truncate">{p.name}</span>
                  <span aria-hidden className="text-faint">×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="picker-foot">
          <span className="text-xs text-dim">
            {count + picks.length} équipe{count + picks.length > 1 ? "s" : ""} sur {MAX_TEAMS}
          </span>
          <button type="button" className="btn-main" disabled={!picks.length || adding} onClick={add}>
            {adding ? "Ajout…" : picks.length > 1 ? `Ajouter ces ${picks.length} équipes` : picks.length ? "Ajouter cette équipe" : "Coche une équipe"}
          </button>
        </div>
        <div role="status" className="space-y-1 text-sm" hidden={!note}>
          {note?.good && <p className="text-win">{note.good}</p>}
          {note?.text && <p className="text-loss">{note.text}</p>}
        </div>
      </div>
    </div>
  );
}
