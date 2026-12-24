"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setChannel } from "@/app/actions";

/** La chaîne à mettre en tête partout, choisie une fois pour cet appareil. Une seule liste : le lecteur a déjà son étoile. */
export function ChannelPicker({ channels, favorite }: { channels: { key: string; name: string; platform: string }[]; favorite?: string }) {
  const [shown, show] = useOptimistic(favorite);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const pick = (key: string) =>
    start(async () => {
      show(key || undefined);
      await setChannel(key || undefined).then(
        () => setFailed(false),
        () => setFailed(true),
      );
    });
  return (
    <div className="space-y-2">
      <select className="field w-full sm:w-80" aria-label="Ma chaîne préférée" aria-busy={pending} value={shown ?? ""} onChange={(e) => pick(e.target.value)}>
        <option value="">Aucune</option>
        {channels.map((c) => (
          <option key={c.key} value={c.key}>
            {c.name} ({c.platform})
          </option>
        ))}
      </select>
      {failed && (
        <p className="text-sm text-loss" role="alert">
          Le choix n&apos;a pas été enregistré : vérifie ta connexion, puis réessaie.
        </p>
      )}
    </div>
  );
}
