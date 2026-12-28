// Data and sums. Nothing in this file touches the page, so it can be tested on its own.

export const KEY = "closer.v1";
export const MIN = 60000;
export const FIVE = 5 * MIN;
export const AREAS = ["Jesus", "Health", "Productivity", "Relationships"];
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/* ---------- dates: always local time ---------- */
const pad = (n) => String(n).padStart(2, "0");
export const dateKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const atTime = (key, time = "00:00") => {
  const [y, m, d] = key.split("-").map(Number), [h, mi] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, mi).getTime();
};
export const addDays = (key, n) => { const d = new Date(atTime(key, "12:00")); d.setDate(d.getDate() + n); return dateKey(d); };
export const weekday = (key) => new Date(atTime(key, "12:00")).getDay();
export const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const weekStart = (key) => addDays(key, -((weekday(key) + 6) % 7)); // Monday
export const monthStart = (key) => key.slice(0, 8) + "01";
export const nextMonth = (key) => { const [y, m] = key.split("-").map(Number); return dateKey(new Date(y, m, 1)); };

export const rangeDays = (kind, key) => {
  if (kind === "day") return [key];
  const first = kind === "week" ? weekStart(key) : monthStart(key);
  const end = kind === "week" ? addDays(first, 7) : nextMonth(first);
  const out = [];
  for (let k = first; k < end; k = addDays(k, 1)) out.push(k);
  return out;
};

/* ---------- state ---------- */
export const blank = (now = Date.now()) => ({
  v: 1, createdOn: dateKey(now), welcomed: false, example: false,
  settings: { wakeStart: "07:00", wakeEnd: "23:00", work: 25, rest: 5, mode: "pomo", sound: true },
  tasks: [], days: {}, labels: [], entries: [], active: null, pomo: { left: null, round: 1 },
  asked: {}, reviewed: {},
});

const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
const isTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const isKey = (k) => /^\d{4}-\d\d-\d\d$/.test(k);

/** Reads anything that claims to be saved data and keeps only what the app can use. */
export function normalise(raw) {
  const s = blank();
  if (!isObj(raw) || raw.v !== 1) return null;
  const set = isObj(raw.settings) ? raw.settings : {};
  if (isTime(set.wakeStart)) s.settings.wakeStart = set.wakeStart;
  if (isTime(set.wakeEnd)) s.settings.wakeEnd = set.wakeEnd;
  if (set.work > 0 && set.work <= 180) s.settings.work = +set.work;
  if (set.rest > 0 && set.rest <= 60) s.settings.rest = +set.rest;
  if (set.mode === "straight") s.settings.mode = "straight";
  s.settings.sound = set.sound !== false;
  if (isKey(raw.createdOn)) s.createdOn = raw.createdOn;
  s.welcomed = !!raw.welcomed; s.example = !!raw.example;
  const list = (x) => (Array.isArray(x) ? x.filter(isObj) : []);
  s.tasks = list(raw.tasks).filter((t) => t.id && t.title && AREAS.includes(t.area) && t.mins > 0).map((t) => ({
    id: String(t.id), title: String(t.title), area: t.area, mins: +t.mins,
    start: isTime(t.start) ? t.start : "",
    repeat: Array.isArray(t.repeat) ? t.repeat.filter((d) => d >= 0 && d <= 6) : null,
    date: isKey(t.date) ? t.date : null, from: isKey(t.from) ? t.from : s.createdOn, until: isKey(t.until) ? t.until : null,
    subs: list(t.subs).map((x) => ({ id: String(x.id), title: String(x.title) })),
  })).filter((t) => t.repeat?.length || t.date);
  s.labels = list(raw.labels).filter((l) => l.id && l.name).map((l) => ({ id: String(l.id), name: String(l.name), about: String(l.about || "other"),
    // Left out when absent, which is how data saved before notes existed is told apart from "all notes deleted".
    ...(Array.isArray(l.notes) ? { notes: list(l.notes).filter((n) => n.id && n.text).map((n) => ({ id: String(n.id), text: String(n.text) })) } : {}) }));
  s.entries = list(raw.entries).filter((e) => ["task", "label", "break"].includes(e.kind) && e.end > e.start)
    .map((e) => ({ id: String(e.id || uid()), kind: e.kind, ref: String(e.ref || ""), name: String(e.name || ""), area: AREAS.includes(e.area) ? e.area : null, start: +e.start, end: +e.end, back: !!e.back }));
  for (const f of ["days", "asked", "reviewed"]) if (isObj(raw[f])) s[f] = raw[f];
  if (isObj(raw.active) && raw.active.start > 0) s.active = raw.active;
  if (isObj(raw.pomo)) s.pomo = { left: raw.pomo.left > 0 ? raw.pomo.left : null, round: raw.pomo.round > 0 ? raw.pomo.round : 1 };
  return s;
}

