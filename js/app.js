import * as S from "./store.js";
import { VERSES, THEMES } from "./verses.js";
import { ABOUTS, DISTRACTED, STUCK, GO_LABELS, REVIEW_REASONS, HELP_TEXT, RETURNED, FINISHED, SUB_DONE, REACHED, MOVED_WHY } from "./messages.js";
import { exampleState } from "./example.js";
import { createSync, sheetScript, cleanUrl, makeCode, readCode, SYNC_KEY } from "./sync.js";

const { MIN, AREAS } = S;
const CALM = 15000, CALM_FADE = 1500; // how long the message after "I'm back" stays, and how long it takes to fade
const FIRST_VERSE = 15000; // notes have the screen to themselves for this long
const AWAY = 30 * MIN; // ask about a timer left running this long with the app closed
const $ = (q, el = document) => el.querySelector(q);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const now = () => Date.now();
const today = () => S.dateKey(now());
const areaClass = (a) => "a-" + a.toLowerCase();

/* ---------- saving ---------- */
let hadData = true; // false when this browser held nothing to begin with
let state = load();
let saveFailed = false;
function load() {
  let s = null;
  try { s = S.normalise(JSON.parse(localStorage.getItem(S.KEY))); } catch { /* start fresh below */ }
  hadData = !!s;
  return s || S.blank();
}
/** Saves on this device, then sends it to the Sheet a moment later if one is connected. */
function save() { store(); sync.later(); }
function store() {
  try { localStorage.setItem(S.KEY, JSON.stringify(state)); saveFailed = false; }
  catch { if (!saveFailed) toast("This browser isn't letting Closer save. Your entries will be lost when you close it."); saveFailed = true; }
}
addEventListener("storage", (e) => {
  if (e.key === SYNC_KEY) sync.reload();
  if (e.key === S.KEY) { state = load(); if (!ui.sheet) render(); } });

/* ---------- screen state ---------- */
const ui = { view: "today", day: today(), knownToday: today(), sheet: null, range: "day", rangeKey: today(), pick: null, nudge: -1, verse: 0, verseOpen: false, seenFrom: Date.now(), calm: null, focusTask: null, focusDay: null, focusTarget: null, focusTab: null, archive: null, alert: null };
const commit = () => { save(); render(); };

/* ---------- the person's own Google Sheet ---------- */
const isTyping = () => $("#view").contains(document.activeElement) && document.activeElement.matches("input");
const sync = createSync({
  get: () => state,
  set: (data) => { const { active, pomo } = state; state = S.normalise({ ...data, active, pomo }); store(); if (!ui.sheet && !isTyping()) keepPlace(render); },
  added: (tasks, targets) => toast(`${[tasks && plural(tasks, "task"), targets && plural(targets, "target")].filter(Boolean).join(" and ")} added from your Sheet.`),
  changed: () => { const el = $("#sync-state"); if (el) el.innerHTML = syncState(); },
}, localStore());
if (!hadData) sync.fresh();
function localStore() { try { return localStorage; } catch { return { getItem: () => null, setItem() {}, removeItem() {} }; } }
function syncState() {
  if (sync.problem) return `<span class="error">${esc(sync.problem)}</span>`;
  if (sync.busy) return "Saving to your Sheet…";
  return sync.savedAt ? `${sync.waiting ? "Changes waiting to be saved. Last saved" : "Everything is saved. Last checked"} ${dayName(S.dateKey(sync.savedAt)).toLowerCase()} at ${S.clock(sync.savedAt)}.` : "Not saved yet.";
}

/* ---------- words for time ---------- */
const mins = (ms) => {
  const m = Math.round(ms / MIN);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};
