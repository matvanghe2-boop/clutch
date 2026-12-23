"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setFollow } from "@/app/actions";
import { syncPushFollow } from "@/lib/push-follow";

/**
 * Les équipes décochées sur cet appareil. L'affichage change au clic, le serveur suit. Chaque envoi porte
 * toute la sélection : si deux clics se suivent, le dernier gagne.
 */
export function useFollow(off: string[]) {
  const [shown, show] = useOptimistic(off);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  /** `only` : ne garder que ce groupe, y compris face à une équipe ajoutée depuis l'ouverture de la page. */
  const change = (next: string[], only?: string[]) =>
    start(async () => {
      show(next);
      try {
        await setFollow(next, only);
        setFailed(false);
        // Une panne ici n'annule pas le choix : l'ouverture des réglages rattrapera les notifications.
        await syncPushFollow().catch(() => undefined);
      } catch {
        setFailed(true);
      }
    });
  return { off: shown, change, pending, failed };
}
