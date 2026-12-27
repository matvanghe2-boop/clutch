"use client";

import { useEffect, useLayoutEffect, useOptimistic, useState, useTransition } from "react";
import { setChannel } from "@/app/actions";
import { closePip, onPipChange, openPip, type PipSide, pipMatch, pipSupported } from "@/lib/pip";
import type { Player } from "@/lib/streams";
import "@/styles/player.css";

export interface Scoreboard {
  id: string;
  us: PipSide;
  them: PipSide;
  score: string;
  live: boolean;
}

/**
 * Le stream dans la page, avec un onglet par chaîne quand il y en a plusieurs (langues, plateformes).
 * Sur Chrome et Edge (ordinateur), « Fenêtre flottante » le sort de la page : il reste au premier
 * plan pendant qu'on fait autre chose, avec le score du match.
 *
 * L'étoile fait de la chaîne lue la préférée de cet appareil : elle s'ouvrira la première, ici et partout.
 * `waits` : rien ne se charge avant l'appui sur « Lancer » (plusieurs matchs à la fois sur « Ce soir »).
 */
export function StreamPlayer({ streams, board, waits, favorite }: { streams: Player[]; board?: Scoreboard; waits?: boolean; favorite?: string }) {
  // La chaîne choisie, pas sa place : l'ordre change quand on met une étoile.
  const [chosen, setChosen] = useState<string>();
  const [started, setStarted] = useState(!waits);
  const [starred, showStar] = useOptimistic(favorite);
  const [, start] = useTransition();
  const [floating, setFloating] = useState(false);
  const [canFloat, setCanFloat] = useState(false);
  // Next garde cachée la page qu'on quitte : le lecteur y continuerait, avec le son.
  const [left, setLeft] = useState(false);
  useLayoutEffect(() => {
    setLeft(false);
    return () => setLeft(true);
  }, []);
  const stream = streams.find((s) => s.channel === chosen) ?? streams[0];
  const mine = starred === stream.channel;
  const star = () => {
    // Le lecteur en cours ne bouge pas : seule la prochaine ouverture change.
    setChosen(stream.channel);
    start(async () => {
      showStar(mine ? undefined : stream.channel);
      await setChannel(mine ? undefined : stream.channel).catch(() => undefined);
    });
  };

  useEffect(() => {
    setCanFloat(pipSupported());
    const sync = () => setFloating(Boolean(board && pipMatch() === board.id));
    sync();
    return onPipChange(sync);
  }, [board]);

  const float = async () => {
    if (!board) return;
    if (floating) return closePip();
    await openPip({ id: board.id, src: stream.src, label: stream.label, us: board.us, them: board.them, score: board.score, live: board.live }).catch(() => false);
  };

  return (
    <div className="overflow-hidden panel">
      {streams.length > 1 && (
        <div className="scrollbar-thin flex gap-1 overflow-x-auto border-b border-line p-1.5" role="tablist">
          {streams.map((s) => (
            <button
              key={s.src}
              role="tab"
              aria-selected={s === stream}
              onClick={() => {
                setChosen(s.channel);
                setStarted(true);
              }}
              className={
                s === stream
                  ? "shrink-0 rounded-md bg-panel-2 px-3 py-1.5 text-xs font-medium text-ink"
                  : "shrink-0 rounded-md px-3 py-1.5 text-xs text-dim hover:text-ink"
              }
            >
              {starred === s.channel && <span className="text-cs">★ </span>}
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="relative aspect-video bg-black">
        {floating ? (
          <div className="pip-placeholder">
            <svg viewBox="0 0 24 24" aria-hidden>
              <rect x="2.5" y="4" width="19" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <rect x="11.5" y="10.5" width="8" height="5.5" rx="1" fill="currentColor" />
            </svg>
            <p>Le stream est dans la fenêtre flottante.</p>
            <button type="button" onClick={() => closePip()} className="pip-back">
              Le ramener ici
            </button>
          </div>
        ) : !started ? (
          <button type="button" className="player-wait" onClick={() => setStarted(true)}>
            <span className="player-wait-icon">
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M8 5v14l11-7L8 5Z" fill="currentColor" />
              </svg>
            </span>
            <b className="display text-xl sm:text-2xl">Lancer</b>
            <span className="text-xs text-dim">{stream.label} · son coupé</span>
          </button>
        ) : left ? null : (
          <iframe
            key={stream.src}
            src={stream.src}
            title={`Stream ${stream.label}`}
            className="absolute inset-0 size-full"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            // YouTube refuse de lire (« erreur 153 ») si la page qui l'intègre ne se nomme pas.
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 px-3 py-2 text-xs">
        {streams.length > 1 && (
          <button type="button" onClick={star} className="player-star" aria-pressed={mine} title={mine ? "Ne plus la mettre en tête" : "La mettre en tête partout, sur cet appareil"}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8L12 3.6Z" fill={mine ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
            {mine ? "Ma chaîne préférée" : "En faire ma chaîne préférée"}
          </button>
        )}
        {canFloat && board && (
          <button type="button" onClick={float} className="pip-button">
            <svg viewBox="0 0 24 24" aria-hidden>
              <rect x="2.5" y="4" width="19" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <rect x="11.5" y="10.5" width="8" height="5.5" rx="1" fill="currentColor" />
            </svg>
            {floating ? "Fermer la fenêtre flottante" : "Fenêtre flottante"}
          </button>
        )}
        <a href={stream.url} target="_blank" rel="noopener noreferrer" className="text-faint hover:text-dim">
          Ouvrir à part ↗
        </a>
      </div>
    </div>
  );
}
