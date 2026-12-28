import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/store.js";
import { VERSES, THEMES } from "../js/verses.js";
import { DISTRACTED, STUCK, ABOUTS, REVIEW_REASONS, GO_LABELS, RETURNED, FINISHED, REACHED } from "../js/messages.js";

const DAY = "2026-12-28"; // a Monday
const at = (t, k = DAY) => S.atTime(k, t);
const make = () => { const s = S.blank(at("07:00")); return s; };
const task = (o = {}) => ({ id: "t1", title: "Gym", area: "Health", mins: 60, start: "08:00", repeat: null, date: DAY, from: DAY, until: null, subs: [], ...o });
const sums = (r) => r.good + r.lost + r.rest + r.open + r.ahead;

test("four subtasks are worth 25% each, and the last one completes the task", () => {
  const s = make(), t = task({ subs: ["a", "b", "c", "d"].map((id) => ({ id, title: id })) });
  s.tasks.push(t);
  S.toggleSub(s, DAY, t, "a");
  assert.equal(S.progress(t, S.dayState(s, DAY, "t1")), 0.25);
  "bcd".split("").forEach((x) => S.toggleSub(s, DAY, t, x));
  assert.equal(S.dayState(s, DAY, "t1").done, true);
  S.toggleSub(s, DAY, t, "b");
  assert.equal(S.dayState(s, DAY, "t1").done, false);
});

test("a day adds up to 100% of waking hours", () => {
  const s = make(), t = task(); s.tasks.push(t);
  S.startTask(s, t, DAY, at("08:00"), "straight");
  S.startLabel(s, { id: "l", name: "Football" }, at("09:00"));
  S.closeActive(s, at("09:30"), { back: true });
  const r = S.daySummary(s, DAY, at("12:00"));
  assert.equal(r.total, 16 * 60 * S.MIN);
  assert.equal(r.areas.Health, 60 * S.MIN);
  assert.equal(r.lost, 30 * S.MIN);
  assert.equal(r.back, 1);
  assert.equal(r.ahead, 11 * 60 * S.MIN);
  assert.equal(sums(r), r.total);
});

test("time outside waking hours is counted and still adds up", () => {
  const s = make();
  s.entries.push({ id: "e", kind: "label", ref: "l", name: "x", start: at("23:30"), end: at("00:30", "2026-12-29") });
  const now = at("12:00", "2026-12-30");
  for (const k of [DAY, "2026-12-29"]) { const r = S.daySummary(s, k, now); assert.equal(r.lost, 30 * S.MIN); assert.equal(r.total, 990 * S.MIN); assert.equal(sums(r), r.total); }
});

test("being awake past midnight works", () => {
  const s = make(); s.settings.wakeEnd = "01:00";
  assert.equal(S.daySummary(s, DAY, at("12:00", "2026-12-30")).total, 18 * 60 * S.MIN);
});

test("week totals leave out days before first use and hours to come", () => {
  const s = make(), r = S.rangeSummary(s, "week", DAY, at("08:00", "2026-12-29"));
  assert.equal(r.days.length, 7);
  assert.equal(r.total, 17 * 60 * S.MIN);
  assert.equal(S.rangeSummary(s, "month", DAY, at("08:00", "2026-12-29")).days.length, 31);
});

test("a pomodoro that ends while the app is closed stops at 25 minutes", () => {
  const s = make(), t = task(); s.tasks.push(t);
  S.startTask(s, t, DAY, at("08:00"));
  assert.equal(S.advance(s, at("08:20")), null);
  assert.equal(S.advance(s, at("08:27")), "rest");
  assert.equal(s.entries[0].end - s.entries[0].start, 25 * S.MIN);
  assert.equal(s.active.start, at("08:25"));
  assert.equal(S.advance(s, at("08:31")), "restover");
});

test("pausing keeps the rest of the pomodoro and remembers the task", () => {
  const s = make(), t = task(); s.tasks.push(t);
  S.startTask(s, t, DAY, at("08:00"));
  S.startLabel(s, { id: "l", name: "x" }, at("08:10"));
  assert.equal(s.pomo.left, 15 * S.MIN);
  assert.equal(s.active.resume.ref, "t1");
});

