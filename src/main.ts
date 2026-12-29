import * as THREE from "three";
import { Driver } from "./bot.ts";
import { buildCity } from "./city.ts";
import { StreetMap, drawSpeed } from "./map.ts";
import { People } from "./people.ts";
import { LANDMARKS, clamp, kerb, stops, wrap } from "./plan.ts";
import { FINE, FULL_BONUS, SEATS, SHOUT_TIME, Sim, rank, type Input, type SimEvent } from "./sim.ts";
import { Sound } from "./sound.ts";
import { Stage } from "./stage.ts";
import "./style.css";
import { Cars, Minibus, speedCheck } from "./vehicles.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STEP = 1 / 60;
const BEST = "yaulok-best";
const money = (amount: number) => `${amount < 0 ? "-" : ""}$${Math.abs(amount).toLocaleString("en")}`;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(hover: none) and (pointer: coarse)");

const view = $<HTMLCanvasElement>("view");
const panel = $("panel");
const hud = $("hud");
const labels = $("labels");

function createStage() {
  try {
    return new Stage(view);
  } catch (error) {
    panel.innerHTML = `<div class="card"><h1>This browser can't draw the city</h1><p>Yau Lok needs WebGL. Try turning on hardware acceleration, or use another browser.</p></div>`;
    throw error;
  }
}

const stage = createStage();
const { scene, camera } = stage;
const city = buildCity(scene);
const bus = new Minibus(scene);
const people = new People(scene);
const check = speedCheck();
scene.add(check.group);
const sound = new Sound();
const map = new StreetMap($<HTMLCanvasElement>("map"));
const speedCanvas = $("speed").querySelector("canvas")!;
$("pips").innerHTML = "<i></i>".repeat(SEATS);
const pips = [...$("pips").children];

let sim = newSim();
const cars = new Cars(scene, sim.traffic.cars);
/** The title screen plays itself. */
let driver: Driver | undefined = new Driver();
let playing = false;
let clock = 0;
let spare = 0;
let shake = 0;
let messageUntil = 0;
let lesson = 0;
let lastTick = 0;
let input: Input = { throttle: 0, brake: 0, steer: 0, drift: false };
const held = new Set<string>();

function newSim() {
  return new Sim((event) => onEvent(event), Math.floor(Math.random() * 1e9));
}

function say(text: string, tone = "", seconds = 3) {
  const message = $("message");
  message.textContent = text;
  message.className = tone;
  messageUntil = clock + seconds;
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
  element.style.left = `${at.x + (tone === "good" ? 0 : 90)}px`;
  element.style.top = `${at.y - 10}px`;
  element.addEventListener("animationend", () => element.remove());
  labels.append(element);
  return element;
}