/* ---------- tasks ---------- */
export const occursOn = (t, key) => (t.repeat ? t.repeat.includes(weekday(key)) && key >= t.from && (!t.until || key < t.until) : t.date === key);
export const dayState = (s, key, id) => s.days[key]?.[id] || {};
export const tasksOn = (s, key) => s.tasks.filter((t) => occursOn(t, key) && !dayState(s, key, t.id).removed)
  .sort((a, b) => (a.start || "99").localeCompare(b.start || "99"));

export function setDay(s, key, id, change) {
  s.days[key] ??= {};
  return (s.days[key][id] = { ...s.days[key][id], ...change });
}

/** Each subtask is an equal share of the task. */
export function progress(t, d) {
  if (d.done) return 1;
  if (!t.subs.length) return 0;
  return t.subs.filter((x) => d.subs?.includes(x.id)).length / t.subs.length;
}
export function toggleTask(s, key, t) {
  const done = !dayState(s, key, t.id).done;
  setDay(s, key, t.id, { done, subs: done ? t.subs.map((x) => x.id) : [], moved: false, letGo: false });
}
export function toggleSub(s, key, t, subId) {
  const has = new Set(dayState(s, key, t.id).subs || []);
  has.has(subId) ? has.delete(subId) : has.add(subId);
  setDay(s, key, t.id, { subs: [...has], done: t.subs.every((x) => has.has(x.id)), moved: false, letGo: false });
}
/** Moves one day's copy of a task. A task that already repeats on the target day isn't duplicated. */
export function moveTask(s, key, t, to) {
  const d = dayState(s, key, t.id);
  setDay(s, key, t.id, { moved: to });
  if (occursOn(t, to)) return t;
  const copy = { ...structuredClone(t), id: uid(), repeat: null, date: to, from: to, until: null };
  s.tasks.push(copy);
  if (d.subs?.length) setDay(s, to, copy.id, { subs: [...d.subs] });
  return copy;
}
export const isOpen = (d) => !d.done && !d.moved && !d.letGo;

export function overdue(s, key, now) {
  return tasksOn(s, key).filter((t) => {
    if (!t.start || !isOpen(dayState(s, key, t.id))) return false;
    if (s.active?.kind === "task" && s.active.ref === t.id) return false;
    const due = atTime(key, t.start);
    return now > (trackedOn(s, t.id, key, now) ? due + t.mins * MIN : due + 10 * MIN);
  });
}

/* ---------- timers ---------- */
export function closeActive(s, now, extra = {}) {
  const a = s.active;
  s.active = null;
  // Every second of a distraction counts. Only a task or break under five seconds is taken as a slip of the thumb.
  if (!a || now <= a.start || (a.kind !== "label" && now - a.start < 5000)) return null;
  const e = { id: uid(), kind: a.kind, ref: a.ref || "", name: a.name || "Break", area: a.area || null, start: a.start, end: now, ...extra };
  s.entries.push(e);
  return e;
}
export function startTask(s, t, day, now, mode = s.settings.mode) {
  if (s.active) pauseClock(s, now);
  const a = { kind: "task", ref: t.id, name: t.title, area: t.area, day, start: now, seen: now, mode };
  if (mode === "pomo") a.until = now + (s.pomo.left || s.settings.work * MIN);
  if (mode === "five") a.until = now + FIVE;
  s.active = a;
}
function pauseClock(s, now) {
  const a = s.active;
  if (a?.kind === "task" && a.mode === "pomo") s.pomo.left = Math.max(1000, a.until - now);
  return closeActive(s, now);
}
/** Stops a task and, if asked, starts a break or a distraction that remembers what to go back to. */
export function pauseTask(s, now) {
  const a = s.active;
  const resume = a?.kind === "task" ? { ref: a.ref, day: a.day, mode: a.mode === "five" ? "straight" : a.mode } : a?.resume || null;
  pauseClock(s, now);
  return resume;
}
export function startBreak(s, now, resume = null, until = null) {
  s.active = { kind: "break", name: "Break", start: now, seen: now, resume, until };
}
export function startLabel(s, label, now) {
  const resume = pauseTask(s, now);
  s.active = { kind: "label", ref: label.id, name: label.name, start: now, seen: now, resume };
}
/** Moves the clock on. Works even if the app was closed when a session ended. Returns what happened. */
export function advance(s, now) {
  const a = s.active;
  if (!a?.until || now < a.until) return null;
  if (a.kind === "task" && a.mode === "pomo") {
    const { until, ref, day } = a;
    closeActive(s, until);
    s.pomo = { left: null, round: s.pomo.round + 1 };
    startBreak(s, until, { ref, day, mode: "pomo" }, until + s.settings.rest * MIN);
    return "rest";
  }
  a.until = null;
  if (a.mode === "five") { a.mode = "straight"; return "five"; }
  a.over = true;
  return "restover";
}

/* ---------- where the time went ---------- */
const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
export const allEntries = (s, now) => (s.active ? [...s.entries, { ...s.active, id: "active", end: Math.max(now, s.active.start) }] : s.entries);
export const clashes = (s, start, end, ignore, now) => allEntries(s, now).find((e) => e.id !== ignore && overlap(e.start, e.end, start, end) > 0);
export const trackedOn = (s, id, key, now) => {
  const a = atTime(key), b = atTime(addDays(key, 1));
  return allEntries(s, now).reduce((n, e) => n + (e.kind === "task" && e.ref === id ? overlap(e.start, e.end, a, b) : 0), 0);
};

