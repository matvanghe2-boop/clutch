/** Plus courte, ce n'est pas une absence : on vient de quitter l'appli un instant. */
export const AWAY_MIN_S = 20 * 60;

/**
 * Trie la carte « Ce qui a changé » d'après l'heure de la dernière visite, un cookie de ce navigateur. La page est
 * la même pour tout le monde (lib/common-page.ts) : elle porte les derniers changements, cachés et datés, et
 * c'est ici qu'on montre ceux qu'on n'a pas vus.
 *
 * Cette fonction part aussi dans la page sous forme de texte, pour agir avant le premier affichage (rien ne
 * saute à l'écran) : elle ne doit donc rien emprunter au reste du fichier.
 */
export function showSince(cookie: string, awayMin: number, timeZone: string): void {
  const card = document.querySelector<HTMLElement>("[data-since]");
  if (!card) return;
  const found = new RegExp("(?:^|; )" + cookie + "=(\\d+)").exec(document.cookie);
  const since = found ? Number(found[1]) : 0;
  const now = Date.now() / 1000;
  const away = since > 0 && now - since >= awayMin;
  const count: Record<string, number> = {};
  let shown = 0;
  card.querySelectorAll<HTMLElement>("[data-at]").forEach((row) => {
    const fresh = away && Number(row.dataset.at) > since;
    row.hidden = !fresh;
    if (!fresh) return;
    shown++;
    for (const k of [row.dataset.kind, row.dataset.result]) if (k) count[k] = (count[k] ?? 0) + 1;
  });
  // Au téléphone, les premiers suffisent : le reste attend un appui (styles/since.css). Une seule ligne de plus
  // se montre : le bouton prendrait sa place.
  let rest = 0;
  card.querySelectorAll<HTMLElement>("ul").forEach((list) => {
    const rows = list.querySelectorAll<HTMLElement>("[data-at]:not([hidden])");
    list.hidden = !rows.length;
    const max = Number(list.dataset.max);
    rows.forEach((row, i) => {
      const extra = rows.length > max + 1 && i >= max;
      row.toggleAttribute("data-rest", extra);
      if (extra) rest++;
    });
  });
  const more = card.querySelector<HTMLElement>("[data-since-more]");
  if (more) {
    more.hidden = !rest;
    more.textContent = "Voir " + rest + " de plus";
  }
  card.hidden = !shown;
  if (!shown) return;

  const format = (o: Intl.DateTimeFormatOptions, ts: number) => new Intl.DateTimeFormat("fr-FR", { timeZone, ...o }).format(new Date(ts * 1000));
  const day = (ts: number) => format({ year: "numeric", month: "2-digit", day: "2-digit" }, ts);
  const clock = format({ hour: "2-digit", minute: "2-digit" }, since);
  const today = day(since) === day(now);
  const when = today
    ? clock
    : day(since) === day(now - 86400)
      ? "hier"
      : now - since < 6 * 86400
        ? format({ weekday: "long" }, since)
        : "le " + format({ day: "numeric", month: "long" }, since);
  const title = card.querySelector("[data-since-title]");
  if (title) title.textContent = "Ce qui a changé depuis " + when;
  const parts = (
    [
      ["result", "match", "matchs"],
      ["win", "victoire", "victoires"],
      ["loss", "défaite", "défaites"],
      ["moved", "heure changée", "heures changées"],
      ["opponent", "adversaire connu", "adversaires connus"],
      ["news", "nouvelle d'équipe", "nouvelles d'équipe"],
    ] as const
  )
    .filter(([k]) => count[k])
    .map(([k, one, many]) => count[k] + " " + (count[k] > 1 ? many : one));
  const text = card.querySelector("[data-since-text]");
  if (text) text.textContent = today ? "" : "Dernière visite à " + clock;
  const sum = card.querySelector("[data-since-count]");
  if (sum) sum.textContent = (today ? "" : " · ") + parts.join(" · ");
}