/** Distractions are always shown to the second. */
const exact = (ms) => {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return [h && `${h} h`, m && `${m} min`, (s % 60 || s < 60) && `${s % 60} sec`].filter(Boolean).join(" ");
};
const counter = (ms) => {
  const s = Math.floor(ms / 1000), p = (n) => String(n).padStart(2, "0"), h = Math.floor(s / 3600);
  return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
};
const share = (ms, total) => (total ? (ms / total) * 100 : 0);
const pct = (ms, total) => { const p = share(ms, total); return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`; };
const fmt = (key, o) => new Date(S.atTime(key, "12:00")).toLocaleDateString("en-GB", o);
const dayName = (key) => (key === today() ? "Today" : key === S.addDays(today(), -1) ? "Yesterday" : key === S.addDays(today(), 1) ? "Tomorrow" : fmt(key, { weekday: "long" }));
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const digits = (ms) => {
  const sec = Math.max(0, Math.floor(ms / 1000)), p = (n) => String(n).padStart(2, "0");
  return sec < 3600 ? [p(Math.floor(sec / 60)), p(sec % 60), "minutes", "seconds"] : [p(Math.floor(sec / 3600)), p(Math.floor(sec / 60) % 60), "hours", "minutes"];
};
const daysText = (r) => (r.length === 7 ? "Every day" : r.length === 5 && !r.includes(0) && !r.includes(6) ? "Weekdays" : [1, 2, 3, 4, 5, 6, 0].filter((d) => r.includes(d)).map((d) => S.DAY_NAMES[d].slice(0, 3)).join(", "));
const repeatText = (t) => (t.every === 2 ? `Every 2 weeks, ${daysText(t.repeat)}` : daysText(t.repeat));
/** Instructions, shown line by line as they were written. */
const detailsOf = (x) => (x.details ? `<span class="details">${esc(x.details)}</span>` : "");

/* ---------- pieces ---------- */
const ICONS = {
  bin: '<path d="M5 7.5h14M10 7V5h4v2M7 7.5l.8 11.5h8.4L17 7.5M10.3 11v4.8M13.7 11v4.8"/>',
  today: '<rect x="4" y="5.5" width="16" height="14.5" rx="4"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/>',
  focus: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 3h5"/>',
  distracted: '<path d="M12 20.5s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.7a4.3 4.3 0 0 1 7.5 2.8c0 5.6-7.5 10-7.5 10Z"/>',
  progress: '<path d="M5 20v-6M12 20V4M19 20v-9"/>',
  settings: '<path d="M4 8h9M17.5 8H20M4 16h2.5M11 16h9"/><circle cx="15" cy="8" r="2.4"/><circle cx="8.7" cy="16" r="2.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', left: '<path d="m14.5 5-7 7 7 7"/>', right: '<path d="m9.5 5 7 7-7 7"/>', down: '<path d="m6 9.5 6 6 6-6"/>',
  up: '<path d="m6 14.5 6-6 6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>', play: '<path d="M8 5.5v13l10.5-6.5Z" fill="currentColor"/>', pause: '<path d="M9 6v12M15 6v12"/>', check: '<path d="m5.5 12.5 4.5 4.5 8.5-10"/>',
  sun: '<circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 3.5v1.5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1"/>', edit: '<path d="M5 19h3.5L19 8.5 15.5 5 5 15.5Z"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const btn = (act, label, cls = "", data = "") => `<button class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
const round = (act, name, label, data = "", cls = "") => `<button class="round ${cls}" data-act="${act}" aria-label="${esc(label)}" ${data}>${icon(name)}</button>`;
const seg = (act, options, value, label) => `<div class="seg" role="group" aria-label="${label}">${options.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === value}">${t}</button>`).join("")}</div>`;
const chips = (act, options, value, label) => `<div class="chips" role="group" aria-label="${label}">${options.map(([v, t]) => `<button class="chip" data-act="${act}" data-v="${esc(v)}" aria-pressed="${v === value}">${esc(t)}</button>`).join("")}</div>`;
const pickVerse = (theme, n) => VERSES[THEMES[theme][n % THEMES[theme].length]];
const verseCard = (v) => `<figure class="verse"><blockquote>${/^[a-z]/.test(v.text) ? "…" : ""}${esc(v.text)}</blockquote><figcaption>${esc(v.ref)} <span>World English Bible</span></figcaption></figure>`;
const taskBy = (id) => state.tasks.find((t) => t.id === id);
const targetBy = (id) => (state.targets || []).find((t) => t.id === id);
const labelBy = (id) => state.labels.find((l) => l.id === id);

/* ---------- the running total of distractions ---------- */
function lostRows(r, isToday) {
  const seen = Object.entries(r.labels).map(([id, l]) => ({ id, ...l })), rest = isToday ? state.labels.filter((l) => !r.labels[l.id]).map((l) => ({ id: l.id, name: l.name, ms: 0, times: 0 })) : [];
  return [...seen.sort((a, b) => b.ms - a.ms), ...rest.slice(0, Math.max(0, 6 - seen.length))];
}
function lostCard(key) {
  const isToday = key === today(), r = S.daySummary(state, key, now()), rows = lostRows(r, isToday), live = isToday && state.active?.kind === "label" ? state.active.ref : null;
  if (!isToday && !rows.length) return "";
  return `<section class="lost" aria-label="Distractions"><h2>Distracted ${isToday ? "today" : dayName(key).toLowerCase() === "yesterday" ? "yesterday" : `on ${fmt(key, { weekday: "long" })}`}</h2>
    <p class="total"><b ${isToday ? "data-lost" : ""}>${counter(r.lost)}</b><span>${plural(r.times, "time")}<br>${pct(r.lost, r.total)} of your day</span></p>
    ${rows.length ? `<ul>${rows.map((l) => { const on = l.id === live, can = isToday && labelBy(l.id); return `<li><button ${can ? `data-act="${on ? "goto" : "label-start"}" data-v="focus" data-id="${esc(l.id)}"` : "disabled"} class="${on ? "on" : ""}" ${can ? `aria-label="${esc(l.name)}, ${exact(l.ms)}, ${plural(l.times, "time")}. ${on ? "Running" : "Start timing"}"` : ""}><i aria-hidden="true">${can ? icon(on ? "focus" : "play") : ""}</i><span>${esc(l.name)}<small>${on ? "Running now" : l.times ? plural(l.times, "time") : "Not yet today"}</small></span><b ${isToday ? `data-lost-id="${esc(l.id)}"` : ""}>${counter(l.ms)}</b></button></li>`; }).join("")}</ul>` : ""}
    ${isToday && ui.view === "today" ? `<div class="btns">${live ? btn("back", "I'm back", "white") : btn(state.labels.length ? "distracted" : "label-new", state.labels.length ? "Something else" : "Name a distraction", "glass")}</div>` : ""}</section>`;
}

/* ---------- today ---------- */
function taskCard(t, key) {
  const d = S.dayState(state, key, t.id), p = S.progress(t, d), used = S.trackedIn(state, t, "day", key, now());
  const live = state.active?.kind === "task" && state.active.ref === t.id, late = key === today() && S.overdue(state, key, now()).includes(t);
  const note = d.moved ? `Moved to ${dayName(d.moved).toLowerCase() === "tomorrow" ? "tomorrow" : fmt(d.moved, { weekday: "long" })}` : d.letGo ? "Let go" : live ? "Running now" : late ? "Overdue" : "";
  const end = t.start && S.clock(S.atTime(key, t.start) + t.mins * MIN);
  return `<article class="task ${areaClass(t.area)} ${S.isOpen(d) ? "" : "closed"}">
    <button class="open" data-act="task" data-id="${esc(t.id)}" data-day="${key}">
      <span class="row"><span class="pill">${t.area}</span><span class="times">${t.start ? `${t.start}<br>${end}` : mins(t.mins * MIN)}</span></span>
      <strong>${esc(t.title)}</strong>
      <span class="meta">${[note, used >= MIN ? `${mins(used)} of ${mins(t.mins * MIN)}` : t.start ? mins(t.mins * MIN) : "", t.subs.length ? `${Math.round(p * 100)}% of ${plural(t.subs.length, "subtask")}` : ""].filter(Boolean).join(" · ")}</span>
      ${t.subs.length ? `<span class="bar"><i style="width:${p * 100}%"></i></span>` : ""}
    </button>
    <span class="tools">
      ${round("ask-done", "check", `Finish ${t.title}`, `data-id="${esc(t.id)}" data-day="${key}"`, "tick")}
      ${key === today() ? (live ? round("goto", "focus", "Open the timer", 'data-v="focus"') : round("start", "play", `Start ${t.title}`, `data-id="${esc(t.id)}" data-day="${key}"`)) : ""}
      ${S.isOpen(d) ? round("edit", "edit", `Edit ${t.title}`, `data-id="${esc(t.id)}" data-day="${key}"`) : ""}
    </span>
  </article>`;
}
/** A subtask with its own date, shown on that day while its task sits on another. */
const partOf = ({ t, day }) => `Part of ${esc(t.title)}, ${day === today() ? "today" : fmt(day, { weekday: "short", day: "numeric", month: "short" })}`;
const subCard = (x) => `<article class="task ${areaClass(x.t.area)}"><button class="open" data-act="task" data-id="${esc(x.t.id)}" data-day="${x.day}"><span class="row"><span class="pill">Subtask</span><span class="times">${x.sub.start || ""}</span></span><strong>${esc(x.sub.title)}</strong><span class="meta">${partOf(x)}</span></button>
    <span class="tools">${round("sub", "check", `Finish ${x.sub.title}`, `data-id="${esc(x.t.id)}" data-sub="${esc(x.sub.id)}" data-day="${x.day}"`, "tick")}${round("edit", "edit", `Edit ${x.sub.title}`, `data-id="${esc(x.t.id)}" data-day="${x.day}"`)}</span></article>`;

function viewToday() {
  const key = ui.day, days = S.rangeDays("week", key), planned = S.tasksOn(state, key), list = planned.filter((t) => !S.archived(state, key, t)), isToday = key === today();
  const cards = [...list.map((t) => ({ start: t.start, html: taskCard(t, key) })), ...S.subsDue(state, key).map((x) => ({ start: x.sub.start || "", html: subCard(x) }))];
  const timed = cards.filter((c) => c.start).sort((a, b) => a.start.localeCompare(b.start)), loose = cards.filter((c) => !c.start), r = S.daySummary(state, key, now());
  const left = list.filter((t) => S.isOpen(S.dayState(state, key, t.id))), plan = list.reduce((n, t) => n + t.mins, 0) * MIN;
  const late = isToday ? S.overdue(state, key, now())[0] : null;
  const evening = isToday && left.length && nearlyOver();
  const theme = ["relationship", "future", "mistake", "low", "start", "confidence", "other"][S.weekday(key)];
  return `<div class="cols">
  <section class="side">
    <header class="top">
      <label class="month"><span>${fmt(key, { month: "short" })}</span>${icon("down")}<input type="date" id="jump" value="${key}" aria-label="Go to a date"></label>
      <span class="grow"></span>
      ${isToday ? "" : btn("day", "Today", "small", `data-v="${today()}"`)}
      ${round("day", "left", "Previous week", `data-v="${S.addDays(key, -7)}"`)}${round("day", "right", "Next week", `data-v="${S.addDays(key, 7)}"`)}
      ${round("new", "plus", "Add a task", "", "dark")}
    </header>
    <div class="week">${days.map((k) => `<button data-act="day" data-v="${k}" ${k === key ? 'aria-current="date"' : ""} class="${k === today() ? "now" : ""}" aria-label="${fmt(k, { weekday: "long", day: "numeric", month: "long" })}"><span>${fmt(k, { weekday: "short" }).slice(0, 3)}</span><b>${+k.slice(8)}</b></button>`).join("")}</div>
    ${state.example ? `<div class="note"><p>You're looking at made-up example data.</p>${btn("clear-example", "Clear it and start mine", "small")}</div>` : ""}
    ${sync.on && sync.problem ? `<div class="note"><p>Not saved to your Sheet yet. It's safe on this device.</p>${btn("goto", "See why", "small", 'data-v="settings"')}</div>` : ""}
    ${activeStrip()}
    ${key <= today() ? lostCard(key) : ""}
    <div class="tiles">
      <div class="tile orange"><span class="row"><span>${dayName(key)}</span>${icon("today")}</span><strong>${fmt(key, { weekday: "short", day: "numeric", month: "long" })}</strong><span class="row"><span class="tag">${r.done} of ${r.planned} done</span><span>${plan ? mins(plan) : ""}</span></span></div>
      <button class="tile yellow" data-act="goto" data-v="progress"><span class="row"><span>What matters</span>${icon("sun")}</span><strong class="big">${pct(r.good, r.total)}</strong><span class="row"><span class="tag">${mins(r.good)} of your day</span></span></button>
    </div>
    ${late ? `<div class="ask"><h2>${esc(late.title)} <span>was due at ${late.start}</span></h2><p>What's stopping you?</p><div class="btns">${btn("stuck", "I'm stuck", "", `data-id="${esc(late.id)}" data-day="${key}"`)}${btn("start", "Start now", "dark", `data-id="${esc(late.id)}" data-day="${key}"`)}</div></div>` : ""}
    ${evening ? `<div class="ask"><h2>Close the day <span>with ${plural(left.length, "task")} left</span></h2><p>Decide on each one, so none of them follow you to bed.</p>${btn("review", "Go through them", "dark", `data-day="${key}"`)}</div>` : ""}
    <div class="wide-only">${verseCard(pickVerse(theme, +key.slice(8)))}</div>
  </section>
  <section class="plan" aria-label="Tasks">
    ${cards.length ? "" : planned.length ? `<div class="empty"><h2>All finished</h2><p>${planned.length === 1 ? "The one task" : `All ${planned.length} tasks`} on this day ${planned.length === 1 ? "is" : "are"} done. Your time is under Progress.</p>${btn("new", "Add a task")}</div>` : `<div class="empty"><h2>Plan your ${fmt(key, { weekday: "long" })}</h2><p>Add the first thing that matters. Give it a time and a length, and it'll sit here on your day.</p>${btn("new", "Add a task", "dark")}</div>`}
    ${timed.map((c) => `<div class="slot"><time>${c.start}</time>${c.html}</div>`).join("")}
    ${loose.length ? `<h3>Any time</h3>${loose.map((c) => `<div class="slot"><time aria-hidden="true"></time>${c.html}</div>`).join("")}` : ""}
    <div class="narrow-only">${verseCard(pickVerse(theme, +key.slice(8)))}</div>
  </section></div>`;
}
function nearlyOver() {
  const w = S.wakingWindows(state.settings, today()), n = now();
  if (w.length > 1) return n > S.atTime(today(), "22:00");
  return n > w[0][1] - 60 * MIN;
}
function activeStrip() {
  const a = state.active;
  if (!a || a.kind === "label") return ""; // a distraction shows in the running total instead
  const what = a.kind === "break" ? "On a break" : a.name;
  return `<button class="live ${a.kind}" data-act="goto" data-v="focus"><span>${esc(what)}</span><b data-live></b></button>`;
}

/* ---------- focus ---------- */
const spent = (a) => (a.until ? a.until - now() : now() - a.start);
function digitsHtml(ms) { const [a, b, ua, ub] = digits(ms); return `<div class="digits" role="timer" aria-label="${+a} ${ua} ${+b} ${ub}"><span>${a}</span><span>${b}</span></div>`; }

function viewFocus() {
  const a = state.active;
  if (a?.kind === "label") return viewDistracted(a);
  if (a?.kind === "break") {
    const back = canResume(a.resume) && taskBy(a.resume.ref);
    return `<div class="focus"><header class="top"><h1>Take a break, <span>${a.over ? "and come back when you're ready" : "away from your phone"}</span></h1></header>
      <div class="stage">${digitsHtml(spent(a))}<p class="stage-note">${a.until ? "left of your break" : "on your break"}</p></div>
      ${verseCard(pickVerse("energy", state.pomo.round))}
      <div class="btns">${btn("end-break", "Finish here")}${back ? btn("resume", `Back to ${esc(back.title)}`, "dark") : ""}</div></div>`;
  }
  let id = ui.focusTask;
  const running = a && (a.ref === id || !taskBy(id));
  if (id && !running && S.dayState(state, ui.focusDay || today(), id).done) id = ui.focusTask = null; // finished on another device
  if (id && (taskBy(id) || a?.ref === id)) return focusTask(taskBy(id), running ? a : null);
  const goal = targetBy(ui.focusTarget);
  return goal && !goal.reached ? focusTarget(goal) : focusList();
}

/* ---------- long-term targets ---------- */
/** Days and hours to go. Only the last hour is shown in minutes. */
function countdown(t) {
  const ms = Math.max(0, S.targetAt(t) - now()), h = Math.floor(ms / (60 * MIN)), days = Math.floor(h / 24);
  const parts = h ? [[days, days === 1 ? "day" : "days"], [h % 24, h % 24 === 1 ? "hour" : "hours"]] : [[Math.floor(ms / MIN), Math.floor(ms / MIN) === 1 ? "minute" : "minutes"]];
  return { parts, words: parts.map((p) => p.join(" ")).join(" ") + " to go" };
}
const targetDate = (t) => `${fmt(t.date, { weekday: "short", day: "numeric", month: "short", year: t.date.slice(0, 4) === today().slice(0, 4) ? undefined : "numeric" })}${t.time ? ` at ${t.time}` : ""}`;
const stepsText = (r) => [r.done + r.open.length ? `${r.done} of ${plural(r.done + r.open.length, "step")} done` : "", r.repeats.length ? `${r.repeats.length} repeating` : ""].filter(Boolean).join(" · ") || "Nothing attached yet";
function targetCards() {
  const list = S.openTargets(state);
  return `<section class="targets">${list.length ? `<ul class="focuslist">${list.map((t) => { const c = countdown(t); return `<li><button class="${areaClass(t.area)}" data-act="target" data-id="${esc(t.id)}" aria-label="${esc(t.title)}, ${c.words}">
      <span><strong>${esc(t.title)}</strong><small>${stepsText(S.targetSteps(state, t.id, today()))}</small></span>
      <em class="count">${c.parts.map(([n, u]) => `<span><b>${n}</b>${u}</span>`).join("")}</em></button></li>`; }).join("")}</ul>` : `<p class="soft">A goal or milestone you're working towards. It counts down here, and your tasks can be attached to it.</p>`}<div class="btns">${btn("target-edit", `${icon("plus")} Add a target`)}</div></section>`;
}
/** Fills every tab but Settings once a target's time is up, until it's answered. */
function targetAlert(t) {
  const r = S.targetSteps(state, t.id, today()), a = state.active;
  return `<div class="full calm glad alert" role="alertdialog" aria-labelledby="alert-title"><p class="mini"><span>Your target was due ${targetDate(t)}</span>${a ? `<b data-live></b>` : ""}</p>
    <div class="words"><p class="text">Time's up for</p><h1 id="alert-title" tabindex="-1">${esc(t.title)}</h1><p class="text">Have you done it?</p>${r.done + r.open.length ? `<p>${stepsText(r)}</p>` : ""}</div>
    ${btn("target-reached", "Yes, it's done", "dark big", `data-id="${esc(t.id)}"`)}
    ${btn("target-move", "No, reschedule it", "white big", `data-id="${esc(t.id)}"`)}</div>`;
}
const alertNow = () => (state.welcomed && !ui.calm && ui.view !== "settings" ? S.dueTarget(state, now()) : null);
function focusTarget(t) {
  const c = countdown(t), r = S.targetSteps(state, t.id, today()), all = r.done + r.open.length;
  const row = ({ t: k, sub, day, times }) => `<li><button class="${areaClass(k.area)}" data-act="task" data-id="${esc(k.id)}" data-day="${day}"><span><strong>${esc(sub ? sub.title : k.title)}</strong><small>${[sub ? `Part of ${esc(k.title)}` : "", times === undefined ? fmt(sub?.date || day, { weekday: "short", day: "numeric", month: "short" }) : `${repeatText(k)}, done ${plural(times, "time")}`].filter(Boolean).join(" · ")}</small></span></button></li>`;
  return `<div class="focus one"><header class="top">${round("focus-list", "left", "Back to Focus")}<h1>${esc(t.title)}</h1>${btn("target-edit", `${icon("edit")} Edit`, "small", `data-id="${esc(t.id)}"`)}</header>
    <div class="bigcount" role="timer" aria-label="${c.words}">${c.parts.map(([n, u]) => `<span><b>${n}</b>${u}</span>`).join("")}</div>
    <p class="soft">to go until ${targetDate(t)}</p>
    <div class="sums"><div class="first"><span>Steps done</span><b>${r.done} of ${all}</b></div><div><span>Time spent</span><b>${mins(r.ms + (state.active?.kind === "task" && taskBy(state.active.ref)?.target === t.id ? now() - state.active.start : 0))}</b></div></div>
    ${all ? `<span class="bar"><i style="width:${(r.done / all) * 100}%"></i></span>` : ""}
    ${r.open.length ? `<section><h2>Still to do</h2><ul class="focuslist">${r.open.map(row).join("")}</ul></section>` : ""}
    ${r.repeats.length ? `<section><h2>Repeating</h2><ul class="focuslist">${r.repeats.map(row).join("")}</ul></section>` : ""}
    ${all || r.repeats.length ? "" : `<p class="soft gap">Nothing is attached yet. Add the first step, or attach tasks you've already planned.</p>`}
    <div class="btns">${btn("target-task", `${icon("plus")} New task`, "", `data-id="${esc(t.id)}"`)}${btn("target-attach", "Attach tasks", "", `data-id="${esc(t.id)}"`)}</div>
    ${r.subs ? `<p class="fine">Time is counted for whole tasks, not for single subtasks.</p>` : ""}
    <div class="dock"><div class="btns">${btn("target-ask", "I've reached it", "dark", `data-id="${esc(t.id)}"`)}</div></div></div>`;
}

/** The day's tasks, in the order the day needs them. Nothing is put forward before its time. */
function focusList() {
  const key = today(), n = now(), a = state.active, r = S.daySummary(state, key, n);
  const planned = S.tasksOn(state, key), parts = S.subsDue(state, key);
  const all = [...planned.filter((t) => !S.archived(state, key, t) || a?.ref === t.id).map((t) => ({ t, day: key, start: t.start, d: S.dayState(state, key, t.id), used: S.trackedIn(state, t, "day", key, n), live: a?.kind === "task" && a.ref === t.id })),
    ...parts.map((x) => ({ ...x, start: x.sub.start || "", d: {}, used: S.trackedIn(state, x.t, "day", key, n), live: a?.kind === "task" && a.ref === x.t.id }))].sort((x, y) => (x.start || "99").localeCompare(y.start || "99"));
  const open = all.filter((x) => S.isOpen(x.d) || x.live), listed = [...new Map(all.map((x) => [x.t.id, x.used])).values()].reduce((m, x) => m + x, 0);
  const finished = planned.filter((t) => S.dayState(state, key, t.id).done).length;
  const groups = [
    ["In time order", open.filter((x) => x.start)],
    ["Any time", open.filter((x) => !x.start)],
    ["Moved or let go", all.filter((x) => !open.includes(x) && x.used)],
  ].filter(([, l]) => l.length);
  const goals = S.openTargets(state).length, tab = ui.focusTab || (goals ? "targets" : "today");
  const when = (x) => (x.live ? "Running now" : S.isOpen(x.d) && x.start && S.atTime(key, x.start) <= n ? "Due now" : "");
  const row = ({ t, d, used, day, sub, ...x }) => `<li><button class="${areaClass(t.area)} ${S.isOpen(d) ? "" : "over"}" data-act="focus-task" data-id="${esc(t.id)}" data-day="${day}">
      <span><strong>${esc(sub ? sub.title : t.title)}</strong><small>${sub ? [when({ d, ...x }), sub.start, partOf({ t, day })].filter(Boolean).join(" · ") : [when({ d, ...x }), t.start ? `${t.start} to ${S.clock(S.atTime(key, t.start) + t.mins * MIN)}` : "", `${mins(t.mins * MIN)} planned`, d.moved ? "moved" : d.letGo ? "let go" : ""].filter(Boolean).join(" · ")}</small></span>
      <b data-spent="${esc(t.id)}">${counter(used)}</b></button></li>`;
  return `<div class="focus"><header class="top"><h1>Time on tasks <span>today</span></h1></header>
    <p class="daytotal" data-day-total>${counter(r.good)}</p>
    ${finished || r.good - listed >= 1000 ? `<p class="soft">${finished ? `${plural(finished, "task")} finished today. ` : ""}${r.good - listed >= 1000 ? `The total includes ${exact(r.good - listed)} on tasks no longer in the list.` : ""}</p>` : ""}
    <div class="seg tabs" role="group" aria-label="Show">${[["today", "Tasks today", open.length], ["targets", "Targets", goals]].map(([v, l, c]) => `<button data-act="focus-tab" data-v="${v}" aria-pressed="${v === tab}">${l} <b>${c}</b></button>`).join("")}</div>
    ${tab === "targets" ? targetCards() : `
    ${groups.map(([name, l]) => `<section><h2>${name}</h2><ul class="focuslist">${l.map(row).join("")}</ul></section>`).join("")}
    ${all.length || finished ? "" : `<div class="empty"><h2>Nothing planned today</h2><p>Add a task and it'll be listed here, ready to time.</p>${btn("new", "Add a task", "dark")}</div>`}
    ${finished && !open.length ? `<div class="empty"><h2>All finished</h2><p>Everything on today's list is done.</p>${btn("new", "Add a task")}</div>` : ""}`}</div>`;
}