test("overdue: not started ten minutes after its time, or unfinished after its end", () => {
  const s = make(), t = task(); s.tasks.push(t);
  assert.equal(S.overdue(s, DAY, at("08:05")).length, 0);
  assert.equal(S.overdue(s, DAY, at("08:15")).length, 1);
  S.startTask(s, t, DAY, at("08:15"), "straight");
  assert.equal(S.overdue(s, DAY, at("09:30")).length, 0);
  S.closeActive(s, at("08:40"));
  assert.equal(S.overdue(s, DAY, at("08:50")).length, 0);
  assert.equal(S.overdue(s, DAY, at("09:01")).length, 1);
});

test("moving a task copies it once, with its ticked subtasks, and never doubles a repeating one", () => {
  const s = make(), one = task({ subs: [{ id: "a", title: "a" }, { id: "b", title: "b" }] }), daily = task({ id: "t2", date: null, repeat: [1, 2] });
  s.tasks.push(one, daily);
  S.toggleSub(s, DAY, one, "a");
  S.moveTask(s, DAY, one, "2026-12-29"); S.moveTask(s, DAY, daily, "2026-12-29");
  const next = S.tasksOn(s, "2026-12-29");
  assert.equal(next.length, 2);
  assert.equal(S.progress(next.find((t) => t.id !== "t2"), S.dayState(s, "2026-12-29", next.find((t) => t.id !== "t2").id)), 0.5);
  assert.equal(S.daySummary(s, DAY, at("20:00")).planned, 0);
});

test("overlapping time is spotted", () => {
  const s = make(); s.entries.push({ id: "e", kind: "break", start: at("10:00"), end: at("10:30") });
  assert.ok(S.clashes(s, at("10:15"), at("10:45"), null, at("12:00")));
  assert.equal(S.clashes(s, at("10:30"), at("10:45"), null, at("12:00")), undefined);
  assert.equal(S.clashes(s, at("10:15"), at("10:45"), "e", at("12:00")), undefined);
});

test("calendar link carries time, zone and repeat days", () => {
  const u = new URL(S.calendarLink(task({ repeat: [1, 3], title: "Gym & swim" }), DAY, "Europe/London")).searchParams;
  assert.equal(u.get("dates"), "20261228T080000/20261228T090000");
  assert.equal(u.get("recur"), "RRULE:FREQ=WEEKLY;BYDAY=MO,WE");
  assert.equal(u.get("text"), "Gym & swim");
});

test("saved data survives a round trip and rubbish is refused", () => {
  const s = make(); s.tasks.push(task()); s.labels.push({ id: "l", name: "x", about: "future" });
  assert.deepEqual(S.normalise(JSON.parse(JSON.stringify(s))), s);
  assert.equal(S.normalise({ hello: 1 }), null);
});

test("every message has a verse with a reference, and every stuck path ends in an action", () => {
  for (const refs of Object.values(THEMES)) for (const r of refs) assert.match(VERSES[r].ref, /^(\d )?[A-Z][a-z]+ \d+:\d+(-\d+)?$/);
  for (const a of Object.keys(ABOUTS)) { assert.ok(THEMES[a]); assert.ok(DISTRACTED[a].every((m) => m.say && m.act)); }
  for (const n of Object.values(STUCK)) n.options ? n.options.forEach(([, to]) => assert.ok(STUCK[to], to)) : assert.ok(n.say && n.act && THEMES[n.theme] && GO_LABELS[n.go]);
  for (const [, theme] of REVIEW_REASONS) assert.ok(THEMES[theme]);
});

test("distractions count from the first second, with how many times each one came", () => {
  const s = make(), sam = { id: "l", name: "Sam" }, t0 = at("09:00");
  S.startLabel(s, sam, t0); S.closeActive(s, t0 + 1000, { back: true });
  S.startLabel(s, sam, t0 + 60000); S.startLabel(s, { id: "m", name: "Football" }, t0 + 63000); // straight from one to another
  const r = S.daySummary(s, DAY, t0 + 70000);
  assert.equal(r.lost, 11000); assert.equal(r.times, 3);
  assert.deepEqual(r.labels.l, { name: "Sam", ms: 4000, times: 2 });
  assert.equal(r.labels.m.ms, 7000);
  assert.equal(sums(r), r.total);
});

