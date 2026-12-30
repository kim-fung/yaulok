/** What every menu says. These only turn data into HTML, and main.ts decides when to show them. */
import { MISSIONS, STAR_PAY, aims, mission, type Attempt } from "./missions.ts";
import { PLACES, type PlaceId } from "./plan.ts";
import { OPENS, PARTS, TRIMS, partPrice, trim, type PartId, type Save, type TrimKind } from "./save.ts";
import { TIMES, WEATHERS, type Shift } from "./shift.ts";
import { DOUBLE, FINE, FULL_BONUS, SEATS, SHOUT_TIME, TRIPLE, type Sim } from "./sim.ts";

export const money = (amount: number) => `${amount < 0 ? "-" : ""}$${Math.abs(amount).toLocaleString("en")}`;
export const describe = ({ time, weather, place }: Shift) => `${PLACES[place].name}, ${TIMES[time].toLowerCase()}, ${WEATHERS[weather].toLowerCase()}`;
export const isOpen = (save: Save, place: PlaceId) => save.earned >= OPENS[place];
export const musicLabel = (on: boolean) => (on ? "Turn music off" : "Turn music on");

const best = (amount: number) => (amount ? `. Best ${money(amount)}` : "");
const opensAt = (place: PlaceId) => `Opens when you've earned ${money(OPENS[place])}`;
/** One button for each route, with those still to come greyed out. */
const routes = (save: Save) => Object.values(PLACES).map(({ id, name, shift }) => (isOpen(save, id)
  ? `<button class="primary" type="button" data-go="${id}"><b>${name}</b><span>${shift / 60} minutes${best(save.best[id])}</span></button>`
  : `<button type="button" disabled><b>${name}</b><span>${opensAt(id)}</span></button>`)).join("");
const lines = (rows: [label: string, value: string | number][]) => `<dl>${rows.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("")}</dl>`;

export const NO_WEBGL = `<div class="card"><h1>This browser can't draw the city</h1><p>Yau Lok! needs WebGL. Try turning on hardware acceleration, or use another browser.</p></div>`;

const NAME = `<h1 tabindex="-1"><span lang="zh-HK">有落</span> Yau Lok!</h1>`;

/** Someone new has one thing to do, and the rest appears once they have earned something. */
const newcomer = () => `<div class="card title">${NAME}
    <p>It's a wet night in Kowloon and you've got a red minibus. No timetable, no fixed stops. Pick people up, and pull over when they shout.</p>
    <div class="actions"><button class="primary" type="button" data-go="kowloon">Start driving</button><button type="button" data-go="help">How to play</button></div>
    <p class="aside">Your first shift lasts three minutes and shows you how as you go. The clock waits until someone gets on.</p>
  </div>`;

export function titleScreen(save: Save, today: Shift) {
  if (!save.earned) return newcomer();
  const stars = MISSIONS.reduce((sum, { id }) => sum + (save.stars[id] ?? 0), 0);
  return `<div class="card title">
    ${NAME}
    <div class="routes">
      ${routes(save)}
      <button type="button" data-go="daily"><b>Today's shift</b><span>${describe(today)}${save.daily.date === today.daily ? `. Best ${money(save.daily.best)}` : ""}</span></button>
      <button type="button" data-go="missions"><b>Missions</b><span>${stars} of ${MISSIONS.length * 3} stars</span></button>
      <button type="button" data-go="garage"><b>Garage</b><span>You have ${money(save.money)}</span></button>
      <button type="button" data-go="help"><b>How to play</b></button>
    </div>
  </div>`;
}

const starRow = (won: number) => `<span class="stars" role="img" aria-label="${won} of 3 stars">${[0, 1, 2].map((i) => `<i${i < won ? ' class="on"' : ""}>★</i>`).join("")}</span>`;
/** What each star takes, with ticks beside those already won. */
const targets = (id: string, won: number) => aims(mission(id)).map((aim, i) => `<dt>${starRow(i + 1)}</dt><dd${i < won ? ' class="won"' : ""}>${aim}</dd>`).join("");