/** Week and month only appear when the task is planned for more than one day in them. */
function taskTotals(t, key) {
  return [["Today", "day"], ["This week", "week"], ["This month", "month"]].filter(([, k]) => k === "day" || S.plannedDays(state, t, k, key) > 1).map(([label, k]) => [label, S.trackedIn(state, t, k, key, now()), k]);
}
function focusTask(t, a) {
  const day = a?.day || ui.focusDay || today(), mode = a?.mode || state.settings.mode, d = t ? S.dayState(state, day, t.id) : {};
  const shown = a ? spent(a) : mode === "pomo" ? (ui.lastTask === t.id && state.pomo.left) || state.settings.work * MIN : 0;
  return `<div class="focus one"><header class="top">${round("focus-list", "left", "Back to today's tasks")}<h1${(t?.title || "").length > 30 ? ` class="lengthy"` : ""}>${esc(t?.title || a.name)}</h1>${t ? btn("edit", `${icon("edit")} Edit`, "small", `data-id="${esc(t.id)}" data-day="${day}"`) : ""}</header>
    <div class="stage">${digitsHtml(shown)}<p class="stage-note">${mode === "pomo" ? `left of round ${state.pomo.round}` : mode === "five" ? "left of your five minutes" : "this session"}</p></div>
    ${t ? `<div class="sums">${taskTotals(t, today()).map(([label, ms, k], i) => `<div class="${i ? "" : "first"}"><span>${label}</span><b data-total="${k}">${counter(ms)}</b></div>`).join("")}</div>
    <p class="facts"><span class="pill ${areaClass(t.area)}">${t.area}</span><span>${mins(t.mins * MIN)} planned</span>${t.start ? `<span>${t.start} to ${S.clock(S.atTime(day, t.start) + t.mins * MIN)}</span>` : ""}${partOfTarget(t)}</p>
    ${t.details ? `<p class="about">${detailsOf(t)}</p>` : ""}
    ${t.subs.length ? `<div class="card">${subsList(t, day, d)}</div>` : ""}
    <div class="btns">${deleteBtn(t.id, day)}</div>` : ""}
    <div class="dock">${a ? `<div class="btns">${btn("pause", `${icon("pause")} Pause`)}${btn("end", "End", "dark")}</div>`
      : `${seg("mode", [["pomo", "Pomodoro"], ["straight", "Timer"]], mode, "Timer type")}<div class="btns">${btn("start", `${icon("play")} Start`, "dark", `data-id="${esc(t.id)}" data-day="${day}"`)}${btn("end", "End")}</div>`}</div>
  </div>`;
}
const partOfTarget = (t) => { const g = targetBy(t.target); return g && !g.reached ? `<span>Towards ${esc(g.title)}</span>` : ""; };
const subsList = (t, day, d) => `<h2>Subtasks <span>${Math.round(100 / t.subs.length)}% each</span></h2><ul class="subs ${t.subs.some((x) => x.details) ? "long" : ""}">${t.subs.map((x) => `<li><button data-act="sub" data-id="${esc(t.id)}" data-sub="${esc(x.id)}" data-day="${day}" aria-pressed="${!!d.subs?.includes(x.id)}"><i>${icon("check")}</i><span>${x.details ? `<b>${esc(x.title)}</b>${detailsOf(x)}` : esc(x.title)}${x.date || x.start || (targetBy(x.target) && !targetBy(x.target).reached) ? `<small>${[targetBy(x.target) && !targetBy(x.target).reached && `Towards ${esc(targetBy(x.target).title)}`, x.date && (x.date === today() ? "Today" : fmt(x.date, { weekday: "short", day: "numeric", month: "short" })), x.start].filter(Boolean).join(", ")}</small>` : ""}</span></button></li>`).join("")}</ul>`;

/* ---------- distracted ---------- */
function viewDistracted(a) {
  const label = labelBy(a.ref), about = DISTRACTED[label?.about] ? label.about : "other", lines = DISTRACTED[about];
  const n = ui.nudge + ui.verse + Math.floor(a.start / 1000), m = lines[n % lines.length];
  if (ui.verseOpen) return fullVerse(a, pickVerse(about, n));
  return `<div class="away"><header class="top"><h1>${esc(a.name)} <span>has had your attention for</span></h1></header>
    ${digitsHtml(now() - a.start)}
    <p class="sum">Distracted today <b data-lost>${counter(S.daySummary(state, today(), now()).lost)}</b></p>
    ${notesCard(label)}
    <p class="say">${m.say}</p>
    <div class="do"><h2>One small thing</h2><p>${m.act}</p></div>
    ${lostCard(today())}
    <p class="fine">A verse fills the screen after 15 seconds, then a new one every five minutes. The time is being recorded, not judged.</p>
    <div class="btns stay">${btn("another", "Show a verse", "glass")}${btn("back", "I'm back", "white")}</div>
  </div>`;
}

/** After "I'm back": a few words on their own, which fade by themselves or close at a tap. */
function calmScreen(c) {
  if (c.goal) return `<div class="full calm glad ${ui.fade ? "fade" : ""} ${now() >= c.until ? "gone" : ""}"><p class="mini"><span>${esc(c.title)}</span></p>
    <div class="words" role="status"><h1>${REACHED[c.n % REACHED.length][0]}</h1><p class="text">${REACHED[c.n % REACHED.length][1]}</p></div>
    ${btn("target-undo", "Not there yet? Put it back", "quiet")}
    ${btn("calm-close", "Close", "dark big")}</div>`;
  if (c.done) return `<div class="full calm glad ${ui.fade ? "fade" : ""} ${now() >= c.until ? "gone" : ""}"><p class="mini"><span>${esc(c.title)} is finished${c.ms ? `. ${exact(c.ms)} today` : ""}</span></p>
    <div class="words" role="status"><h1>${FINISHED[c.n % FINISHED.length][0]}</h1><p class="text">${FINISHED[c.n % FINISHED.length][1]}</p></div>
    ${btn("not-done", "Not finished? Put it back", "quiet")}
    ${btn("calm-close", "Close", "dark big")}</div>`;
  const [head, body] = RETURNED[c.n % RETURNED.length];
  return `<div class="full calm ${ui.fade ? "fade" : ""} ${now() >= c.until ? "gone" : ""}"><p class="mini"><span>Timer stopped at ${counter(c.ms)}</span></p>
    <div class="words" role="status"><h1>${head}</h1><p class="text">${body}</p></div>
    ${labelBy(c.ref) ? btn("notes", "Add a note for next time", "quiet", `data-id="${esc(c.ref)}" data-add="1"`) : ""}
    ${btn("calm-close", "Close", "white big")}</div>`;
}
/** A paused task is only offered again while it still needs doing. */
const canResume = (r) => !!r && !!taskBy(r.ref) && S.isOpen(S.dayState(state, r.day, r.ref));
function endCalm() {
  const c = ui.calm;
  if (!c) return;
  ui.calm = null;
  if (c.goal) { go(ui.view); return greet(); }
  if (c.done) {
    const goal = ui.focusTarget;
    go(ui.view);
    if (goal && ui.view === "focus" && !ui.focusTask) { ui.focusTarget = goal; render(); }
    return askReached(c.id);
  }
  go("today");
  if (canResume(c.resume)) openSheet("back", { label: c.label, ref: c.ref, ms: c.ms, resume: c.resume }); // a paused task is waiting
}
/** The verse on its own. Tapping it goes back to the notes. */
function fullVerse(a, v) {
  const size = v.text.length < 110 ? "short" : v.text.length < 240 ? "" : "long";
  return `<div class="full ${ui.fade ? "fade" : ""}"><p class="mini"><b data-live></b><span>${esc(a.name)}</span></p>
    <button class="words ${size}" data-act="verse-close"><span class="text">${/^[a-z]/.test(v.text) ? "…" : ""}${esc(v.text)}</span><strong>${esc(v.ref)}</strong><small>World English Bible. Tap to go back to your notes.</small></button>
    ${btn("back", "I'm back", "white big")}</div>`;
}
/** The person's own words for this label, all of them, every time. */
function notesCard(label) {
  if (!label) return "";
  const list = label.notes || [], add = btn("notes", list.length ? "Add a note" : "Write my first note", list.length ? "small glass" : "white", `data-id="${esc(label.id)}" data-add="1"`);
  if (!list.length) return `<section class="notes none"><h2>Tell yourself the truth about this</h2><p>Write down why you don't need to think or worry about ${esc(label.name)}. You'll see it here every time.</p>${add}</section>`;
  return `<section class="notes" aria-label="Your notes to yourself"><h2>Remember</h2><ul>${list.map((n) => `<li>${esc(n.text)}</li>`).join("")}</ul><div class="btns">${add}${btn("notes", "Change or reorder", "small glass", `data-id="${esc(label.id)}"`)}</div></section>`;
}

/* ---------- progress ---------- */
const PARTS = [...AREAS.map((a) => [a, areaClass(a), (d) => d.areas[a]]), ["Distracted", "a-lost", (d) => d.lost], ["Breaks", "a-rest", (d) => d.rest]];
const tip = (t) => `data-tip="${esc(t)}"`;