test("the messages for coming back are all different", () => {
  assert.ok(RETURNED.length >= 12); assert.ok(RETURNED.every(([h, b]) => h && b));
  assert.equal(new Set(RETURNED.map(([h]) => h)).size, RETURNED.length);
});

test("time on one task adds up over the week and month, even after it was moved", () => {
  const s = make(), t = task(), now = at("20:00", "2026-12-30"); s.tasks.push(t);
  const add = (ref, k, m) => s.entries.push({ id: k + ref, kind: "task", ref, name: "Gym", area: "Health", start: at("10:00", k), end: at("10:00", k) + m * S.MIN });
  add("t1", DAY, 20); add("t1", "2026-12-20", 7); add("other", DAY, 90);
  const moved = S.moveTask(s, DAY, t, "2026-12-29"), again = S.moveTask(s, "2026-12-29", moved, "2026-12-30");
  add(moved.id, "2026-12-29", 5); add(again.id, "2026-12-30", 10);
  const got = (x) => ["day", "week", "month"].map((k) => S.trackedIn(x, x.tasks.at(-1), k, "2026-12-30", now) / S.MIN);
  assert.deepEqual(got(s), [10, 35, 42]);
  assert.deepEqual(got(S.normalise(JSON.parse(JSON.stringify(s)))), [10, 35, 42]);
});

test("a finished task is archived but still counts", () => {
  const s = make(), t = task(); s.tasks.push(t);
  assert.equal(S.archived(s, DAY, t), false);
  const copy = S.moveTask(s, DAY, t, "2026-12-29");
  assert.equal(S.archived(s, DAY, t), false);
  S.toggleTask(s, "2026-12-29", copy);
  assert.ok(S.archived(s, "2026-12-29", copy) && S.archived(s, DAY, t)); // the day it was moved from lets go of it too
  assert.equal(S.daySummary(s, "2026-12-29", at("20:00", "2026-12-29")).done, 1);
  const daily = task({ id: "r", repeat: [0, 1, 2, 3, 4, 5, 6], date: null }); s.tasks.push(daily);
  S.toggleTask(s, DAY, daily);
  assert.equal(S.archived(s, DAY, daily), true); assert.equal(S.archived(s, "2026-12-29", daily), false);
});

test("a week or month total is for tasks planned on more than one day", () => {
  const s = make(), n = (t, k) => S.plannedDays(s, t, k, DAY), once = task(), sundays = task({ id: "s", repeat: [0], date: null, from: "2026-12-01" });
  s.tasks.push(once, sundays);
  assert.deepEqual([n(once, "week"), n(once, "month"), n(sundays, "week"), n(sundays, "month")], [1, 1, 1, 4]);
  S.moveTask(s, DAY, once, "2026-12-30");
  assert.equal(n(once, "week"), 2);
});

test("editing a task's date keeps its ticks, its time and its running timer", () => {
  const s = make(), subs = [{ id: "a", title: "a" }, { id: "b", title: "b" }], t = task({ subs }), now = at("10:00"); s.tasks.push(t);
  S.toggleSub(s, DAY, t, "a"); S.startTask(s, t, DAY, at("09:00"), "straight");
  const { id, from, until, ...rest } = t;
  assert.equal(S.editTask(s, "t1", DAY, { ...rest, title: "Swim", date: "2026-12-31" }), t);
  assert.deepEqual(S.dayState(s, "2026-12-31", "t1").subs, ["a"]);
  assert.deepEqual([s.active.name, s.active.day, S.trackedIn(s, t, "day", DAY, now)], ["Swim", "2026-12-31", 60 * S.MIN]);
  // A repeating task changed to a single day becomes a new task that keeps the old one's time.
  const r = task({ id: "r", repeat: [0, 1, 2, 3, 4, 5, 6], date: null, from: "2026-12-01", subs }); s.active = null; s.tasks.push(r);
  s.entries.push({ id: "e", kind: "task", ref: "r", name: "Gym", area: "Health", start: at("07:00"), end: at("07:30") });
  S.toggleSub(s, DAY, r, "b");
  const one = S.editTask(s, "r", DAY, { ...rest, repeat: null, date: DAY });
  assert.equal(S.occursOn(r, DAY), false); assert.equal(S.occursOn(r, "2026-12-27"), true);
  assert.equal(S.trackedIn(s, one, "day", DAY, now), 30 * S.MIN);
  assert.deepEqual(S.dayState(s, DAY, one.id).subs, ["b"]);
});