function onEvent(event: SimEvent) {
  if (event.type === "boarded") {
    const { spot } = event.group;
    people.walk(new THREE.Vector3(spot.x - spot.nx * 0.6, 0, spot.z - spot.nz * 0.6), bus.doorway(), event.person.id, false);
  } else if (event.type === "alighted") {
    const edge = kerb(sim.bus.x, sim.bus.z);
    const from = bus.doorway();
    const along = (Math.random() - 0.5) * 7;
    people.walk(from, new THREE.Vector3(sim.bus.x - edge.nx * (edge.distance + 2.6) + edge.nz * along, 0, sim.bus.z - edge.nz * (edge.distance + 2.6) + edge.nx * along), event.rider.id, true);
  }
  if (!playing) return;
  switch (event.type) {
    case "boarded":
      sound.board();
      if (lesson === 0 && !event.group.people.length) {
        lesson = 1;
        say(`They want the ${LANDMARKS[event.group.dest!].name}. Follow its label and stop in the lit bay.`, "", 7);
      }
      break;
    case "alighted":
      sound.coins(event.rider.id % 5);
      pay(event.pay);
      if (lesson === 1) {
        lesson = 2;
        say(`Paid! Fill all ${SEATS} seats at once for ${money(FULL_BONUS)} extra.`, "", 5);
      }
      break;
    case "shout": {
      const { dest, id } = event.rider;
      sound.shout(dest === undefined ? "街口有落，唔該！" : `${LANDMARKS[dest].zh}有落，唔該！`, id);
      if (dest === undefined) say("“Yau lok!” Someone wants off. Stop by any kerb!", "shout", 4);
      break;
    }
    case "late":
      sound.bad();
      say("Too slow. No tip from that one.", "bad");
      break;
    case "missed":
      sound.bad();
      say(`You drove past the ${LANDMARKS[event.dest].name}! They're not happy.`, "bad");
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
    case "scrape": sound.scrape(); break;
    case "stolen":
      if (Math.hypot(event.x - sim.bus.x, event.z - sim.bus.z) < 80) say("A rival minibus is taking your passengers!", "bad");
      break;
    case "policeAhead": say("Speed check ahead! Keep under 50.", "police", 4); break;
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

function readBest() {
  try {
    return Number(localStorage.getItem(BEST)) || 0;
  } catch {
    return 0;
  }
}

function title() {
  const best = readBest();
  playing = false;
  driver = new Driver();
  sim = newSim();
  people.clear();
  labels.replaceChildren();
  tags.clear();
  hud.hidden = true;
  snap = true;
  show(`<div class="card title">
    <h1 tabindex="-1"><span lang="zh-HK">有落</span> Yau Lok</h1>
    <p>It's a wet night in Kowloon and you've got a red minibus. No timetable, no fixed stops. Pick people up, and pull over when they shout.</p>
    <dl class="keys">${touch.matches
      ? `<dt>Steer</dt><dd>◀ ▶ on the left</dd><dt>Drive</dt><dd>Go and Brake on the right</dd>`
      : `<dt>Drive</dt><dd><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows</dd><dt>Slide round corners</dt><dd><kbd>Space</kbd></dd><dt>Horn</dt><dd><kbd>H</kbd></dd>`}
      <dt>Doors</dt><dd>Stop by the kerb</dd></dl>
    <div class="actions"><button class="primary" type="button" data-go="start">Start the shift</button><span>3 minutes${best ? `. Best: ${money(best)}` : ""}</span></div>
  </div>`);
}

function start() {
  sound.start();
  driver = undefined;
  sim = newSim();
  people.clear();
  labels.replaceChildren();
  tags.clear();
  release();
  clock = spare = shake = lesson = lastTick = 0;
  snap = true;
  panel.hidden = true;
  hud.hidden = false;
  measure();
  playing = true;
  say("Pull in beside the people waving on the left.", "", 9);
}

function pause() {
  if (!playing) return;
  playing = false;
  release();
  sound.suspend();
  show(`<div class="card"><h1 tabindex="-1">Paused</h1>
    <p>Coloured dots on the map are people waiting. The colour is where they want to go, and white means anywhere.</p>
    <div class="actions"><button class="primary" type="button" data-go="resume">Carry on</button><button type="button" data-go="start">Restart</button><button type="button" data-go="title">Quit</button></div></div>`);
}

function resume() {
  sound.start();
  panel.hidden = true;
  playing = true;
}

function finish() {
  playing = false;
  release();
  sound.quiet();
  sound.full();
  const { takings, carried, crashes, fines, topSpeed, riders } = sim;
  const best = readBest();
  const record = takings > best;
  try {
    if (record) localStorage.setItem(BEST, String(takings));
  } catch {
    // Private windows may refuse storage, and the game works without it
  }
  hud.hidden = true;
  labels.replaceChildren();
  tags.clear();
  const { name, zh } = rank(takings);
  show(`<div class="card">
    <h1 tabindex="-1"><span lang="zh-HK">${zh}</span> ${name}</h1>
    <p class="sum">${money(takings)}</p>
    <p>${record ? "Your best shift yet." : `Your best is ${money(best)}.`}</p>
    <dl><dt>Passengers delivered</dt><dd>${carried}</dd><dt>Still aboard at the end</dt><dd>${riders.length}</dd><dt>Crashes</dt><dd>${crashes}</dd><dt>Speeding fines</dt><dd>${fines}</dd><dt>Top speed</dt><dd>${Math.round(topSpeed * 3.6)} km/h</dd></dl>
    <div class="actions"><button class="primary" type="button" data-go="start">Drive again</button><button type="button" data-go="title">Title screen</button></div>
  </div>`);
}

panel.addEventListener("click", (event) => {
  const go = (event.target as HTMLElement).closest("button")?.dataset.go;
  if (go === "start") start();
  else if (go === "resume") resume();
  else if (go === "title") title();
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
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const { code, repeat } = event;
  if (!repeat && (code === "KeyP" || code === "Escape")) {
    if (playing) pause();
    else if (panel.querySelector("[data-go=resume]") && !panel.hidden) resume();
  } else if (!repeat && code === "KeyM") toggleMute();
  if (!playing) return;
  if (code === "KeyH" && !repeat) sound.horn();
  if (!KEYS[code]) return;
  event.preventDefault();
  // Otherwise Space would also press whichever button was used last
  if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  held.add(KEYS[code]);
});
addEventListener("keyup", ({ code }) => { if (KEYS[code]) held.delete(KEYS[code]); });
for (const pad of document.querySelectorAll<HTMLElement>("#pads button")) {
  const key = pad.dataset.key!;
  const set = (down: boolean) => {
    pad.classList.toggle("down", down);
    if (down && key === "horn") sound.horn();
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
    .map((count, i) => ({ count, i, away: Math.hypot(stops[i].x - me.x, stops[i].z - me.z) }))
    .filter(({ count }) => count).sort((a, b) => a.away - b.away).slice(0, innerWidth < 700 ? 2 : 4);
  const taken: { x: number; y: number; half: number }[] = [];
  for (const { count, i, away } of targets) {
    const { name, mark, color } = LANDMARKS[i];
    const at = project(stops[i].x + stops[i].nx * 2.4, 5.6, stops[i].z + stops[i].nz * 2.4);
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
  for (const { id, spot, people: queue, dest, patience } of near) {
    const at = project(spot.x - spot.nx * 0.8, 2.7, spot.z - spot.nz * 0.8);
    if (!at.seen) continue;
    // The nearest people keep their place, and labels further away move up
    for (let tries = 0; tries < 4 && taken.some((t) => Math.abs(t.x - at.x) < t.half + 38 && Math.abs(t.y - at.y) < 42); tries++) at.y -= 43;
    taken.push({ x: at.x, y: at.y, half: 38 });
    const place = dest === undefined ? undefined : LANDMARKS[dest];
    tag(`group${id}`, `tag wait${patience < 12 ? " hurry" : ""}`, `<b style="background:${place?.color ?? "#fff"}">${place?.mark ?? "?"}</b><span>${queue.length}</span>`, at.x, at.y);
  }
  for (const car of sim.traffic.cars) {
    if (car.kind !== "rival" || Math.hypot(car.x - me.x, car.z - me.z) > 60) continue;
    const at = project(car.x, 3.5, car.z);
    if (at.seen) tag(`rival${car.id}`, "tag rival", "Rival", at.x, at.y);
  }
  if (sim.police && !sim.police.caught) {
    const { spot } = sim.police;
    const at = project(spot.x, 3.4, spot.z);
    if (at.seen && at.depth < 95) tag("police", "tag police", "Speed check: 50", at.x, at.y);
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

function drawHud() {
  setText("takings", money(sim.takings));
  setText("seats", `${sim.riders.length} of ${SEATS}`);
  pips.forEach((pip, i) => {
    const rider = sim.riders[i];
    const color = !rider ? "" : rider.dest === undefined ? "#7d7788" : LANDMARKS[rider.dest].color;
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
  drawSpeed(speedCanvas, sim.speed * 3.6);
  $("speed").classList.toggle("over", sim.isBeeping);
  if (clock > messageUntil && $("message").textContent) say("");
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
  while (room > 4.2 && kerb(x - sin * room, z - cos * room).distance < -1.3) room -= 0.3;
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

const middle = new THREE.Vector3();
function draw(dt: number) {
  aimCamera(dt);
  middle.set(sim.bus.x, 0, sim.bus.z);
  bus.update(sim, input.brake > 0 || sim.speed < 0.2, clock, dt);
  cars.update(sim.traffic.cars, clock);
  people.update(sim.groups, middle, clock, dt);
  city.update(sim.time);
  const wanted = sim.wanted();
  city.landmarks.forEach((landmark, i) => landmark.update(playing ? wanted[i] : 0, clock));
  check.group.visible = Boolean(sim.police);
  if (sim.police) {
    const { x, z, nx, nz } = sim.police.spot;
    check.group.position.set(x, 0.12, z);
    check.group.rotation.y = Math.atan2(nx, nz);
    check.update(clock);
  }
  stage.render(clock, sim.bus.vx, sim.bus.vz);
}

addEventListener("resize", () => {
  stage.resize();
  measure();
});
const timer = new THREE.Timer();
timer.connect(document);
stage.watch(0);
function frame(time: number) {
  timer.update(time);
  const passed = timer.getDelta();
  const dt = Math.min(0.05, passed);
  stage.watch(passed);
  if (playing || driver) {
    clock += dt;
    spare += dt;
    while (spare >= STEP && (playing || driver)) {
      spare -= STEP;
      input = driver ? driver.drive(sim, STEP) : readInput();
      sim.step(STEP, input);
      if (driver && sim.finished) {
        sim = newSim();
        snap = true;
      }
    }
    if (playing) {
      sound.update(sim.speed, input.throttle, sim.bus.slide, sim.isBeeping);
    }
    draw(dt);
    if (playing) drawHud();
  } else draw(0);
}
title();
requestAnimationFrame(() => document.body.classList.add("ready"));
(function loop(time: number) {
  frame(time);
  requestAnimationFrame(loop);
})(performance.now());

if (import.meta.env.DEV) Object.assign(window, { yaulok: { get sim() { return sim; }, get quality() { return stage.quality; }, auto(on: boolean) { driver = on ? new Driver() : undefined; }, stage } });