function viewProgress() {
  const kind = ui.range, key = ui.rangeKey, r = S.rangeSummary(state, kind, key, now()), days = r.days, live = days.filter((d) => d.counts);
  const title = kind === "day" ? fmt(key, { weekday: "long", day: "numeric", month: "long" }) : kind === "week" ? `${fmt(days[0].key, { day: "numeric", month: "short" })} to ${fmt(days[6].key, { day: "numeric", month: "short" })}` : fmt(key, { month: "long", year: "numeric" });
  const step = (n) => (kind === "day" ? S.addDays(key, n) : kind === "week" ? S.addDays(key, 7 * n) : n > 0 ? S.nextMonth(key) : S.monthStart(S.addDays(S.monthStart(key), -1)));
  const rows = [...PARTS.slice(0, 4).map(([n, c, f]) => [n, c, f(r)]), ...Object.values(r.labels).sort((a, b) => b.ms - a.ms).map((l) => [l.name, "a-lost", l.ms]), ["Breaks", "a-rest", r.rest], ["Unrecorded", "a-open", r.open], ...(r.ahead ? [["Still to come", "a-ahead", r.ahead]] : [])];
  const noun = { day: "day", week: "week", month: "month" }[kind];
  return `<div class="progress"><header class="top"><h1>Where your time <span>is going</span></h1></header>
    <div class="filters">${seg("range", [["day", "Day"], ["week", "Week"], ["month", "Month"]], kind, "Period")}
      <div class="stepper">${round("range-to", "left", "Earlier", `data-v="${step(-1)}"`)}<strong>${title}</strong>${round("range-to", "right", "Later", `data-v="${step(1)}" ${step(1) > today() && kind === "day" || days.at(-1).key >= today() ? "disabled" : ""}`)}</div></div>
    ${live.length ? `<div class="tiles">
      <div class="tile yellow"><span class="row"><span>What matters</span>${icon("sun")}</span><strong class="big">${pct(r.good, r.total)}</strong><span class="row"><span class="tag">${mins(r.good)}</span></span></div>
      <div class="tile dark"><span class="row"><span>Distracted</span>${icon("distracted")}</span><strong class="big">${pct(r.lost, r.total)}</strong><span class="row"><span class="tag">${exact(r.lost)}</span></span></div>
    </div>
    <div class="charts">
      <section class="card"><h2>Share of your waking ${kind === "day" ? "day" : "hours"} <span>${mins(r.total)}</span></h2>
        <div class="stack" aria-hidden="true">${rows.filter((x) => x[2] > 0).map(([n, c, ms]) => `<i class="${c}" style="flex-grow:${ms}" title="${esc(n)}: ${pct(ms, r.total)}"></i>`).join("")}</div>
        <table class="shares"><thead class="sr"><tr><th>What</th><th>Time</th><th>Share</th></tr></thead><tbody>${rows.filter((x, i) => i < 4 || x[2] > 0).map(([n, c, ms]) => `<tr><th scope="row"><i class="dot ${c}"></i>${esc(n)}</th><td>${c === "a-lost" ? exact(ms) : mins(ms)}</td><td><b>${pct(ms, r.total)}</b></td></tr>`).join("")}</tbody></table></section>
      ${kind === "day" ? "" : columns(days, noun) + doneChart(days, r)}
      ${planChart(r)}
      ${targetChart(kind, key, noun)}
      <section class="card"><h2>Times you came back <span>this ${noun}</span></h2>${kind === "day" ? `<p class="hero">${r.back}</p><p class="soft">${r.back ? "Each one is a distraction you noticed and left." : "Tap I'm back after a distraction and it counts here."}</p>` : simpleBars(days, "back", "came back", r.back)}</section>
    </div>` : `<div class="empty"><p>There's nothing recorded for this ${noun}.</p></div>`}
    ${kind === "day" ? dayLog(key) : ""}</div>`;
}
function targetChart(kind, key, noun) {
  if (!state.targets?.length) return "";
  const r = S.targetSummary(state, kind, key), top = r.reasons[0]?.[1];
  return `<section class="card"><h2>Targets <span>this ${noun}</span></h2><div class="sums"><div><span>Completed</span><b>${r.done.length}</b></div><div><span>Rescheduled</span><b>${r.moved}</b></div></div>
    ${r.done.length ? `<p class="soft">Completed: ${r.done.map((t) => esc(t.title)).join(", ")}</p>` : ""}
    ${r.moved ? `<h3>Why they were rescheduled</h3><ul class="reasons">${r.reasons.map(([w, n]) => `<li><span>${esc(w)}</span><b>${n}</b><i style="width:${(n / top) * 100}%"></i></li>`).join("")}</ul>` : ""}</section>`;
}
const axis = (days) => `<div class="axis" aria-hidden="true">${days.map((d, i) => `<span>${days.length < 8 ? fmt(d.key, { weekday: "narrow" }) : [0, 7, 14, 21, 28].includes(i) ? i + 1 : ""}</span>`).join("")}</div>`;
const longDay = (k) => fmt(k, { weekday: "short", day: "numeric", month: "short" });
function columns(days, noun) {
  const top = Math.max(20, Math.ceil(Math.max(...days.map((d) => share(d.good + d.lost + d.rest, d.total))) / 20) * 20);
  return `<section class="card"><h2>Day by day <span>% of waking hours</span></h2>
    <div class="plot"><span class="max">${top}%</span><div class="colsplot ${days.length > 7 ? "many" : ""}">${days.map((d) => `<button ${tip(`${longDay(d.key)}: ${pct(d.good, d.total)} on what matters, ${pct(d.lost, d.total)} distracted, ${pct(d.rest, d.total)} breaks`)} data-act="open-day" data-v="${d.key}" ${d.counts ? "" : "disabled"} aria-label="${longDay(d.key)}, ${pct(d.good, d.total)} on what matters, ${pct(d.lost, d.total)} distracted">
      ${PARTS.map(([, c, f]) => (f(d) > 0 && d.counts ? `<i class="${c}" style="height:${(share(f(d), d.total) / top) * 100}%"></i>` : "")).join("")}</button>`).join("")}</div>${axis(days)}</div>
    <ul class="legend">${PARTS.map(([n, c]) => `<li><i class="dot ${c}"></i>${n}</li>`).join("")}</ul><p class="readout">Tap a day to open it.</p>
    <details><summary>Show as a table</summary><div class="scroll"><table><thead><tr><th>Day</th>${PARTS.map(([n]) => `<th>${n}</th>`).join("")}</tr></thead><tbody>${days.filter((d) => d.counts).map((d) => `<tr><th scope="row">${longDay(d.key)}</th>${PARTS.map(([, , f]) => `<td>${pct(f(d), d.total)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details></section>`;
}
function simpleBars(days, field, verb, total) {
  const top = Math.max(1, ...days.map((d) => d[field]));
  return `<div class="plot"><span class="max">${top}</span><div class="colsplot ${days.length > 7 ? "many" : ""}">${days.map((d) => `<span class="slotbar" tabindex="0" ${tip(`${longDay(d.key)}: ${verb} ${plural(d[field], "time")}`)}>${d[field] ? `<i class="a-ink" style="height:${(d[field] / top) * 100}%"></i>` : ""}</span>`).join("")}</div>${axis(days)}</div><p class="readout">${plural(total, "time")} in total.</p>`;
}
function doneChart(days, r) {
  const top = Math.max(1, ...days.map((d) => (d.counts ? d.planned : 0)));
  return `<section class="card"><h2>Tasks done <span>${r.done} of ${r.planned}</span></h2><div class="plot"><span class="max">${top}</span><div class="colsplot ${days.length > 7 ? "many" : ""}">${days.map((d) => `<span class="slotbar" tabindex="0" ${tip(`${longDay(d.key)}: ${d.done} of ${d.planned} done`)}>${d.counts && d.planned ? `<i class="a-open" style="height:${((d.planned - d.done) / top) * 100}%"></i>${d.done ? `<i class="a-ink" style="height:${(d.done / top) * 100}%"></i>` : ""}` : ""}</span>`).join("")}</div>${axis(days)}</div>
    <ul class="legend"><li><i class="dot a-ink"></i>Done</li><li><i class="dot a-open"></i>Not done</li></ul><p class="readout">Tap a day for its numbers.</p></section>`;
}
function planChart(r) {
  const top = Math.max(MIN, ...AREAS.flatMap((a) => [r.areas[a], r.plannedBy[a]]));
  return `<section class="card"><h2>Planned and actual <span>time by area</span></h2><div class="pairs">${AREAS.map((a) => `<div><h3>${a}</h3><p><i class="a-open" style="width:${(r.plannedBy[a] / top) * 48}%"></i>${mins(r.plannedBy[a])} planned</p><p><i class="${areaClass(a)}" style="width:${(r.areas[a] / top) * 48}%"></i><b>${mins(r.areas[a])}</b> actual</p></div>`).join("")}</div></section>`;
}
function dayLog(key) {
  const a = S.atTime(key), b = S.atTime(S.addDays(key, 1)), list = state.entries.filter((e) => e.end > a && e.start < b).sort((x, y) => x.start - y.start);
  return `<section class="card log"><header class="row"><h2>Time log</h2>${key <= today() ? btn("log", "Add time", "small dark", `data-day="${key}"`) : ""}</header>
    ${list.length ? `<ul>${list.map((e) => `<li><button data-act="log" data-id="${esc(e.id)}" data-day="${key}"><i class="dot ${e.kind === "label" ? "a-lost" : e.kind === "break" ? "a-rest" : areaClass(e.area || "Health")}"></i><span>${esc(entryName(e))}</span><time>${S.clock(e.start)} to ${S.clock(e.end)}</time><b>${e.kind === "label" ? exact(e.end - e.start) : mins(e.end - e.start)}</b></button></li>`).join("")}</ul>` : `<p class="soft">Nothing recorded yet. You can add time you've already spent.</p>`}</section>`;
}
const entryName = (e) => (e.kind === "label" && labelBy(e.ref)?.name) || (e.kind === "task" && taskBy(e.ref)?.title) || e.name;

/* ---------- settings ---------- */
function viewArchive() {
  const all = S.archiveList(state, now()), tab = ui.archive.tab, list = all[tab], shown = list.slice(0, ui.archive.show), name = { task: "Task", target: "Target" };
  const facts = (x) => [name[x.kind], `${x.why} ${fmt(S.dateKey(x.at), { day: "numeric", month: "short", year: "numeric" })}`, x.kind === "task" && (x.item.repeat?.length ? repeatText(x.item) : ""), x.kind === "task" && x.item.subs.length ? plural(x.item.subs.length, "subtask") : ""].filter(Boolean).join(" · ");
  return `<div class="settings"><header class="top">${round("archive-close", "left", "Back to Settings")}<h1>Archive</h1></header>
    ${seg("archive-tab", [["done", `Completed (${all.done.length})`], ["gone", `Deleted (${all.gone.length})`]], tab, "What to show")}
    ${shown.map((x) => { const on = `data-id="${esc(x.id)}"`; return `<section class="card kept"><span class="pill ${areaClass(x.item.area)}">${x.item.area}</span><h2>${esc(x.item.title)}</h2><p class="soft">${facts(x)}</p>
      <div class="btns">${btn("clone", "Clone", "dark", on)}${x.back ? btn("put-back", "Put it back", "", on) : ""}</div><div class="btns">${btn("drop", "Remove for good", "quiet", on)}</div></section>`; }).join("")}
    ${list.length ? "" : `<div class="empty"><h2>Nothing here yet</h2><p>${tab === "done" ? "Tasks and targets you finish are kept here." : "Tasks and targets you delete are kept here, in case you want them back."}</p></div>`}
    ${list.length > shown.length ? `<div class="btns">${btn("archive-more", `Show ${Math.min(20, list.length - shown.length)} more`)}</div>` : ""}</div>`;
}
const inArchive = (id) => { const { done, gone } = S.archiveList(state, now()); return [...gone, ...done].find((x) => x.id === id); };
function viewSettings() {
  if (ui.archive) return viewArchive();
  const s = state.settings;
  return `<div class="settings"><header class="top"><h1>Set it up <span>your way</span></h1></header>
    <section class="card"><h2>Your waking hours</h2><p class="soft">Percentages are worked out from these.</p><div class="pair"><label>From<input type="time" id="wakeStart" data-set="wakeStart" value="${s.wakeStart}"></label><label>To<input type="time" id="wakeEnd" data-set="wakeEnd" value="${s.wakeEnd}"></label></div></section>
    <section class="card"><h2>Pomodoro</h2><div class="pair"><label>Minutes on<input type="number" inputmode="numeric" min="1" max="180" id="work" data-set="work" value="${s.work}"></label><label>Minutes off<input type="number" inputmode="numeric" min="1" max="60" id="rest" data-set="rest" value="${s.rest}"></label></div>
      <label class="switch"><input type="checkbox" id="sound" data-set="sound" ${s.sound ? "checked" : ""}><span>Play a soft sound when a session ends</span></label></section>
    <section class="card"><header class="row"><h2>Distraction labels</h2>${btn("label-edit", "Add label", "small dark")}</header>
      ${state.labels.length ? `<ul class="plain">${state.labels.map((l) => `<li><button data-act="label-edit" data-id="${esc(l.id)}"><span>${esc(l.name)}</span><small>${plural(l.notes?.length || 0, "note")}</small></button></li>`).join("")}</ul>` : `<p class="soft">Labels are whatever pulls you away: a name, a team, an app.</p>`}</section>
    <section class="card"><h2>Archive</h2><p class="soft">Everything you've finished or deleted. Copy it to use it again, or put back something you deleted.</p><div class="btns">${btn("archive", "Open the archive", "dark")}</div></section>
    <section class="card"><h2>Google Sheet</h2>${state.example ? `<p class="soft">Clear the example data first, then you can connect a Sheet.</p>` : sync.on ? `<p class="soft" id="sync-state" role="status">${syncState()}</p><div class="btns">${btn("sync-now", "Save now")}${btn("sync-share", "Connect another device")}</div><div class="btns">${btn("sync-off", "Disconnect", "quiet")}</div>`
      : `<p class="soft">Keep your tasks and records in your own private Sheet, and share them between your phone and laptop.</p><div class="btns">${btn("sync-setup", "Connect a Sheet", "dark")}${btn("sync-join", "I have a connection code")}</div>`}</section>
    ${sync.on && !state.example ? `<section class="card"><h2>Add from your Sheet</h2>${sync.canAdd ? `<p class="soft">Fill in a row on the <b>Add to Closer</b> page and tick <b>Ready</b>. Closer picks it up within a couple of minutes while it's open.</p>${sync.wrong ? `<p class="error">${plural(sync.wrong, "row")} on that page ${sync.wrong === 1 ? "needs" : "need"} fixing. The Status column says what's wrong.</p>` : ""}<div class="btns">${btn("sync-now", "Check now")}</div>`
      : `<p class="soft">Type tasks and targets into your Sheet and they appear here. Your Sheet's script needs updating once first, on a computer. You won't have to reconnect anything.</p><div class="btns">${btn("script-step", "Update the script", "dark", 'data-v="0"')}</div>`}</section>` : ""}
    <section class="card"><h2>Your data</h2><p class="soft">${sync.on ? "A copy is kept in this browser too, so Closer works without a signal." : "Without a Sheet, everything stays in this browser only. Another browser, or the app on your home screen, starts empty."}</p><div class="btns">${btn("backup", "Copy a backup")}${btn("restore", "Restore")}</div>
      <div class="btns">${btn("wipe", "Delete everything", "quiet")}</div></section>
    <p class="fine">Verses are from the World English Bible, which is in the public domain. Each one shows its book, chapter and verse so you can read it in your own Bible.</p></div>`;
}

/* ---------- sheets ---------- */
const targetSelect = (id, value, label, none) => {
  const list = S.openTargets(state), own = targetBy(value);
  if (own?.reached) list.push(own); // still attached to one that's already reached
  return list.length ? `<label>${label}<select id="${id}"><option value="">${none}</option>${list.map((t) => `<option value="${esc(t.id)}" ${t.id === value ? "selected" : ""}>${esc(t.title)}</option>`).join("")}</select></label>` : "";
};
// One at a time, because the whole list at once is hard to follow while switching between windows.
const SCRIPT_STEPS = [
  "On your computer, open your Closer Google Sheet. In its menu choose <b>Extensions</b>, then <b>Apps Script</b>.",
  "Copy the new script here. In Apps Script, click in the code, select all of it (Command and A), delete it, and paste the new one.",
  "Press the <b>save icon</b> above the code.",
  "At the top right press <b>Deploy</b>, then <b>Manage deployments</b>. Don't choose New deployment.",
  "Press the <b>pencil</b>. Under <b>Version</b> choose <b>New version</b>, then press <b>Deploy</b>. If Google asks for permission, allow it.",
  "That's it. Come back here and check.",
];
const SHEETS = {
  target: ({ id, draft: t, error, clone }) => `<h1 id="sheet-title" tabindex="-1">${id ? "Edit target" : clone ? "Clone this target" : "Add a target"}</h1>${clone ? "<p>Choose a new date. You can change anything else too.</p>" : ""}
    <label>What are you working towards?<input id="g-title" maxlength="80" value="${esc(t.title)}" placeholder="A goal, a milestone" autocomplete="off"></label>
    <div class="field"><span>Area of life</span>${chips("t-area", AREAS.map((a) => [a, a]), t.area, "Area of life")}</div>
    <div class="pair"><label>Ready by<input type="date" id="g-date" value="${t.date}"></label><label>Time <small>optional</small><input type="time" id="g-time" value="${t.time}"></label></div>
    <p class="soft">Without a time, it counts down to the end of that day.</p>
    ${clone?.tasks ? `<div class="field"><span>${clone.tasks === 1 ? "Copy its task too?" : `Copy its ${clone.tasks} tasks too?`}</span>${seg("t-with", [["yes", "Yes, copy"], ["no", "No, just the target"]], clone.with, "Copy its tasks too")}<small>Their dates move along with the new date.</small></div>` : ""}
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <div class="btns">${btn("target-save", id ? "Save changes" : "Add target", "dark")}</div>
    ${id ? `<div class="btns">${btn("target-drop", `${icon("bin")} Delete target`, "danger", `data-id="${esc(id)}"`)}</div>` : ""}`,

  move: ({ id, why, other, date, time, error }) => `<h1 id="sheet-title" tabindex="-1">Reschedule <span>${esc(targetBy(id)?.title)}</span></h1>
    <div class="field"><span>What happened?</span>${chips("move-why", [...MOVED_WHY.map((w) => [w, w]), ["other", "Other"]], why, "What happened")}</div>
    ${why === "other" ? `<label>In your own words<input id="m-other" maxlength="80" value="${esc(other)}" autocomplete="off"></label>` : ""}
    <div class="pair"><label>New date<input type="date" id="m-date" value="${date}"></label><label>Time <small>optional</small><input type="time" id="m-time" value="${time}"></label></div>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <div class="btns">${btn("move-save", "Set the new date", "dark")}</div>
    <div class="btns">${btn("target-drop", "Delete this target instead", "quiet", `data-id="${esc(id)}"`)}</div>`,

  attach: ({ id }) => {
    const key = today(), line = (t, x) => { const other = x.target && x.target !== id && targetBy(x.target); return `<li><button data-act="attach" data-id="${esc(t.id)}" ${x === t ? "" : `data-sub="${esc(x.id)}"`} aria-pressed="${x.target === id}"><i>${icon("check")}</i><span>${esc(x.title)}<small>${[x === t ? (t.repeat ? repeatText(t) : fmt(t.date, { weekday: "short", day: "numeric", month: "short" })) : "", other ? `Now attached to ${esc(other.title)}` : ""].filter(Boolean).join(" · ")}</small></span></button></li>`; };
    const list = state.tasks.filter((t) => (t.repeat ? !(t.until && t.until <= key) : S.isOpen(S.dayState(state, t.date, t.id)) && !S.dayState(state, t.date, t.id).removed));
    return `<h1 id="sheet-title" tabindex="-1">Attach tasks <span>to ${esc(targetBy(id)?.title)}</span></h1><p>Attach a whole task, or only the subtasks that count.</p>
      ${list.length ? list.map((t) => `<ul class="subs attach">${line(t, t)}${t.target === id ? "" : t.subs.filter((x) => !S.dayState(state, t.date, t.id).subs?.includes(x.id)).map((x) => line(t, x)).join("")}</ul>`).join("") : `<p class="soft">You have no unfinished tasks to attach.</p>`}
      <div class="btns">${btn("close", "Done", "dark")}</div>`;
  },

  reached: ({ id, all }) => {
    const t = targetBy(id), n = S.targetSteps(state, id, today()).open.length;
    return `<h1 id="sheet-title" tabindex="-1">${all ? `Every step is done. <span>Have you reached it?</span>` : `Are you sure <span>you've reached it?</span>`}</h1><p><b>${esc(t.title)}</b></p>${n ? `<p>${plural(n, "step")} ${n === 1 ? "is" : "are"} still to do. ${n === 1 ? "It stays" : "They stay"} on your list.</p>` : ""}
      <div class="btns up">${btn("target-reached", "Yes, I've reached it", "dark big", `data-id="${esc(id)}"`)}${btn("close", "Not yet", "big")}</div>`;
  },

  welcome: () => `<h1 id="sheet-title" tabindex="-1">Closer <span>to God, and to the life in front of you</span></h1>
    <p>Plan each day, time what you do, and be honest about what pulls you away. First, when are you usually awake?</p>
    <div class="pair"><label>From<input type="time" id="w-from" value="${state.settings.wakeStart}"></label><label>To<input type="time" id="w-to" value="${state.settings.wakeEnd}"></label></div>
    <div class="btns up">${btn("welcome", "Start my first day", "dark")}${btn("example", "Look around with example data")}${btn("sync-join", "I already use Closer on another device", "quiet")}</div>`,

  setup: ({ url, error, busy }) => `<h1 id="sheet-title" tabindex="-1">Connect a Sheet <span>once, on a computer</span></h1>
    <ol class="steps">
      <li>Open a <a href="https://sheets.new" target="_blank" rel="noopener">new Google Sheet</a> and name it Closer.</li>
      <li>In its menu choose <b>Extensions</b>, then <b>Apps Script</b>.</li>
      <li>Delete what's there, paste this script and press the save icon.${btn("sync-copy", "Copy the script", "small dark")}</li>
      <li>Press <b>Deploy</b>, then <b>New deployment</b>. Press the cog and choose <b>Web app</b>.</li>
      <li>Set <b>Execute as</b> to <b>Me</b> and <b>Who has access</b> to <b>Anyone</b>, then press <b>Deploy</b>.</li>
      <li>Google asks you to authorise it. It may say it hasn't verified the app, because the script is your own. Choose <b>Advanced</b>, then <b>Go to</b> your project, then <b>Allow</b>.</li>
      <li>Copy the <b>Web app</b> address and paste it here.</li>
    </ol>
    <label>Web app address<input type="url" id="y-url" autocomplete="off" value="${esc(url)}" placeholder="https://script.google.com/macros/s/…/exec"></label>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <div class="btns">${btn("sync-connect", busy ? "Connecting…" : "Connect", "dark", busy ? "disabled" : "")}</div>
    <p class="soft">Your Sheet stays private to your Google account. "Anyone" only lets Closer knock on the door, and the secret key inside the script is what opens it. Don't share the script or the address.</p>`,

  update: ({ step, error, busy }) => {
    const n = SCRIPT_STEPS.length, end = step === n - 1;
    return `<h1 id="sheet-title" tabindex="-1">Step ${step + 1} <span>of ${n}</span></h1><p class="big-step">${SCRIPT_STEPS[step]}</p>
      ${step === 1 ? `<div class="btns">${btn("sync-copy", "Copy the script")}</div>` : ""}
      ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
      <div class="btns">${step ? btn("script-step", "Back", "", `data-v="${step - 1}"`) : ""}${end ? btn("script-check", busy ? "Checking…" : "Check it worked", "dark", busy ? "disabled" : "") : btn("script-step", "Next", "dark", `data-v="${step + 1}"`)}</div>`;
  },

  join: ({ code, error, busy }) => `<h1 id="sheet-title" tabindex="-1">Use your connection code</h1><p>The code comes from your other device, usually your computer. Open Closer <b>there</b>, go to Settings and press <b>Connect another device</b>. Send the code to this device and paste it below.</p>
    <label>Connection code<input id="y-code" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(code)}" placeholder="closer:…"></label>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <div class="btns">${btn("sync-join-go", busy ? "Connecting…" : "Connect", "dark", busy ? "disabled" : "")}</div>`,

  task: ({ id, day }) => {
    const t = taskBy(id), d = S.dayState(state, day, id), used = S.trackedIn(state, t, "day", day, now()), live = state.active?.kind === "task" && state.active.ref === id;
    return `<h1 id="sheet-title" tabindex="-1">${esc(t.title)}</h1>
      <div class="facts"><span class="pill ${areaClass(t.area)}">${t.area}</span><span>${t.start ? `${t.start} to ${S.clock(S.atTime(day, t.start) + t.mins * MIN)}` : "Any time"}</span><span>${mins(used)} of ${mins(t.mins * MIN)}</span><span>${t.repeat ? repeatText(t) + (t.until ? ` until ${fmt(S.addDays(t.until, -1), { day: "numeric", month: "short" })}` : "") : fmt(day, { weekday: "long", day: "numeric", month: "short" })}</span>${partOfTarget(t)}</div>
      ${t.details ? `<p class="about">${detailsOf(t)}</p>` : ""}
      ${t.subs.length ? subsList(t, day, d) : ""}
      <div class="btns">${d.done ? "" : btn("ask-done", "It's finished", "", `data-id="${esc(id)}" data-day="${day}"`)}${!d.done && (day === today() || S.subsDue(state, today()).some((x) => x.t === t)) ? (live ? btn("goto", "Open timer", "dark", 'data-v="focus"') : btn("start", `${icon("play")} Start`, "dark", `data-id="${esc(id)}" data-day="${day}"`)) : ""}</div>
      <div class="btns">${btn("edit", `${icon("edit")} Edit`, "", `data-id="${esc(id)}" data-day="${day}"`)}${S.isOpen(d) ? btn("stuck", "I'm stuck", "", `data-id="${esc(id)}" data-day="${day}"`) : ""}</div>
      <div class="btns"><a class="btn quiet" href="${esc(S.calendarLink(t, day))}" target="_blank" rel="noopener">Add to calendar</a></div>
      <div class="btns">${btn("log", "Add time", "quiet", `data-day="${day}" data-kind="${esc("task:" + id)}"`)}</div>
      <div class="btns">${deleteBtn(id, day)}</div>`;
  },

  editor: ({ draft: t, id, error, clone }) => `<h1 id="sheet-title" tabindex="-1">${id ? "Edit task" : clone ? "Clone this task" : "Add a task"}</h1>${clone ? "<p>Choose a new date. You can change anything else too.</p>" : ""}
    <label>What is it?<input id="e-title" maxlength="80" value="${esc(t.title)}" placeholder="Exercise" autocomplete="off"></label>
    <div class="field"><span>Area of life</span>${chips("e-area", AREAS.map((a) => [a, a]), t.area, "Area of life")}</div>
    <div class="pair"><label>Start time <small>optional</small><input type="time" id="e-start" value="${t.start}"></label><label>Minutes needed<input type="number" inputmode="numeric" min="1" max="960" id="e-mins" value="${esc(t.mins)}"></label></div>
    <div class="field"><span>When</span>${seg("e-repeat", [["once", "Just this day"], ["weekly", "Repeats"]], t.repeat ? "weekly" : "once", "When")}
      ${t.repeat ? `<div class="days" role="group" aria-label="Days it repeats">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button data-act="e-day" data-v="${d}" aria-pressed="${t.repeat.includes(d)}" aria-label="${S.DAY_NAMES[d]}">${S.DAY_NAMES[d].slice(0, 2)}</button>`).join("")}</div>` : `<label><input type="date" id="e-date" aria-label="Date" value="${t.date || (clone ? "" : ui.sheet.day)}"></label>`}${t.repeat ? seg("e-every", [["1", "Every week"], ["2", "Every 2 weeks"]], t.every === 2 ? "2" : "1", "How often") : ""}${id && t.repeat ? "<small>Changes apply to every day it repeats.</small>" : ""}
      ${t.repeat && !id ? `<label>Starts on<input type="date" id="e-date" value="${t.date || (clone ? "" : ui.sheet.day)}"></label>` : ""}
      ${t.repeat ? `<label>Until <small>optional, the last day</small><input type="date" id="e-until" value="${t.until ? S.addDays(t.until, -1) : ""}"></label>` : ""}</div>
    <label>Instructions <small>optional</small><textarea id="e-details" rows="${t.details ? 4 : 2}" maxlength="3000">${esc(t.details)}</textarea></label>
    ${targetSelect("e-target", t.target, "Part of a target", "None")}
    <div class="field"><span>Subtasks ${t.subs.length ? `<small>${Math.round(100 / t.subs.length)}% each</small>` : "<small>optional</small>"}</span>
      ${t.subs.map((x, i) => `<div class="subedit"><input id="e-sub-${i}" data-subi="${i}" maxlength="80" value="${esc(x.title)}" aria-label="Subtask ${i + 1}">${round("e-unsub", "close", `Remove subtask ${i + 1}`, `data-v="${i}"`)}</div>
        ${x.own || x.details ? `<label class="subwhen">Instructions<textarea id="e-subdetails-${i}" rows="4" maxlength="3000">${esc(x.details)}</textarea></label>` : ""}
        ${x.own || x.date || x.start || x.target ? `<div class="pair subwhen">${t.repeat ? "" : `<label>Date<input type="date" id="e-subdate-${i}" value="${x.date || ""}"></label>`}<label>Time<input type="time" id="e-substart-${i}" value="${x.start || ""}"></label>${targetSelect(`e-subtarget-${i}`, x.target, "Target", "Same as the task")}</div>` : `<button class="btn quiet subset" data-act="e-own" data-v="${i}">Set its own ${[t.repeat ? "" : "date", "time", S.openTargets(state).length ? "target" : "", x.details ? "" : "instructions"].filter(Boolean).join(", ").replace(/, (?=\w+$)/, " and ")}</button>`}`).join("")}
      ${t.subs.length ? `<small>Anything you leave empty follows the main task.</small>` : ""}
      ${btn("e-sub", "Add a subtask", "small")}</div>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <div class="btns">${btn("e-save", id ? "Save changes" : "Add task", "dark")}</div>
    ${id ? `<div class="btns">${deleteBtn(id, ui.sheet.day)}</div>` : ""}`,

  pause: () => `<h1 id="sheet-title" tabindex="-1">Paused. <span>What's happening?</span></h1><p>Your timer has stopped at this point, whichever you choose.</p>
    <div class="btns up">${btn("pause-break", "Taking a break", "big")}${btn("distracted", "I'm distracted", "big dark")}${btn("close", "Just stopping for now", "quiet")}</div>`,

  distracted: () => `<h1 id="sheet-title" tabindex="-1">What's <span>on your mind?</span></h1><p>Naming it is the first step away from it. The timer starts when you choose.</p>
    <div class="chips tall">${state.labels.map((l) => `<button class="chip" data-act="label-start" data-id="${esc(l.id)}">${esc(l.name)}</button>`).join("")}</div>
    <div class="btns">${btn("label-new", state.labels.length ? "Something new" : "Name it", state.labels.length ? "" : "dark")}</div>`,

  label: ({ id, text, about, then, error }) => `<h1 id="sheet-title" tabindex="-1">${id ? "Edit label" : "Name it"}</h1>
    <label>What do you want to call it?<input id="l-name" maxlength="40" autocomplete="off" value="${esc(text)}" placeholder="A name, a team, an app"></label>
    <div class="field"><span>What is it mostly about?</span>${chips("l-about", Object.entries(ABOUTS), about, "What is it about")}<small>This only helps choose the right verses.</small></div>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <div class="btns">${id ? btn("notes", `Notes to myself (${labelBy(id)?.notes?.length || 0})`, "", `data-id="${esc(id)}"`) : ""}${btn("label-save", then ? "Start timing" : "Save", "dark")}</div>
    ${id ? `<div class="btns">${btn("label-delete", "Delete label", "quiet")}</div>` : ""}`,

  notes: ({ id, draft }) => `<h1 id="sheet-title" tabindex="-1">Notes to myself <span>about ${esc(labelBy(id)?.name)}</span></h1>
    <p>Why don't you need to think or worry about this? Write as many as you like. They all show, in this order, every time you use this label.</p>
    ${draft.map((n, i) => `<div class="noteedit"><textarea id="n-${i}" data-notei="${i}" rows="3" maxlength="600" aria-label="Note ${i + 1}">${esc(n.text)}</textarea><span>${round("n-up", "up", `Move note ${i + 1} up`, `data-v="${i}" ${i ? "" : "disabled"}`)}${round("n-drop", "close", `Delete note ${i + 1}`, `data-v="${i}"`)}</span></div>`).join("")}
    <div class="btns">${btn("n-add", "Add another note")}${btn("n-save", "Save", "dark")}</div>`,

  back: ({ label, ref, ms, resume }) => {
    const t = canResume(resume) && taskBy(resume.ref);
    return `<h1 id="sheet-title" tabindex="-1">Welcome back. <span>${exact(ms)} recorded for ${esc(label)}</span></h1><p>That makes ${exact(S.daySummary(state, today(), now()).lost)} today. You noticed, and you came back. That's what matters. What's next?</p>
      <div class="btns up">${t ? btn("resume", `Back to ${esc(t.title)}`, "dark big", `data-id="${esc(t.id)}" data-day="${resume.day}" data-mode="${esc(resume.mode)}"`) : ""}${btn("pause-break", "Take a proper break", "big")}${labelBy(ref) ? btn("notes", "Add a note for next time", "big", `data-id="${esc(ref)}" data-add="1"`) : ""}${btn("close", "Nothing just now", "quiet")}</div>`;
  },

  delete: ({ id, day }) => {
    const t = taskBy(id), long = { weekday: "long", day: "numeric", month: "long" }, on = day === today() ? "today" : fmt(day, long);
    const cut = t.repeat && S.lastCut(state, t, day, today()), more = t.repeat && !(t.until && cut >= t.until), tracked = state.entries.some((e) => e.kind === "task" && e.ref === id) || state.active?.ref === id;
    return `<h1 id="sheet-title" tabindex="-1">Are you sure <span>you want to delete this?</span></h1><p><b>${esc(t.title)}</b></p>${t.repeat ? `<p>It repeats: ${repeatText(t)}. Choose what to delete.</p>` : t.subs.length ? `<p>Its ${plural(t.subs.length, "subtask")} will go too.</p>` : ""}<p>You can put it back from the Archive, in Settings.${tracked ? " Time you've already recorded stays counted." : ""}</p>
      <div class="btns up">${!t.repeat ? btn("delete-all", "Yes, delete it", "danger big") : `${S.tasksOn(state, day).includes(t) ? btn("delete-day", `Only ${on}`, "danger big") : ""}${more ? btn("delete-all", cut <= t.from ? "Every day it repeats" : `${cut === today() ? "Today" : fmt(cut, long)} and every day after`, "danger big") : ""}`}${btn("delete-no", "Keep it", "big")}</div>`;
  },

  "delete-target": ({ id }) => `<h1 id="sheet-title" tabindex="-1">Are you sure <span>you want to delete this target?</span></h1><p><b>${esc(targetBy(id)?.title)}</b></p><p>Its tasks are kept. You can put it back from the Archive, in Settings.</p>
    <div class="btns up">${btn("target-delete", "Yes, delete it", "danger big")}${btn("close", "Keep it", "big")}</div>`,

  drop: ({ id }) => { const x = inArchive(id); return `<h1 id="sheet-title" tabindex="-1">Are you sure <span>you want to remove this for good?</span></h1><p><b>${esc(x.item.title)}</b></p><p>You won't be able to clone it or put it back.${x.kind === "task" ? " Its ticks go too. Time you've recorded stays counted." : x.why === "Reached" ? " It also stops counting as a completed target in Progress." : ""}</p>
    <div class="btns up">${btn("drop-yes", "Yes, remove it for good", "danger big")}${btn("close", "Keep it", "big")}</div>`; },

  sure: ({ id, day, sub }) => {
    const t = taskBy(id), left = subsLeft(t, day), part = sub && t.subs.find((x) => x.id === sub), last = part && left.length < 2, live = !part && state.active?.kind === "task" && state.active.ref === id;
    const more = last ? `That's the last subtask, so ${esc(t.title)} will be finished too.` : !part && left.length ? `${plural(left.length, "subtask")} ${left.length === 1 ? "isn't" : "aren't"} ticked yet. This finishes everything.` : "";
    return `<h1 id="sheet-title" tabindex="-1">Are you sure <span>it's finished?</span></h1><p><b>${esc(part ? part.title : t.title)}</b></p>${more ? `<p>${more}</p>` : ""}
      <div class="btns up">${btn("sure-yes", "Yes, it's finished", "dark big")}${btn("sure-no", live ? "Not yet, keep going" : "Not yet", "big")}${live ? btn("pause", "Pause it for now", "quiet") : ""}</div>`;
  },

  stuck: ({ id, day, node, opened }) => {
    const t = taskBy(id), n = STUCK[node];
    if (n.options) return `<h1 id="sheet-title" tabindex="-1">${node === "root" && t ? `${esc(t.title)} <span>${opened ? `was due at ${t.start}. ` : ""}What's stopping you?</span>` : n.q}</h1>
      <div class="btns up">${n.options.map(([label, to]) => btn("stuck-go", label, "big", `data-v="${to}"`)).join("")}${node === "root" && opened ? btn("start", "Nothing, I'll start now", "dark big", `data-id="${esc(id)}" data-day="${day}"`) : ""}${node === "root" ? "" : btn("stuck-go", "Go back", "quiet", 'data-v="root"')}</div>`;
    return `<h1 id="sheet-title" tabindex="-1" class="say">${n.say}</h1>${verseCard(pickVerse(n.theme, Math.floor(now() / MIN)))}
      ${n.help ? `<p class="help">${HELP_TEXT} In other countries, <a href="https://findahelpline.com" target="_blank" rel="noopener">findahelpline.com</a> lists local lines.</p>` : ""}
      <div class="do"><h2>One small thing</h2><p>${n.act}</p></div>
      <div class="btns up">${btn("stuck-do", GO_LABELS[n.go], "dark big", `data-v="${n.go}"`)}${n.go === "tomorrow" ? "" : btn("stuck-do", "Move it to tomorrow", "quiet", 'data-v="tomorrow"')}</div>`;
  },

  review: ({ day, ids, reason }) => {
    const t = taskBy(ids[0]), r = REVIEW_REASONS[reason], to = day === today() ? "tomorrow" : "today";
    return `<h1 id="sheet-title" tabindex="-1">${esc(t.title)} <span>didn't get finished ${day === today() ? "today" : "yesterday"}</span></h1>
      ${r ? `<p>${r[2]}</p>${verseCard(pickVerse(r[1], S.weekday(day)))}<div class="btns up">${btn("review-move", `Move it to ${to}`, "dark big")}${btn("review-letgo", "Let it go", "big")}</div>`
        : `<p>What happened?${ids.length > 1 ? ` There ${ids.length === 2 ? "is 1 more" : `are ${ids.length - 1} more`} after this.` : ""}</p><div class="btns up">${REVIEW_REASONS.map(([l], i) => btn("review-why", l, "big", `data-v="${i}"`)).join("")}${btn("review-done", "I actually did it", "quiet")}</div>`}`;
  },

  left: ({ seen, error }) => {
    const a = state.active;
    return `<h1 id="sheet-title" tabindex="-1">${esc(a.name)} <span>has been running for ${mins(now() - a.start)}</span></h1><p>Closer was closed for some of that. How much should count?</p>
      <div class="btns up">${btn("left-all", "All of it, keep going", "dark big")}${seen - a.start >= MIN ? btn("left-seen", `Up to ${S.clock(seen)}, when I left (${mins(seen - a.start)})`, "big") : ""}</div>
      <label>Or stop it after this many minutes<input type="number" inputmode="numeric" min="0" id="left-mins" value="${Math.min(60, Math.floor((now() - a.start) / MIN))}"></label>${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
      <div class="btns">${btn("left-set", "Use that")}</div>`;
  },

  log: ({ id, day, what, start, len, sec, error }) => {
    const dayTasks = S.tasksOn(state, day), extra = what.startsWith("task:") && !dayTasks.some((t) => "task:" + t.id === what), old = id && state.entries.find((e) => e.id === id);
    const opt = (v, l) => `<option value="${esc(v)}" ${v === what ? "selected" : ""}>${esc(l)}</option>`;
    return `<h1 id="sheet-title" tabindex="-1">${id ? "Edit time" : "Add time"} <span>${dayName(day).toLowerCase()}</span></h1>
      <label>What was it?<select id="g-what">${state.labels.length ? `<optgroup label="Distractions">${state.labels.map((l) => opt("label:" + l.id, l.name)).join("")}</optgroup>` : ""}${dayTasks.length || extra ? `<optgroup label="Tasks">${extra ? opt(what, taskBy(what.slice(5))?.title || old?.name || "Task") : ""}${dayTasks.map((t) => opt("task:" + t.id, t.title)).join("")}</optgroup>` : ""}${old?.kind === "label" && !labelBy(old.ref) ? opt("label:" + old.ref, old.name) : ""}${opt("break:", "Break")}</select></label>
      ${id ? "" : btn("log-label", "New distraction label", "small")}
      <div class="pair three"><label>Started at<input type="time" id="g-start" value="${start}"></label><label>Minutes<input type="number" inputmode="numeric" min="0" max="1440" id="g-len" value="${esc(len)}"></label><label>Seconds<input type="number" inputmode="numeric" min="0" max="59" id="g-sec" value="${esc(sec)}"></label></div>
      ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
      <div class="btns">${id ? btn("log-delete", "Delete") : ""}${btn("log-save", "Save", "dark")}</div>`;
  },

  text: ({ mode, value, error, title, note }) => `<h1 id="sheet-title" tabindex="-1">${title || (mode === "copy" ? "Your backup" : "Restore a backup")}</h1><p>${note ? note : mode === "copy" ? "Copy all of this text and keep it somewhere private. It includes your labels." : "Paste your backup here. It replaces everything in Closer on this device."}</p>
    <textarea id="t-data" rows="8" aria-label="Text to copy or paste" ${mode === "copy" ? "readonly" : ""}>${esc(value)}</textarea>${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}${mode === "copy" ? "" : `<div class="btns">${btn("restore-go", "Replace my data", "dark")}</div>`}`,

  wipe: () => `<h1 id="sheet-title" tabindex="-1">Delete everything?</h1><p>This removes every task, label and entry from this device. It can't be undone.${sync.on ? " Your Google Sheet keeps its copy, and this device disconnects from it." : ""}</p><div class="btns">${btn("close", "Keep it")}${btn("wipe-go", "Delete everything", "dark")}</div>`,
};

const sheetEl = $("#sheet");
function openSheet(name, props = {}) {
  ui.sheet = { name, ...props };
  drawSheet(true);
}
function drawSheet(focus) {
  if (!ui.sheet) return;
  const scroll = focus ? 0 : sheetEl.scrollTop, firm = ["welcome", "left"].includes(ui.sheet.name);
  sheetEl.innerHTML = `<div class="sheet-in">${firm ? "" : round("close", "close", "Close", "", "x")}${SHEETS[ui.sheet.name](ui.sheet)}</div>`;
  if (!sheetEl.open) sheetEl.showModal();
  sheetEl.scrollTop = scroll;
  if (focus) $("#sheet-title")?.focus({ preventScroll: true });
}
function closeSheet() { ui.sheet = null; if (sheetEl.open) sheetEl.close(); }
sheetEl.addEventListener("cancel", (e) => { e.preventDefault(); if (!["welcome", "left"].includes(ui.sheet?.name)) ACTIONS.close(); });
sheetEl.addEventListener("click", (e) => { if (e.target === sheetEl && !["welcome", "left", "editor", "delete", "target", "move", "label", "log", "notes"].includes(ui.sheet?.name)) ACTIONS.close(); });

/* ---------- toast and sound ---------- */
let toastTimer, undo = null;
function toast(text, undoFn) {
  undo = undoFn || null;
  const el = $("#toast");
  el.innerHTML = `<span>${esc(text)}</span>${undoFn ? btn("undo", "Undo", "small") : ""}`;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), undoFn ? 7000 : 4500);
}
/** Remembers the data as it is now, so the change that follows can be undone. */
function undoable(text) { const before = JSON.stringify(state); return () => toast(text, () => { state = S.normalise(JSON.parse(before)); commit(); }); }
let audio;
addEventListener("pointerdown", () => { try { audio ??= new AudioContext(); if (audio.state === "suspended") audio.resume(); } catch { /* no sound here */ } });
function chime() {
  if (!state.settings.sound) return;
  try {
    navigator.vibrate?.(120);
    [523, 784].forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.22;
      o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 1.2);
    });
  } catch { /* no sound here */ }
}

