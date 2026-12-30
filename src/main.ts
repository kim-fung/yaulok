import * as THREE from "three";
import { CAREFUL, Driver } from "./bot.ts";
import { buildCity } from "./city.ts";
import { ADDRESS, drawCard, share, snapshot, type Result } from "./card.ts";
import { Lessons } from "./lessons.ts";
import { loader, painted } from "./loader.ts";
import { Attempt, MISSIONS, STAR_PAY, aims, mission, missionShift } from "./missions.ts";
import { StreetMap, drawSpeed } from "./map.ts";
import { People } from "./people.ts";
import { PLACES, clamp, wrap, type PlaceId } from "./plan.ts";
import { Radio } from "./radio.ts";
import { HILLS_FROM, PARTS, TRIMS, award, bank, buyPart, fit, load, partPrice, store, trim, type PartId, type TrimKind } from "./save.ts";
import { TIMES, WEATHERS, dailyShift, dateKey, firstShift, newShift, type Shift } from "./shift.ts";
import { DOUBLE, FINE, FULL_BONUS, SEATS, SHOUT_TIME, Sim, TRIPLE, rank, type Input, type Move, type SimEvent } from "./sim.ts";
import { Sight } from "./sight.ts";
import { pictures } from "./scans.ts";
import { Sound } from "./sound.ts";
import { Stage } from "./stage.ts";
import { regular, waiting } from "./stories.ts";
import { Cars, Minibus, speedCheck } from "./vehicles.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STEP = 1 / 60;
const money = (amount: number) => `${amount < 0 ? "-" : ""}$${Math.abs(amount).toLocaleString("en")}`;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(hover: none) and (pointer: coarse)");

const view = $<HTMLCanvasElement>("view");
const panel = $("panel");
const hud = $("hud");
const labels = $("labels");

const disk = (() => {
  try {
    return window.localStorage;
  } catch {
    // Private windows may refuse storage, and the game works without it
    return undefined;
  }
})();
const DETAIL = "yaulok-detail";
function createStage() {
  try {
    // Starts a little better than last time, in case that was a bad day
    return new Stage(view, (Number(disk?.getItem(DETAIL)) || 0) - 1);
  } catch (error) {
    loader.uncover();
    panel.innerHTML = `<div class="card"><h1>This browser can't draw the city</h1><p>Yau Lok! needs WebGL. Try turning on hardware acceleration, or use another browser.</p></div>`;
    throw error;
  }
}

// Building the city keeps the browser busy, so the loading screen has to be up before then
loader.fill(2 / SEATS);
await painted();
const stage = createStage();
const { scene, camera } = stage;
const save = load(disk);
const randomSeed = () => Math.floor(Math.random() * 1e9);
let shift: Shift = firstShift(randomSeed());
let place = PLACES.kowloon;
let city = buildCity(scene, place);
const bus = new Minibus(scene);
const people = new People(scene);
people.populate(place);
const check = speedCheck();
scene.add(check.group);
const sound = new Sound();
const map = new StreetMap($<HTMLCanvasElement>("map"), () => measure());
const speedCanvas = $("speed").querySelector("canvas")!;
$("pips").innerHTML = "<i></i>".repeat(SEATS);
const pips = [...$("pips").children];

let sim = newSim();
let cars = new Cars(scene, sim.traffic.cars, place.id);
/** The title screen plays itself. */
let driver: Driver | undefined = new Driver(CAREFUL);
let playing = false;
let clock = 0;
let spare = 0;
let shake = 0;
let messageUntil = 0;
let lessons: Lessons | undefined;
/** The mission being played, if this isn't an ordinary shift. */
let attempt: Attempt | undefined;
let lastTick = 0;
let input: Input = { throttle: 0, brake: 0, steer: 0, drift: false };
const held = new Set<string>();

/** The daily shift is the same for everyone, so it uses a standard bus and leaves out the stories. */
function newSim() {
  if (shift.mission) {
    const { seconds, options } = mission(shift.mission);
    return new Sim((event) => onEvent(event), shift.seed, { place, weather: shift.weather, length: seconds, police: false, ...options, ...save.parts });
  }
  const fair = Boolean(shift.daily);
  const regulars = fair || !save.earned ? [] : waiting(shift.place, save.stories).slice(0, 2).map(({ id, dest }) => ({ id, dest }));
  return new Sim((event) => onEvent(event), shift.seed, { place, weather: shift.weather, regulars, patient: !fair && !save.earned, ...(fair ? {} : save.parts) });
}

/** Gets the streets, weather and traffic ready for a shift. */
function prepare(next: Shift) {
  shift = next;
  if (place.id !== next.place) {
    place = PLACES[next.place];
    city.dispose();
    city = buildCity(scene, place);
    people.populate(place);
  }
  stage.setMood(next.time, next.weather, next.place === "kowloon");
  sound.setRain({ clear: 0, mist: 0, rain: 0.5, storm: 1.1 }[next.weather]);
  sim = newSim();
  cars.dispose();
  cars = new Cars(scene, sim.traffic.cars, place.id);
  people.clear();
  labels.replaceChildren();
  tags.clear();
  hush();
  snap = true;
}

const dress = () => bus.dress(trim(save.fitted.paint).colors!, trim(save.fitted.board).words!);
dress();

function say(text: string, tone = "", seconds = 3) {
  const message = $("message");
  message.textContent = text;
  message.className = tone;
  messageUntil = clock + seconds;
}