test("a subtask with its own date shows on that day until it's ticked", () => {
  const s = make(), t = task({ date: "2026-12-31", subs: [{ id: "a", title: "Buy shoes", start: "09:00", date: DAY }, { id: "b", title: "Run", start: "", date: null }] }); s.tasks.push(t);
  assert.deepEqual(S.normalise(structuredClone(s)).tasks[0].subs, t.subs);
  assert.deepEqual(S.subsDue(s, DAY).map((x) => [x.sub.id, x.day]), [["a", "2026-12-31"]]);
  assert.deepEqual(S.subsDue(s, "2026-12-31"), []);
  S.toggleSub(s, "2026-12-31", t, "a");
  assert.deepEqual(S.subsDue(s, DAY), []);
});

test("the messages for finishing a task are all different", () => {
  assert.ok(FINISHED.length >= 12 && FINISHED.every(([h, b]) => h && b));
  assert.ok(REACHED.every(([h, b]) => h && b));
  assert.equal(new Set(FINISHED.map(([h]) => h)).size, FINISHED.length);
});

test("a target counts its attached tasks and subtasks once each", () => {
  const s = make(), steps = () => S.targetSteps(s, "g", DAY), now = at("12:00");
  s.targets = [{ id: "g", title: "Run a race", area: "Health", date: "2027-02-01", time: "", reached: null, moves: [] }];
  assert.equal(S.targetAt(s.targets[0]), at("00:00", "2027-02-02"));
  const t = task({ target: "g" }), part = task({ id: "p", date: "2026-12-30", target: null, subs: [{ id: "a", title: "Buy shoes", start: "", date: null, target: "g" }, { id: "b", title: "Other", start: "", date: null, target: null }] });
  s.tasks.push(t, part, task({ id: "x" }));
  assert.deepEqual(S.normalise(structuredClone(s)), s);
  s.entries.push({ id: "e", kind: "task", ref: "t1", name: "Gym", area: "Health", start: at("08:00"), end: at("08:30") });
  const copy = S.moveTask(s, DAY, t, "2026-12-29"); // moving it doesn't make it two steps, or lose its time
  assert.deepEqual([steps().open.map((x) => (x.sub || x.t).id), steps().done, steps().ms], [[copy.id, "a"], 0, 30 * S.MIN]);
  S.toggleTask(s, "2026-12-29", copy); assert.equal(steps().complete, false);
  S.toggleSub(s, "2026-12-30", part, "a");
  assert.deepEqual([steps().open.length, steps().done, steps().complete], [0, 2, true]);
  const daily = task({ id: "r", repeat: [0, 1, 2, 3, 4, 5, 6], date: null, target: "g" }); s.tasks.push(daily);
  S.toggleTask(s, DAY, daily);
  assert.deepEqual([steps().repeats[0].times, steps().repeats[0].day, steps().done, steps().complete], [1, "2026-12-29", 2, false]);
  S.dropTarget(s, "g");
  assert.ok(!s.targets.length && s.tasks.length === 5 && s.tasks.every((x) => !x.target) && !part.subs[0].target);
});

test("a target that runs out of time asks once, and a new date is counted with its reason", () => {
  const s = make(), t = { id: "g", title: "Race", area: "Health", date: DAY, time: "12:00", reached: null, moves: [] }; s.targets = [t];
  assert.equal(S.dueTarget(s, at("11:59")), null); assert.equal(S.dueTarget(s, at("12:00")), t);
  S.rescheduleTarget(t, "2026-12-29", "", "Didn't work", at("12:05"));
  assert.equal(S.dueTarget(s, at("12:06")), null);
  S.rescheduleTarget(t, "2027-01-20", "", "Didn't work", at("08:00", "2026-12-30"));
  t.reached = at("09:00", "2027-01-19");
  assert.equal(S.dueTarget(s, at("09:00", "2027-03-01")), null);
  assert.deepEqual(S.normalise(structuredClone(s)), s);
  const sum = (kind, key) => { const r = S.targetSummary(s, kind, key); return [r.done.length, r.moved, r.reasons]; };
  assert.deepEqual(sum("day", DAY), [0, 1, [["Didn't work", 1]]]);
  assert.deepEqual(sum("week", DAY), [0, 2, [["Didn't work", 2]]]);
  assert.deepEqual(sum("month", "2027-01-01"), [1, 0, []]);
});

