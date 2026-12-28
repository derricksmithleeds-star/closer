import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/store.js";
import { VERSES, THEMES } from "../js/verses.js";
import { DISTRACTED, STUCK, ABOUTS, REVIEW_REASONS, GO_LABELS, RETURNED } from "../js/messages.js";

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
