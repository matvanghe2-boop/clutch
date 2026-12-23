import { teamsOf } from "@/lib/derive";
import { selected } from "@/lib/follow-view";
import { loadSnapshot } from "@/lib/load-snapshot";
import { readGroups, readOff, registeredTeams } from "@/lib/load-view";
import { GroupPills } from "./GroupPills";

/** En haut d'une page qui liste des matchs : quelles équipes cet appareil montre, et ses groupes. Rien si tout est suivi. */
export async function FollowBar() {
  const [off, groups] = await Promise.all([readOff(), readGroups()]);
  if (!off.length && !groups.length) return null;
  const [teams, snap] = await Promise.all([registeredTeams(), loadSnapshot()]);
  const read = new Set(teamsOf(snap).map((t) => t.id));
  // Une équipe tout juste ajoutée n'a pas encore de matchs : sans ce mot, la page dirait seulement « aucun match ».
  const waiting = selected(teams, off).filter((t) => !read.has(t.id)).length;
  return (
    <>
      <GroupPills teams={teams.map((t) => ({ id: t.id }))} off={off} groups={groups} />
      {waiting > 0 && (
        <p className="mb-4 text-sm text-dim">
          {waiting > 1 ? `${waiting} équipes viennent d'être ajoutées : leurs matchs arrivent` : "Une équipe vient d'être ajoutée : ses matchs arrivent"} à la prochaine synchronisation.
        </p>
      )}
    </>
  );
}
