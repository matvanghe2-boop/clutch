"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { predictScore } from "@/app/actions";
import type { GameId } from "@/lib/types";
import { cn, LogoImage } from "./ui";
import "@/styles/picker.css";

export interface BoardSide {
  name: string;
  short: string;
  logo?: string;
  /** Couleur principale de l'équipe : elle teinte sa moitié du bandeau. */
  color?: string;
}

export interface BoardLine {
  id: string;
  game: GameId;
  us: BoardSide;
  them: BoardSide;
  /** « Demain · 20:15 », « Ven. 9 janv. · heure à venir ». */
  when: string;
  tournament?: string;
  /** « Bo5 » ; absent quand Liquipedia ne le donne pas encore. */
  format?: string;
  /** Scores possibles, côté mon équipe puis adversaire. */
  scores: [number, number][];
}

const MESSAGES: Record<string, string> = {
  verrouille: "Déverrouille d'abord les réglages avec ton code.",
  commence: "Trop tard : le match a commencé.",
  invalide: "Ce score n'est pas possible dans ce format.",
  introuvable: "Ce match n'est plus connu du site.",
};

/**
 * Le plateau des pronostics : un bandeau par match, comme à l'antenne. Chaque équipe a sa moitié, à ses
 * couleurs ; les scores qui la donnent gagnante sont sous son nom, le nul au centre. Le score choisi
 * s'affiche dans la case du milieu, « Valider » l'enregistre (même action que la feuille de match).
 */
export function PronoBoard({ lines }: { lines: BoardLine[] }) {
  const router = useRouter();
  const [saved, setSaved] = useState<Record<string, [number, number]>>({});
  const count = Object.keys(saved).length;

  // Tout est pronostiqué : la page se met à jour (bilan, historique, pastille du menu).
  useEffect(() => {
    if (count && count >= lines.length) {
      const t = setTimeout(() => router.refresh(), 1600);
      return () => clearTimeout(t);
    }
  }, [count, lines.length, router]);

  if (!lines.length) return null;
  return (
    <div className="space-y-3">
      {lines.map((line, i) => (
        <Band key={line.id} line={line} order={i} saved={saved[line.id]} onSaved={(s) => setSaved((all) => ({ ...all, [line.id]: s }))} />
      ))}
    </div>
  );
}

function Band({ line, order, saved, onSaved }: { line: BoardLine; order: number; saved?: [number, number]; onSaved: (s: [number, number]) => void }) {
  const [score, setScore] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = score ?? saved;
  const same = Boolean(saved && score && saved[0] === score[0] && saved[1] === score[1]);

  const submit = async () => {
    if (!score || busy) return;
    setBusy(true);
    setProblem(null);
    const form = new FormData();
    form.set("id", line.id);
    form.set("score", `${score[0]}-${score[1]}`);
    const result = await predictScore({}, form).catch(() => ({ status: "erreur" }));
    setBusy(false);
    if (result.status === "enregistre") onSaved(score);
    else setProblem(MESSAGES[result.status ?? ""] ?? "Le pronostic n'est pas passé, réessaie.");
  };

  const chip = ([a, b]: [number, number]) => {
    const picked = shown?.[0] === a && shown?.[1] === b;
    return (
      <button
        key={`${a}-${b}`}
        type="button"
        onClick={() => {
          setScore([a, b]);
          setProblem(null);
        }}
        aria-pressed={picked}
        title={a > b ? `Victoire de ${line.us.name}` : a < b ? `Victoire de ${line.them.name}` : "Match nul"}
        className={cn("board-chip", a > b ? "board-chip-a" : a < b ? "board-chip-b" : "", picked && "is-picked")}
      >
        {a}–{b}
      </button>
    );
  };

  const ours = line.scores.filter(([a, b]) => a > b);
  const draws = line.scores.filter(([a, b]) => a === b);
  const theirs = line.scores.filter(([a, b]) => a < b);

  return (
    <article
      data-game={line.game}
      className={cn("board-line", saved && "is-saved")}
      style={{ "--a": line.us.color, "--b": line.them.color, "--i": order } as React.CSSProperties}
    >
      {saved && (
        // La clé change à chaque enregistrement : le tampon se rejoue.
        <span key={`${saved[0]}-${saved[1]}`} className="prono-stamp display" aria-live="polite">
          Validé
        </span>
      )}
      <div className="board-meta">
        <span>{line.when}</span>
        {line.format && <span className="board-format">{line.format}</span>}
        {line.tournament && <span className="truncate">{line.tournament}</span>}
      </div>

      <div className="board-face">
        <div className="board-team">
          <LogoImage team={line.us} size={44} className="board-logo" />
          <span className="display board-name">
            <span className="hidden sm:inline">{line.us.name}</span>
            <span className="sm:hidden">{line.us.short}</span>
          </span>
        </div>
        <div className="board-score" aria-label={shown ? `${line.us.name} ${shown[0]}, ${line.them.name} ${shown[1]}` : "Score à choisir"}>
          <span className="score">{shown ? shown[0] : "?"}</span>
          <span className="board-dash">–</span>
          <span className="score">{shown ? shown[1] : "?"}</span>
        </div>
        <div className="board-team board-team-b">
          <span className="display board-name">
            <span className="hidden sm:inline">{line.them.name}</span>
            <span className="sm:hidden">{line.them.short}</span>
          </span>
          <LogoImage team={line.them} size={44} className="board-logo" />
        </div>
      </div>

      <div className="board-picks">
        <div className="board-picks-a">{ours.map(chip)}</div>
        <div className="board-picks-mid">
          {draws.map(chip)}
          <button type="button" onClick={submit} disabled={!score || busy || same} className="board-go">
            {busy ? "…" : same || (saved && !score) ? "Enregistré" : "Valider"}
          </button>
        </div>
        <div className="board-picks-b">{theirs.map(chip)}</div>
      </div>
      {problem && <p className="board-problem">{problem}</p>}
    </article>
  );
}
