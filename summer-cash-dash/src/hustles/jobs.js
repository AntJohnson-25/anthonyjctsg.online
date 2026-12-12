// Odd jobs: neighbours with a ❗ have one job each day; Grandma Lou always has one (a little less pay).
// Every job happens out in the town (fieldjobs.js): wash the car, walk the dog, and (2026-12-09, replacing the tap
// mini-games) mow the back lawn with a real mower, water the roses with the hose, tidy the garage.
// Every job ends with a handshake with the client, then the pay.
import { S, earn, sticker, emit, save, venture, ventureMade } from "../state.js";
import { JOBS } from "../econ.js";
import { house } from "../town.js";
import { panel, h, btn, coin, toast } from "../ui.js";
import { playMini } from "../minigames.js";
import { hostGone, npcs } from "../npcs.js";
import { G } from "../ctx.js";
import { FIELD, startFieldJob, shakeHands } from "./fieldjobs.js";

export const jobAt = (id) => S.daily.jobs.find((j) => j.house === id && !j.done);
const GRANDMA_ORDER = ["water", "carwash", "mow", "garage", "dogwalk"];
export const grandmaJob = () => (S.daily.grandmaJobs < GRANDMA_ORDER.length ? GRANDMA_ORDER[S.daily.grandmaJobs] : null);

export function openJob(houseId) {
  const isGrandma = houseId === "grandma";
  const hs = house(houseId);
  if (G.job) { toast("Finish the job you're on first!", { icon: (JOBS[G.job.type] || {}).icon || "🧽" }); return; }
  const type = isGrandma ? grandmaJob() : jobAt(houseId)?.type;
  // what Grandma Lou says as it opens: broke -> her $5, no job left -> thanks, else the offer
  const broke = isGrandma && S.wallet === 0 && !S.backpack.length && !S.daily.grandmaGift && S.supplies.cups === 0;
  const sayKey = broke ? "grandmabroke" : !type ? (isGrandma ? "grandmadone" : "jobsdone") : isGrandma ? "grandmajob" : "job";
  const p = panel({ title: hs.name, icon: isGrandma ? "👵" : "🏠", sayKey });
  // Grandma helps out if you're totally broke
  if (broke) {
    p.body.append(h("p", { class: "say" }, "Oh sweetie, your wallet is empty! Here's $5 to get you started. 💝"),
      btn("Thank you, Grandma!", () => { S.daily.grandmaGift = true; earn(5, "gift"); p.close(); toast("Grandma gave you $5!", { icon: "👵", say: true, key: "grandmagift" }); }, { icon: "🤗", cls: "go" }));
    return;
  }
  if (!type) {
    p.body.append(h("p", { class: "say" }, isGrandma ? "You've helped me so much today! Go have some fun, sweetie. 🍪" : "Thanks for your help today!"));
    p.body.append(btn("Bye!", () => p.close(), { icon: "👋" }));
    return;
  }
  const J = JOBS[type];
  const pay = isGrandma ? Math.max(2, J.pay - 1) : J.pay;
  const client = { houseId, name: hs.name, actor: isGrandma ? npcs.grandma : npcs.hosts[houseId] };
  // shake on it, then get paid; after() = the field job's clean-up (the car drives off, the dog goes home)
  // (the person at the door right now: the host can be re-made between taking the job and getting paid)
  const finish = (stars, after) => shakeHands(isGrandma ? npcs.grandma : npcs.hosts[houseId] || client.actor, () => {
    if (after) after();
    // an odd-job crew with a friend (friends.js): a $3 team bonus, and the pay goes into the partners' split
    const crew = venture() && venture().kind === "jobs" ? 3 : 0;
    const total = pay + (stars - 1) + crew;
    earn(total, "jobs");
    ventureMade("jobs", total);
    sticker("firstjob");
    if (isGrandma) S.daily.grandmaJobs++;
    else { const jb = jobAt(houseId); if (jb) jb.done = true; const sale = S.daily.sales[houseId]; if (!sale || sale.every((q) => q.sold)) hostGone(houseId); }   // (still selling: they stay at the table)
    toast(`${hs.name}: "Thank you!" You earned $${total}` + (crew ? " (with the $3 team bonus!)" : ""), { icon: "💰", say: !crew, key: "jobdone" });
    emit("progress", "job");
    save(); G.refreshWorld();
  });
  p.body.append(
    h("div", { class: "jobcard" }, h("div", { class: "jicon" }, J.icon), h("div", null, h("div", { class: "big" }, J.name), h("div", null, "Pays ", coin(pay), " (more for ⭐⭐⭐!)"))),
    h("p", { class: "say" }, isGrandma ? "Could you help me out, sweetie?" : "Hi! Can you help me with a job today?"),
    btn("Let's do it!", () => {
      p.close(true);
      if (FIELD[type]) startFieldJob(type, client, finish);
      else playMini(type, { icon: J.icon, doneLabel: "Get paid", doneIcon: "💰", onDone: (stars) => finish(stars) });
    }, { icon: "💪", cls: "go" }),
    btn("Maybe later", () => p.close(), { icon: "👋" })
  );
}
