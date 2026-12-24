/**
 * Après chaque passe de la synchro régulière (toutes les 5 minutes) : les événements nouveaux
 * partent vers chaque appareil abonné qui les a choisis, puis sont notés au journal.
 */
import { teamsOf } from "../derive";
import { selected } from "../follow-view";
import { storedPredictions } from "../prediction-store";
import type { Snapshot } from "../types";
import { pruneSent, type PushEvent, pushEvents } from "./events";
import { pushReady, sendPush } from "./send";
import { DEFAULT_PREFS, loadSent, loadSubs, type PushSub, saveSent, saveSubs } from "./store";

/** Cet appareil veut-il cet événement ? Le type est choisi dans Notifications, l'équipe dans « Mon suivi ». */
export function wants(sub: Pick<PushSub, "prefs" | "off">, e: Pick<PushEvent, "kind" | "teamId" | "rivalId">, teams: { id: string }[]): boolean {
  // Un abonnement d'avant l'ajout d'un type de notification n'en dit rien : la valeur par défaut s'applique.
  if (!{ ...DEFAULT_PREFS, ...sub.prefs }[e.kind]) return false;
  return selected(teams, sub.off ?? []).some((t) => t.id === e.teamId || t.id === e.rivalId);
}

export async function notifyFromSnapshot(snap: Snapshot, now = Date.now() / 1000): Promise<string> {
  if (!pushReady()) return "pas de clé VAPID";
  // Pronos illisibles (base en panne) : on se tait sur eux, plutôt que de réclamer un prono déjà fait.
  const [subs, journal, picks] = await Promise.all([loadSubs(), loadSent(), storedPredictions().catch(() => undefined)]);
  const events = pushEvents(snap, now, journal, picks);
  const at = new Date(now * 1000).toISOString();
  const sent = pruneSent(journal, now);
  // La toute première fois, on note sans rien envoyer : pas de rafale de vieux résultats.
  const first = !journal.__init;
  sent.__init = { at };
  let delivered = 0;
  let removed = 0;
  const teams = teamsOf(snap);
  if (!first) {
    for (const e of events) {
      for (const [id, sub] of Object.entries(subs)) {
        if (!wants(sub, e, teams)) continue;
        const outcome = await sendPush(sub, e.payload);
        if (outcome === "sent") delivered++;
        if (outcome === "gone") {
          delete subs[id];
          removed++;
        }
      }
    }
  }
  for (const e of events) sent[e.key] = { at, value: e.value };
  if (events.length || first) await saveSent(sent);
  if (removed) await saveSubs(subs);
  return first ? `journal amorcé (${events.length} événements notés)` : `${events.length} événements, ${delivered} notifications${removed ? `, ${removed} abonnements oubliés` : ""}`;
}
