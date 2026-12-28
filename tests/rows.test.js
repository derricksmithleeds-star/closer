import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/store.js";
import { createSync, newKey, sheetScript } from "../js/sync.js";
import { readTime, readDays, readRepeat, readSubs, takeRows, addPage } from "../js/rows.js";
import { fakeSheet } from "./fake-sheet.js";

const URL_ = "https://script.google.com/macros/s/AKfy-cb_1/exec", KEY = newKey(), TODAY = S.dateKey(Date.now()), day = (n) => S.addDays(TODAY, n);
const NAMES = addPage(Date.now()).columns.map((c) => c.name);
function device(sheet) {
  const mem = new Map(), d = { state: { ...S.blank(), welcomed: true }, added: [], online: true };
  d.sync = createSync({ get: () => d.state, set: (x) => { d.state = S.normalise({ ...x, active: d.state.active, pomo: d.state.pomo }); }, changed() {}, added: (...n) => d.added.push(n) },
    { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) },
    async (u, body) => { const r = JSON.parse(sheet.post(JSON.stringify(body))); if (d.loseReply) { d.loseReply = false; throw new Error("reply lost"); } return r; });
  d.join = () => d.sync.connect({ key: KEY, url: URL_ });
  return d;
}
const page = (sheet) => sheet.tabs.get("Add to Closer");
const type = (sheet, row, o) => page(sheet).getRange(row, 1, 1, NAMES.length).setValues([NAMES.map((n) => o[n] ?? (n === "Ready" ? true : ""))]);
const cell = (sheet, row, name) => page(sheet).cells[row - 1][NAMES.indexOf(name)];

test("times and days are read the ways people type them", () => {
  assert.deepEqual(["7", "07:30", "7.30", "7:30 pm", "6:30:00 PM", "12am", "25:00", "soon"].map(readTime), ["07:00", "07:30", "07:30", "19:30", "18:30", "00:00", null, null]);
  assert.deepEqual(["Mon, Wed, Fri", "every day", "Weekdays", "Tues and Thurs", "Weds", "Saturdays/Sun", "M W F", "Mon, blah"].map(readDays),
    [[1, 3, 5], [0, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5], [2, 4], [3], [0, 6], null, null]);
});

test("rows with a mistake say what to fix, and nothing is guessed", () => {
  const now = S.atTime("2026-12-28", "12:00"), s = S.blank(now), row = (cells, id = "x") => ({ id, status: "", was: "", cells });
  const says = (cells) => { const r = takeRows(s, [row(cells)], now); assert.equal(r.tasks.length + r.targets.length, 0); return r.marks[0].status; };
  const good = { Name: "Run", Area: "health", Date: "2026-12-30" };
  assert.match(says({ ...good, Area: "" }), /Choose an Area/); assert.match(says({ ...good, Area: "Gym" }), /Area must be/);
  assert.match(says({ ...good, Date: "" }), /Choose a Date, or days/); assert.match(says({ ...good, Date: "3/4/27" }), /calendar/); assert.match(says({ ...good, Date: "2026-12-27" }), /passed/);
  assert.match(says({ ...good, Target: "Nope" }), /no target called "Nope"/); assert.match(says({ ...good, Minutes: "lots" }), /Minutes/); assert.match(says({ ...good, "Start time": "late" }), /07:30/);
  assert.match(says({ ...good, "Repeat on": "Sun", Until: "2026-12-31" }), /None of those days/);
  const same = takeRows(s, [{ ...row({ ...good, Area: "" }), status: "To fix: Choose an Area." }], now); // no need to write the same words again
  assert.deepEqual([same.marks.length, same.wrong], [0, 1]);
  const r = takeRows(s, [row({ ...good, "Repeat on": "Mon, Wed", Until: "2027-01-31", Date: "", "Start time": "7.30", Minutes: "", Subtasks: "Warm up, Run", Target: "race " }, "a"), row({ Type: "Target", Name: "Race", Area: "Health", Date: "2027-02-01" }, "b")], now);
  assert.deepEqual(r.tasks[0], { id: "a", title: "Run", details: "", area: "Health", mins: 30, start: "07:30", repeat: [1, 3], every: 1, date: null, from: "2026-12-28", until: "2027-02-01", target: "b",
    subs: ["Warm up", "Run"].map((title, i) => ({ id: "a-" + i, title, details: "", start: "", date: null, target: null })) });
  assert.deepEqual(S.normalise(structuredClone({ ...s, tasks: r.tasks, targets: r.targets })).tasks, r.tasks);
});

