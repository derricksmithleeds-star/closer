import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../js/store.js";
import { createSync, merge, keepNotes, pages, makeCode, readCode, cleanUrl, newKey, SYNC_KEY } from "../js/sync.js";
import { fakeSheet } from "./fake-sheet.js";

const URL_ = "https://script.google.com/macros/s/AKfy-cb_1/exec", KEY = newKey(), DAY = "2026-12-28";
const task = (id, title = id) => ({ id, title, area: "Health", mins: 30, start: "", repeat: null, date: DAY, from: DAY, until: null, subs: [{ id: "a", title: "a" }, { id: "b", title: "b" }] });
const entry = (id, n = 0) => ({ id, kind: "label", ref: "l", name: "Sam", area: null, start: S.atTime(DAY, "09:00") + n * S.MIN, end: S.atTime(DAY, "09:01") + n * S.MIN, back: true });

function device(sheet, o = {}) {
  const mem = new Map(), d = { state: S.blank(S.atTime(DAY)), online: true, mem };
  d.state.welcomed = true;
  d.sync = createSync({ get: () => d.state, set: (x) => { d.state = S.normalise({ ...x, active: d.state.active, pomo: d.state.pomo }); }, changed() {} },
    { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) },
    async (u, body) => {
      if (!d.online) throw new Error("offline");
      const r = JSON.parse(sheet.post(JSON.stringify(body)));
      if (d.loseReply) { d.loseReply = false; throw new Error("reply lost"); }
      await o.during?.(d);
      return r;
    });
  d.join = () => d.sync.connect({ key: KEY, url: URL_ });
  return d;
}
const ids = (l) => l.map((x) => x.id).sort().join();
console.warn = () => {};

test("a new Sheet is filled, and a second, empty device receives everything", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet);
  a.state.tasks.push(task("t1", "=Gym")); a.state.entries.push(entry("e1")); a.state.labels.push({ id: "l", name: "Sam", about: "other" }); a.state.settings.work = 50;
  assert.equal(await a.join(), true);
  assert.equal(sheet.tabs.get("Closer tasks").cells[1][0], "=Gym");
  assert.equal(sheet.tabs.get("Closer time").cells[1][4], "Sam");
  assert.equal(await b.join(), true);
  assert.equal(ids(b.state.tasks), "t1"); assert.equal(ids(b.state.entries), "e1"); assert.equal(b.state.settings.work, 50);
  assert.equal(b.sync.waiting, false);
});

test("two devices that already have data keep both sets", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet);
  a.state.tasks.push(task("t1")); b.state.tasks.push(task("t2")); b.state.entries.push(entry("e2"));
  await a.join(); await b.join(); await a.sync.now();
  assert.equal(ids(a.state.tasks), "t1,t2"); assert.equal(ids(a.state.entries), "e2");
});

test("changes made at the same time on both devices all survive", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet);
  a.state.tasks.push(task("t1"), task("t2")); a.state.entries.push(entry("e0"));
  await a.join(); await b.join();
  a.online = false;
  S.toggleSub(a.state, DAY, a.state.tasks[0], "a"); a.state.entries.push(entry("ea", 5)); a.state.tasks = a.state.tasks.filter((t) => t.id !== "t2");
  S.toggleSub(b.state, DAY, b.state.tasks[0], "b"); b.state.entries.push(entry("eb", 9)); b.state.tasks[0].title = "Swim";
  assert.equal(await a.sync.now(), false); assert.ok(a.sync.waiting); assert.ok(a.sync.problem);
  await b.sync.now(); a.online = true; await a.sync.now(); await b.sync.now();
  for (const d of [a, b]) {
    assert.equal(ids(d.state.entries), "e0,ea,eb"); assert.equal(ids(d.state.tasks), "t1"); assert.equal(d.state.tasks[0].title, "Swim");
    assert.deepEqual([...d.state.days[DAY].t1.subs].sort(), ["a", "b"]); assert.equal(d.sync.waiting, false); assert.equal(d.sync.problem, "");
  }
});

