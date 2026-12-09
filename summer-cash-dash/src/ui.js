// DOM helpers: panels (a stack of overlays), big buttons, toasts, money pop-ups, the HUD and the action button.
import { speak, sfx, stopSpeech, hasLine } from "./audio.js";
import { padFocusFirst } from "./input.js";

export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "html") e.innerHTML = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
// Gold coin + amount
export const coin = (n, big) => h("span", { class: "money" + (big ? " big" : "") }, h("i", { class: "coin" }), "$" + Math.round(n));

// A big friendly button. opts: { icon, sub, cls, disabled, title }
export function btn(label, onClick, o = {}) {
  const b = h("button", { class: "btn " + (o.cls || ""), disabled: o.disabled, title: o.title },
    o.icon ? h("span", { class: "bi" }, o.icon) : null,
    h("span", { class: "bl" }, label, o.sub ? h("small", null, o.sub) : null));
  b.addEventListener("click", (e) => { e.stopPropagation(); if (b.disabled) return; sfx.tap(); onClick && onClick(e); });
  return b;
}

// ---------------------------------------------------------------- panels
const stack = [];
export const anyPanel = () => stack.length > 0;
export const blocking = () => stack.some((p) => !p.live);
export function panel(o = {}) {
  const root = document.getElementById("overlays");
  const body = h("div", { class: "pbody" });
  const title = h("span", { class: "ptitle" }, o.title || "");
  const head = h("div", { class: "phead" },
    o.icon ? h("span", { class: "picon" }, o.icon) : null, title,
    // 🔊 = hear Grandma Lou say it again (only on panels she has a line for)
    o.say !== false && hasLine(o.sayKey) ? h("button", { class: "iconbtn", title: "Hear it again", onclick: () => speak("", o.sayKey) }, "🔊") : null,
    o.noClose ? null : h("button", { class: "iconbtn close", title: "Close", onclick: () => { sfx.tap(); p.close(); } }, "✕"));
  const el = h("div", { class: "overlay" + (o.live ? " live" : "") + (o.cls ? " " + o.cls : "") },
    h("div", { class: "panel" + (o.wide ? " wide" : "") }, head, body));
  el.addEventListener("pointerdown", (e) => { if (e.target === el && !o.noClose && !o.modal) p.close(); });
  root.append(el);
  const p = {
    el, body, live: !!o.live, closed: false, sayText: o.sayText,
    setTitle(t) { title.textContent = t; },
    clear() { body.innerHTML = ""; return body; },
    close(silent) {
      if (p.closed) return;
      p.closed = true; el.remove();
      const i = stack.indexOf(p); if (i >= 0) stack.splice(i, 1);
      stopSpeech();
      if (o.onClose && !silent) o.onClose();
    }
  };
  stack.push(p);
  if (o.say !== false && o.title) speak(o.sayText || o.title, o.sayKey);
  padFocusFirst();
  return p;
}
export function closeTop() {
  const p = stack[stack.length - 1];
  if (p && !p.el.querySelector(".pclose-lock")) { p.close(); return true; }
  return false;
}
export function closeAll() { while (stack.length) stack[stack.length - 1].close(true); }
export const topPanel = () => stack[stack.length - 1];

// ---------------------------------------------------------------- toasts + pop-ups
export function toast(text, o = {}) {
  const box = document.getElementById("toasts");
  const t = h("div", { class: "toast" + (o.cls ? " " + o.cls : "") }, o.icon ? h("span", { class: "ti" }, o.icon) : null, h("span", null, text));
  box.append(t);
  while (box.children.length > 3) box.firstChild.remove();
  if (o.say) speak(text, o.key);
  setTimeout(() => t.classList.add("out"), o.ms || 3200);
  setTimeout(() => t.remove(), (o.ms || 3200) + 500);
}
export function pop(text, cls = "") {
  const e = h("div", { class: "pop " + cls }, text);
  document.getElementById("pops").append(e);
  setTimeout(() => e.remove(), 1600);
}
// "Paid $2 → sold for $5 → made $3!" with coins
export function profitCard(paid, sold, label) {
  const made = sold - paid;
  const e = h("div", { class: "profit" + (made < 0 ? " loss" : "") },
    label ? h("div", { class: "pl" }, label) : null,
    h("div", { class: "prow" }, h("span", null, "Paid"), coin(paid), h("span", { class: "arrow" }, "→"), h("span", null, "Sold"), coin(sold)),
    h("div", { class: "pmade" }, made >= 0 ? "You made " : "You lost ", coin(Math.abs(made), true), made > 0 ? " 🎉" : ""));
  document.getElementById("pops").append(e);
  setTimeout(() => e.classList.add("out"), 2600);
  setTimeout(() => e.remove(), 3100);
  speak(made >= 0 ? `You paid $${paid} and sold it for $${sold}. You made $${made}!` : `You paid $${paid} and sold it for $${sold}.`, made > 0 ? "profit" : "noprofit");
}

// ---------------------------------------------------------------- confetti
export function confetti(n = 60) {
  const box = document.getElementById("pops");
  const cols = ["#ff006e", "#ffbe0b", "#3a86ff", "#8ac926", "#fb5607", "#8338ec"];
  for (let i = 0; i < n; i++) {
    const c = h("i", { class: "confetti", style: { left: Math.random() * 100 + "vw", background: cols[i % cols.length], animationDelay: Math.random() * 0.6 + "s", transform: `rotate(${Math.random() * 360}deg)` } });
    box.append(c);
    setTimeout(() => c.remove(), 3200);
  }
}
