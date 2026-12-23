import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TEAMS } from "@/config/follow";
import { OFF_COOKIE, parseIds } from "@/lib/follow-view";
import { snapshotOf } from "./helpers";

const jar = new Map<string, string>();
const docs = new Map<string, unknown>();
/** L'instantané de la dernière synchro : il garde une équipe retirée jusqu'à la suivante. */
const snap = snapshotOf(DEFAULT_TEAMS);

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("@/lib/load-snapshot", () => ({ loadSnapshot: async () => snap }));
vi.mock("@/lib/store", () => ({
  hasOnlineStore: () => true,
  hasDatabase: () => true,
  readDoc: async (name: string) => docs.get(name) ?? null,
  writeDoc: async (name: string, value: unknown) => (docs.set(name, value), true),
}));
vi.mock("@/lib/liquipedia/client", () => ({
  resolvePages: async (_: string, titles: string[]) => new Map(titles.map((t) => [t, t])),
  findTeams: async () => [],
  leadSections: async () => new Map(),
}));

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
/** Les équipes que les pages montrent sur cet appareil. */
const seen = async () => (await (await import("@/lib/load-view")).loadView()).followed?.map((t) => t.id);
/** Passe sur un autre navigateur, puis revient au premier. */
const elsewhere = async (run: () => Promise<unknown>) => {
  const mine = [...jar];
  jar.clear();
  await (await import("@/app/actions")).unlock(form({ pin: "test" }));
  await run();
  jar.clear();
  for (const [k, v] of mine) jar.set(k, v);
};

describe("Mon suivi et la liste des équipes", () => {
  beforeEach(async () => {
    jar.clear();
    docs.clear();
    process.env.CLUTCH_ADMIN_PIN = "test";
    await (await import("@/app/actions")).unlock(form({ pin: "test" }));
  });

  it("une équipe retirée du site ne revient pas par « Mon suivi », et arrive cochée si on la remet, même depuis un autre appareil", async () => {
    const { addTeams, removeTeam, setFollow } = await import("@/app/actions");
    const { currentTeams } = await import("@/lib/admin");
    const [first, gone, last] = DEFAULT_TEAMS;
    const put = () => addTeams([{ game: gone.game, page: gone.page, watch: "auto" }]);
    await setFollow([first.id]);
    await removeTeam(form({ id: gone.id }));
    expect(await seen()).toEqual([last.id]); // l'instantané la contient encore
    await elsewhere(put);
    const { id } = (await currentTeams()).at(-1)!;
    await elsewhere(() => removeTeam(form({ id })));
    await elsewhere(put);
    expect((await currentTeams()).at(-1)!.id).toBe(id);
    expect(parseIds(jar.get(OFF_COOKIE))).toEqual([first.id]);
  });

  it("ne cocher qu'une équipe tout juste ajoutée ne remontre pas les autres", async () => {
    const { addTeams, setFollow } = await import("@/app/actions");
    await addTeams([{ game: "valorant", page: "Fnatic", watch: "auto" }]);
    await setFollow(DEFAULT_TEAMS.map((t) => t.id));
    expect(await seen()).toEqual([]);
  });

  it("modifier la liste demande le code, choisir ce qu'on suit non", async () => {
    const { addTeams, searchTeams, setFollow } = await import("@/app/actions");
    jar.clear();
    expect((await addTeams([{ game: "valorant", page: "Fnatic", watch: "auto" }])).trouble).toMatch(/code/);
    expect((await searchTeams("valorant", "fnatic")).error).toMatch(/code/);
    await setFollow([DEFAULT_TEAMS[0].id]);
    expect(await seen()).toEqual(DEFAULT_TEAMS.slice(1).map((t) => t.id));
    expect(docs.size).toBe(0);
  });
});