/* ---------- drawing ---------- */
const VIEWS = { today: viewToday, focus: viewFocus, progress: viewProgress, settings: viewSettings };
const NAV = [["today", "Today"], ["focus", "Focus"], ["distracted", "Distracted"], ["progress", "Progress"], ["settings", "Settings"]];
function render() {
  const due = alertNow(), away = !due && ui.view === "focus" && state.active?.kind === "label";
  ui.alert = due?.id || null;
  document.body.classList.toggle("night", away || (!!ui.calm && !ui.calm.done && !ui.calm.goal));
  document.body.classList.toggle("verse-on", (away && ui.verseOpen) || !!ui.calm);
  $("#view").innerHTML = ui.calm ? calmScreen(ui.calm) : due ? targetAlert(due) : VIEWS[ui.view]();
  $("#nav").innerHTML = NAV.map(([v, t]) => `<button data-act="${v === "distracted" ? "distracted" : "goto"}" data-v="${v}" ${v === "distracted" ? (away ? 'aria-current="page"' : "") : v === ui.view && !away ? 'aria-current="page"' : ""}>${icon(v)}<span>${t}</span></button>`).join("");
  drawClock();
  if (ui.sheet?.name === "task") drawSheet();
}
function showVerse() { ui.verseOpen = ui.fade = true; render(); ui.fade = false; $(".words").focus({ preventScroll: true }); }
function go(view) {
  ui.archive = null;
  closeSheet(); ui.calm = null;
  ui.focusDay = ui.focusTarget = null;
  ui.focusTask = view === "focus" && state.active?.kind === "task" ? state.active.ref : null;
  ui.view = view; render(); scrollTo(0, 0); }