test("a ticked row is added once, on every device, and is never wiped", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet);
  await a.join(); await b.join();
  assert.equal(a.sync.canAdd, true); assert.equal(a.state.tasks.length, 0); // the examples aren't ticked
  assert.deepEqual(page(sheet).hidden, [13, 14]);
  type(sheet, 2, { Type: "Target", Name: "Race", Area: "Health", Date: day(60) });
  type(sheet, 5, { Name: "Run", "Repeat on": "Every day", Until: day(30), Subtasks: "Warm up, Go", Target: "Race" });
  type(sheet, 6, { Name: "Half typed", Ready: false }); type(sheet, 7, { Name: "No area", Date: day(2) });
  a.loseReply = true; await a.sync.now(); // even when a reply goes missing on the way
  await Promise.all([a.sync.now(), b.sync.now()]); await b.sync.now(); await a.sync.now(); await a.sync.now();
  for (const d of [a, b]) { assert.deepEqual(d.state.tasks.map((t) => t.title), ["Run"]); assert.equal(d.state.targets.length, 1); assert.equal(d.state.tasks[0].target, d.state.targets[0].id); assert.equal(d.sync.wrong, 1); }
  assert.match(cell(sheet, 5, "Status"), /^Added/); assert.match(cell(sheet, 2, "Status"), /^Added/); assert.match(cell(sheet, 7, "Status"), /Choose an Area/);
  assert.equal(cell(sheet, 6, "Name"), "Half typed"); assert.equal(cell(sheet, 6, "Status"), ""); assert.equal(cell(sheet, 3, "Name"), "Training run");
  a.state.tasks = []; await a.sync.now(); await b.sync.now(); // deleted in Closer: it doesn't come back
  assert.equal(b.state.tasks.length, 0);
  type(sheet, 7, { Name: "No area", Area: "Jesus", Date: day(2), "Closer ID": cell(sheet, 7, "Closer ID"), Status: cell(sheet, 7, "Status") }); await b.sync.now();
  assert.equal(b.state.tasks[0].title, "No area"); assert.equal(b.sync.wrong, 0);
});

test("a copied row, or one changed after it was added, waits to be ticked again", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet); await a.join();
  type(sheet, 5, { Name: "Week 1", Area: "Health", Date: day(1) }); await a.sync.now();
  const copy = [...page(sheet).cells[4]]; page(sheet).getRange(6, 1, 1, copy.length).setValues([copy]); await a.sync.now();
  assert.equal(cell(sheet, 6, "Ready"), false); assert.match(cell(sheet, 6, "Status"), /^Copied/); assert.match(cell(sheet, 5, "Status"), /^Added/); assert.equal(a.state.tasks.length, 1);
  page(sheet).getRange(6, 3).setValue("Week 2"); page(sheet).getRange(6, 1).setValue(true); await a.sync.now();
  assert.deepEqual(a.state.tasks.map((t) => t.title), ["Week 1", "Week 2"]);
  page(sheet).getRange(5, 3).setValue("Week one"); await a.sync.now();
  assert.match(cell(sheet, 5, "Status"), /^Changed after/); assert.equal(a.state.tasks.length, 2);
});

test("a problem on the page for adding never stops saving", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet); await a.join();
  page(sheet).getLastRow = () => { throw new Error("broken"); };
  a.state.labels.push({ id: "l", name: "Sam", about: "other", notes: [] });
  assert.equal(await a.sync.now(), true); assert.equal(a.sync.waiting, false);
});

test("a Sheet that still has the old script keeps working, and Closer knows it can't add", async () => {
  // The first script did everything below except the parts for adding.
  const old = sheetScript(KEY).replace(/ {4}if \(!reply\.error\) \{[\s\S]*?\n {4}\}\n/, "");
  assert.ok(!old.includes("reply.script"));
  const sheet = fakeSheet(KEY, old), a = device(sheet), b = device(sheet); await a.join(); await b.join();
  a.state.labels.push({ id: "l", name: "Sam", about: "other", notes: [] }); await a.sync.now(); await b.sync.now();
  assert.equal(b.state.labels.length, 1); assert.equal(a.sync.canAdd, false); assert.equal(page(sheet), undefined);
});

test("a programme keeps its instructions word for word, and every other week stays in step", () => {
  assert.deepEqual(readSubs("🎨 GET READY (2 minutes)\nOpen the tins, slowly.\nRest; then, again.\n\nPAINT\n\nFINISH\nWell done."),
    [{ title: "🎨 GET READY (2 minutes)", details: "Open the tins, slowly.\nRest; then, again." }, { title: "PAINT", details: "" }, { title: "FINISH", details: "Well done." }]);
  assert.deepEqual([readRepeat("Weekly on Monday"), readRepeat("Every 2 weeks on Saturday"), readRepeat("Does not repeat"), readRepeat("fortnightly", "2027-01-09"), readRepeat("Every 2 weeks on")],
    [{ every: 1, days: [1] }, { every: 2, days: [6] }, { every: 1 }, { every: 2, days: [6] }, { every: 2, days: null }]);
  const run = (Date_, Until, today) => {
    const now = S.atTime(today, "12:00"), s = S.blank(now), r = takeRows(s, [{ id: "a", status: "", was: "", cells: { Name: "Paint the fence\nBring a brush.", Area: "Health", Date: Date_, Until, "Repeat on": "Every 2 weeks on Saturday" } }], now);
    const t = S.normalise(structuredClone({ ...s, tasks: r.tasks })).tasks[0]; assert.deepEqual([t.title, t.details, t.every], ["Paint the fence", "Bring a brush.", 2]);
    return ["month", "month", "month"].flatMap((k, i) => S.rangeDays(k, ["2027-01-01", "2027-02-01", "2027-03-01"][i])).filter((k) => S.occursOn(t, k));
  };
  assert.deepEqual(run("2027-01-09", "2027-03-20", "2026-12-28"), ["2027-01-09", "2027-01-23", "2027-02-06", "2027-02-20", "2027-03-06", "2027-03-20"]);
  assert.deepEqual(run("2027-01-16", "2027-03-13", "2026-12-28"), ["2027-01-16", "2027-01-30", "2027-02-13", "2027-02-27", "2027-03-13"]);
  assert.deepEqual(run("2027-01-09", "2027-03-20", "2027-01-25"), ["2027-02-06", "2027-02-20", "2027-03-06", "2027-03-20"]); // added late: same Saturdays
});
