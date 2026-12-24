"use client";

import { useState, useTransition } from "react";
import { deleteGroup, saveGroup } from "@/app/actions";
import { GAME_IDS, GAMES } from "@/config/follow";
import { activeGroup, GROUP_NAME_MAX, MAX_GROUPS, membersOf, offFor, selected, type TeamGroup } from "@/lib/follow-view";
import type { GameId } from "@/lib/types";
import { cn, LogoImage } from "./ui";
import { useFollow } from "./useFollow";
import "@/styles/follow.css";

export interface FollowTeam {
  id: string;
  name: string;
  game: GameId;
  logo?: string;
  /** Ajoutée depuis la dernière synchro : ses matchs ne sont pas encore là. */
  pending?: boolean;
}

/** « Mon suivi » : les équipes que cet appareil affiche, et ses groupes. Sans code : le choix ne regarde que lui. */
export function FollowPicker({ teams, off: saved, groups }: { teams: FollowTeam[]; off: string[]; groups: TeamGroup[] }) {
  const { off, change, failed } = useFollow(saved);
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [busy, start] = useTransition();
  const on = selected(teams, off);
  const isOn = (id: string) => on.some((t) => t.id === id);
  const active = activeGroup(groups, teams, off);
  const all = on.length === teams.length;
  const only = (ids: string[]) => change(offFor(teams, ids));
  const toggle = (id: string) => only(isOn(id) ? on.filter((t) => t.id !== id).map((t) => t.id) : [...on.map((t) => t.id), id]);

  const save = () =>
    start(async () => {
      const r = await saveGroup(name, on.map((t) => t.id)).catch(() => ({ error: "Le groupe n'a pas pu être enregistré : réessaie." }));
      setError(r.error);
      if (!r.error) setName("");
    });

  return (
    <div className="follow panel">
      <div className="follow-head">
        <p className="follow-count" aria-live="polite">
          <b className="score">{on.length}</b>
          <span>
            {all ? (teams.length > 1 ? "équipes, toutes suivies ici" : "équipe suivie ici") : `sur ${teams.length} suivie${on.length > 1 ? "s" : ""} ici`}
          </span>
        </p>
        {!all && (
          <button type="button" className="follow-all" onClick={() => change([])}>
            Suivre les {teams.length}
          </button>
        )}
      </div>

      <div className="follow-games">
      {GAME_IDS.filter((g) => teams.some((t) => t.game === g)).map((g) => {
        const ours = teams.filter((t) => t.game === g);
        const checked = ours.filter((t) => isOn(t.id));
        const rest = on.filter((t) => t.game !== g).map((t) => t.id);
        const full = checked.length === ours.length;
        return (
          <fieldset key={g} data-game={g} className="follow-game" style={{ "--n": Math.min(ours.length, 4) } as React.CSSProperties}>
            <legend className="follow-game-name">
              {GAMES[g].label}
              {ours.length > 1 && (
                <button
                  type="button"
                  className="follow-game-all"
                  disabled={full && !rest.length}
                  onClick={() => only(full ? rest : [...rest, ...ours.map((t) => t.id)])}
                  aria-label={`${full ? "Décocher" : "Cocher"} toutes les équipes de ${GAMES[g].label}`}
                >
                  {full ? "Tout décocher" : "Tout cocher"}
                </button>
              )}
            </legend>
            <div className="follow-grid">
              {ours.map((t) => {
                const mine = isOn(t.id);
                const last = mine && on.length === 1;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="checkbox"
                    aria-checked={mine}
                    aria-disabled={last || undefined}
                    title={last ? "Garde au moins une équipe" : undefined}
                    className="team-tile"
                    onClick={() => !last && toggle(t.id)}
                  >
                    <LogoImage team={{ name: t.name, logo: t.logo }} size={30} />
                    <span className="min-w-0 flex-1 text-left">
                      <b className="team-tile-name">{t.name}</b>
                      {(t.pending || last) && <span className="block truncate text-xs">{last ? "la dernière cochée" : "matchs en route"}</span>}
                    </span>
                    <Tick />
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      </div>

      {teams.length > 1 && (
        <div className="follow-groups">
          <h3 className="follow-game-name">Mes groupes</h3>
          {groups.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {groups.map((g) => {
                const members = membersOf(g, teams);
                return (
                  <li key={g.name} className="group-chip" data-on={active?.name === g.name ? "" : undefined}>
                    <button type="button" className="group-chip-use" disabled={!members.length} aria-pressed={active?.name === g.name} onClick={() => change(offFor(teams, members), members)}>
                      {g.name} <span className="group-chip-count">{members.length}</span>
                    </button>
                    <button type="button" className="group-chip-del" disabled={busy} aria-label={`Supprimer le groupe ${g.name}`} title="Supprimer ce groupe" onClick={() => start(() => deleteGroup(g.name))}>
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-dim">Une sélection qui a un nom se rappelle d&apos;un clic, ici ou en haut de l&apos;accueil.</p>
          )}
          {all && groups.length < MAX_GROUPS && <p className="text-sm text-dim">Pour créer un groupe, décoche les équipes qui n&apos;en sont pas.</p>}
          {!all && !active && (
            <form
              className="group-new"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <label htmlFor="nom-du-groupe">Nommer cette sélection</label>
              <input
                id="nom-du-groupe"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={GROUP_NAME_MAX}
                placeholder="ex. Soirée CS2"
                className="field min-w-0"
              />
              <button type="submit" className="btn-main" disabled={busy || !name.trim()}>
                Enregistrer {on.length > 1 ? `ces ${on.length} équipes` : "cette équipe"}
              </button>
              {groups.length >= MAX_GROUPS && <span className="text-xs text-dim">{MAX_GROUPS} groupes au plus</span>}
            </form>
          )}
        </div>
      )}
      {(error || failed) && <p className="text-sm text-loss" role="alert">{error ?? "Le choix n'a pas été enregistré : vérifie ta connexion, puis réessaie."}</p>}
    </div>
  );
}

/** La case cochée, commune aux équipes suivies et aux équipes à ajouter. */
export function Tick({ className }: { className?: string }) {
  return (
    <span className={cn("team-tick", className)} aria-hidden>
      <svg viewBox="0 0 16 16">
        <path d="m3.5 8.4 3 3 6-6.6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