/** People talking, one line at a time. */
const lines: { who: string; zh: string; text: string; kind: string }[] = [];
let talkUntil = 0;
let radio = new Radio();
function talk(who: string, zh: string, text: string, kind = "") {
  // Stories matter more than chatter, so the radio never makes one wait
  if (kind === "radio" && (lines.length || clock < talkUntil)) return;
  if (kind !== "radio" && lines.length === 0 && $("talk").classList.contains("radio")) talkUntil = 0;
  lines.push({ who, zh, text, kind });
}
function drawTalk() {
  if (clock < talkUntil) return;
  const line = lines.shift();
  const box = $("talk");
  if (!line) {
    if (box.childElementCount) box.replaceChildren();
    return;
  }
  const name = document.createElement("b"), zh = document.createElement("span");
  name.textContent = `${line.who} `;
  zh.lang = "zh-HK";
  zh.textContent = line.zh;
  name.append(zh);
  box.replaceChildren(name, line.text);
  box.className = line.kind;
  if (line.kind === "radio") sound.static();
  talkUntil = clock + 2.2 + line.text.length * 0.045;
}
function hush() {
  lines.length = 0;
  talkUntil = 0;
  $("talk").replaceChildren();
}

const point = new THREE.Vector3();
/** Where something in the world is on the screen, and whether it can be seen there. */
function project(x: number, y: number, z: number) {
  point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
  const behind = point.z > -0.5;
  const depth = -point.z;
  point.applyMatrix4(camera.projectionMatrix);
  const flip = behind ? -1 : 1;
  const nx = point.x * flip, ny = point.y * flip;
  return { x: ((nx + 1) / 2) * innerWidth, y: ((1 - ny) / 2) * innerHeight, nx, ny, behind, depth, seen: !behind && Math.abs(nx) < 0.94 && Math.abs(ny) < 0.88 };
}

/** Fares paid at one stop add up in a single label, instead of piling up. */
let purse: { element: HTMLElement; sum: number; at: number } | undefined;
function pay(amount: number) {
  if (purse?.element.isConnected && clock - purse.at < 0.6) {
    purse.element.remove();
    purse.sum += amount;
  } else purse = { element: view, sum: amount, at: 0 };
  purse.at = clock;
  purse.element = pop(`+${money(purse.sum)}`, "good");
}

function pop(text: string, tone = "") {
  const at = project(sim.bus.x, 3.6, sim.bus.z);
  const element = document.createElement("span");
  element.className = `pop ${tone}`;
  element.textContent = text;
  element.style.left = `${clamp(at.x + (tone === "good" ? 0 : tone === "move" ? -96 : 90), 80, innerWidth - 80)}px`;
  // Two moves at once go one under the other
  const others = tone === "move" ? labels.querySelectorAll(".pop.move").length : 0;
  element.style.top = `${at.y - 10 + (others % 3) * 30}px`;
  element.addEventListener("animationend", () => element.remove());
  labels.append(element);
  return element;
}

const MOVES: Record<Move, string> = { neat: "Neat stop", quick: "Quick drop-off", close: "Near miss!", full: "Full bus" };

/** Money means nothing during a mission, so some things are said differently or not at all. Returns whether it has been dealt with. */
function missionEvent(event: SimEvent, goal: string) {
  switch (event.type) {
    case "finished": return true;
    case "combo":
    case "comboLost":
      if (goal === "combo" && event.type === "combo") {
        sound.combo(event.count);
        pop(MOVES[event.move], "move");
      } else if (goal === "combo") pop("Combo over", "bad");
      return true;
    case "alighted":
      sound.coins(event.rider.id % 5);
      return true;
    case "full":
      sound.full();
      return true;
    case "late":
      sound.bad();
      say("Too slow. That one doesn't count.", "bad");
      return true;
    case "crash":
      sound.crash(event.force);
      shake = Math.min(1, 0.35 + event.force / 20);
      if (goal === "soup") say("That spilled a lot of soup!", "bad", 2);
      return true;
    case "beeping": return true;
    default: return false;
  }
}