test("a save whose reply is lost isn't doubled", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet); await a.join();
  a.state.entries.push(entry("e1")); a.loseReply = true;
  assert.equal(await a.sync.now(), false);
  a.state.entries.push(entry("e2", 3)); await a.sync.now();
  assert.equal(ids(a.state.entries), "e1,e2"); assert.equal(sheet.tabs.get("Closer time").cells.filter((r) => r[0]).length, 3);
});

test("something added while a save is on its way is kept and sent", async () => {
  const sheet = fakeSheet(KEY); let once = true;
  const a = device(sheet, { during: (d) => { if (once && d.sync.busy) { once = false; d.state.entries.push(entry("mid")); } } });
  await a.join();
  assert.equal(a.sync.waiting, false); assert.equal(ids(a.state.entries), "mid");
  const b = device(sheet); await b.join(); assert.equal(ids(b.state.entries), "mid");
});

test("a browser that lost its data gets it back instead of deleting the Sheet's", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet); a.state.tasks.push(task("t1")); await a.join();
  a.state = S.blank(S.atTime(DAY)); a.sync.fresh(); await a.sync.now();
  assert.equal(ids(a.state.tasks), "t1");
  const b = device(sheet); await b.join(); assert.equal(ids(b.state.tasks), "t1");
});

test("two years of entries fit, and shrinking leaves nothing behind", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet);
  for (let i = 0; i < 9000; i++) a.state.entries.push(entry("e" + i, i * 2));
  await a.join(); assert.equal(a.sync.problem, "");
  const b = device(sheet); await b.join(); assert.equal(b.state.entries.length, 9000);
  b.state.entries = b.state.entries.slice(0, 3); await b.sync.now(); await a.sync.now(); assert.equal(a.state.entries.length, 3);
  assert.equal(sheet.tabs.get("Closer time").getLastRow(), 4);
});

test("the wrong key gets nothing, and hand-edited data is never overwritten", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet); a.state.tasks.push(task("t1")); await a.join();
  const bad = JSON.parse(sheet.post(JSON.stringify({ key: "nope", op: "load", rev: -1 }))); assert.deepEqual(bad, { error: "key" });
  const cells = sheet.tabs.get("Closer data (don't edit)").cells; cells[0][0] = "oops";
  a.state.entries.push(entry("x")); assert.equal(await a.sync.now(), false); assert.match(a.sync.problem, /changed by hand/); assert.equal(cells[0][0], "oops"); assert.equal(ids(a.state.entries), "x");
});

test("a running timer and example data stay on the device", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet); await a.join(); await b.join();
  S.startLabel(a.state, { id: "l", name: "Sam" }, Date.now()); assert.equal(a.sync.waiting, false);
  await a.sync.now(); assert.ok(a.state.active); await b.sync.now(); assert.equal(b.state.active, null);
  b.state.example = true; b.state.tasks.push(task("fake")); assert.equal(await b.sync.now(), false);
});

test("saving again after a reload has nothing new to send", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), t = task("t1"); a.state.tasks.push(t);
  S.startTask(a.state, t, DAY, S.atTime(DAY, "10:00"), "straight"); S.closeActive(a.state, S.atTime(DAY, "10:20")); await a.join();
  a.state = S.normalise(JSON.parse(JSON.stringify(a.state))); assert.equal(a.sync.waiting, false);
});

test("codes and addresses are checked", () => {
  assert.deepEqual(readCode(" " + makeCode({ key: KEY, url: URL_ }) + "\n"), { key: KEY, url: URL_ });
  assert.equal(cleanUrl(URL_ + "?x=1"), URL_);
  for (const bad of ["https://evil.com/macros/s/x/exec", "https://script.google.com.evil.com/macros/s/x/exec", "https://script.google.com/macros/s/x/dev", ""]) assert.equal(cleanUrl(bad), null);
});