function drawClock() {
  const a = state.active;
  if (!a) { document.title = "Closer"; return; }
  const [x, y, ux, uy] = digits(spent(a)), box = $(".digits");
  if (box && ui.view === "focus" && (a.kind !== "task" || ui.focusTask === a.ref)) { box.children[0].textContent = x; box.children[1].textContent = y; box.setAttribute("aria-label", `${+x} ${ux} ${+y} ${uy}`); }
  if ($("[data-live]")) $("[data-live]").textContent = `${x}:${y}`;
  if (a.kind === "label") {
    const r = S.daySummary(state, today(), now());
    document.querySelectorAll("[data-lost]").forEach((el) => (el.textContent = counter(r.lost)));
    const one = document.querySelector(`[data-lost-id="${CSS.escape(a.ref)}"]`);
    if (one) one.textContent = counter(r.labels[a.ref]?.ms || 0);
  }
  const t = a.kind === "task" && ui.view === "focus" && taskBy(a.ref);
  if (t) {
    const row = $(`[data-spent="${CSS.escape(t.id)}"]`), all = $("[data-day-total]");
    if (row) row.textContent = counter(S.trackedIn(state, t, "day", today(), now()));
    if (all) all.textContent = counter(S.daySummary(state, today(), now()).good);
    if (ui.focusTask === t.id) document.querySelectorAll("[data-total]").forEach((el) => (el.textContent = counter(S.trackedIn(state, t, el.dataset.total, today(), now()))));
  }
  document.title = `${x}:${y} Closer`;
}

/* ---------- the clock ---------- */
let lastSave = 0, lastMinute = 0;
function tick() {
  if (ui.sheet?.name === "left") return;
  const n = now(), a = state.active;
  if (ui.calm && n >= ui.calm.until) n >= ui.calm.until + CALM_FADE ? endCalm() : $(".calm")?.classList.add("gone");
  const due = !ui.sheet && alertNow();
  if (due && due.id !== ui.alert) { chime(); render(); scrollTo(0, 0); }
  if (a) {
    const seen = a.seen || a.start;
    let event = null, e;
    while ((e = S.advance(state, n))) event = e; // may have several steps to catch up on
    if (event) {
      chime(); save(); render();
      toast({ rest: "Session done. Take your break.", restover: "Break's over. Ready for the next one?", five: "That's five minutes. Carry on if you can." }[event]);
    }
    const b = state.active;
    if (n - Math.max(seen, b.start) > AWAY) return openSheet("left", { seen: Math.max(seen, b.start) });
    b.seen = n;
    if (b.kind === "label") {
      const up = n - Math.max(b.start, ui.seenFrom), k = up < FIRST_VERSE ? -1 : Math.floor(up / S.FIVE);
      if (k > ui.nudge && !ui.sheet) { // a verse never lands on top of a note being written
        ui.nudge = k;
        if (k) chime();
        if (ui.view === "focus" && !ui.alert) showVerse();
      }
    }
    if (n - lastSave > 15000) { lastSave = n; store(); }
    drawClock();
  }
  const minute = Math.floor(n / MIN);
  if (minute !== lastMinute) {
    lastMinute = minute;
    if (ui.knownToday !== today()) { if (ui.day === ui.knownToday) ui.day = today(); if (ui.rangeKey === ui.knownToday) ui.rangeKey = today(); ui.knownToday = today(); }
    if (minute % 2 === 0 && document.visibilityState === "visible") sync.now(); // pick up changes from other devices
    if (!ui.sheet && !isTyping() && (ui.view === "today" || ui.view === "progress" || (ui.view === "focus" && (!state.active || (state.active.kind === "task" && !ui.focusTask))))) keepPlace(render);
  }
}
/** Redraws without losing the keyboard focus or an opened table. */
function keepPlace(fn) {
  const items = [...document.querySelectorAll("#view button, #view [tabindex]")], i = items.indexOf(document.activeElement), open = [...document.querySelectorAll("#view details")].map((d) => d.open);
  fn();
  if (i >= 0) document.querySelectorAll("#view button, #view [tabindex]")[i]?.focus({ preventScroll: true });
  document.querySelectorAll("#view details").forEach((d, j) => (d.open = !!open[j]));
}

/** What to ask when the app is opened or returned to: yesterday first, then anything overdue. */
function greet() {
  if (ui.sheet || ui.calm) return;
  if (!state.welcomed) return openSheet("welcome");
  tick();
  if (ui.sheet || alertNow()) return; // a target that's due comes before anything else
  if (state.active) return;
  const y = S.addDays(today(), -1);
  if (!state.reviewed[y]) {
    const ids = S.tasksOn(state, y).filter((t) => S.isOpen(S.dayState(state, y, t.id))).map((t) => t.id);
    state.reviewed[y] = true; save();
    if (ids.length) return openSheet("review", { day: y, ids, reason: null });
  }
  const asked = state.asked[today()] || [], late = S.overdue(state, today(), now()).find((t) => !asked.includes(t.id));
  if (late) { state.asked = { [today()]: [...asked, late.id] }; save(); openSheet("stuck", { id: late.id, day: today(), node: "root", opened: true }); }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { tick(); sync.now().then(greet); } else { store(); if (sync.waiting) sync.now(); } });
addEventListener("online", () => sync.now());