function onEvent(event: SimEvent) {
  if (event.type === "boarded") {
    const { spot } = event.group;
    people.walk(new THREE.Vector3(spot.x - spot.nx * 0.6, 0, spot.z - spot.nz * 0.6), bus.doorway(), event.person.id, false);
  } else if (event.type === "alighted") {
    const edge = place.kerb(sim.bus.x, sim.bus.z);
    const from = bus.doorway();
    const along = (Math.random() - 0.5) * 7;
    people.walk(from, new THREE.Vector3(sim.bus.x - edge.nx * (edge.distance + 2.6) + edge.nz * along, 0, sim.bus.z - edge.nz * (edge.distance + 2.6) + edge.nx * along), event.rider.id, true);
  }
  if (!playing) return;
  if (attempt) {
    attempt.hear(event);
    if (missionEvent(event, attempt.mission.goal)) return;
  }
  switch (event.type) {
    case "boarded":
      sound.board();
      if (event.person.regular) {
        const who = regular(event.person.regular);
        for (const text of who.chapters[save.stories[who.id] ?? 0].ride) talk(who.name, who.zh, text);
      }
      break;
    case "alighted":
      sound.coins(event.rider.id % 5);
      pay(event.pay);
      if (event.rider.regular) {
        const who = regular(event.rider.regular);
        const chapter = save.stories[who.id] ?? 0;
        // Anything they had left to say is lost if you get there first
        lines.length = 0;
        talkUntil = 0;
        talk(who.name, who.zh, who.chapters[chapter].bye);
        save.stories[who.id] = chapter + 1;
        if (chapter + 1 === who.chapters.length) {
          save.owned.push(who.gift);
          gifts.push(who.gift);
          say(`A present from ${who.name}: ${trim(who.gift).name}!`, "good", 6);
          sound.full();
        }
        store(save, disk);
      }
      break;
    case "shout": {
      const { dest, id } = event.rider;
      sound.shout(dest === undefined ? "街口有落，唔該！" : `${place.landmarks[dest].zh}有落，唔該！`, id, place.id, dest);
      if (dest === undefined) say("“Yau lok!” Someone wants off. Stop by any kerb!", "shout", 4);
      break;
    }
    case "late":
      sound.bad();
      say("Too slow. No tip from that one.", "bad");
      break;
    case "missed":
      sound.bad();
      say(`You drove past the ${place.landmarks[event.dest].name}! They're not happy.`, "bad");
      break;
    case "full":
      sound.full();
      pay(FULL_BONUS);
      say(`Full bus! ${money(FULL_BONUS)} extra.`, "good");
      break;
    case "noSeats": say("No seats left. Drop someone off first.", "bad"); break;
    case "crash":
      sound.crash(event.force);
      shake = Math.min(1, 0.35 + event.force / 20);
      if (sim.riders.length) say("The riders felt that. Smaller tips!", "bad", 2);
      break;
    case "scrape":
      sound.scrape();
      if (event.force > 5) shake = Math.max(shake, Math.min(0.6, event.force / 25));
      break;
    case "stolen":
      if (Math.hypot(event.x - sim.bus.x, event.z - sim.bus.z) < 80) say("A rival minibus is taking your passengers!", "bad");
      break;
    case "policeAhead": say(`Speed check ahead! Keep under ${Math.round(sim.limit(sim.police!.spot) * 3.6)}.`, "police", 4); break;
    case "fined":
      sound.siren();
      pop(`-${money(FINE)}`, "bad");
      say(`Caught speeding. ${money(FINE)} fine.`, "bad", 4);
      break;
    case "beeping":
      if (sim.riders.length) say("Over 80! The display is beeping and tips are falling.", "bad", 2.5);
      break;
    case "honk": {
      const near = 1 - Math.hypot(event.x - sim.bus.x, event.z - sim.bus.z) / 60;
      if (near > 0) sound.honk(near);
      break;
    }
    case "combo":
      sound.combo(event.count);
      pop(MOVES[event.move], "move");
      if (event.count === DOUBLE) say("Tips doubled! Keep the combo going.", "good");
      if (event.count === TRIPLE) say("Tips tripled!", "good");
      break;
    case "comboLost": if (event.count >= DOUBLE) pop("Combo over", "bad"); break;
    case "finished": finish(); break;
  }
}

// Screens

function show(html: string) {
  panel.innerHTML = html;
  panel.hidden = false;
  panel.scrollTop = 0;
  panel.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
}

function release() {
  held.clear();
  for (const pad of document.querySelectorAll("#pads .down")) pad.classList.remove("down");
}

let gifts: string[] = [];
const hillsOpen = () => save.earned >= HILLS_FROM;
const describe = ({ time, weather, place: id }: Shift) => `${PLACES[id].name}, ${TIMES[time].toLowerCase()}, ${WEATHERS[weather].toLowerCase()}`;

/** Leaves the bus driving itself behind a menu. */
function idle() {
  playing = false;
  driver = new Driver(CAREFUL);
  hud.hidden = true;
}

