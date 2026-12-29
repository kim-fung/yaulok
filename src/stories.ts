/** Regular passengers, whose stories move on a chapter each time you get them where they are going. */
import type { PlaceId } from "./plan.ts";

export interface Regular {
  id: string;
  name: string;
  zh: string;
  place: PlaceId;
  /** Which landmark they want. */
  dest: number;
  /** What each chapter says on the way, and then as they get off. */
  chapters: { ride: string[]; bye: string }[];
  /** Given at the end of the last chapter. */
  gift: string;
}

export const REGULARS: Regular[] = [
  {
    id: "fong", name: "Auntie Fong", zh: "芳姨", place: "kowloon", dest: 0, gift: "blossom",
    chapters: [
      { ride: ["Flower Market, young one. Mind the buckets, they're full.", "Forty-five years I've sold flowers on that corner. Never once been late."], bye: "On time. Here, keep the change." },
      { ride: ["My daughter rang from Toronto. She says I should retire.", "Retire and do what? Watch snow?"], bye: "She means well. She always means well." },
      { ride: ["The landlord wants the stall back after New Year.", "I haven't told my daughter. Don't you tell her either."], bye: "Peach blossom sells best at New Year. One last good one." },
      { ride: ["You'll never guess who's minding the stall right now.", "She flew in on Tuesday. She's already moved everything around.", "She talked to the landlord too. Five more years, he says. My girl!"], bye: "Come by for flowers. And your bus needs some colour, so I've seen to it." },
    ],
  },
  {
    id: "kit", name: "Ah Kit", zh: "阿傑", place: "kowloon", dest: 2, gift: "lastreel",
    chapters: [
      { ride: ["Cinema, please. I run the projector.", "Real film. We're the last ones on this side of the harbour."], bye: "Lights down in ten minutes. Thanks!" },
      { ride: ["Eleven people came last night. One was asleep.", "He snored in time with the music, though."], bye: "Twelve tonight. I can feel it." },
      { ride: ["They've sold the building. We close at the end of the month.", "I get to choose the last film. No idea what to pick."], bye: "Something with a minibus in it, maybe." },
      { ride: ["Last showing tonight. Have you seen the queue?", "It goes right round the block. People brought their grandchildren.", "A man from the film archive wants the projector. And me with it!"], bye: "I took this off the front of the building. It belongs on a bus." },
    ],
  },
  {
    id: "lam", name: "Dr Lam", zh: "林醫生", place: "hills", dest: 1, gift: "melody",
    chapters: [
      { ride: ["Hospital, please. If I fall asleep, shout.", "This is my third night shift in a row."], bye: "I'm awake! I'm awake. Thank you." },
      { ride: ["My exam's on Friday. Ask me anything about kidneys.", "...Actually, please don't."], bye: "Two of them. There are two kidneys. Good start." },
      { ride: ["I failed. By one mark.", "A patient made me congee to cheer me up. From her hospital bed!"], bye: "I'll sit it again. Obviously I'll sit it again." },
      { ride: ["Notice anything? New badge.", "I passed! Highest mark in the group.", "The congee lady cried. I cried. The porter cried."], bye: "You've heard my ringtone a hundred times. You may as well have it." },
    ],
  },
  {
    id: "shing", name: "Uncle Shing", zh: "成叔", place: "hills", dest: 7, gift: "shing",
    chapters: [
      { ride: ["Terminus. And keep both hands on the wheel.", "I drove this road for thirty-one years. I'll be watching."], bye: "Hm. I've seen worse." },
      { ride: ["You brake too late for the reservoir bend.", "In my day we had no speed display. We had fear."], bye: "Better. Don't let it go to your head." },
      { ride: ["When this tunnel opened, I was the first minibus through it.", "My wife was the only passenger. She said I drove too fast."], bye: "She was right. She usually was." },
      { ride: ["The doctor's told me no more night buses. This is my last one.", "I've ridden with every driver on this route, you know.", "You're the only one I'd let drive my wife."], bye: "I painted this board myself in 1978. It's yours now. Look after it." },
    ],
  },
];

export const regular = (id: string) => REGULARS.find((r) => r.id === id)!;

/** Regulars on a route who still have something to say, with those furthest behind first. */
export const waiting = (place: PlaceId, told: Record<string, number>) =>
  REGULARS.filter((r) => r.place === place && (told[r.id] ?? 0) < r.chapters.length).sort((a, b) => (told[a.id] ?? 0) - (told[b.id] ?? 0));
