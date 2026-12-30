/** What is kept between shifts: savings, upgrades, decorations, stories and best scores. */
import type { PlaceId } from "./plan.ts";

export type PartId = "engine" | "brakes";
export type TrimKind = "paint" | "horn" | "board";

export const PARTS: Record<PartId, { name: string; note: string; prices: number[] }> = {
  engine: { name: "Engine", note: "Pulls away faster and climbs to a higher top speed", prices: [400, 900, 1800] },
  brakes: { name: "Brakes", note: "Stops in less road", prices: [300, 700, 1400] },
};

export interface Trim {
  id: string;
  kind: TrimKind;
  name: string;
  price: number;
  /** Only given by a regular, at the end of their story. */
  gift?: boolean;
  /** Paint: roof and body. */
  colors?: [roof: string, body: string];
  /** Board: large characters, then small ones. */
  words?: [string, string];
}

export const TRIMS: Trim[] = [
  { id: "red", kind: "paint", name: "Classic red", price: 0, colors: ["#b01420", "#e6cf8c"] },
  { id: "jade", kind: "paint", name: "Jade", price: 350, colors: ["#0f7a55", "#eef0dc"] },
  { id: "midnight", kind: "paint", name: "Midnight", price: 450, colors: ["#1c2f7a", "#c9d3ea"] },
  { id: "gold", kind: "paint", name: "Gold shop", price: 900, colors: ["#d19a1e", "#7a0f16"] },
  { id: "blossom", kind: "paint", name: "Peach blossom paint", price: 0, gift: true, colors: ["#e8628f", "#fbe9ee"] },
  { id: "stars", kind: "paint", name: "Thirteen stars", price: 0, gift: true, colors: ["#3f2d72", "#efe2bd"] },
  { id: "standard", kind: "horn", name: "Standard horn", price: 0 },
  { id: "chirp", kind: "horn", name: "Double chirp", price: 150 },
  { id: "bass", kind: "horn", name: "Ferry horn", price: 300 },
  { id: "bell", kind: "horn", name: "Tram bell", price: 0, gift: true },
  { id: "melody", kind: "horn", name: "Dr Lam's ringtone", price: 0, gift: true },
  { id: "yaulok", kind: "board", name: "有落 Getting off", price: 0, words: ["有落", "16座"] },
  { id: "allnight", kind: "board", name: "通宵 All night", price: 120, words: ["通宵", "快"] },
  { id: "food", kind: "board", name: "搵食 Making a living", price: 180, words: ["搵食", "平"] },
  { id: "home", kind: "board", name: "返屋企 Going home", price: 220, words: ["返屋企", "直"] },
  { id: "lastreel", kind: "board", name: "尾場 Last showing", price: 0, gift: true, words: ["尾場", "滿"] },
  { id: "shing", kind: "board", name: "成記 Shing's own", price: 0, gift: true, words: ["成記", "1978"] },
];
export const trim = (id: string) => TRIMS.find((t) => t.id === id)!;

export interface Save {
  money: number;
  earned: number;
  parts: Record<PartId, number>;
  owned: string[];
  fitted: Record<TrimKind, string>;
  /** How many chapters of each regular's story have been told. */
  stories: Record<string, number>;
  best: Record<PlaceId, number>;
  /** Most stars won on each mission. */
  stars: Record<string, number>;
  daily: { date: string; best: number };
  music: boolean;
}

/** Total earnings that open each route. */
export const OPENS: Record<PlaceId, number> = { kowloon: 0, hills: 400, island: 1500 };
const KEY = "yaulok-save";
const FREE = ["red", "standard", "yaulok"];

export const newSave = (): Save => ({
  money: 0, earned: 0, parts: { engine: 0, brakes: 0 }, owned: [...FREE], fitted: { paint: "red", horn: "standard", board: "yaulok" },
  stories: {}, stars: {}, best: { kowloon: 0, hills: 0, island: 0 }, daily: { date: "", best: 0 }, music: true,
});

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
const count = (value: unknown, most = 1e9) => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(most, Math.floor(value))) : 0);

/** Reads what was saved, ignoring anything missing or damaged. */
export function load(storage?: Storage): Save {
  const save = newSave();
  try {
    // The first version only kept a best score
    save.best.kowloon = count(Number(storage?.getItem("yaulok-best")));
    const old = JSON.parse(storage?.getItem(KEY) ?? "null") as Partial<Save> | null;
    if (!old || typeof old !== "object") return save;
    save.money = count(old.money);
    save.earned = count(old.earned);
    for (const id of Object.keys(PARTS) as PartId[]) save.parts[id] = count(old.parts?.[id], PARTS[id].prices.length);
    if (Array.isArray(old.owned)) save.owned = [...new Set([...FREE, ...old.owned.filter((id) => TRIMS.some((t) => t.id === id))])];
    for (const kind of Object.keys(save.fitted) as TrimKind[]) {
      const id = old.fitted?.[kind];
      if (id && save.owned.includes(id) && trim(id).kind === kind) save.fitted[kind] = id;
    }
    for (const [id, chapter] of Object.entries(old.stories ?? {})) save.stories[id] = count(chapter, 99);
    for (const [id, stars] of Object.entries(old.stars ?? {})) save.stars[id] = count(stars, 3);
    for (const id of Object.keys(save.best) as PlaceId[]) save.best[id] = Math.max(save.best[id], count(old.best?.[id]));
    if (typeof old.daily?.date === "string") save.daily = { date: old.daily.date, best: count(old.daily.best) };
    save.music = old.music !== false;
  } catch {
    // Storage may be blocked or damaged, and the game works without it
  }
  return save;
}

export function store(save: Save, storage?: Storage) {
  try {
    storage?.setItem(KEY, JSON.stringify(save));
  } catch {
    // As above
  }
}

export const partPrice = (save: Save, id: PartId): number | undefined => PARTS[id].prices[save.parts[id]];

export function buyPart(save: Save, id: PartId) {
  const price = partPrice(save, id);
  if (price === undefined || save.money < price) return false;
  save.money -= price;
  save.parts[id]++;
  return true;
}

/** Fits something already owned, or buys it first. */
export function fit(save: Save, id: string) {
  const { kind, price, gift } = trim(id);
  if (!save.owned.includes(id)) {
    if (gift || save.money < price) return false;
    save.money -= price;
    save.owned.push(id);
  }
  save.fitted[kind] = id;
  return true;
}

/** Keeps the most stars won on a mission, and pays for each new one. */
export function award(save: Save, id: string, stars: number, each: number) {
  const more = Math.max(0, stars - (save.stars[id] ?? 0));
  save.stars[id] = (save.stars[id] ?? 0) + more;
  save.money += more * each;
  return more * each;
}

/** Adds a shift's takings to the savings. A shift that lost money costs nothing. */
export function bank(save: Save, place: PlaceId, takings: number, daily?: string) {
  const before = save.earned;
  save.money += Math.max(0, takings);
  save.earned += Math.max(0, takings);
  let record: boolean;
  if (daily) {
    if (save.daily.date !== daily) save.daily = { date: daily, best: 0 };
    record = takings > save.daily.best;
    save.daily.best = Math.max(save.daily.best, takings);
  } else {
    record = takings > save.best[place];
    save.best[place] = Math.max(save.best[place], takings);
  }
  /** Routes that this shift opened up. */
  const opened = (Object.keys(OPENS) as PlaceId[]).filter((id) => before < OPENS[id] && save.earned >= OPENS[id]);
  return { record, opened };
}
