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
  // Targets, and what's attached to them, are left out when absent for the same reason as notes below.
  if (Array.isArray(raw.targets)) s.targets = list(raw.targets).filter((t) => t.id && t.title && AREAS.includes(t.area) && isKey(t.date))
    .map((t) => ({ id: String(t.id), title: String(t.title), area: t.area, date: t.date, time: isTime(t.time) ? t.time : "", reached: t.reached > 0 ? +t.reached : null,
      moves: list(t.moves).filter((m) => m.id && m.at > 0).map((m) => ({ id: String(m.id), at: +m.at, from: String(m.from || ""), reason: String(m.reason || "") })) }));
  const linked = (x) => ({ ...("target" in x ? { target: x.target ? String(x.target) : null } : {}), ...("details" in x ? { details: String(x.details || "") } : {}) });
  s.tasks = list(raw.tasks).filter((t) => t.id && t.title && AREAS.includes(t.area) && t.mins > 0).map((t) => ({
    id: String(t.id), ...(t.root ? { root: String(t.root) } : {}), ...linked(t), title: String(t.title), area: t.area, mins: +t.mins,
    start: isTime(t.start) ? t.start : "",
    repeat: Array.isArray(t.repeat) ? t.repeat.filter((d) => d >= 0 && d <= 6) : null, ...("every" in t ? { every: +t.every === 2 ? 2 : 1 } : {}),
    ...("cut" in t ? { cut: isObj(t.cut) ? { at: +t.cut.at || 0, until: isKey(t.cut.until) ? t.cut.until : null } : null } : {}), // deleted from a day on: when, and where it stopped before that
   
    date: isKey(t.date) ? t.date : null, from: isKey(t.from) ? t.from : s.createdOn, until: isKey(t.until) ? t.until : null,
    // A subtask follows its task unless it has its own date or time. Left out when absent, so data from an older version can be told apart.
    subs: list(t.subs).map((x) => ({ id: String(x.id), title: String(x.title), ...linked(x), ...("start" in x ? { start: isTime(x.start) ? x.start : "" } : {}), ...("date" in x ? { date: isKey(x.date) ? x.date : null } : {}) })),
  })).filter((t) => t.repeat?.length || t.date);
  // Deleted tasks and targets, whole, so they can be put back or copied. One that's also still in use wasn't deleted after all.
  if (Array.isArray(raw.archive)) {
    const used = new Set([...s.tasks, ...(s.targets || [])].map((x) => x.id));
    s.archive = list(raw.archive).filter((x) => x.id && isObj(x.item) && x.item.title && AREAS.includes(x.item.area) && (x.kind === "target" ? isKey(x.item.date) : x.kind === "task" && Array.isArray(x.item.subs) && (x.item.repeat || isKey(x.item.date))) && !used.has(String(x.id)))
      .map((x) => ({ id: String(x.id), kind: x.kind, at: +x.at || 0, item: x.item, ...(Array.isArray(x.links) ? { links: x.links.map(String) } : {}) }));
  }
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
/** `every: 2` means every other week, counted from the week of the first day. */
const weeksApart = (a, b) => Math.round((atTime(weekStart(b), "12:00") - atTime(weekStart(a), "12:00")) / (7 * 24 * 60 * MIN));
export const occursOn = (t, key) => (t.repeat ? t.repeat.includes(weekday(key)) && key >= t.from && (!t.until || key < t.until) && (t.every !== 2 || weeksApart(t.from, key) % 2 === 0) : t.date === key);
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
  const copy = { ...structuredClone(t), id: uid(), root: t.root || t.id, repeat: null, date: to, from: to, until: null }; // `root` keeps its time together with the original's
  s.tasks.push(copy);
  if (d.subs?.length) setDay(s, to, copy.id, { subs: [...d.subs] });
  return copy;
}
export const isOpen = (d) => !d.done && !d.moved && !d.letGo;
/** A task and every copy of it made by moving it to another day. */
const family = (s, t) => { const root = t.root || t.id; return s.tasks.filter((x) => x.id === root || x.root === root); };
/** Finished tasks leave the app's lists. They stay in the data, so they still count and stay on the Sheet. */
export function archived(s, key, t) {
  const d = dayState(s, key, t.id);
  return !!d.done || (!!d.moved && family(s, t).some((x) => occursOn(x, d.moved) && dayState(s, d.moved, x.id).done));
}
/** Unfinished subtasks with their own date, on a day their task isn't on. */
export const subsDue = (s, key) => s.tasks.filter((t) => t.date && t.date !== key && isOpen(dayState(s, t.date, t.id)) && !dayState(s, t.date, t.id).removed)
  .flatMap((t) => t.subs.filter((x) => x.date === key && !dayState(s, t.date, t.id).subs?.includes(x.id)).map((sub) => ({ t, sub, day: t.date })));