function title() {
  idle();
  if (shift.daily || sim.finished || sim.time > 1) prepare(save.earned ? newShift(place.id, randomSeed()) : firstShift(randomSeed()));
  const today = dailyShift(new Date());
  const played = save.daily.date === today.daily;
  const name = `<h1 tabindex="-1"><span lang="zh-HK">有落</span> Yau Lok!</h1>`;
  // Someone new has one thing to do, and the rest appears once they have earned something
  if (!save.earned) return show(`<div class="card title">${name}
    <p>It's a wet night in Kowloon and you've got a red minibus. No timetable, no fixed stops. Pick people up, and pull over when they shout.</p>
    <div class="actions"><button class="primary" type="button" data-go="kowloon">Start driving</button><button type="button" data-go="help">How to play</button></div>
    <p class="aside">Your first shift lasts three minutes and shows you how as you go. The clock waits until someone gets on.</p>
  </div>`);
  show(`<div class="card title">
    ${name}
    <div class="routes">
      <button class="primary" type="button" data-go="kowloon"><b>Kowloon</b><span>3 minutes${save.best.kowloon ? `. Best ${money(save.best.kowloon)}` : ""}</span></button>
      ${hillsOpen()
        ? `<button class="primary" type="button" data-go="hills"><b>New Territories</b><span>5 minutes${save.best.hills ? `. Best ${money(save.best.hills)}` : ""}</span></button>`
        : `<button type="button" disabled><b>New Territories</b><span>Opens when you've earned ${money(HILLS_FROM)}</span></button>`}
      <button type="button" data-go="daily"><b>Today's shift</b><span>${describe(today)}${played ? `. Best ${money(save.daily.best)}` : ""}</span></button>
      <button type="button" data-go="missions"><b>Missions</b><span>${starCount()} of ${MISSIONS.length * 3} stars</span></button>
      <button type="button" data-go="garage"><b>Garage</b><span>You have ${money(save.money)}</span></button>
      <button type="button" data-go="help"><b>How to play</b></button>
    </div>
  </div>`);
}

const starCount = () => MISSIONS.reduce((sum, { id }) => sum + (save.stars[id] ?? 0), 0);
const starRow = (won: number) => `<span class="stars" role="img" aria-label="${won} of 3 stars">${[0, 1, 2].map((i) => `<i${i < won ? ' class="on"' : ""}>★</i>`).join("")}</span>`;

function missions() {
  if (!driver) {
    idle();
    prepare(newShift(place.id, randomSeed()));
  }
  show(`<div class="card title missions"><h1 tabindex="-1">Missions</h1>
    <p>Each new star pays ${money(STAR_PAY)}. Fares and tips don't count here.</p>
    <ul>${MISSIONS.map(({ id, name, zh, place: where }) => {
      const open = where === "kowloon" || hillsOpen();
      return `<li><button type="button" data-mission="${id}" ${open ? "" : "disabled"}><b>${name} <span lang="zh-HK">${zh}</span></b><span>${open ? PLACES[where].name : `Opens when you've earned ${money(HILLS_FROM)}`}</span>${starRow(save.stars[id] ?? 0)}</button></li>`;
    }).join("")}</ul>
    <div class="actions"><button class="primary" type="button" data-go="title">Done</button></div></div>`);
}

function brief(id: string) {
  const it = mission(id), won = save.stars[id] ?? 0;
  show(`<div class="card title brief"><h1 tabindex="-1"><span lang="zh-HK">${it.zh}</span> ${it.name}</h1>
    <p>${it.brief}</p>
    <dl>${aims(it).map((aim, i) => `<dt>${starRow(i + 1)}</dt><dd${i < won ? ' class="won"' : ""}>${aim}</dd>`).join("")}<dt>Time</dt><dd>${Math.floor(it.seconds / 60)}:${String(it.seconds % 60).padStart(2, "0")}</dd></dl>
    <div class="actions"><button class="primary" type="button" data-start="${id}">Start</button><button type="button" data-go="missions">Back</button></div></div>`);
}

/** The end of a mission, whether or not it went well. */
function debrief(done: Attempt) {
  playing = false;
  release();
  sound.quiet();
  hush();
  const { stars, summary, mission: it } = done;
  if (stars) sound.full();
  else sound.bad();
  const before = save.stars[it.id] ?? 0, pay = award(save, it.id, stars, STAR_PAY);
  store(save, disk);
  hud.hidden = true;
  labels.replaceChildren();
  tags.clear();
  const open = MISSIONS.filter((m) => m.place === "kowloon" || hillsOpen()), next = open[(open.indexOf(it) + 1) % open.length];
  show(`<div class="card brief"><h1 tabindex="-1"><span lang="zh-HK">${it.zh}</span> ${stars === 3 ? "Perfect!" : stars ? "Done!" : "Not this time"}</h1>
    <p class="won-stars">${starRow(stars)}</p>
    <p>${summary}</p>
    ${pay ? `<p class="news">${stars - before} new ${stars - before === 1 ? "star" : "stars"}. You've been paid ${money(pay)}.</p>` : ""}
    <dl>${aims(it).map((aim, i) => `<dt>${starRow(i + 1)}</dt><dd${i < stars ? ' class="won"' : ""}>${aim}</dd>`).join("")}</dl>
    <div class="actions"><button class="${stars === 3 ? "" : "primary"}" type="button" data-start="${it.id}">Try again</button><button class="${stars === 3 ? "primary" : ""}" type="button" data-mission="${next.id}">Next mission</button><button type="button" data-go="missions">All missions</button></div></div>`);
}

/** Opened from the title screen or a paused shift, and goes back to whichever it was. */
function help() {
  const keys = touch.matches
    ? `<dt>Steer</dt><dd>◀ ▶</dd><dt>Drive</dt><dd>Go</dd><dt>Stop, then reverse</dt><dd>Brake, then Brake again</dd><dt>Slide round corners</dt><dd>Slide</dd>`
    : `<dt>Drive and steer</dt><dd><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows</dd><dt>Stop, then reverse</dt><dd><kbd>S</kbd> then <kbd>S</kbd> again</dd><dt>Slide round corners</dt><dd><kbd>Space</kbd></dd><dt>Horn, pause</dt><dd><kbd>H</kbd> <kbd>P</kbd></dd><dt>Mute, music</dt><dd><kbd>M</kbd> <kbd>B</kbd></dd>`;
  show(`<div class="card${driver ? " title" : ""} help"><h1 tabindex="-1">How to play</h1>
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
    <div class="actions"><button class="primary" type="button" data-go="${driver ? "title" : "paused"}">Back</button></div></div>`);
}

/** How long to wait for pictures once everything else is ready, in milliseconds. The game works without them, but looks plain. */
const PATIENCE = 10_000;
/** Lifts the loading screen once the city is ready to be seen. */
async function reveal() {
  const fill = () => {
    const { arrived, asked } = pictures();
    loader.fill((2 + 12 * (arrived / Math.max(1, asked))) / SEATS);
  };
  const filling = setInterval(fill, 80);
  // The game still runs if this fails, with a few slow moments
  await stage.warm().catch(() => {});
  const until = performance.now() + PATIENCE;
  while (pictures().arrived < pictures().asked && performance.now() < until) await new Promise((done) => setTimeout(done, 60));
  clearInterval(filling);
  loader.fill(1);
  await painted();
  // The first look at everything is slow, so that happens out of sight
  draw(0);
  await painted();
  loader.uncover();
  if (!panel.hidden) panel.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
}

/** Starts a shift, with a loading screen if it is somewhere else. */
async function travel(next: Shift) {
  if (next.place === place.id) return start(next);
  // Browsers only allow sound straight after a tap
  sound.start();
  await loader.cover(`Next stop: ${PLACES[next.place].name}`);
  start(next);
  await reveal();
}

function start(next: Shift) {
  sound.start();
  driver = undefined;
  prepare(next);
  sound.loadVoices(place);
  release();
  clock = spare = shake = lastTick = messageUntil = 0;
  radio = new Radio();
  gifts = [];
  attempt = next.mission ? new Attempt(mission(next.mission)) : undefined;
  setText("takings-label", "Takings");
  setText("clock-label", attempt ? "Time left" : "Shift ends");
  nextStrike = 9;
  lessons = save.earned || next.daily || next.mission ? undefined : new Lessons(touch.matches);
  panel.hidden = true;
  hud.hidden = false;
  measure();
  playing = true;
  if (lessons) say("", "", 0);
  else if (attempt) say(`${aims(attempt.mission)[0]}!`, "", 5);
  else say(`${describe(next)}.${next.weather === "storm" ? " The road is slippery." : ""}`, "", 4);
}

function pause() {
  if (!playing) return;
  playing = false;
  release();
  sound.suspend();
  paused();
}

function paused() {
  show(`<div class="card"><h1 tabindex="-1">Paused</h1>
    <div class="actions"><button class="primary" type="button" data-go="resume">Carry on</button><button type="button" data-go="help">How to play</button><button type="button" data-go="again">Restart</button><button type="button" data-go="music">${musicLabel()}</button><button type="button" data-go="title">Quit</button></div></div>`);
}

const musicLabel = () => (save.music ? "Turn music off" : "Turn music on");
function toggleMusic() {
  save.music = !save.music;
  sound.setMusic(save.music);
  store(save, disk);
  const button = panel.querySelector("[data-go=music]");
  if (button) button.textContent = musicLabel();
}

function resume() {
  sound.start();
  panel.hidden = true;
  playing = true;
}

/** The last shift's street and score, for sharing. */
let shot: { street: HTMLCanvasElement; result: Result; text: string } | undefined;
function finish() {
  playing = false;
  draw(0, true);
  const street = snapshot(view);
  release();
  sound.quiet();
  sound.full();
  hush();
  const { takings, carried, crashes, fines, topSpeed, riders, bestCombo } = sim;
  const first = !save.earned;
  const { record, opened } = bank(save, place.id, takings, shift.daily);
  store(save, disk);
  hud.hidden = true;
  labels.replaceChildren();
  tags.clear();
  const { name, zh } = rank(place, takings);
  const best = shift.daily ? save.daily.best : save.best[place.id];
  shot = {
    street,
    text: `Yau Lok! 有落, ${shift.daily ?? place.name}: ${money(takings)}, ${carried} passengers. ${name}. https://${ADDRESS}/`,
    result: {
      zh, rank: name, takings: money(takings), heading: shift.daily ? `Today's shift, ${shift.daily}` : describe(shift),
      lines: [["Passengers delivered", String(carried)], ["Best combo", String(bestCombo)], ["Top speed", `${Math.round(topSpeed * 3.6)} km/h`]],
    },
  };
  const news = [
    opened ? "You can now drive to the New Territories." : "",
    ...gifts.map((id) => `New in the garage: ${trim(id).name}.`),
    first && takings > 0 ? "Your takings are saved. Spend them on the bus in the garage." : "",
  ].filter(Boolean);
  show(`<div class="card">
    <h1 tabindex="-1"><span lang="zh-HK">${zh}</span> ${name}</h1>
    <p class="sum">${money(takings)}</p>
    <p>${shift.daily ? "Today's shift. " : ""}${record ? "Your best yet." : `Your best is ${money(best)}.`} You have ${money(save.money)} saved.</p>
    ${news.map((text) => `<p class="news">${text}</p>`).join("")}
    <dl><dt>Passengers delivered</dt><dd>${carried}</dd><dt>Best combo</dt><dd>${bestCombo}</dd><dt>Still aboard at the end</dt><dd>${riders.length}</dd><dt>Crashes</dt><dd>${crashes}</dd><dt>Speeding fines</dt><dd>${fines}</dd><dt>Top speed</dt><dd>${Math.round(topSpeed * 3.6)} km/h</dd></dl>
    <div class="actions"><button class="primary" type="button" data-go="again">Drive again</button><button type="button" data-go="share">${touch.matches ? "Share" : "Save"} picture</button><button type="button" data-go="garage">Garage</button>${shift.daily ? `<button type="button" data-go="copy">Copy result</button>` : ""}<button type="button" data-go="title">Title screen</button></div>
  </div>`);
}

