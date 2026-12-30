/** Choices made before a shift begins: the time, the weather, and today's shared shift. */
import { seeded, type PlaceId } from "./plan.ts";

export type Time = "dusk" | "night" | "dawn";
export type Weather = "clear" | "rain" | "mist" | "storm";
export const TIMES: Record<Time, string> = { dusk: "Dusk", night: "Night", dawn: "First light" };
export const WEATHERS: Record<Weather, string> = { clear: "Clear", rain: "Rain", mist: "Mist", storm: "Heavy rain" };
/** How well tyres hold the road sideways, and how hard the brakes can work. */
export const GRIP: Record<Weather, { side: number; brake: number }> = {
  clear: { side: 8.6, brake: 1.06 }, rain: { side: 7.5, brake: 1 }, mist: { side: 7.9, brake: 1 }, storm: { side: 5, brake: 0.86 },
};

export interface Shift { seed: number; place: PlaceId; time: Time; weather: Weather; /** The date, for the shift that is the same for everyone. */ daily?: string; mission?: string }

const pick = <T>(random: () => number, list: readonly T[]) => list[Math.floor(random() * list.length)];

export function newShift(place: PlaceId, seed: number): Shift {
  const random = seeded(seed ^ 0x51f7);
  return { seed, place, time: pick(random, ["night", "night", "dusk", "dawn"]), weather: pick(random, ["rain", "rain", "clear", "mist", "storm"]) };
}

/** The first shift always shows the game at its best. */
export const firstShift = (seed: number): Shift => ({ seed, place: "kowloon", time: "night", weather: "rain" });

export const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function dailyShift(date: Date): Shift {
  const daily = dateKey(date);
  let seed = 2166136261;
  for (const c of daily) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  seed >>>= 0;
  return { ...newShift((["hills", "island", "kowloon"] as const)[seed % 3], seed), daily };
}