/* ---------- actions ---------- */
const val = (id) => $("#" + id)?.value.trim() ?? "";
function readDraft() {
  const t = ui.sheet.draft;
  Object.assign(t, { title: val("e-title"), start: val("e-start"), mins: val("e-mins") });
  if ($("#e-date")) t.date = val("e-date");
  if ($("#e-until")) t.until = val("e-until") ? S.addDays(val("e-until"), 1) : null;
  t.details = $("#e-details").value.trim();
  if ($("#e-target")) t.target = val("e-target") || null;
  sheetEl.querySelectorAll("[data-subi]").forEach((i) => { const x = t.subs[i.dataset.subi], n = i.dataset.subi; x.title = i.value.trim(); if ($(`#e-subdetails-${n}`)) x.details = $(`#e-subdetails-${n}`).value.trim(); if ($(`#e-substart-${n}`)) x.start = val(`e-substart-${n}`); if ($(`#e-subdate-${n}`)) x.date = val(`e-subdate-${n}`); if ($(`#e-subtarget-${n}`)) x.target = val(`e-subtarget-${n}`) || null; });
  return t;
}
function edit(id, day, addSub, target = null) {
  const t = id && taskBy(id);
  const draft = t ? structuredClone(t) : { title: "", area: targetBy(target)?.area || "Jesus", start: "", mins: 30, repeat: null, date: day, target, subs: [] };
  if (addSub) while (draft.subs.length < 3) draft.subs.push({ id: S.uid(), title: "" });
  openSheet("editor", { id, day, draft });
  $(addSub ? "#e-sub-0" : t ? "#sheet-title" : "#e-title")?.focus();
}
function begin(id, day, mode) {
  const t = taskBy(id);
  if (!t) return;
  if (state.active?.kind !== "task" && state.pomo.left && ui.lastTask && ui.lastTask !== id) state.pomo.left = null;
  S.startTask(state, t, day, now(), mode);
  ui.lastTask = id;
  save(); go("focus");
}
function startLabel(l) {
  S.startLabel(state, l, now());
  state.active.resume ||= ui.resume; // paused on the way here: still know which task to go back to
  ui.resume = null;
  Object.assign(ui, { nudge: -1, verse: 0, verseOpen: false, seenFrom: now() });
  save(); go("focus");
}
const subsLeft = (t, day) => t.subs.filter((x) => !S.dayState(state, day, t.id).subs?.includes(x.id));
/** Once the last attached step is done, asks whether the target itself is reached. It's never assumed. */
function askReached(taskId) {
  const t = taskBy(taskId), goal = t && [t, ...t.subs].map((x) => targetBy(x.target)).find((g) => g && !g.reached && S.targetSteps(state, g.id, today()).complete);
  if (goal) openSheet("reached", { id: goal.id, all: true });
}
const readMove = () => Object.assign(ui.sheet, { other: $("#m-other") ? val("m-other") : ui.sheet.other, date: val("m-date"), time: val("m-time") });
const readTarget = () => Object.assign(ui.sheet.draft, { title: val("g-title"), date: val("g-date"), time: val("g-time") });
function askDone(id, day, sub) { openSheet("sure", { id, day, sub, from: ui.sheet?.name === "task" ? { ...ui.sheet } : null }); }
/** Finishes a task: it leaves the lists, its time stays, and a few words of support fill the screen. */
function finish(t, day) {
  const before = S.dayState(state, day, t.id), live = state.active?.kind === "task" && state.active.ref === t.id;
  if (live) S.closeActive(state, now());
  if (live || ui.lastTask === t.id) state.pomo = { left: null, round: 1 };
  if (!before.done) S.toggleTask(state, day, t);
  const n = Object.values(state.days).reduce((m, d) => m + Object.values(d).filter((x) => x.done).length, 0);
  ui.calm = { done: true, n, until: now() + CALM, title: t.title, ms: S.trackedIn(state, t, "day", today(), now()), id: t.id, day, subs: before.subs || [] };
  ui.focusTask = null;
  $("#toast").classList.remove("on");
  closeSheet(); ui.fade = true; commit(); ui.fade = false;
  $(".calm .btn.big").focus({ preventScroll: true });
}
function nextReview(change) {
  const { day, ids } = ui.sheet, t = taskBy(ids[0]);
  change(day, t);
  save();
  const rest = ids.slice(1);
  rest.length ? openSheet("review", { day, ids: rest, reason: null }) : (closeSheet(), toast("That's the day settled."), render());
}
const reasonText = () => REVIEW_REASONS[ui.sheet.reason]?.[0];
function endLeft(at) { const a = state.active; S.closeActive(state, Math.max(a.start, at)); closeSheet(); commit(); }
const deleteBtn = (id, day) => btn("delete", `${icon("bin")} Delete task`, "danger", `data-id="${esc(id)}" data-day="${day}"`);