const KINDS: Record<TrimKind, string> = { paint: "Paint", horn: "Horn", board: "Destination board" };
function garage(focus?: string) {
  if (!driver) {
    idle();
    prepare(newShift(place.id, randomSeed()));
  }
  const top = panel.querySelector(".garage")?.scrollTop ?? 0;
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
  show(`<div class="card title garage"><h1 tabindex="-1"><span lang="zh-HK">車房</span> Garage</h1>
    <p>You have <b>${money(save.money)}</b> to spend.</p><ul class="parts">${parts}</ul>${trims}
    <div class="actions"><button class="primary" type="button" data-go="title">Done</button></div></div>`);
  if (!focus) return;
  panel.querySelector(".garage")!.scrollTop = top;
  panel.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}

panel.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button");
  if (!button) return;
  const { go, part, trim: chosen, mission: picked, start: begin } = button.dataset;
  if (picked) return brief(picked);
  if (begin) return void travel(missionShift(mission(begin)));
  if (go === "kowloon" || go === "hills") travel(save.earned ? newShift(go as PlaceId, randomSeed()) : firstShift(randomSeed()));
  else if (go === "daily") travel(dailyShift(new Date()));
  else if (go === "missions") missions();
  else if (go === "again") travel(shift.mission ? shift : shift.daily ? dailyShift(new Date()) : save.earned ? newShift(shift.place, randomSeed()) : firstShift(randomSeed()));
  else if (go === "resume") resume();
  else if (go === "title") title();
  else if (go === "help") help();
  else if (go === "paused") paused();
  else if (go === "garage") garage();
  else if (go === "music") toggleMusic();
  else if (go === "copy") {
    navigator.clipboard?.writeText(shot!.text).then(() => { button.textContent = "Copied"; }, () => { button.textContent = "Couldn't copy"; });
  } else if (go === "share" && shot) {
    share(drawCard(shot.street, shot.result), shot.text).then((how) => { if (how === "saved") button.textContent = "Saved"; }, () => { button.textContent = "Couldn't save"; });
  } else if (part) {
    sound.start();
    if (buyPart(save, part as PartId)) sound.coins(3);
    store(save, disk);
    garage(`[data-part="${part}"]`);
  } else if (chosen) {
    sound.start();
    if (fit(save, chosen) && trim(chosen).kind === "horn") sound.horn(chosen);
    dress();
    store(save, disk);
    garage(`[data-trim="${chosen}"]`);
  }
});