test("an edit beats a deletion", () => {
  assert.deepEqual(merge([{ id: 1, a: 1 }], [], [{ id: 1, a: 2 }]), [{ id: 1, a: 2 }]);
  assert.deepEqual(merge([{ id: 1, a: 1 }], [], [{ id: 1, a: 1 }]), []);
});

test("a tick on its own is noticed after receiving data from another device", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet); a.state.tasks.push(task("t1")); await a.join(); await b.join();
  S.toggleTask(b.state, DAY, b.state.tasks[0]); assert.equal(b.sync.waiting, true);
  await b.sync.now(); await a.sync.now(); assert.equal(a.state.days[DAY].t1.done, true);
  S.toggleTask(a.state, DAY, a.state.tasks[0]); assert.equal(a.sync.waiting, true);
});

test("the Sheet shows distractions in seconds, and a Sheet filled by an older version still works", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet); await a.join();
  const old = sheet.tabs.get("Closer time").cells; old[0].length = 7;
  a.state.entries.push({ ...entry("e1"), end: entry("e1").start + 12000 }); await a.sync.now();
  assert.equal(old[0][7], "Seconds"); assert.equal(old[1][7], 12); assert.equal(old[1][3], 0.2);
  const b = device(sheet); await b.join(); assert.equal(b.state.entries[0].end - b.state.entries[0].start, 12000);
});

const noted = (...texts) => ({ id: "l", name: "Sam", about: "other", notes: texts.map((t) => ({ id: t, text: t })) });
/** What a version from before notes existed does to the data it loads. */
const forget = (d) => { d.state.labels.forEach((l) => delete l.notes); const c = JSON.parse(d.mem.get(SYNC_KEY)); c.base?.labels.forEach((l) => delete l.notes); delete c.format; d.mem.set(SYNC_KEY, JSON.stringify(c)); d.sync.reload(); };

test("notes, their order and their removal reach the other device", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet); a.state.labels.push(noted("one", "two")); await a.join(); await b.join();
  assert.deepEqual(b.state.labels[0].notes.map((n) => n.text), ["one", "two"]);
  assert.deepEqual(sheet.tabs.get("Closer notes").cells[1], ["Sam", "one"]);
  b.state.labels[0].notes.reverse(); await b.sync.now(); await a.sync.now(); assert.deepEqual(a.state.labels[0].notes.map((n) => n.text), ["two", "one"]);
  a.state.labels[0].notes = []; await a.sync.now(); await b.sync.now(); assert.deepEqual(b.state.labels[0].notes, []);
});

test("notes added on both devices at once are all kept", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet); a.state.labels.push(noted("one")); await a.join(); await b.join();
  a.state.labels[0].notes.push({ id: "a", text: "a" }); b.state.labels[0].notes.push({ id: "b", text: "b" });
  await a.sync.now(); await b.sync.now(); await a.sync.now();
  for (const d of [a, b]) assert.equal(ids(d.state.labels[0].notes), "a,b,one");
});

test("a device on the old version can't wipe notes, and gets them once it updates", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet); a.state.labels.push(noted("one")); await a.join(); await b.join();
  const cell = sheet.tabs.get("Closer data (don't edit)").cells, saved = JSON.parse(cell[1][0].slice(1));
  delete saved.labels[0].notes; saved.entries.push(entry("old")); cell[1][0] = "~" + JSON.stringify(saved); cell[0][0] = "~" + (Number(cell[0][0].slice(1)) + 1); // the old version saves
  await a.sync.now(); assert.equal(a.state.labels[0].notes[0].text, "one"); assert.equal(ids(a.state.entries), "old");
  forget(b); await b.sync.now(); assert.equal(b.state.labels[0].notes[0].text, "one");
});

test("an updated device reads the Sheet again even when nothing has changed there", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet); a.state.labels.push(noted("one")); await a.join(); await b.join();
  forget(b); assert.equal(b.state.labels[0].notes, undefined); await b.sync.now(); assert.equal(b.state.labels[0].notes[0].text, "one");
});