/** How many days in this week or month a task is planned for. */
export const plannedDays = (s, t, kind, key) => rangeDays(kind, key).filter((k) => family(s, t).some((x) => (occursOn(x, k) && !dayState(s, k, x.id).removed) || (x.date && x.subs.some((y) => y.date === k)))).length;

/** Changes a task. Ticks, recorded time and a running timer all stay with it, even when its date changes. */
/** Where a repeating task stops if it's deleted from `day` on. Days gone by, and today once it's done, keep their record. */
export function lastCut(s, t, day, today) {
  const from = day > today ? day : today;
  return dayState(s, from, t.id).done ? addDays(from, 1) : from;
}
export function editTask(s, id, day, change) {
  const old = s.tasks.find((t) => t.id === id);
  const carry = (key, next, to) => {
    const d = s.days[key]?.[id];
    if (d) { delete s.days[key][id]; setDay(s, to, next, { subs: [...(d.subs || [])] }); }
    for (const a of [s.active, s.active?.resume]) if (a?.ref === id && a.day === key) Object.assign(a, { ref: next, day: to });
  };
  let t = old;
  if (old.repeat && !change.repeat && day > old.from) { // keep the days it already happened on
    old.until = day;
    t = { id: uid(), root: old.root || id, ...change, from: change.date, until: null };
    s.tasks.push(t);
    carry(day, t.id, change.date);
  } else {
    if ("until" in change && change.until !== old.until && old.cut) old.cut = null;
    if (!change.repeat && change.date !== (old.date || day)) carry(old.date || day, id, change.date);
    if (!old.repeat && change.repeat) old.from = old.date < day ? old.date : day;
    Object.assign(old, change);
  }
  if (s.active?.kind === "task" && s.active.ref === t.id) Object.assign(s.active, { name: t.title, area: t.area });
  return t;
}

export function overdue(s, key, now) {
  return tasksOn(s, key).filter((t) => {
    if (!t.start || !isOpen(dayState(s, key, t.id))) return false;
    if (s.active?.kind === "task" && s.active.ref === t.id) return false;
    const due = atTime(key, t.start);
    return now > (trackedOn(s, t.id, key, now) ? due + t.mins * MIN : due + 10 * MIN);
  });
}

/* ---------- long-term targets ---------- */
/** When a target is due. Without a time, it has until the end of its day. */
export const targetAt = (t) => (t.time ? atTime(t.date, t.time) : atTime(addDays(t.date, 1)));
export const openTargets = (s) => (s.targets || []).filter((t) => !t.reached).sort((a, b) => targetAt(a) - targetAt(b));

/** The target whose time ran out first and hasn't been answered for yet. */
export const dueTarget = (s, now) => openTargets(s).find((t) => targetAt(t) <= now) || null;
/** Gives a target a new date and remembers when and why. */
export function rescheduleTarget(t, date, time, reason, now) {
  t.moves = [...(t.moves || []), { id: uid(), at: now, from: [t.date, t.time].filter(Boolean).join(" "), reason }];
  Object.assign(t, { date, time });
}
/** Targets completed and rescheduled in a day, week or month, with how often each reason was given. */
export function targetSummary(s, kind, key) {
  const days = new Set(rangeDays(kind, key)), list = s.targets || [], moves = list.flatMap((t) => (t.moves || []).filter((m) => days.has(dateKey(m.at)))), reasons = {};
  for (const m of moves) reasons[m.reason] = (reasons[m.reason] || 0) + 1;
  return { done: list.filter((t) => t.reached && days.has(dateKey(t.reached))), moved: moves.length, reasons: Object.entries(reasons).sort((a, b) => b[1] - a[1]) };
}

/**
 * What's attached to a target. One-off steps are finished once; repeating ones never are, so they're counted by how often they were done.
 * Time comes from whole tasks only, because the timer runs on a task and not on one of its subtasks.
 */