// Controls

const KEYS: Record<string, string> = {
  KeyW: "go", ArrowUp: "go", KeyS: "brake", ArrowDown: "brake", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", Space: "drift",
};
function toggleMute() {
  sound.setMuted(!sound.muted);
  $("mute").setAttribute("aria-pressed", String(sound.muted));
  $("mute").textContent = sound.muted ? "Unmute" : "Mute";
}
$("mute").addEventListener("click", toggleMute);
$("pause").addEventListener("click", pause);

addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || loader.covering) return;
  const { code, repeat } = event;
  if (!repeat && (code === "KeyP" || code === "Escape")) {
    if (playing) pause();
    else if (panel.querySelector(".help")) panel.querySelector<HTMLElement>(".help .primary")!.click();
    else if (panel.querySelector("[data-go=resume]") && !panel.hidden) resume();
  } else if (!repeat && code === "KeyM") toggleMute();
  else if (!repeat && code === "KeyB") toggleMusic();
  if (!playing) return;
  if (code === "KeyH" && !repeat) sound.horn(shift.daily ? "standard" : save.fitted.horn);
  if (!KEYS[code]) return;
  event.preventDefault();
  // Otherwise Space would also press whichever button was used last
  if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  held.add(KEYS[code]);
});
addEventListener("keyup", ({ code }) => { if (KEYS[code]) held.delete(KEYS[code]); });
const pads = [...document.querySelectorAll<HTMLElement>("#pads button")];
for (const pad of pads) {
  const key = pad.dataset.key!;
  const set = (down: boolean) => {
    pad.classList.toggle("down", down);
    if (down && key === "horn") sound.horn(shift.daily ? "standard" : save.fitted.horn);
    else if (down) held.add(key);
    else held.delete(key);
  };
  pad.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    pad.setPointerCapture(event.pointerId);
    set(true);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) pad.addEventListener(type, () => set(false));
  pad.addEventListener("contextmenu", (event) => event.preventDefault());
}
addEventListener("blur", pause);
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

const readInput = (): Input => ({
  throttle: Number(held.has("go")), brake: Number(held.has("brake")), steer: Number(held.has("left")) - Number(held.has("right")), drift: held.has("drift"),
});

// Labels that float over the street

const tags = new Map<string, HTMLElement>();
const used = new Set<string>();
function tag(id: string, className: string, html: string, x: number, y: number) {
  used.add(id);
  let element = tags.get(id);
  if (!element) {
    element = document.createElement("div");
    labels.append(element);
    tags.set(id, element);
  }
  if (element.className !== className) element.className = className;
  if (element.dataset.html !== html) element.innerHTML = element.dataset.html = html;
  element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  return element;
}

/** Labels keep clear of the map. */
let mapArea = new DOMRect();
const measure = () => { mapArea = $("map").getBoundingClientRect(); };