test("an older version can't drop a subtask's own date, and finished tasks stay on the Sheet", () => {
  const sub = { id: "a", title: "Buy shoes", start: "09:00", date: "2026-12-28" }, base = { labels: [], tasks: [{ id: "t", root: "r", subs: [sub] }] };
  const old = { labels: [], tasks: [{ id: "t", subs: [{ id: "a", title: "Buy boots" }] }] };
  assert.deepEqual(keepNotes(old, base).tasks[0], { id: "t", root: "r", subs: [{ ...sub, title: "Buy boots" }] });
  const cleared = { labels: [], tasks: [{ id: "t", root: "r", subs: [{ ...sub, start: "", date: null }] }] };
  assert.equal(keepNotes(cleared, base).tasks[0].subs[0].date, null);
  const now = S.atTime("2026-12-28", "12:00"), s = S.blank(now);
  s.tasks.push({ id: "t", title: "Shoes", area: "Health", mins: 30, start: "", repeat: null, date: "2026-12-28", from: "2026-12-28", until: null, subs: [sub] });
  s.entries.push({ id: "e", kind: "task", ref: "t", name: "Old name", area: "Health", start: now - 90000, end: now });
  S.toggleTask(s, "2026-12-28", s.tasks[0]);
  const p = pages(s, now);
  assert.deepEqual(p["Closer tasks"][1].slice(5), ["'Buy shoes (2026-12-28 09:00)", 1, "2026-12-28", "Finished", 1.5, "'"]);
  assert.equal(p["Closer time"][1][4], "'Shoes");
});

test("targets reach the Sheet and other devices with the script already in place, and an older version can't drop them", async () => {
  const sheet = fakeSheet(KEY), a = device(sheet), b = device(sheet);
  a.state.tasks.push({ ...task("t"), target: "g" }); a.state.targets = [{ id: "g", title: "Race", area: "Health", date: "2099-01-01", time: "", reached: null }];
  await a.sync.connect({ url: URL_, key: KEY }); await b.sync.connect({ url: URL_, key: KEY });
  assert.equal(b.state.targets[0].title, "Race"); assert.equal(b.state.tasks[0].target, "g");
  assert.equal(sheet.tabs.get("Closer targets").cells[1][0], "Race");
  const stripped = S.normalise(structuredClone(a.state)); delete stripped.targets; delete stripped.tasks[0].target;
  const back = keepNotes(merge(a.state, a.state, stripped), a.state);
  assert.deepEqual([back.targets, back.tasks[0].target], [a.state.targets, "g"]);
  a.state.targets = []; a.state.tasks[0].target = null; await a.sync.now(); await b.sync.now(); // but a real deletion goes through
  assert.deepEqual([b.state.targets, b.state.tasks[0].target], [[], null]);
});

test("the archive is shared, survives older versions, and putting back isn't undone by them", () => {
  const s = { ...S.blank(S.atTime(DAY)), tasks: [{ ...task("a"), repeat: [1], date: null, from: "2026-12-21" }, task("b")] }, now = S.atTime(DAY, "12:00");
  const base = structuredClone(s); S.deleteTask(s, "a", DAY, now); S.deleteTask(s, "b", DAY, now);
  const both = merge(base, s, { ...base, labels: [{ id: "l", name: "x", about: "other" }] }); assert.deepEqual([both.archive.length, both.tasks.length, both.labels.length], [1, 1, 1]);
  const old = structuredClone(s); delete old.archive; delete old.tasks[0].cut;
  const kept = S.normalise(keepNotes(merge(s, s, old), s, s)); assert.deepEqual([kept.archive.length, !!kept.tasks[0].cut], [1, true]);
  assert.deepEqual(pages(s, now)["Closer tasks"].slice(1).map((r) => r[8]), ["Deleted", "Deleted"]);
  const back = structuredClone(s); S.putBack(back, "a"); S.putBack(back, "b");
  const out = S.normalise(keepNotes(merge(s, back, s), back, s)); assert.deepEqual([out.archive.length, out.tasks.length, out.tasks[0].cut], [0, 2, null]);
});
