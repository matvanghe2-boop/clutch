/**
 * Les chaînes YouTube qui diffusent nos compétitions, sous le nom que Liquipedia leur donne. Le lecteur intégré
 * réclame l'identifiant de la chaîne : relevé sur la page de chacune le 2026-12-24. Pour en ajouter une, ouvrir sa page
 * YouTube et y chercher « externalId ».
 */
export const YOUTUBE_CHANNELS: Record<string, { id: string; name: string } | undefined> = {
  BLAST_Premier: { id: "UC9k--dE_UE0Faxzgb_DDkYQ", name: "BLAST Premier" },
  "codleague/live": { id: "UCbLIqv9Puhyp9_ZjVtfOy7w", name: "Call of Duty League" },
  francetvslash: { id: "UCguxKRCUwOq97ouGaBMtrQQ", name: "slash" },
};