const ACTIONS = {
  goto: (d) => go(d.v),
  close: () => {
    if (ui.sheet?.name === "notes") return ACTIONS["n-save"](); // closing never throws away what was written
    ui.resume = null; closeSheet(); render();
    if (!state.welcomed) openSheet("welcome");
  },
  undo: () => { $("#toast").classList.remove("on"); undo?.(); undo = null; },
  day: (d) => { ui.day = d.v; render(); },
  new: () => edit(null, ui.view === "today" ? ui.day : today()),
  task: (d) => openSheet("task", { id: d.id, day: d.day }),
  "ask-done": (d) => askDone(d.id, d.day),
  "sure-no": () => { const { from } = ui.sheet; closeSheet(); render(); if (from) openSheet(from.name, from); },
  "sure-yes": () => {
    const { id, day, sub, from } = ui.sheet, t = taskBy(id), left = subsLeft(t, day);
    if (!sub || left.every((x) => x.id === sub)) return finish(t, day);
    if (left.some((x) => x.id === sub)) S.toggleSub(state, day, t, sub);
    closeSheet(); commit(); toast(SUB_DONE[left.length % SUB_DONE.length]);
    if (from) openSheet(from.name, from);
    else askReached(id);
  },
  "not-done": () => { const c = ui.calm; S.setDay(state, c.day, c.id, { done: false, subs: c.subs }); save(); endCalm(); toast("It's back on your list."); },
  sub: (d) => {
    if (!S.dayState(state, d.day, d.id).subs?.includes(d.sub)) return askDone(d.id, d.day, d.sub);
    S.toggleSub(state, d.day, taskBy(d.id), d.sub); commit(); // taking a tick away needs no question
  },
  edit: (d) => edit(d.id, d.day),

  "e-area": (d) => { readDraft().area = d.v; drawSheet(); },
  "e-repeat": (d) => { const t = readDraft(); t.repeat = d.v === "weekly" ? [S.weekday(t.date || ui.sheet.day)] : null; if (!t.repeat && !ui.sheet.clone) t.date ||= ui.sheet.day; drawSheet(); },
  "e-every": (d) => { readDraft().every = +d.v; drawSheet(); },
  "e-day": (d) => { const t = readDraft(), n = +d.v; t.repeat = t.repeat.includes(n) ? t.repeat.filter((x) => x !== n) : [...t.repeat, n]; drawSheet(); },
  "e-sub": () => { const t = readDraft(); t.subs.push({ id: S.uid(), title: "" }); drawSheet(); $(`#e-sub-${t.subs.length - 1}`).focus(); },
  "e-own": (d) => { readDraft().subs[+d.v].own = true; drawSheet(); $(`#e-subdate-${d.v}`)?.focus(); },
  "e-unsub": (d) => { readDraft().subs.splice(+d.v, 1); drawSheet(); },
  "e-save": () => {
    const t = readDraft(), { id, day, clone: copied } = ui.sheet, m = Math.round(+t.mins);
    const error = !t.title ? "Give the task a name." : !(m >= 1 && m <= 960) ? "Enter how many minutes it needs, from 1 to 960." : t.repeat && !t.repeat.length ? "Choose at least one day." : t.repeat && t.until && t.until <= (id && taskBy(id).repeat ? taskBy(id).from : id ? day : t.date) ? "Until needs to be after the day it starts." : !t.date && !(id && t.repeat) ? (t.repeat ? "Choose the day it starts." : "Choose a date.") : "";
    if (error) { ui.sheet.error = error; drawSheet(); $(".error").scrollIntoView({ block: "center" }); return; }
    const clean = { title: t.title, details: t.details || "", every: t.repeat && t.every === 2 ? 2 : 1, area: t.area, start: t.start, mins: m, repeat: t.repeat, date: t.repeat ? null : t.date, until: (t.repeat && t.until) || null, target: t.target || null, subs: t.subs.filter((x) => x.title).map((x) => ({ id: x.id, title: x.title, details: x.details || "", target: x.target && x.target !== t.target ? x.target : null, start: x.start || "", date: !t.repeat && x.date && x.date !== t.date ? x.date : null })) };
    const saved = id ? S.editTask(state, id, day, clean) : null;
    if (!id) state.tasks.push({ id: S.uid(), ...clean, from: clean.repeat ? S.firstOn(clean.repeat, t.date) : clean.date });
    if (!t.repeat && ui.view === "today") ui.day = t.date;
    if (saved && ui.focusTask === id) {
      const day = saved.date || today(), here = state.active?.ref === saved.id || S.tasksOn(state, today()).includes(saved) || S.subsDue(state, today()).some((x) => x.t === saved);
      Object.assign(ui, { focusTask: here ? saved.id : null, focusDay: day });
      if (ui.lastTask === id) ui.lastTask = saved.id;
    }
    closeSheet(); commit(); toast(id ? `Changes saved.${clean.date && clean.date !== day ? ` It's now on ${fmt(clean.date, { weekday: "long", day: "numeric", month: "long" })}.` : ""}` : copied ? `Copied. It ${clean.repeat ? "starts" : "is"} on ${fmt(state.tasks.at(-1).from, { weekday: "long", day: "numeric", month: "long" })}.` : "Task added.");
  },
  delete: (d) => { // from the editor, what's been typed is kept in case it's not deleted after all
    if (ui.sheet?.name === "editor") readDraft();
    openSheet("delete", { id: d.id, day: d.day, from: ui.sheet ? { ...ui.sheet } : null });
  },
  "delete-no": () => { const { from } = ui.sheet; closeSheet(); if (from) openSheet(from.name, from); },
  "delete-day": () => {
    const { id, day } = ui.sheet, say = undoable(`Deleted from ${day === today() ? "today" : fmt(day, { weekday: "long", day: "numeric", month: "long" })} only.`);
    if (state.active?.ref === id) S.closeActive(state, now());
    S.setDay(state, day, id, { removed: true }); if (ui.focusTask === id) ui.focusTask = null;
    closeSheet(); commit(); say();
  },
  "delete-all": () => {
    const { id, day } = ui.sheet, t = taskBy(id), say = undoable("Task deleted. It's in the Archive, in Settings.");
    if (state.active?.ref === id) S.closeActive(state, now());
    S.deleteTask(state, id, day, now());
    if (ui.focusTask === id) ui.focusTask = null;
    closeSheet(); commit(); say();
  },

  mode: (d) => { state.settings.mode = d.v; commit(); },
  "focus-task": (d) => { ui.focusTask = d.id; ui.focusDay = d.day; render(); scrollTo(0, 0); },
  "focus-tab": (d) => { ui.focusTab = d.v; render(); },
  target: (d) => { ui.focusTask = null; ui.focusTarget = d.id; render(); scrollTo(0, 0); },
  "target-edit": (d) => { const t = targetBy(d.id); openSheet("target", { id: t?.id, draft: t ? { ...t } : { title: "", area: "Jesus", date: "", time: "" } }); if (!t) $("#g-title").focus(); },
  "t-with": (d) => { readTarget(); ui.sheet.clone.with = d.v; drawSheet(); },
  "target-drop": (d) => openSheet("delete-target", { id: d.id }),
  archive: () => { ui.archive = { tab: "done", show: 20 }; render(); scrollTo(0, 0); },
  "archive-close": () => { ui.archive = null; render(); scrollTo(0, 0); },
  "archive-tab": (d) => { ui.archive = { tab: d.v, show: 20 }; render(); },
  "archive-more": () => { ui.archive.show += 20; render(); },
  clone: (d) => {
    const { kind, item } = inArchive(d.id);
    if (kind === "task") return openSheet("editor", { id: null, day: today(), clone: true, draft: S.copyTask(state, item) });
    openSheet("target", { id: null, draft: { title: item.title, area: item.area, date: "", time: item.time || "" }, clone: { from: item, tasks: S.tasksOf(state, item.id).length, with: "yes" } });
  },
  "put-back": (d) => {
    const { kind, item } = inArchive(d.id), say = undoable(kind === "target" ? "It's back in your targets, in Focus." : item.repeat ? "It's back, and repeats as it did before." : `It's back on ${fmt(item.date, { weekday: "long", day: "numeric", month: "long" })}.`);
    S.putBack(state, d.id); commit(); say();
  },
  drop: (d) => openSheet("drop", { id: d.id }),
  "drop-yes": () => { S.removeForGood(state, ui.sheet.id); closeSheet(); commit(); toast("Removed for good."); },
  "t-area": (d) => { readTarget().area = d.v; drawSheet(); },
  "target-save": () => {
    const t = readTarget(), { id, clone } = ui.sheet, old = targetBy(id), moved = !old || old.date !== t.date || old.time !== t.time;
    const error = !t.title ? "Give the target a name." : !t.date ? "Choose the date you want it ready by." : moved && S.targetAt(t) <= now() ? "Choose a date and time that's still to come." : "";
    if (error) { ui.sheet.error = error; drawSheet(); $(".error").scrollIntoView({ block: "center" }); return; }
    const { title, area, date, time } = t;
    if (old) Object.assign(old, { title, area, date, time });
    else { state.targets ??= []; state.targets.push({ id: S.uid(), title, area, date, time, reached: null, moves: [] }); ui.focusTarget = state.targets.at(-1).id; if (clone) { if (clone.with === "yes") S.copyTasks(state, S.tasksOf(state, clone.from.id), clone.from, state.targets.at(-1), today()); Object.assign(ui, { view: "focus", focusTask: null, archive: null }); } }
    closeSheet(); commit(); if (!old) scrollTo(0, 0); toast(old ? "Changes saved." : "Target added.");
  },
  "target-move": (d) => openSheet("move", { id: d.id, why: null, other: "", date: "", time: "" }),
  "move-why": (d) => { readMove().why = d.v; ui.sheet.error = ""; drawSheet(); if (d.v === "other") $("#m-other").focus(); },
  "move-save": () => {
    const { id, why, other, date, time } = readMove(), t = targetBy(id), reason = why === "other" ? other : why;
    const error = !reason ? (why ? "Say what happened, in a few words." : "Choose what happened.") : !date ? "Choose a new date." : S.targetAt({ date, time }) <= now() ? "Choose a date and time that's still to come." : "";
    if (error) { ui.sheet.error = error; drawSheet(); $(".error").scrollIntoView({ block: "center" }); return; }
    S.rescheduleTarget(t, date, time, reason, now());
    closeSheet(); commit(); toast(`New date set: ${targetDate(t)}. Keep going.`); greet();
  },
  "target-delete": () => { const say = undoable("Target deleted. It's in the Archive, in Settings."); S.dropTarget(state, ui.sheet.id, now()); ui.focusTarget = null; closeSheet(); commit(); say(); },
  "target-task": (d) => edit(null, today(), false, d.id),
  "target-attach": (d) => openSheet("attach", { id: d.id }),
  attach: (d) => {
    const t = taskBy(d.id), x = d.sub ? t.subs.find((y) => y.id === d.sub) : t, id = ui.sheet.id;
    x.target = x.target === id ? null : id;
    if (x === t && t.target === id) for (const y of t.subs) if (y.target === id) y.target = null; // the whole task covers them
    commit(); drawSheet();
  },
  "target-ask": (d) => openSheet("reached", { id: d.id }),
  "target-reached": (d) => {
    const t = targetBy(d.id);
    t.reached = now(); ui.focusTarget = null;
    ui.calm = { goal: t.id, n: state.targets.filter((x) => x.reached).length - 1, until: now() + CALM, title: t.title };
    $("#toast").classList.remove("on");
    closeSheet(); ui.fade = true; commit(); ui.fade = false; $(".calm .btn.big").focus({ preventScroll: true });
  },
  "target-undo": () => { const t = targetBy(ui.calm.goal); if (t) t.reached = null; save(); endCalm(); toast("It's back on your targets."); },
  "focus-list": () => { if (!ui.focusTask) ui.focusTarget = null; ui.focusTask = null; render(); scrollTo(0, 0); },
  start: (d) => begin(d.id, d.day, d.mode),
  pause: () => { ui.resume = S.pauseTask(state, now()); commit(); openSheet("pause"); },
  end: () => {
    const a = state.active?.kind === "task" ? state.active : null, id = a?.ref || ui.focusTask, day = a?.day || ui.focusDay || today();
    if (taskBy(id) && !S.dayState(state, day, id).done) return askDone(id, day);
    S.closeActive(state, now()); go("focus"); // the task was deleted or finished on another device: just keep the time
  },
  "pause-break": () => { S.startBreak(state, now(), ui.resume); ui.resume = null; save(); go("focus"); },
  "end-break": () => { S.closeActive(state, now()); save(); go("today"); },
  resume: (d) => { const r = state.active?.resume; begin(d.id || r.ref, d.day || r.day, d.mode || r.mode); },

  distracted: () => (alertNow() ? toast("Answer this one first.") : state.active?.kind === "label" ? go("focus") : openSheet("distracted")),
  "label-start": (d) => startLabel(labelBy(d.id)),
  "label-new": () => { openSheet("label", { text: "", about: null, then: true }); $("#l-name").focus(); },
  "label-edit": (d) => { const l = d.id && labelBy(d.id); openSheet("label", l ? { id: l.id, text: l.name, about: l.about } : { text: "", about: null }); },
  "l-about": (d) => { Object.assign(ui.sheet, { text: val("l-name"), about: d.v }); drawSheet(); },
  "label-save": () => {
    const { id, about, then } = ui.sheet, name = val("l-name");
    if (!name || !about) { Object.assign(ui.sheet, { text: name, error: !name ? "Give it a name." : "Choose what it's mostly about." }); return drawSheet(); }
    let l = id && labelBy(id);
    l ? Object.assign(l, { name, about }) : state.labels.push((l = { id: S.uid(), name, about }));
    save();
    if (then === true) return startLabel(l);
    if (then) return openSheet("log", { ...then, what: "label:" + l.id });
    closeSheet(); render(); toast("Label saved.");
  },
  "label-delete": () => { const say = undoable("Label deleted. Time already recorded is kept."), id = ui.sheet.id; state.labels = state.labels.filter((l) => l.id !== id); closeSheet(); commit(); say(); },
  notes: (d) => {
    const c = ui.calm;
    if (c) { ui.calm = null; ui.view = "today"; render(); }
    const from = ui.sheet?.name === "back" ? { ...ui.sheet } : c && canResume(c.resume) ? { name: "back", label: c.label, ref: c.ref, ms: c.ms, resume: c.resume } : null, draft = structuredClone(labelBy(d.id).notes || []);
    if (d.add || !draft.length) draft.push({ id: S.uid(), text: "" });
    openSheet("notes", { id: d.id, draft, from });
    if (d.add) { const el = $(`#n-${draft.length - 1}`); el.focus(); el.scrollIntoView({ block: "center" }); }
  },
  "n-add": () => { const list = readNotes(); list.push({ id: S.uid(), text: "" }); drawSheet(); $(`#n-${list.length - 1}`).focus(); },
  "n-up": (d) => { const list = readNotes(), i = +d.v; list.splice(i - 1, 0, ...list.splice(i, 1)); drawSheet(); },
  "n-drop": (d) => { readNotes().splice(+d.v, 1); drawSheet(); },
  "n-save": () => {
    const list = readNotes().filter((n) => n.text), { id, from } = ui.sheet, l = labelBy(id);
    const before = l?.notes || [], changed = JSON.stringify(before) !== JSON.stringify(list), say = undoable(list.length < before.length ? "Note deleted." : "Notes saved.");
    if (l && changed) l.notes = list;
    closeSheet(); commit();
    if (changed) say();
    if (from) { const { name, ...props } = from; openSheet(name, props); }
  },
  another: () => { ui.verse++; showVerse(); },
  "calm-close": () => endCalm(),
  "verse-close": () => { ui.verseOpen = false; render(); scrollTo(0, 0); },
  back: () => { const a = state.active, ms = now() - a.start; S.closeActive(state, now(), { back: true }); ui.resume = a.resume; ui.verseOpen = false;
    ui.calm = { n: state.entries.filter((e) => e.back).length, until: now() + CALM, label: a.name, ref: a.ref, ms, resume: a.resume }; // the next message each time, so none repeats until all have been seen
    ui.fade = true; commit(); ui.fade = false; $(".calm .btn.white").focus({ preventScroll: true }); },

  stuck: (d) => openSheet("stuck", { id: d.id, day: d.day, node: "root" }),
  "stuck-go": (d) => openSheet("stuck", { ...ui.sheet, node: d.v, opened: false }),
  "stuck-do": (d) => {
    const { id, day } = ui.sheet;
    if (d.v === "start") return begin(id, day);
    if (d.v === "five") return begin(id, day, "five");
    if (d.v === "split") return edit(id, day, true);
    if (d.v === "add") return edit(null, today());
    if (d.v === "distracted") return ACTIONS.distracted();
    if (d.v === "break") { S.startBreak(state, now(), S.pauseTask(state, now()) || { ref: id, day, mode: state.settings.mode }); save(); return go("focus"); }
    const say = undoable("Moved to tomorrow."); if (state.active?.ref === id) S.closeActive(state, now());
    S.moveTask(state, day, taskBy(id), S.addDays(today(), 1)); closeSheet(); commit(); say();
  },

  review: (d) => openSheet("review", { day: d.day, ids: S.tasksOn(state, d.day).filter((t) => S.isOpen(S.dayState(state, d.day, t.id))).map((t) => t.id), reason: null }),
  "review-why": (d) => openSheet("review", { ...ui.sheet, reason: +d.v }),
  "review-move": () => nextReview((day, t) => { S.setDay(state, day, t.id, { reason: reasonText() }); S.moveTask(state, day, t, S.addDays(day, 1)); }),
  "review-letgo": () => nextReview((day, t) => S.setDay(state, day, t.id, { reason: reasonText(), letGo: true })),
  "review-done": () => nextReview((day, t) => S.toggleTask(state, day, t)),

  "left-all": () => { state.active.seen = now(); closeSheet(); commit(); },
  "left-seen": () => endLeft(ui.sheet.seen),
  "left-set": () => {
    const m = +val("left-mins"), a = state.active;
    if (val("left-mins") === "" || !(m >= 0 && a.start + m * MIN <= now())) { ui.sheet.error = `Enter a number from 0 to ${Math.floor((now() - a.start) / MIN)}.`; return drawSheet(); }
    endLeft(a.start + m * MIN);
  },

  range: (d) => { ui.range = d.v; if (ui.rangeKey > today()) ui.rangeKey = today(); render(); },
  "range-to": (d) => { ui.rangeKey = d.v > today() ? today() : d.v; render(); },
  "open-day": (d) => { ui.range = "day"; ui.rangeKey = d.v; render(); scrollTo(0, 0); },
  log: (d) => {
    const e = d.id && state.entries.find((x) => x.id === d.id);
    if (e) return openSheet("log", { id: e.id, day: S.dateKey(e.start), what: `${e.kind}:${e.ref}`, start: S.clock(e.start), len: Math.floor((e.end - e.start) / MIN), sec: Math.floor((e.end - e.start) / 1000) % 60 });
    const guess = d.day === today() ? S.clock(Math.max(S.atTime(d.day), now() - 30 * MIN)) : "12:00", first = state.labels[0] ? "label:" + state.labels[0].id : "break:";
    openSheet("log", { id: null, day: d.day, what: d.kind || first, start: guess, len: 30, sec: 0 });
  },
  "log-label": () => { readLog(); const { id, day, what, start, len, sec } = ui.sheet; openSheet("label", { text: "", about: null, then: { id, day, what, start, len, sec } }); },
  "log-save": () => {
    readLog();
    const { id, day, what, start, len, sec } = ui.sheet, ms = (Math.round(+len) * 60 + Math.round(+sec)) * 1000, old = state.entries.find((e) => e.id === id);
    const fail = (m) => { ui.sheet.error = m; drawSheet(); };
    if (!start || !(+len >= 0 && +sec >= 0 && +sec < 60 && ms > 0 && ms <= 1440 * MIN)) return fail("Enter a start time, and how many minutes and seconds it took.");
    let a = S.atTime(day, start), b = a + ms;
    if (old && S.clock(old.start) === start) { a = old.start; b = Math.floor((old.end - old.start) / 1000) * 1000 === ms ? old.end : a + ms; } // same start: keep its exact second
    if (b > now()) return fail("That runs into the future. Check the start time and the minutes.");
    const hit = S.clashes(state, a, b, id, now());
    if (hit) return fail(`That overlaps with ${entryName(hit)}, ${S.clock(hit.start)} to ${S.clock(hit.end)}. Change the time, or edit that one first.`);
    const cut = what.indexOf(":"), kind = what.slice(0, cut), ref = what.slice(cut + 1), src = kind === "task" ? taskBy(ref) : labelBy(ref), same = old && old.kind === kind && old.ref === ref;
    const e = { id: id || S.uid(), kind, ref, name: src?.title || src?.name || (same ? old.name : "Break"), area: kind === "task" ? src?.area || old?.area || null : null, start: a, end: b, back: !!(same && old.back) };
    if (old) Object.assign(old, e); else state.entries.push(e);
    closeSheet(); commit(); toast("Time saved.");
  },
  "log-delete": () => { const say = undoable("Entry deleted."), id = ui.sheet.id; state.entries = state.entries.filter((e) => e.id !== id); closeSheet(); commit(); say(); },

  welcome: () => { const a = val("w-from"), b = val("w-to"); if (a && b && a !== b) Object.assign(state.settings, { wakeStart: a, wakeEnd: b }); state.welcomed = true; state.reviewed[S.addDays(today(), -1)] = true; navigator.storage?.persist?.().catch(() => {}); closeSheet(); commit(); },
  example: () => { state = exampleState(now()); closeSheet(); commit(); },
  "clear-example": () => { state = S.blank(); sync.fresh(); closeSheet(); ui.view = "today"; commit(); greet(); },
  backup: () => copy(JSON.stringify(state), "Backup copied. Paste it somewhere private.", {}),

  "sync-setup": () => { sync.prepare(); openSheet("setup", { url: "" }); },
  "sync-copy": async (d, el) => { try { await navigator.clipboard.writeText(sheetScript(sync.prepare())); el.textContent = "Copied"; } catch { openSheet("text", { mode: "copy", value: sheetScript(sync.prepare()), title: "The script", note: "Copy all of this and paste it into Apps Script. Then open Connect a Sheet again for the next step." }); } },
  "sync-connect": () => {
    const url = val("y-url"), good = cleanUrl(url);
    if (!good) { Object.assign(ui.sheet, { url, error: "That isn't a web app address. It starts with https://script.google.com and ends with /exec." }); return drawSheet(); }
    connect({ url: good }, { url });
  },
  "sync-join": () => openSheet("join", { code: "" }),
  "sync-join-go": () => {
    const code = val("y-code"), good = readCode(code);
    if (!good) { Object.assign(ui.sheet, { code, error: "That isn't a full connection code. It starts with closer: and ends with /exec." }); return drawSheet(); }
    connect(good, { code });
  },
  "sync-now": async () => { if (await sync.now() && ui.view === "settings" && !ui.sheet) keepPlace(render); },
  "script-step": (d) => openSheet("update", { step: +d.v }),
  "script-check": async () => {
    const sheet = Object.assign(ui.sheet, { busy: true, error: "" });
    drawSheet();
    const ok = await sync.now();
    if (ui.sheet !== sheet) return;
    if (ok && sync.canAdd) { closeSheet(); render(); return toast("It worked. Your Sheet has a new page called Add to Closer."); }
    Object.assign(sheet, { busy: false, error: ok ? "Your Sheet is still using the old script. Go back to step 5 and make sure Version says New version before you press Deploy." : sync.problem });
    drawSheet();
  },
  "sync-share": () => copy(makeCode(sync), "Code copied. On the other device, open Settings and choose I have a connection code.", { title: "Connection code", note: "Copy this to your other device. It opens your data, so don't share it with anyone." }),
  "sync-off": () => { if (sync.waiting && !ui.sureOff) { ui.sureOff = true; return toast("Some changes aren't in your Sheet yet. Press Disconnect again to go ahead."); } ui.sureOff = false; sync.disconnect(); render(); toast("Disconnected. Your Sheet and this device both keep their copies."); },
  restore: () => openSheet("text", { mode: "paste", value: "" }),
  "restore-go": () => {
    let next = null; const text = val("t-data");
    try { next = S.normalise(JSON.parse(text)); } catch { /* handled below */ }
    if (!next) { Object.assign(ui.sheet, { value: text, error: "That doesn't look like a Closer backup. Paste the whole text, from the first { to the last }." }); return drawSheet(); }
    const say = undoable("Backup restored."); state = next; closeSheet(); commit(); say();
  },
  wipe: () => openSheet("wipe"),
  "wipe-go": () => { sync.disconnect(); state = S.blank(); closeSheet(); ui.view = "today"; commit(); greet(); },
};
async function copy(text, done, sheet) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { openSheet("text", { mode: "copy", value: text, ...sheet }); }
}
async function connect(details, fields) {
  const sheet = Object.assign(ui.sheet, fields, { busy: true, error: "" });
  drawSheet();
  const ok = await sync.connect(details);
  if (ok) {
    if (!state.welcomed) { state.welcomed = true; state.reviewed[S.addDays(today(), -1)] = true; }
    closeSheet(); commit(); toast("Connected. Closer now saves to your Sheet.");
    return;
  }
  const error = sync.problem;
  sync.unlink();
  if (ui.sheet === sheet) { Object.assign(sheet, { busy: false, error }); drawSheet(); }
}
function readNotes() { const list = ui.sheet.draft; sheetEl.querySelectorAll("[data-notei]").forEach((t) => (list[t.dataset.notei].text = t.value.trim())); return list; }
function readLog() { Object.assign(ui.sheet, { what: val("g-what"), start: val("g-start"), len: val("g-len"), sec: val("g-sec") }); }

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (el && !el.disabled) ACTIONS[el.dataset.act]?.(el.dataset, el);
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.id === "jump" && el.value) { ui.day = el.value; return render(); }
  const f = el.dataset.set;
  if (!f) return;
  if (f === "sound") state.settings.sound = el.checked;
  else if (el.type === "time") { const o = f === "wakeStart" ? "wakeEnd" : "wakeStart"; if (el.value && el.value !== state.settings[o]) state.settings[f] = el.value; else { el.value = state.settings[f]; return; } }
  else { const n = Math.round(+el.value); if (n >= 1 && n <= +el.max) { state.settings[f] = n; if (f === "work") state.pomo.left = null; } el.value = state.settings[f]; }
  save(); toast("Saved.");
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ui.calm && !ui.sheet) endCalm();
  else if (e.key === "Escape" && ui.verseOpen && !ui.sheet) ACTIONS["verse-close"](); });
sheetEl.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !e.target.matches("input:not([type=checkbox])")) return;
  e.preventDefault();
  if (e.target.dataset.subi) ACTIONS["e-sub"](); else sheetEl.querySelector(".btn.dark")?.click();
});
for (const type of ["pointerover", "focusin", "click"]) document.addEventListener(type, (e) => {
  const el = e.target.closest?.("[data-tip]"), out = el?.closest(".card").querySelector(".readout");
  if (out) out.textContent = el.dataset.tip;
});

render();
if (sync.on && !state.example) sync.now().then(greet); else greet(); // hear from the other devices before asking about yesterday
setInterval(tick, 500);
if ("serviceWorker" in navigator && location.protocol === "https:" && self === top) navigator.serviceWorker.register("sw.js").catch(() => {});
