"use client";

import Link from "next/link";
import { activeGroup, membersOf, offFor, selected, type TeamGroup } from "@/lib/follow-view";
import { cn } from "./ui";
import { useFollow } from "./useFollow";
import "@/styles/groups.css";

/** Sur l'accueil : passer d'un groupe d'équipes à l'autre d'un clic, ou revenir à toutes. */
export function GroupPills({ teams, off: saved, groups }: { teams: { id: string }[]; off: string[]; groups: TeamGroup[] }) {
  const { off, change, pending } = useFollow(saved);
  const on = selected(teams, off);
  const all = on.length === teams.length;
  const active = activeGroup(groups, teams, off);
  const usable = groups.filter((g) => membersOf(g, teams).length);
  if (all && !usable.length) return null;
  return (
    <div className={cn("group-pills", pending && "is-pending")} role="group" aria-label="Équipes affichées">
      <button type="button" className="group-pill" aria-pressed={all} onClick={() => change([])}>
        Toutes
      </button>
      {usable.map((g) => (
        <button key={g.name} type="button" className="group-pill" aria-pressed={active?.name === g.name} onClick={() => change(offFor(teams, g.ids), g.ids)}>
          {g.name}
        </button>
      ))}
      <Link href="/reglages#suivi" className="group-pill group-pill-link" aria-current={!all && !active ? "true" : undefined}>
        {all || active ? "Choisir" : `${on.length} équipe${on.length > 1 ? "s" : ""} sur ${teams.length}`}
      </Link>
    </div>
  );
}