export function targetSteps(s, id, key) {
  const groups = new Map(), r = { open: [], repeats: [], done: 0, ms: 0, subs: false };
  for (const t of s.tasks) { const root = t.root || t.id; groups.set(root, [...(groups.get(root) || []), t]); }
  for (const copies of groups.values()) {
    const once = copies.filter((t) => !t.repeat), t = copies.find((x) => x.repeat && !(x.until && x.until <= key)) || once.filter((x) => !dayState(s, x.date, x.id).moved).at(-1) || once.at(-1) || copies.at(-1);
    const whole = t.target === id, subs = whole ? [] : t.subs.filter((x) => x.target === id);
    if (!whole && !subs.length) continue;
    const ids = new Set(copies.map((x) => x.id));
    if (whole) r.ms += s.entries.reduce((n, e) => n + (e.kind === "task" && ids.has(e.ref) ? e.end - e.start : 0), 0);
    else r.subs = true;
    if (t.repeat) {
      if (t.until && t.until <= key) continue;
      let day = key > t.from ? key : t.from;
      for (let i = 0; i < 15 && !(occursOn(t, day) && isOpen(dayState(s, day, t.id))); i++) day = addDays(day, 1);
      const times = (f) => Object.values(s.days).reduce((n, d) => n + copies.filter((x) => d[x.id] && f(d[x.id])).length, 0);
      if (whole) r.repeats.push({ t, day, times: times((d) => d.done) });
      for (const sub of subs) r.repeats.push({ t, sub, day, times: times((d) => d.done || d.subs?.includes(sub.id)) });
      continue;
    }
    const d = dayState(s, t.date, t.id), add = (sub, done) => (done ? r.done++ : !d.removed && !d.letGo && r.open.push({ t, ...(sub ? { sub } : {}), day: t.date }));
    if (whole) add(null, d.done);
    for (const sub of subs) add(sub, d.done || d.subs?.includes(sub.id));
  }
  r.open.sort((a, b) => (a.sub?.date || a.day).localeCompare(b.sub?.date || b.day));
  r.complete = r.done > 0 && !r.open.length && !r.repeats.length;
  return r;
}
/** Removes a target. Its tasks stay, on their own. */
export function dropTarget(s, id, now) {
  const t = (s.targets || []).find((x) => x.id === id);
  if (t && now) s.archive = [...(s.archive || []), { id, kind: "target", at: now, item: t, links: s.tasks.flatMap((k) => [k, ...k.subs]).filter((x) => x.target === id).map((x) => x.id) }];
  s.targets = (s.targets || []).filter((t) => t.id !== id);
  for (const t of s.tasks) for (const x of [t, ...t.subs]) if (x.target === id) x.target = null;
}