function drawLabels() {
  used.clear();
  const { bus: me } = sim;
  const wanted = sim.wanted();
  const targets = wanted
    .map((count, i) => ({ count, i, away: Math.hypot(place.stops[i].x - me.x, place.stops[i].z - me.z) }))
    .filter(({ count }) => count).sort((a, b) => a.away - b.away).slice(0, innerWidth < 700 ? 2 : 4);
  const taken: { x: number; y: number; half: number }[] = [];
  for (const { count, i, away } of targets) {
    const { name, mark, color } = place.landmarks[i];
    const at = project(place.stops[i].x + place.stops[i].nx * 2.4, 5.6, place.stops[i].z + place.stops[i].nz * 2.4);
    let { x, y } = at;
    let arrow = "";
    if (!at.seen) {
      // Kept at the edge of the screen, pointing the way
      const side = Math.abs(at.nx) < 0.02 ? 0.02 : at.nx;
      const right = at.behind ? side > 0 : side > 0;
      x = right ? innerWidth - 84 : 84;
      y = innerHeight * (at.behind ? 0.52 : 0.36);
      arrow = right ? "▶" : "◀";
    }
    x = clamp(x, 84, innerWidth - 84);
    y = clamp(y, 150, innerHeight * 0.62);
    if (x - 84 < mapArea.right && y > mapArea.top && y - 46 < mapArea.bottom) y = mapArea.bottom + 54;
    while (taken.some((t) => Math.abs(t.x - x) < 150 && Math.abs(t.y - y) < 46)) y += 48;
    taken.push({ x, y, half: 80 });
    const element = tag(`dest${i}`, "tag dest", `<b style="background:${color}">${mark}</b><span>${name}<small>${count} aboard, ${Math.round(away / 10) * 10} m</small></span>${arrow && `<i>${arrow}</i>`}`, x, y);
    element.classList.toggle("back", arrow === "◀");
  }
  const near = sim.groups.map((group) => ({ ...group, away: Math.hypot(group.spot.x - me.x, group.spot.z - me.z) }))
    .filter(({ away, people: queue }) => away < 85 && queue.length).sort((a, b) => a.away - b.away);
  for (const { id, spot, people: queue, dest, patience, regular: friend } of near) {
    const at = project(spot.x - spot.nx * 0.8, 2.7, spot.z - spot.nz * 0.8);
    if (!at.seen) continue;
    const known = friend && regular(friend).name;
    // The nearest people keep their place, and labels further away move up
    for (let tries = 0; tries < 4 && taken.some((t) => Math.abs(t.x - at.x) < t.half + 38 && Math.abs(t.y - at.y) < 42); tries++) at.y -= 43;
    taken.push({ x: at.x, y: at.y, half: 38 });
    const goal = dest === undefined ? undefined : place.landmarks[dest];
    tag(`group${id}`, `tag wait${known ? " known" : patience < 12 ? " hurry" : ""}`, `<b style="background:${goal?.color ?? "#fff"}">${goal?.mark ?? "?"}</b><span>${known ?? queue.length}</span>`, at.x, at.y);
  }
  for (const car of sim.traffic.cars) {
    if (car.kind !== "rival" || Math.hypot(car.x - me.x, car.z - me.z) > 60) continue;
    const at = project(car.x, 3.5, car.z);
    if (at.seen) tag(`rival${car.id}`, "tag rival", "Rival", at.x, at.y);
  }
  if (sim.police && !sim.police.caught) {
    const { spot } = sim.police;
    const at = project(spot.x, 3.4, spot.z);
    if (at.seen && at.depth < 95) tag("police", "tag police", `Speed check: ${Math.round(sim.limit(spot) * 3.6)}`, at.x, at.y);
  }
  const shouting = sim.riders.filter((r) => r.left !== undefined);
  if (shouting.length) {
    const left = Math.max(...shouting.map((r) => r.left!));
    const at = project(me.x, 3.5, me.z);
    const element = tag("shout", "tag call", `<strong lang="zh-HK">有落！</strong><span>Stop by any kerb</span><em><u></u></em>`, at.x, at.y);
    element.querySelector<HTMLElement>("u")!.style.transform = `scaleX(${clamp(left / SHOUT_TIME, 0, 1).toFixed(3)})`;
  }
  for (const [id, element] of tags) {
    if (used.has(id)) continue;
    element.remove();
    tags.delete(id);
  }
}

function setText(id: string, text: string) {
  const element = $(id);
  if (element.textContent !== text) element.textContent = text;
}

/** Words that stay until a new driver has done what they say, underneath any passing message. */
function teach(dt: number) {
  const lesson = lessons?.watch(sim, input, dt);
  if (lessons && !lesson) {
    lessons = undefined;
    say(`Paid! Fill all ${SEATS} seats at once for ${money(FULL_BONUS)} extra.`, "good", 5);
  }
  const message = $("message"), text = lesson?.text ?? "";
  if (clock > messageUntil && message.textContent !== text) {
    message.textContent = text;
    message.className = text && "lesson";
  }
  for (const pad of pads) pad.classList.toggle("hint", pad.dataset.key === lesson?.pad);
}