export const missionsScreen = (save: Save) => `<div class="card title missions"><h1 tabindex="-1">Missions</h1>
    <p>Each new star pays ${money(STAR_PAY)}. Fares and tips don't count here.</p>
    <ul>${MISSIONS.map(({ id, name, zh, place }) => {
      const open = isOpen(save, place);
      return `<li><button type="button" data-mission="${id}" ${open ? "" : "disabled"}><b>${name} <span lang="zh-HK">${zh}</span></b><span>${open ? PLACES[place].name : opensAt(place)}</span>${starRow(save.stars[id] ?? 0)}</button></li>`;
    }).join("")}</ul>
    <div class="actions"><button class="primary" type="button" data-go="title">Done</button></div></div>`;

export function briefScreen(save: Save, id: string) {
  const { name, zh, brief, seconds } = mission(id);
  return `<div class="card title brief"><h1 tabindex="-1"><span lang="zh-HK">${zh}</span> ${name}</h1>
    <p>${brief}</p>
    <dl>${targets(id, save.stars[id] ?? 0)}<dt>Time</dt><dd>${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}</dd></dl>
    <div class="actions"><button class="primary" type="button" data-start="${id}">Start</button><button type="button" data-go="missions">Back</button></div></div>`;
}

/** The end of a mission, whether or not it went well. */
export function debriefScreen(save: Save, { stars, summary, mission: it }: Attempt, fresh: number) {
  const open = MISSIONS.filter((m) => isOpen(save, m.place)), next = open[(open.indexOf(it) + 1) % open.length];
  // Points to whichever is more likely to be wanted
  const [retry, onward] = stars === 3 ? ["", "primary"] : ["primary", ""];
  return `<div class="card brief"><h1 tabindex="-1"><span lang="zh-HK">${it.zh}</span> ${stars === 3 ? "Perfect!" : stars ? "Done!" : "Not this time"}</h1>
    <p class="won-stars">${starRow(stars)}</p>
    <p>${summary}</p>
    ${fresh ? `<p class="news">${fresh} new ${fresh === 1 ? "star" : "stars"}. You've been paid ${money(fresh * STAR_PAY)}.</p>` : ""}
    <dl>${targets(it.id, stars)}</dl>
    <div class="actions"><button class="${retry}" type="button" data-start="${it.id}">Try again</button><button class="${onward}" type="button" data-mission="${next.id}">Next mission</button><button type="button" data-go="missions">All missions</button></div></div>`;
}

export const pausedScreen = (music: boolean) => `<div class="card"><h1 tabindex="-1">Paused</h1>
    <div class="actions"><button class="primary" type="button" data-go="resume">Carry on</button><button type="button" data-go="help">How to play</button><button type="button" data-go="again">Restart</button><button type="button" data-go="music">${musicLabel(music)}</button><button type="button" data-go="title">Quit</button></div></div>`;

/** Opened from the title screen or a paused shift, and goes back to whichever it was. */
export function helpScreen(touch: boolean, back: "title" | "paused") {
  const keys = touch
    ? `<dt>Steer</dt><dd>◀ ▶</dd><dt>Drive</dt><dd>Go</dd><dt>Stop, then reverse</dt><dd>Brake, then Brake again</dd><dt>Slide round corners</dt><dd>Slide</dd>`
    : `<dt>Drive and steer</dt><dd><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows</dd><dt>Stop, then reverse</dt><dd><kbd>S</kbd> then <kbd>S</kbd> again</dd><dt>Slide round corners</dt><dd><kbd>Space</kbd></dd><dt>Horn, pause</dt><dd><kbd>H</kbd> <kbd>P</kbd></dd><dt>Mute, music</dt><dd><kbd>M</kbd> <kbd>B</kbd></dd>`;
  return `<div class="card${back === "title" ? " title" : ""} help"><h1 tabindex="-1">How to play</h1>
    <dl>${keys}</dl>
    <ul>
      <li><b>Pick up.</b> Stop beside people who are waving. The colour on their label is where they want to go.</li>
      <li><b>Drop off.</b> Stop in the lit bay at their landmark. Quick, smooth rides earn bigger tips.</li>
      <li><b>Listen for “Yau lok!”</b> People marked <b>?</b> shout when they want off. You have ${SHOUT_TIME} seconds to stop by any kerb.</li>
      <li><b>Fill up.</b> All ${SEATS} seats taken at once pays ${money(FULL_BONUS)} extra.</li>
      <li><b>Build a combo.</b> Stop close to the kerb, drop people off quickly, squeeze past cars and fill the bus. ${DOUBLE} good moves in a row double your tips, and ${TRIPLE} triple them. A crash, a fine, a missed stop or a long gap ends it.</li>
      <li><b>Watch your speed.</b> Police checks fine you ${money(FINE)}. Over 80 km/h, tips fall fast.</li>
      <li><b>Read the map.</b> Coloured dots are people waiting, and white ones have no landmark. A ringed dot is someone you know.</li>
    </ul>
    <div class="actions"><button class="primary" type="button" data-go="${back}">Back</button></div></div>`;
}

export interface Outcome {
  sim: Sim;
  rank: { name: string; zh: string };
  daily: boolean;
  record: boolean;
  /** The best score to compare with, including this one. */
  best: number;
  news: string[];
  touch: boolean;
}
export function resultScreen(save: Save, { sim, rank, daily, record, best: top, news, touch }: Outcome) {
  const { takings, carried, bestCombo, riders, crashes, fines, topSpeed } = sim;
  return `<div class="card">
    <h1 tabindex="-1"><span lang="zh-HK">${rank.zh}</span> ${rank.name}</h1>
    <p class="sum">${money(takings)}</p>
    <p>${daily ? "Today's shift. " : ""}${record ? "Your best yet." : `Your best is ${money(top)}.`} You have ${money(save.money)} saved.</p>
    ${news.map((text) => `<p class="news">${text}</p>`).join("")}
    ${lines([["Passengers delivered", carried], ["Best combo", bestCombo], ["Still aboard at the end", riders.length], ["Crashes", crashes], ["Speeding fines", fines], ["Top speed", `${Math.round(topSpeed * 3.6)} km/h`]])}
    <div class="actions"><button class="primary" type="button" data-go="again">Drive again</button><button type="button" data-go="share">${touch ? "Share" : "Save"} picture</button><button type="button" data-go="garage">Garage</button>${daily ? `<button type="button" data-go="copy">Copy result</button>` : ""}<button type="button" data-go="title">Title screen</button></div>
  </div>`;
}

/** What to announce after a shift. */
export const newsAfter = (opened: PlaceId[], gifts: string[], first: boolean) => [
  ...opened.map((id) => (id === "island" ? "You can now drive on Hong Kong Island. Mind the trams!" : `You can now drive to the ${PLACES[id].name}.`)),
  ...gifts.map((id) => `New in the garage: ${trim(id).name}.`),
  first ? "Your takings are saved. Spend them on the bus in the garage." : "",
].filter(Boolean);

const KINDS: Record<TrimKind, string> = { paint: "Paint", horn: "Horn", board: "Destination board" };
export function garageScreen(save: Save) {
  const parts = (Object.keys(PARTS) as PartId[]).map((id) => {
    const { name, note, prices } = PARTS[id];
    const price = partPrice(save, id);
    return `<li><div><b>${name}</b><span class="level" role="img" aria-label="Level ${save.parts[id]} of ${prices.length}">${prices.map((_, i) => `<i${i < save.parts[id] ? ' class="on"' : ""}></i>`).join("")}</span><small>${note}</small></div>
      <button type="button" data-part="${id}" ${price === undefined || price > save.money ? "disabled" : ""}>${price === undefined ? "Finished" : money(price)}</button></li>`;
  }).join("");
  const trims = (Object.keys(KINDS) as TrimKind[]).map((kind) => `<h2>${KINDS[kind]}</h2><div class="trims">${TRIMS.filter((t) => t.kind === kind).map((t) => {
    const owned = save.owned.includes(t.id), fitted = save.fitted[kind] === t.id;
    const swatch = t.colors ? `<i style="background:linear-gradient(${t.colors[0]} 45%, ${t.colors[1]} 45%)"></i>` : "";
    return `<button type="button" data-trim="${t.id}" aria-pressed="${fitted}" ${!owned && (t.gift || t.price > save.money) ? "disabled" : ""}>${swatch}<b>${t.name}</b><span>${fitted ? "Fitted" : owned ? "Owned" : t.gift ? "A present from a regular" : money(t.price)}</span></button>`;
  }).join("")}</div>`).join("");
  return `<div class="card title garage"><h1 tabindex="-1"><span lang="zh-HK">車房</span> Garage</h1>
    <p>You have <b>${money(save.money)}</b> to spend.</p><ul class="parts">${parts}</ul>${trims}
    <div class="actions"><button class="primary" type="button" data-go="title">Done</button></div></div>`;
}