/* ---------- deleting, the archive and copies ---------- */
/** Deletes a task from `day` on. What's already happened stays, and what's taken off the lists goes to the archive. */
export function deleteTask(s, id, day, now) {
  const t = s.tasks.find((x) => x.id === id), cut = t.repeat && lastCut(s, t, day, dateKey(now));
  if (t.repeat && cut > t.from) { t.cut = { at: now, until: t.until }; t.until = cut; return; }
  s.tasks = s.tasks.filter((x) => x !== t);
  s.archive = [...(s.archive || []), { id, kind: "task", at: now, item: t }];
}
/** Everything finished or deleted, newest first: { id, kind, at, item, why, back }. `back` is true for what can be put back. */
export function archiveList(s, now) {
  const key = dateKey(now), out = { done: [], gone: [] };
  for (const x of s.archive || []) out.gone.push({ ...x, why: "Deleted", back: true });
  for (const t of s.targets || []) if (t.reached) out.done.push({ id: t.id, kind: "target", at: t.reached, item: t, why: "Reached" });
  for (const t of s.tasks) {
    const d = dayState(s, t.date, t.id), row = (at, why, back) => ({ id: t.id, kind: "task", at, item: t, why, back });
    if (t.repeat) {
      if (t.cut) out.gone.push(row(t.cut.at, "Deleted", true));
      else if (t.until && t.until <= key) out.done.push(row(atTime(t.until), "Ended"));
    } else if (d.done) out.done.push(row(atTime(t.date, t.start || "12:00"), "Finished"));
    else if (d.removed) out.gone.push(row(atTime(t.date, t.start || "12:00"), "Deleted", true));
    else if (d.letGo) out.gone.push(row(atTime(t.date, t.start || "12:00"), "Let go"));
  }
  for (const l of [out.done, out.gone]) l.sort((a, b) => b.at - a.at);
  return out;
}
/** Puts a deleted task or target back as it was. */
export function putBack(s, id) {
  const x = (s.archive || []).find((a) => a.id === id), t = s.tasks.find((a) => a.id === id);
  if (x) {
    s.archive = s.archive.filter((a) => a !== x);
    if (x.kind === "task") s.tasks.push(x.item);
    else {
      (s.targets ??= []).push(x.item);
      for (const k of s.tasks) for (const y of [k, ...k.subs]) if (x.links?.includes(y.id) && !y.target) y.target = id;
    }
  } else if (t?.cut) { t.until = t.cut.until; t.cut = null; } else if (t) setDay(s, t.date, id, { removed: false });
}
/** Removes something from the archive for good. Time that was recorded stays. */
export function removeForGood(s, id) {
  if (s.targets?.some((t) => t.id === id)) dropTarget(s, id);
  s.archive = (s.archive || []).filter((a) => a.id !== id);
  s.tasks = s.tasks.filter((t) => t.id !== id);
  for (const d of Object.values(s.days)) delete d[id];
}
/** A fresh copy of a task, with nothing ticked and no dates. */
export function copyTask(s, t) {
  const open = (id) => (openTargets(s).some((x) => x.id === id) ? id : null);
  return { title: t.title, details: t.details || "", area: t.area, mins: t.mins, start: t.start, repeat: t.repeat && [...t.repeat], every: t.every || 1, date: "", until: null, target: open(t.target),
    subs: t.subs.map((x) => ({ id: uid(), title: x.title, details: x.details || "", start: x.start || "", date: null, target: open(x.target) })) };
}
/** The first day on or after `day` that a task with these repeat days happens. */
export const firstOn = (repeat, day) => { let k = day; while (repeat.length && !repeat.includes(weekday(k))) k = addDays(k, 1); return k; };
/** The tasks that belong to a target, whether or not it's been deleted. A task that was moved to another day counts once. */
export function tasksOf(s, id) {
  const links = (s.archive || []).find((a) => a.id === id)?.links, all = new Map();
  for (const t of s.tasks) if ((links ? links.includes(t.id) : t.target === id) && !t.cut && !dayState(s, t.date, t.id).removed) all.set(t.root || t.id, t);
  return [...all.values()];
}
/** Copies a target's tasks to a new one. Their dates move by as much as the target's did, and never into the past. */
export function copyTasks(s, tasks, from, to, today) {
  const gap = Math.round((atTime(to.date, "12:00") - atTime(from.date, "12:00")) / (24 * 60 * MIN)), moved = (k) => { const x = addDays(k, gap); return x < today ? today : x; };
  for (const t of tasks) {
    const day = moved(t.repeat ? t.from : t.date), start = t.repeat ? firstOn(t.repeat, day) : day, until = t.repeat && t.until ? addDays(t.until, gap) : null;
    s.tasks.push({ id: uid(), ...copyTask(s, t), target: to.id, date: t.repeat ? null : start, from: start, until: until && until > start ? until : null });
  }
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

/** Time on one task over a day, week or month, counting the days it was moved from as the same task. */
export function trackedIn(s, t, kind, key, now) {
  const days = rangeDays(kind, key), a = atTime(days[0]), b = atTime(addDays(days.at(-1), 1)), mine = new Set([t.root || t.id, t.id, ...family(s, t).map((x) => x.id)]);
  return allEntries(s, now).reduce((n, e) => n + (e.kind === "task" && mine.has(e.ref) ? overlap(e.start, e.end, a, b) : 0), 0);
}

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
  if (t.repeat) p.set("recur", "RRULE:FREQ=WEEKLY;" + (t.every === 2 ? "INTERVAL=2;WKST=MO;" : "") + "BYDAY=" + t.repeat.map((d) => ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][d]).join(",") + (t.until ? `;UNTIL=${addDays(t.until, -1).replaceAll("-", "")}T235959Z` : ""));
  if (t.subs.length) p.set("details", t.subs.map((x) => "• " + [x.title, x.date, x.start].filter(Boolean).join(", ")).join("\n"));
  return "https://calendar.google.com/calendar/render?" + p;
}