test("deleting a repeating task keeps the days gone by, and today once it's done", () => {
  const s = make(), t = task({ repeat: [0, 1, 2, 3, 4, 5, 6], date: null, from: "2026-12-20" }); s.tasks.push(t);
  assert.equal(S.lastCut(s, t, DAY, DAY), DAY);
  assert.equal(S.lastCut(s, t, "2026-12-22", DAY), DAY); // opened from a day in the past
  assert.equal(S.lastCut(s, t, "2027-01-04", DAY), "2027-01-04");
  S.setDay(s, DAY, "t1", { done: true });
  assert.equal(S.lastCut(s, t, DAY, DAY), "2026-12-29");
});

test("what's deleted goes to the archive, and can be put back, copied or removed for good", () => {
  const s = make(), now = at("12:00"), again = () => S.normalise(structuredClone(s));
  s.targets = [{ id: "g", title: "Race", area: "Health", date: "2027-02-01", time: "", reached: null, moves: [] }];
  const one = task({ id: "one", target: "g", details: "Slowly.\nTwice.", subs: [{ id: "x", title: "Warm up", start: "", date: null, target: null }] }), rep = task({ id: "rep", repeat: [1], date: null, from: "2026-12-21", until: "2027-03-02", target: "g" });
  s.tasks.push(one, rep); S.setDay(s, DAY, "one", { subs: ["x"] }); S.setDay(s, "2026-12-21", "rep", { done: true });
  const before = structuredClone({ tasks: s.tasks, targets: s.targets });
  S.deleteTask(s, "one", DAY, now); S.deleteTask(s, "rep", DAY, now);
  assert.deepEqual(s.tasks.map((t) => [t.id, t.until]), [["rep", DAY]]);
  assert.equal(S.tasksOn(s, "2026-12-21").length, 1); assert.equal(S.tasksOn(s, DAY).length, 0);
  assert.deepEqual(S.archiveList(again(), now).gone.map((x) => [x.id, x.back]), [["one", true], ["rep", true]]);
  S.putBack(s, "one"); S.putBack(s, "rep");
  assert.deepEqual(S.archiveList(s, now), { done: [], gone: [] });
  assert.equal(s.tasks.find((t) => t.id === "rep").until, "2027-03-02"); assert.deepEqual(s.days[DAY].one.subs, ["x"]);
  S.dropTarget(s, "g", now); assert.ok(s.tasks.every((t) => !t.target));
  assert.equal(S.tasksOf(s, "g").length, 2); // a deleted target still knows its tasks
  S.putBack(s, "g"); assert.deepEqual(s.targets, before.targets); assert.ok(s.tasks.every((t) => t.target === "g"));
  const c = S.copyTask(s, one); assert.deepEqual([c.title, c.details, c.date, c.subs[0].title, c.subs[0].id === "x"], ["Gym", "Slowly.\nTwice.", "", "Warm up", false]);
  const next = { ...s.targets[0], id: "h", date: "2027-02-11" }; s.targets.push(next);
  S.copyTasks(s, S.tasksOf(s, "g"), s.targets[0], next, DAY);
  assert.deepEqual(s.tasks.filter((t) => t.target === "h").map((t) => [t.title, t.date, t.from, t.until]).sort(), [["Gym", "2027-01-07", "2027-01-07", null], ["Gym", null, "2027-01-04", "2027-03-12"]].sort());
  S.toggleTask(s, DAY, one); assert.deepEqual(S.archiveList(s, now).done.map((x) => x.id), ["one"]);
  S.removeForGood(s, "one"); assert.equal(S.archiveList(s, now).done.length, 0); assert.ok(!s.days[DAY].one);
});
