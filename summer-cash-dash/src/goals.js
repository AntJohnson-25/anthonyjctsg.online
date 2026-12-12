// The "what next?" card for the first day or two, then the dream tracker. Each goal names a place the arrow can
// point at. When it gets late, the card says to head home.
import * as E from "./econ.js";
import { S } from "./state.js";
import { G } from "./ctx.js";
import { visiting, visitGoal } from "./coop.js";
import { whereAmI } from "./evening.js";

const best = (it) => E.bestOffer(it, S.daily.market, S.day).shop;
export const GOALS = [
  { icon: "👵", text: "Help Grandma Lou with a job", target: "grandma", done: () => S.stickers.includes("firstjob") },
  { icon: "🛒", text: "Buy a Lemonade kit at the Corner Market", target: "market", done: () => S.supplies.cups > 0 || S.totals.cups > 0 },
  { icon: "🍋", text: "Open your lemonade stand (try the park!)", target: "stand_park", done: () => S.totals.cups > 0 },
  { icon: "🏷️", text: "Buy something cheap at a yard sale", target: "sale", done: () => S.backpack.length > 0 || S.totals.flips > 0 },
  { icon: "💰", text: "Sell it for more at a shop!", target: () => (S.backpack[0] ? best(S.backpack[0]) : "toyswap"), done: () => S.totals.flips > 0 },
  { icon: "📸", text: "Film a ShineCam dance at the fountain", target: "fountain", done: () => S.totals.videos > 0 },
  { icon: "🛏️", text: "When it gets dark, go home to bed", target: "home", done: () => S.day > 1 }
];

// Current goal (advancing past finished ones), or null when the tutorial is over.
export function currentGoal() {
  // a job out in the town (car wash, dog walk) says what's next
  if (G.job && G.job.goal) return G.job.goal();
  if (visiting()) return visitGoal();   // playing as the cousin in their town (coop.js)
  if (G.evening) return { icon: "🏠", text: "Family time!", target: null };   // dinner, dance, play, bed (evening.js)
  // 2026-12-12 (user): "when we are in the house already granny shouldn't be telling us to head home": the late card
  // (and Grandma Lou's "late" line, main.js speaks g.late) is only for a kid who is out in the town
  if (S.time >= 18.5) {
    const w = whereAmI();
    if (w === "in") return { icon: "🏠", text: "You're home! Dinner's at 7", target: null };
    if (w === "yard") return { icon: "🍝", text: "Dinner's at 7! Stay close to the house", target: null };
    return { icon: "🌙", text: "It's getting late! Go home to bed", target: "home", late: true };
  }
  while (S.tutorial < GOALS.length && GOALS[S.tutorial].done()) S.tutorial++;
  if (S.tutorial >= GOALS.length) return null;
  const g = GOALS[S.tutorial];
  return { icon: g.icon, text: g.text, target: typeof g.target === "function" ? g.target() : g.target };
}