function drawHud(dt: number) {
  if (attempt) {
    const [label, value] = attempt.progress(sim);
    setText("takings-label", label);
    setText("takings", value);
  } else setText("takings", money(sim.takings));
  $("takings-board").classList.toggle("low", attempt?.mission.goal === "soup" && sim.speed > 50 / 3.6);
  setText("seats", `${sim.riders.length} of ${SEATS}`);
  pips.forEach((pip, i) => {
    const rider = sim.riders[i];
    const color = !rider ? "" : rider.dest === undefined ? "#7d7788" : place.landmarks[rider.dest].color;
    if ((pip as HTMLElement).dataset.color !== color) {
      (pip as HTMLElement).dataset.color = color;
      (pip as HTMLElement).style.background = color;
    }
  });
  const left = Math.ceil(sim.left);
  setText("clock", `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
  $("clock-board").classList.toggle("low", left <= 20);
  if (left <= 10 && left !== lastTick) {
    lastTick = left;
    sound.tick();
  }
  $("combo").hidden = !sim.combo || (attempt && attempt.mission.goal !== "combo") || false;
  if (sim.combo) {
    setText("combo-count", String(sim.combo));
    setText("combo-tips", attempt ? "Keep going" : sim.bonus > 1 ? `Tips ×${sim.bonus}` : `${DOUBLE - sim.combo} more for ×2`);
    $("combo-left").style.transform = `scaleX(${clamp(sim.comboLeft / sim.comboTime, 0, 1).toFixed(3)})`;
    $("combo").classList.toggle("hot", sim.bonus > 1);
  }
  drawSpeed(speedCanvas, sim.speed * 3.6);
  $("speed").classList.toggle("over", sim.isBeeping);
  teach(dt);
  const chatter = radio.listen(sim);
  if (chatter) talk("Radio", "對講機", chatter, "radio");
  drawTalk();
  map.draw(sim, clock);
  drawLabels();
}

// Camera

let look = 0;
let distance = 9;
let snap = true;
function aimCamera(dt: number) {
  const { x, z, heading, forward } = sim.bus;
  const tall = innerHeight > innerWidth;
  const behind = forward < -1.5 ? 0 : Math.atan2(sim.bus.slide, Math.max(6, Math.abs(forward))) * 0.5;
  const facing = heading + behind;
  look = snap ? facing : look + wrap(facing - look) * Math.min(1, dt * 4.6);
  const sin = Math.sin(look), cos = Math.cos(look);
  // Comes closer rather than going through a building
  const most = tall ? 12 : 9.6;
  let room = most;
  while (room > 4.2 && place.kerb(x - sin * room, z - cos * room).distance < -1.3) room -= 0.3;
  distance = snap ? room : distance + (room - distance) * Math.min(1, dt * (room < distance ? 12 : 2.5));
  shake = Math.max(0, shake - dt * 2.2);
  const jolt = still.matches ? 0 : shake * shake * 0.35;
  camera.position.set(x - sin * distance + Math.sin(clock * 73) * jolt, 4.3 + (most - distance) * 0.28 + Math.sin(clock * 61) * jolt, z - cos * distance);
  camera.lookAt(x + sin * 7, 1.9, z + cos * 7);
  const wide = (tall ? 74 : 58) + (still.matches ? 0 : clamp(forward - 8, 0, 18) * 0.7);
  camera.fov = snap ? wide : camera.fov + (wide - camera.fov) * Math.min(1, dt * 3);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  snap = false;
}

let nextStrike = 0;
const middle = new THREE.Vector3(), sight = new Sight();
/** Looks back at the front of the bus from the street, for the picture people share. */
function pose() {
  const { x, z, heading } = sim.bus, fx = Math.sin(heading), fz = Math.cos(heading);
  // From whichever side has nothing in the way
  const spots = [[-3.6, 9.5], [-1.6, 10.5], [3, 9.5], [-5.5, 8]].map(([side, ahead]) => ({ x: x + fx * ahead + fz * side, z: z + fz * ahead - fx * side }));
  const clear = (at: { x: number; z: number }) => place.kerb(at.x, at.z).distance > 0.5
    && sim.traffic.cars.every((car) => [0, 0.35, 0.7].every((t) => Math.hypot(at.x + (x - at.x) * t - car.x, at.z + (z - at.z) * t - car.z) > 3));
  const at = spots.find(clear) ?? spots[0];
  camera.position.set(at.x, 1.5, at.z);
  camera.lookAt(x + fx * 1.5, 2.5, z + fz * 1.5);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(31)) / Math.min(camera.aspect, 1080 / 860)));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  snap = true;
}

function draw(dt: number, posing = false) {
  if (posing) pose();
  else aimCamera(dt);
  middle.set(sim.bus.x, 0, sim.bus.z);
  bus.update(sim, input.brake > 0 || sim.speed < 0.2, clock, dt);
  // Nothing out of sight needs drawing
  sight.solids = city.solids;
  sight.aim(camera);
  cars.update(sim.traffic.cars, clock, sight);
  people.update(sim.groups, middle, clock, dt, sight);
  city.update(sim.time, sight);
  const wanted = sim.wanted();
  city.landmarks.forEach((landmark, i) => landmark.update(playing ? wanted[i] : 0, clock));
  check.group.visible = Boolean(sim.police);
  if (sim.police) {
    const { x, z, nx, nz } = sim.police.spot;
    check.group.position.set(x, 0.12, z);
    check.group.rotation.y = Math.atan2(nx, nz);
  }
  check.update(clock);
  if (playing && shift.weather === "storm" && clock > nextStrike) {
    nextStrike = clock + 14 + Math.random() * 16;
    if (!still.matches) stage.strike();
    sound.thunder();
  }
  stage.render(clock, sim.bus.vx, sim.bus.vz, place.inTunnel(camera.position.x, camera.position.z), dt);
}

let drawn = 0;
addEventListener("resize", () => {
  stage.resize();
  drawn = 0;
  measure();
});
const timer = new THREE.Timer();
timer.connect(document);
let quality = stage.quality;
function frame(time: number) {
  timer.update(time);
  // The first frame can be stamped earlier than the moment the page started
  const passed = Math.max(0, timer.getDelta());
  const dt = Math.min(0.05, passed);
  if ((playing || driver) && !loader.covering) {
    if (stage.watch(passed) && stage.quality !== quality) {
      quality = stage.quality;
      try {
        disk?.setItem(DETAIL, String(quality));
      } catch {
        // Full or refused, so it finds out again next time
      }
    }
    clock += dt;
    spare += dt;
    while (spare >= STEP && (playing || driver)) {
      spare -= STEP;
      input = driver ? driver.drive(sim, STEP) : readInput();
      sim.step(STEP, input);
      attempt?.step(sim, STEP);
      if (attempt?.over && playing) debrief(attempt);
      if (driver && sim.finished) {
        prepare({ ...shift, seed: randomSeed() });
      }
    }
    if (playing) {
      sound.update(sim.speed, input.throttle, sim.bus.slide, sim.isBeeping, place.inTunnel(sim.bus.x, sim.bus.z));
    }
    draw(dt);
    if (playing) drawHud(dt);
  } else {
    stage.rest();
    // Nothing moves while paused, so phones can cool down
    if (time - drawn < 120) return;
    drawn = time;
    draw(0);
  }
}
title();
sound.setMusic(save.music);
const loop = (time: number) => {
  frame(time);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
void reveal().then(keep);

/** Lets the game be installed, and played with no connection. */
async function keep() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    const { active } = await navigator.serviceWorker.ready;
    active?.postMessage(performance.getEntriesByType("resource").map(({ name }) => name));
  } catch {
    // Some private windows refuse, and the game works without it
  }
}

if (import.meta.env.DEV) Object.assign(window, { yaulok: { get sim() { return sim; }, get quality() { return stage.quality; }, save, start, garage, dateKey, auto(on: boolean) { driver = on ? new Driver() : undefined; }, stage, sight, redraw: () => draw(0), look(x: number, z: number, heading: number) { Object.assign(sim.bus, { x, z, heading }); snap = true; } } });