export function wakingWindows(settings, key) {
  const a = atTime(key, settings.wakeStart), b = atTime(key, settings.wakeEnd);
  if (b > a) return [[a, b]];
  return [[atTime(key), b], [a, atTime(addDays(key, 1))]].filter(([x, y]) => y > x); // awake past midnight
}

/**
 * One day, always adding up to 100% of waking hours. Time recorded outside waking hours
 * (a sleepless night, say) stretches the day, so it is counted and never hidden.
 */
export function daySummary(s, key, now) {
  const from = atTime(key), to = atTime(addDays(key, 1)), wake = wakingWindows(s.settings, key);
  const r = { key, areas: Object.fromEntries(AREAS.map((a) => [a, 0])), labels: {}, rest: 0, lost: 0, times: 0, good: 0, back: 0, ahead: 0, total: 0, open: 0 };
  let recorded = 0, outside = 0;
  for (const e of allEntries(s, now)) {
    const a = Math.max(e.start, from), b = Math.min(e.end, to), ms = b - a;
    if (ms <= 0) continue;
    recorded += ms;
    outside += ms - wake.reduce((n, [x, y]) => n + overlap(a, b, x, y), 0);
    if (e.kind === "break") r.rest += ms;
    else if (e.kind === "label") {
      const id = e.ref || e.name;
      r.labels[id] ??= { name: s.labels.find((l) => l.id === e.ref)?.name || e.name, ms: 0, times: 0 };
      r.labels[id].ms += ms; r.lost += ms;
      if (e.start >= from) { r.labels[id].times++; r.times++; }
    } else if (e.area) { r.areas[e.area] += ms; r.good += ms; }
    if (e.kind === "label" && e.back && e.end > from && e.end <= to) r.back++;
  }
  r.ahead = wake.reduce((n, [x, y]) => n + overlap(x, y, Math.max(now, from), to), 0);
  r.total = wake.reduce((n, [x, y]) => n + y - x, 0) + outside;
  r.open = Math.max(0, r.total - r.ahead - recorded);
  const tasks = tasksOn(s, key).filter((t) => !dayState(s, key, t.id).moved);
  r.planned = tasks.length;
  r.done = tasks.filter((t) => dayState(s, key, t.id).done).length;
  r.plannedBy = Object.fromEntries(AREAS.map((a) => [a, tasks.filter((t) => t.area === a).reduce((n, t) => n + t.mins * MIN, 0)]));
  return r;
}

export const firstDay = (s) => s.entries.reduce((k, e) => (dateKey(e.start) < k ? dateKey(e.start) : k), s.createdOn);

/** Adds days together. Days before Closer was used, and hours still to come, don't count against you. */
export function rangeSummary(s, kind, key, now) {
  const today = dateKey(now), first = firstDay(s);
  const days = rangeDays(kind, key).map((k) => ({ ...daySummary(s, k, now), counts: k >= first && k <= today }));
  const r = { days, areas: Object.fromEntries(AREAS.map((a) => [a, 0])), plannedBy: Object.fromEntries(AREAS.map((a) => [a, 0])), labels: {}, rest: 0, lost: 0, times: 0, good: 0, back: 0, open: 0, ahead: 0, total: 0, planned: 0, done: 0 };
  for (const d of days) {
    if (!d.counts) continue;
    for (const f of ["rest", "lost", "times", "good", "back", "open", "planned", "done"]) r[f] += d[f];
    for (const a of AREAS) { r.areas[a] += d.areas[a]; r.plannedBy[a] += d.plannedBy[a]; }
    for (const [id, l] of Object.entries(d.labels)) { r.labels[id] ??= { name: l.name, ms: 0, times: 0 }; r.labels[id].ms += l.ms; r.labels[id].times += l.times; }
    if (kind === "day") r.ahead += d.ahead;
    r.total += d.total - (kind === "day" ? 0 : d.ahead);
  }
  return r;
}

/* ---------- calendar ---------- */
const stamp = (ms) => { const d = new Date(ms); return dateKey(d).replaceAll("-", "") + "T" + clock(ms).replace(":", "") + "00"; };
export function calendarLink(t, key, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const p = new URLSearchParams({ action: "TEMPLATE", text: t.title });
  if (t.start) {
    const a = atTime(key, t.start);
    p.set("dates", `${stamp(a)}/${stamp(a + t.mins * MIN)}`);
    if (zone) p.set("ctz", zone);
  } else p.set("dates", `${key}/${addDays(key, 1)}`.replaceAll("-", ""));
  if (t.repeat) p.set("recur", "RRULE:FREQ=WEEKLY;BYDAY=" + t.repeat.map((d) => ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][d]).join(","));
  if (t.subs.length) p.set("details", t.subs.map((x) => "• " + x.title).join("\n"));
  return "https://calendar.google.com/calendar/render?" + p;
}
