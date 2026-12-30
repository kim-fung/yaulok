/** The loading screen. Its movement is all in style.css, so that it carries on while the city is being built. */
const root = document.getElementById("loader")!;
const words = document.getElementById("loader-words")!;
const bar = document.getElementById("loader-seats")!;
const seats = [...bar.children];
/** Everything else on the page, which can't be used until the loading screen has gone. */
const others = ["hud", "panel"].map((id) => document.getElementById(id)!);

let covering = true;
let full = 0;
let leaving = 0;
for (const element of others) element.inert = true;

/** Waits until the browser has shown the latest changes. Hidden tabs never do, so it doesn't wait for long. */
export const painted = () => Promise.race([
  new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  new Promise((done) => setTimeout(done, 150)),
]);

export const loader = {
  get covering() { return covering; },

  /** Seats fill up as things load, from 0 to 1, and nobody gets off. */
  fill(share: number) {
    full = Math.max(full, Math.round(share * seats.length));
    seats.forEach((seat, i) => seat.classList.toggle("on", i < full));
    bar.setAttribute("aria-valuenow", String(Math.round((full / seats.length) * 100)));
  },

  async cover(text: string) {
    clearTimeout(leaving);
    covering = true;
    full = 0;
    this.fill(0);
    words.textContent = text;
    root.hidden = false;
    root.classList.remove("gone");
    for (const element of others) element.inert = true;
    await painted();
  },

  /** The bus drives off, and the game can be used straight away. */
  uncover() {
    covering = false;
    this.fill(1);
    root.classList.add("gone");
    for (const element of others) element.inert = false;
    leaving = window.setTimeout(() => { root.hidden = true; }, 700);
  },
};